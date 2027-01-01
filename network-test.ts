import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gen } from '@anomaly/tear/pbt'
import { checkBoards, tape } from './duel-property.ts'
import { PairTimeline, startWait } from './web/pair.ts'
import { stateWords } from './web/replay.ts'

const wasm = new WebAssembly.Module(readFileSync('web/duel.wasm'))
const seeds = Number(process.argv[2] ?? 8)
const frame = 1000 / 60

function device(seed: number) {
  const w = new WebAssembly.Instance(wasm).exports as import('./web/engine.ts').Engine
  w.__wasm_call_ctors?.()
  const p = w.blood_alloc(stateWords * 4, 16) >>> 0
  assert(p !== 0)
  const s = new Int32Array(w.memory.buffer, p, stateWords)
  w.duel_pair(p, s.length, seed, seed % 4)
  return [s, (r: number, b: number) => w.duel_step_pair(p, s.length, r, b)] as const
}

// One-way milliseconds between each seat and the relay. These are models,
// not geolocation or live pings. WebSockets preserve order even in a burst.
const profiles: [string, number[], number?, number?][] = [
  ['nearby', [5, 5]],
  ['Berlin–NY', [5, 50]],
  ['NY–Berlin', [50, 5]],
  ['busy Wi-Fi', [8, 14], 60],
  ['long haul', [20, 118], 16],
  ['blackout', [5, 25], 15, 600],
]
function duel(
  seed: number,
  input: (tick: number, id: number) => number,
  noise: () => number,
  paths: number[],
  jitter = 0,
  outage = 0,
) {
  const effects = [0, 0]
  const players = paths.map(
    (_, i) =>
      new PairTimeline(i, ...device(seed), (before) => {
        assert.equal(before[0], effects[i]++)
      }),
  )
  const rtts = paths.map((ms) => 2 * ms)
  for (const p of players) p.tune(rtts)
  const next = paths.map((ms, i) => ms + startWait(i, rtts))
  const skew = Math.abs(next[0] - next[1])
  assert.equal(skew, 0)
  const queues: { at: number; keys: string; due: number }[][] = [[], []]
  const sent = [0, 0]
  let corrections = 0,
    stalls = 0
  for (let count = 0; count < 40000; count++) {
    const i = next[0] <= next[1] ? 0 : 1
    const t = next[i]
    next[i] += frame
    const p = players[i]
    const q = queues[i]
    const remoteCell = i ? 8 : 20
    const before = p.state[remoteCell]
    while (q.length && q[0].due <= t) {
      const { at, keys } = q.shift()!
      assert.equal(p.receive(at, keys), undefined)
    }
    if (p.state[remoteCell] !== before) corrections++
    if (players.every((player) => player.confirmed[2])) break
    if (p.canStep) p.input(input(p.local.length, i))
    else if (!p.confirmed[2]) stalls++
    // A terminal confirmation received between frames also flushes the tail.
    if (sent[i] < p.local.length && p.shouldFlush(sent[i])) {
      const keys = p.local.slice(sent[i])
      const out = queues[1 - i]
      const arrival = t + paths[0] + paths[1] + jitter * noise()
      const blocked = i === 1 && t >= 400 && t < 400 + outage
      const due = Math.max(out.at(-1)?.due ?? 0, arrival, blocked ? 400 + outage : 0)
      out.push({ at: sent[i], keys, due })
      sent[i] += keys.length
    }
  }
  const [red, white] = players
  assert(red.confirmed[2] && white.confirmed[2], 'duel stalled')
  const [reference, step] = device(seed)
  for (let t = 0; t < red.tick; t++) step(input(t, 0), input(t, 1))
  assert.deepEqual(red.state, reference)
  assert.deepEqual(white.state, reference)
  assert.deepEqual(effects, [reference[0], reference[0]])
  return { corrections, stalls, skew }
}

assert.equal(startWait(0, [10, 100]), 45)
assert.equal(startWait(1, [10, 100]), 0)
assert.equal(startWait(0, [2, 2000]), 100)
assert.equal(startWait(0), 0)

