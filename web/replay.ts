// Inputs are the commands received by Blood on each simulation tick.
// Only transitions are recorded. Pauses, rendering and audio are outside the clock.
export const stateWords = 2420
export const maxTicks = 5100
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
  round.ticks = s[0]
  round.score = s[1]
  round.result = s[2]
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
export function decodeMatch(text: unknown, rules: string): Round[] | null {
  const inRange = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi
  if (typeof text !== 'string' || text.length > 1000000) return null
  try {
    const m = JSON.parse(text)
    // The last first-to-three build used identical duel physics. Recover the
    // opening score of each recorded round from the previous result.
    const legacy = m.rules === 'f2c716e5869f7293'
    if (
      m.version !== 1 ||
      (!previousRules.has(m.rules) && m.rules !== rules) ||
      !Array.isArray(m.rounds) ||
      !inRange(m.rounds.length, 1, 64)
    )
      return null
    let previousScore = 0
    for (const r of m.rounds) {
      Object.defineProperty(r, 'originalRules', { value: m.rules, enumerable: false })
      if (legacy) r.startScore = previousScore
      if (
        !inRange(r.seed, 0, 65535) ||
        !inRange(r.arena, 0, 3) ||
        r.arena !== m.rounds[0].arena ||
        !inRange(r.ticks, 1, maxTicks) ||
        !inRange(r.result, 1, 3) ||
        !inRange(r.startScore, 0, 999999) ||
        !inRange(r.score, r.startScore, 999999)
      )
        return null
      previousScore = r.score
      if (!Array.isArray(r.inputs) || r.inputs.length > r.ticks) return null
      if (
        'pair' in r &&
        (m.rounds.length !== 1 ||
          r.inputs.length ||
          r.score ||
          r.startScore ||
          !Array.isArray(r.pair) ||
          r.pair.length !== 2 ||
          !r.pair.every(
            (track: unknown) => typeof track === 'string' && track.length === r.ticks && /^[0-48-9abc]+$/.test(track),
          ))
      )
        return null
      let last = -1
      for (const pair of r.inputs) {
        if (!Array.isArray(pair) || pair.length !== 2) return null
        const [tick, cmd] = pair
        if (!inRange(tick, last + 1, r.ticks - 1) || !inRange(cmd, 0, 12) || (cmd & 7) > 4) return null
        last = tick
      }
    }
    return m.rounds
  } catch {
    return null
  }
}
