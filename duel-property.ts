import assert from 'node:assert/strict'
import { ChoiceSource, gen, parseSeedString, property, type Gen } from '@anomaly/tear/pbt'

// Shrink individual opening choices and their order. A seeded continuation
// keeps long matches varied without putting thousands of frames in a token.
export function tape<T>(choice: Gen<T>) {
  return gen
    .record({
      opening: gen.array(choice, { maxLength: 64 }),
      tail: gen.uint64().edges(false),
    })
    .map(({ opening, tail }) => {
      return {
        opening,
        tail,
        reader() {
          const source = ChoiceSource.forExploration(tail, false)
          let cursor = 0
          return () => (cursor < opening.length ? opening[cursor++] : choice.draw(source))
        },
      }
    })
}

// Keep the full consecutive board sweep. Each board has its own property
// so shrinking and replay never depend on the order of previous trials.
export function checkBoards<T>(
  file: string,
  count: number,
  inputs: Gen<T>,
  run: (board: number, inputs: T) => void,
) {
  const first = Number(process.argv[3] ?? 0)
  assert(Number.isInteger(first) && first >= 0)
  assert(Number.isInteger(count) && count > 0 && first + count <= 65536)
  const seed = parseSeedString(process.env.PBT_SEED ?? '20261226')
  console.log(file, count, 'boards with Tear seed', String(seed))
  for (let board = first; board < first + count; board++) {
    property(inputs, (choices) => run(board, choices)).check({
      name: `${file} board ${board}`,
      testFile: file,
      testCommand: `node ${file} 1 ${board}`,
      seed: seed ^ BigInt(board),
      maxRuns: 1,
      env: { PBT_REPLAY: process.env.PBT_REPLAY },
      failureDir: 'target/tear',
    })
  }
}
