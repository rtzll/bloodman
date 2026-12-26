import assert from 'node:assert/strict'
import { StickIntent } from './web/steering.ts'

// Rotate and mirror the same thumb path through every corner. Express
// travel in multiples of the resting radius so small pads get tested too.
const axes = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
]
let traces = 0
for (const size of [112, 156, 196]) {
  for (const hz of [30, 60, 90, 120, 240]) {
    for (const [heading, [x, y]] of axes.entries()) {
      for (const sign of [-1, 1]) {
        const stick = new StickIntent(size)
        const run = heading + 1
        const turn = ((heading + sign + 4) % 4) + 1
        const [u, v] = axes[turn - 1]
        const sample = (a: number, b: number, t: number) =>
          stick.sample((x * a + u * b) * stick.unit, (y * a + v * b) * stick.unit, t)

        assert.equal(sample(0.65, 0.25, 0), 0)
        assert.equal(sample(1.05, 0.05, 12), run)
        assert.equal(sample(0.82, 0.24, 24), run)
        assert.equal(sample(0.3, 0.2, 36), 0)
        assert.equal(sample(2, 0, 60), run)
        // Same start and end. Slow drift stays in the lane, a quick
        // sideways cut requests the turn before crossing the diagonal.
        for (let i = 1; i <= hz; i++) assert.equal(sample(2, (i / hz) * 1.9, 60 + (i * 1000) / hz), run)
        assert.equal(sample(2, 2.65, 1400), run)
        assert.equal(sample(2, 3.5, 1800), turn)
        assert.equal(sample(0, 0, 1810), 0)
        assert.equal(sample(2, 0, 1900), run)
        const steps = Math.max(2, Math.round(hz * 0.05))
        for (let i = 1; i <= steps; i++) sample(2, (1.9 * i) / steps, 1900 + (50 * i) / steps)
        assert.equal(stick.direction, turn)
        assert.equal(sample(2.03, 1.86, 1960), turn)
        assert.equal(sample(0, 0, 2000), 0)
        assert.equal(sample(1.5, 0, 2010), run)
        assert.equal(sample(-1.5, 0.15, 2020), ((heading + 2) % 4) + 1)
        assert.equal(sample(0, 0, 2030), 0)
        assert.equal(sample(8, 0, 2100), run)
        for (let i = 1; i <= steps; i++) sample(8, (3 * i) / steps, 2100 + (50 * i) / steps)
        assert.equal(stick.direction, turn)
        assert.equal(sample(0, 0, 2200), 0)
        assert.equal(sample(8, 0, 2300), run)
        for (let i = 7; i >= 0; i--) assert([run, 0].includes(sample(i, 0, 2500 - i * 20)))
        assert.equal(sample(-1.5, 0, 2520), ((heading + 2) % 4) + 1)
        traces++
      }
    }
  }
}
console.log(traces, 'steering traces passed at 30–240 Hz')
