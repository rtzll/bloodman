import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gen } from '@anomaly/tear/pbt'
import { checkBoards, tape } from './duel-property.ts'
import { DuelSeries, PairTimeline } from './web/pair.ts'
import { stateWords, encodeMatch, decodeMatch, newRound, finishRound } from './web/replay.ts'

// Every winning order, with zero, one or two draws before each point.
function* bestOfFive(red = 0, white = 0): Generator<number[]> {
  if (red === 3 || white === 3) {
    yield []
    return
  }
  for (const winner of [1, 2]) {
    const rest = winner === 1 ? bestOfFive(red + 1, white) : bestOfFive(red, white + 1)
    for (const tail of rest) {
      yield [winner, ...tail]
      yield [3, winner, ...tail]
      yield [3, 3, winner, ...tail]
    }
  }
}

// Keep the room open across series. Only one seat sees duplicate events.
const seats = [new DuelSeries(), new DuelSeries()]
let wireRound = 0
let seriesCount = 0
for (const results of bestOfFive()) {
  const score = [0, 0]
  let number = 1
  for (const [i, winner] of results.entries()) {
    for (const seat of seats) seat.start(wireRound)
    seats[1].start(wireRound) // reconnect
    for (const seat of seats) {
      assert.deepEqual(seat.wins, score)
      assert.equal(seat.number, number)
      assert.equal(seat.complete, false)
      seat.finish(wireRound, winner)
    }
    seats[1].finish(wireRound, winner)
    seats[1].start(wireRound) // stale reconnect after the result
    if (winner !== 3) score[winner - 1]++
    for (const seat of seats) {
      assert.deepEqual(seat.wins, score)
      assert.equal(seat.number, number)
      assert.equal(seat.complete, i === results.length - 1)
    }
    if (winner !== 3) number++
    wireRound++
  }
  seriesCount++
}
assert.equal(seriesCount, 3456) // 2 sweeps, 6 four-round and 12 five-round orders, each with 3 choices per point
console.log(seriesCount, 'best-of-five series passed across', wireRound, 'boards')

const wasm = new WebAssembly.Module(readFileSync('web/duel.wasm'))
function device() {
  const w = new WebAssembly.Instance(wasm).exports as import('./web/engine.ts').Engine
  w.__wasm_call_ctors?.()
  const p = w.blood_alloc(stateWords * 4, 16) >>> 0
  assert(p !== 0)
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
const boards = Number(process.argv[2] ?? 128)
const choices = gen.record({
  delay: tape(gen.bool(3 / 7)),
  move: tape(gen.int(0, 4).edges(false)),
  plant: tape(gen.bool(1 / 31)),
})
checkBoards('pair-test.ts', boards, choices, (seed, inputs) => {
  const delay = inputs.delay.reader()
  const move = inputs.move.reader()
  const plant = inputs.plant.reader()
  const arena = seed % 4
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
      const delaying = (frame >= 25 && frame < 40 && id === 0) || delay()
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
      if (self.local.length % 9 === 0) moves[id] = move()
      self.input(moves[id] + (plant() ? 8 : 0))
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
})
if (boards >= 128) assert(stalls && rewinds && counts[1] && counts[2])
console.log(boards, 'paired duels and replays', {
  ticks,
  stalls,
  rewinds,
  results: counts.slice(1),
})
