import * as S from 'effect/Schema'
import * as Result from 'effect/Result'
import { commands, maxTicks, trackPattern } from './commands.ts'
import { Slot } from './snapshot.ts'

export { stateWords } from './snapshot.ts'
export { maxTicks }

// Inputs are the commands received by Blood on each simulation tick.
// Only transitions are recorded. Pauses, rendering and audio are outside the clock.
export interface Round {
  seed: number
  arena: number
  startScore: number
  inputs: [number, number][]
  ticks: number
  result: number
  score: number
  pair?: string[]
  originalRules?: string
}

export function newRound(seed: number, arena = 0, startScore = 0): Round {
  return { seed, arena, startScore, inputs: [], ticks: 0, result: 0, score: 0 }
}
export function recordInput(round: Round, tick: number, direction: number, plant: boolean | number) {
  const cmd = direction + (plant ? 8 : 0)
  if (cmd !== (round.inputs.at(-1)?.[1] ?? 0)) round.inputs.push([tick, cmd])
}
export function playback(round: Round) {
  let index = 0,
    cmd = 0
  return (tick: number): [number, number] => {
    if (round.inputs[index]?.[0] === tick) cmd = round.inputs[index++][1]
    return [cmd & 7, cmd >> 3]
  }
}
export function finishRound(round: Round, s: Int32Array) {
  round.ticks = s[Slot.TICK]
  round.score = s[Slot.SCORE]
  round.result = s[Slot.RESULT]
}
// Use the original build ID when copying a replay from a previous game.
export const previousRules = new Map([
  ['e97dc4ac5c2d421e', 0],
  ['f2c716e5869f7293', 1],
  ['1b8500966e18086a', 1],
  ['f949f330d375c34a', 2],
  ['7dcdeff81e69892b', 3],
  ['0b5f1def95037809', 0],
])
export function encodeMatch(rules: string, rounds: Round[]) {
  return JSON.stringify({ version: 1, rules: rounds[0].originalRules ?? rules, rounds })
}
const bounded = (minimum: number, maximum: number) => S.Int.check(S.isBetween({ minimum, maximum }))
const score = bounded(0, 999999)
const track = S.String.check(S.isBetweenLength(1, maxTicks), S.isPattern(trackPattern))
const command = S.Literals(commands)
const input = S.Tuple([bounded(0, maxTicks - 1), command])
const tape = S.Struct({
  seed: bounded(0, 65535),
  arena: bounded(0, 3),
  startScore: S.optionalKey(score),
  inputs: S.Array(input).check(S.isMaxLength(maxTicks)),
  ticks: bounded(1, maxTicks),
  result: bounded(1, 3),
  score,
  pair: S.optionalKey(S.Tuple([track, track])),
})
const readMatch = S.decodeUnknownResult(
  S.fromJsonString(
    S.Struct({
      version: S.Literal(1),
      rules: S.String,
      rounds: S.Array(tape).check(S.isBetweenLength(1, 64)),
    }),
  ),
)

export function decodeMatch(text: unknown, rules: string): Round[] | null {
  if (typeof text !== 'string' || text.length > 1_000_000) return null
  const decoded = readMatch(text)
  if (Result.isFailure(decoded)) return null
  const match = decoded.success
  if (match.rules !== rules && !previousRules.has(match.rules)) return null

  // The last first-to-three build stored the opening score in the previous round.
  const legacy = match.rules === 'f2c716e5869f7293'
  const rounds: Round[] = []
  for (const r of match.rounds) {
    const startScore = legacy ? (rounds.at(-1)?.score ?? 0) : r.startScore
    if (startScore === undefined || startScore > r.score || r.arena !== match.rounds[0].arena) return null
    if (
      r.pair &&
      (match.rounds.length !== 1 ||
        r.inputs.length ||
        r.score ||
        startScore ||
        r.pair.some((keys) => keys.length !== r.ticks))
    )
      return null
    let last = -1
    for (const [tick] of r.inputs) {
      if (tick <= last || tick >= r.ticks) return null
      last = tick
    }
    const round: Round = {
      ...r,
      startScore,
      inputs: r.inputs.map(([tick, cmd]) => [tick, cmd]),
      pair: r.pair?.slice(),
    }
    Object.defineProperty(round, 'originalRules', { value: match.rules, enumerable: false })
    rounds.push(round)
  }
  return rounds
}
