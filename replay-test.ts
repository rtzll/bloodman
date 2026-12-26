import assert from 'node:assert/strict'
import { decodeMatch, encodeMatch, newRound } from './web/replay.ts'

const round = {
  ...newRound(65535, 3, 10),
  ticks: 2,
  inputs: [
    [0, 8],
    [1, 0],
  ] as [number, number][],
  result: 1,
  score: 20,
}
const text = encodeMatch('current', [round])
assert.equal(encodeMatch('current', decodeMatch(text, 'current')!), text)
const withChanges = (changes: object) =>
  JSON.stringify({
    version: 1,
    rules: 'current',
    rounds: [{ ...round, ...changes }],
  })
for (const invalid of [
  { ticks: 0 },
  { seed: 65536 },
  { arena: -1 },
  { startScore: undefined },
  { score: 9 },
  {
    inputs: [
      [0, 8],
      [0, 1],
    ],
  },
  { inputs: [[2, 8]] },
  { inputs: [[0, 5]] },
  { inputs: [[0, 0, 0]] },
  { inputs: [[1.1, 2]] },
  { inputs: null },
  { pair: ['00', '00'] },
  { inputs: [], startScore: 0, score: 0, pair: ['0', '00'] },
])
  assert.equal(decodeMatch(withChanges(invalid), 'current'), null, JSON.stringify(invalid))
for (const value of ['{', null, 'x'.repeat(1_000_001), '[]', '{}'])
  assert.equal(decodeMatch(value, 'current'), null)
const legacy = JSON.stringify({ version: 1, rules: 'f2c716e5869f7293', rounds: [round, round] })
const restored = decodeMatch(legacy, 'current')!
assert.deepEqual(
  restored.map((r) => r.startScore),
  [0, 20],
)
assert.equal(JSON.parse(encodeMatch('current', restored)).rules, 'f2c716e5869f7293')
console.log('Replay schema, boundaries and legacy scores passed')