const totals = profiles.map(() => ({ corrections: 0, stalls: 0, skewMs: 0 }))
// Preserve the original eight equally likely direction slots.
const move = gen.constantFrom(0, 1, 2, 3, 4, 0, 1, 2)
const choices = gen.record({
  moves: tape(gen.tuple(move, move).edges(false)),
  jitter: tape(gen.int(0, 0xffff_ffff).edges(false)),
})
checkBoards('network-test.ts', seeds, choices, (seed, inputs) => {
  // Both seats and the reference read the same commands across every route,
  // independent of arrival order, speculative steps and wall time.
  const next = inputs.moves.reader()
  const moves: [number, number][] = []
  const input = (tick: number, id: number) => {
    const group = Math.floor(tick / 9)
    while (moves.length <= group) moves.push(next())
    return moves[group][id] + ((tick + seed + id * 19) % 57 === 0 ? 8 : 0)
  }
  for (const [i, [name, ...profile]] of profiles.entries()) {
    const noise = inputs.jitter.reader()
    const run = duel(seed, input, () => noise() / 2 ** 32, ...profile)
    if (name === 'blackout') assert(run.stalls > 0)
    if (name === 'nearby' || name.includes('Berlin')) assert.equal(run.stalls, 0)
    totals[i].corrections += run.corrections
    totals[i].stalls += run.stalls
    totals[i].skewMs = run.skew
  }
})
for (const [i, [name]] of profiles.entries()) {
  console.log(name, seeds, 'duels', totals[i])
}

// Red is about to walk south into 84. A drop on 81 cannot reach it until
// white kicks it east. Measure when the new lane becomes visible to red.
function lateKick(delay: number) {
  const [s, step] = device(0)
  for (const p of [69, 80, 81, 82, 83, 84, 85]) s[40 + p] = 0
  s[8] = s[9] = 69
  s[20] = s[21] = 80
  s[24] = 1
  s[210 + 81] = 12
  s[380 + 81] = 20
  s[550 + 81] = 2
  s[1740 + 81] = 1
  const p = new PairTimeline(0, s, step, () => {})
  let visible
  for (let t = 0; t < 32 && !p.confirmed[2]; t++) {
    if (t >= delay) p.receive(t - delay, t === delay ? '2' : '0')
    p.input(t === 5 ? 3 : 0)
    if (s[210 + 82] || s[210 + 83]) visible ??= t
  }
  assert.equal(s[11], 0)
  assert.equal(s[720 + 84], 24)
  assert(visible !== undefined)
  return [visible, p.checksum()] as const
}
const [soon, result] = lateKick(1)
const [late, delayedResult] = lateKick(6)
assert(soon < 5 && late > 5)
assert.equal(result, delayedResult)
console.log('Late kick changed the warning time but both tapes reached the same hit')

// A brief tap cannot turn into a second speculative step during a blackout.
// New commands can still correct that guess without slowing our own input.
for (const seat of [0, 1]) {
  const local = seat ? 20 : 8
  const rival = seat ? 8 : 20
  const p = new PairTimeline(seat, ...device(3), () => {})
  p.tune([10, 10])
  const near = p.horizon
  p.tune([10, 100])
  assert(p.horizon > near && p.horizon <= 8)
  p.receive(0, seat ? '2' : '4')
  for (let i = 0; i < 13; i++) p.input(seat ? 4 : 2)
  assert.equal(p.state[local], seat ? 146 : 18)
  assert.equal(p.state[rival], seat ? 17 : 147)
  assert(!p.canStep)
  for (let i = 1; i < 13; i += 6) p.receive(i, (seat ? '2' : '4').repeat(6))
  assert.equal(p.state[rival], seat ? 18 : 146)
  assert(p.canStep)
  for (let i = 0; i < 60; i++) {
    p.input(0)
    p.receive(p.remote.length, '0')
  }
  assert(p.horizon <= near + 1)
}

// A soft pause has to discard the speculative tail, including an unseen
// plant. No confirmed cue is emitted twice when the same socket resumes.
for (const seat of [0, 1]) {
  const ticks: number[] = []
  const p = new PairTimeline(seat, ...device(5), (before) => ticks.push(before[0]))
  p.receive(0, '000')
  for (const cmd of [0, 0, 0, 8, 0, 0]) p.input(cmd)
  const cell = seat ? 148 : 16
  assert(p.state[210 + cell])
  p.settle()
  assert.deepEqual(p.tracks, ['000', '000'])
  assert.deepEqual(p.state, p.confirmed)
  assert.equal(p.state[210 + cell], 0)
  p.input(0)
  p.receive(3, '0')
  assert.deepEqual(ticks, [0, 1, 2, 3])
}
