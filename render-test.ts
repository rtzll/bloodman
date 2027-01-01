import assert from 'node:assert/strict'
import type { Page } from 'playwright'

// Drive the real game loop with display timestamps. Count paints instead of
// imposing a wall-clock budget on software renderers in CI.
export async function gameplayFrames(page: Page, verify = true) {
  const runs = await page.evaluate(() => {
    const frame = window.requestAnimationFrame
    const paint = draw
    window.requestAnimationFrame = () => 0
    try {
      return [60, 120].map((hz) => {
        loadRound(newRound(1), false)
        change('running')
        loop(last) // consume the transition paint
        const painted: number[] = []
        window.draw = (time) => {
          painted.push(s[0])
          paint(time)
        }
        const tap = (dir: number) => {
          press('test', dir)
          releaseDirection('test')
        }
        // Move right, plant, then escape around the corner before the blast.
        const start = last
        tap(2)
        for (let i = 0; i < hz * 3; i++) {
          if (i === hz / 6) {
            plant()
            tap(4)
          }
          if (i === hz / 3) tap(3)
          // Start 10 µs past the tick boundary to avoid floating-point ties.
          loop(start + ((i + 1) * 1000) / hz + 0.01)
        }
        const state = Array.from(s)
        const draws = painted.length
        // A peer can correct the board between ticks. A slow display can
        // also require several ticks, which should share a single paint.
        dirty = true
        loop(last)
        loop(last + 100)
        window.draw = paint
        return { hz, draws, ticks: state[0], state, painted }
      })
    } finally {
      window.draw = paint
      window.requestAnimationFrame = frame
    }
  })
  if (verify) {
    assert.deepEqual(runs[0].state, runs[1].state, 'display rate changed the simulation')
    const ticks = Array.from({ length: 180 }, (_, i) => i + 1)
    for (const run of runs) {
      assert.equal(run.ticks, 180)
      assert.equal(run.state[1], 10, 'the blast should destroy a crate')
      assert.deepEqual(run.painted.slice(0, run.draws), ticks, run.hz + ' Hz gameplay paints')
      assert.deepEqual(run.painted.slice(run.draws), [180, 186], 'one correction and one catch-up paint')
    }
  }
  return runs.map(({ hz, draws, ticks }) => ({ hz, draws, ticks }))
}
