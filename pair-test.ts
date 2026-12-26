import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DuelSeries, PairTimeline } from './web/pair.ts'
import { stateWords, encodeMatch, decodeMatch, newRound, finishRound } from './web/replay.ts'

const series = new DuelSeries()
for (let round = 0; round < 20; round++) {
  series.start(round)
  series.start(round) // reconnect
  assert.equal(series.last, round % 10 === 9)
  if (round % 10 === 0) assert.deepEqual(series.wins, [0, 0])
  const winner = round < 10 ? (round % 3) + 1 : 2
  series.finish(round, winner)
  series.finish(round, winner)
  if (round === 9) assert.deepEqual(series.wins, [4, 3])
}
assert.deepEqual(series.wins, [0, 10])
assert.deepEqual(new DuelSeries().wins, [0, 0])

const wasm = new WebAssembly.Module(readFileSync('web/duel.wasm'))
function device() {
  const w = new WebAssembly.Instance(wasm).exports as import('./web/engine.ts').Engine
  const p = w.blood_alloc(stateWords * 4, 16)
  const s = new Int32Array(w.memory.buffer, p, stateWords)
  return {
    s,
    reset: (seed: number, arena: number) => w.duel_pair(p, s.length, seed, arena),
    step: (red: number, white: number) => w.duel_step_pair(p, s.length, red, white),
  }
}

const red = device(),
  white = device(),
  reference = device()
// Rejected input must leave both the live state and the confirmation cursor unchanged.
red.reset(0, 0)
const check = new PairTimeline(0, red.s, red.step, () => assert.fail('invalid input committed'))
for (const [at, keys] of [
  [1, '1'],
  [0, 'f'],
  [0, '0000000'],
] as const) {
  assert.equal(check.receive(at, keys), 'InvalidSequence')
  assert.equal(check.tick, 0)
  assert.equal(check.remote, '')
  assert.deepEqual(check.confirmed, red.s)
}
// Even a correctly ordered packet must fit the remaining space in the tape.
check.tracks[1] = '0'.repeat(5099)
assert.equal(check.receive(5099, '00'), 'InvalidSequence')
assert.equal(check.receive(5099, 'c'), undefined)
assert.equal(check.receive(5100, '0'), 'InvalidSequence')
assert.equal(check.remote.length, 5100)
const counts = [0, 0, 0, 0]
let ticks = 0,
  stalls = 0,
  rewinds = 0
for (let seed = 0; seed < 128; seed++) {
  const arena = seed % 4
  let random = seed + 1
  const pick = (n: number) => (random = (Math.imul(random, 1664525) + 1013904223) >>> 0) % n
  for (const device of [red, white, reference]) device.reset(seed, arena)
  const effects = [0, 0]
  const players = [red, white].map(
    ({ s, step }, id) =>
      new PairTimeline(id, s, step, (previous) => {
        assert.equal(previous[0], effects[id]++)
        assert.equal(s[0], previous[0] + 1)
      }),
  )
  const sent = [0, 0]
  const moves = [0, 0]
  for (let frame = 0; frame < 20000; frame++) {
    for (const id of [0, 1]) {
      const self = players[id],
        peer = players[1 - id]
      // Force one 250 ms interruption, and jitter delivery independently.
      const delaying = (frame >= 25 && frame < 40 && id === 0) || pick(7) < 3
      if (!delaying && sent[id] < self.local.length) {
        const batch = self.local.slice(sent[id], sent[id] + 6)
        const earlier = peer.state[1 - id ? 8 : 20]
        assert.equal(peer.receive(sent[id], batch), undefined)
        if (earlier !== peer.state[1 - id ? 8 : 20]) rewinds++
        sent[id] += batch.length
      }
      if (!self.canStep) {
        stalls++
        continue
      }
      if (self.local.length % 9 === 0) moves[id] = pick(5)
      self.input(moves[id] + (pick(31) === 0 ? 8 : 0))
    }
    while (reference.s[0] < Math.min(...players.map((p) => p.tick)) && !reference.s[2]) {
      const t = reference.s[0]
      reference.step(parseInt(players[0].local[t], 16), parseInt(players[1].local[t], 16))
    }
    for (const player of players)
      if (player.tick === reference.s[0]) assert.deepEqual(player.confirmed, reference.s)
    if (players.every((p) => p.confirmed[2])) break
  }
  assert(reference.s[2])
  assert.deepEqual(red.s, white.s)
  assert.deepEqual(red.s, reference.s)
  assert.deepEqual(effects, [red.s[0], red.s[0]])
  assert.equal(players[0].checksum(), players[1].checksum())
  const round = newRound(seed, arena)
  finishRound(round, red.s)
  round.pair = players.map((p) => p.local.slice(0, round.ticks))
  const json = encodeMatch('pair', [round])
  const [copy] = decodeMatch(json, 'pair')!
  reference.reset(seed, arena)
  const rebuilt = new PairTimeline(
    0,
    reference.s,
    reference.step,
    () => assert.fail('silent restore'),
    copy.pair,
  )
  assert.deepEqual(rebuilt.state, red.s)
  assert.equal(decodeMatch(json.replace('"pair":["', '"pair":["f'), 'pair'), null)
  counts[red.s[2]]++
  ticks += red.s[0]
}
assert(stalls && rewinds && counts[1] && counts[2])
console.log('128 paired duels and replays across four arenas', {
  ticks,
  stalls,
  rewinds,
  results: counts.slice(1),
})
