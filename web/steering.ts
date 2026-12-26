// All distances are CSS pixels. One unit is the distance to start walking.
// Keep the grip tracking the finger directly. Filter only the decision to turn.
const followBack = (origin: number, point: number) =>
  point < 0 ? Math.min(0, Math.max(origin, point)) : Math.max(0, Math.min(origin, point))

export class StickIntent {
  readonly unit: number
  direction: number
  private originX: number
  private originY: number
  private vx: number
  private vy: number
  private x = 0
  private y = 0
  private time = 0

  constructor(size: number) {
    this.unit = Math.max(9, size * 0.065)
    this.direction = 0
    this.originX = this.originY = 0
    this.vx = this.vy = 0
  }

  sample(x: number, y: number, time: number) {
    const d = this.direction
    const unit = this.unit
    // Returning to the original center always stops, even after a long pull.
    if (Math.hypot(x, y) < unit * 0.6) {
      this.originX = this.originY = 0
      return (this.direction = 0)
    }
    // When easing back toward the pad, don't read the travel back to
    // center as a reversal. Cross the center to actually reverse.
    this.originX = followBack(this.originX, x)
    this.originY = followBack(this.originY, y)
    const dx = x - this.originX
    const dy = y - this.originY
    const length = Math.hypot(dx, dy)
    if (length < unit * (d ? 0.6 : 1)) return (this.direction = 0)

    // Follow the thumb beyond the useful range. After a long run, a corner
    // should take the same short stroke as it would near the center.
    const excess = Math.max(0, 1 - (3.2 * unit) / length)
    this.originX += dx * excess
    this.originY += dy * excess

    const ax = Math.abs(dx)
    const ay = Math.abs(dy)
    let horizontal = ax > ay
    if (d) {
      // Estimate recent velocity over ~32 ms. Ignore stale samples after
      // a hold. Weight elapsed time, not the number of pointer events.
      const dt = Math.max(1, time - this.time)
      // A stationary thumb sends no events. Its first new stroke counts
      // as one sample, rather than averaging across the entire pause.
      const period = Math.min(dt, 34)
      const k = Math.exp(-period / 32)
      const gain = (1 - k) / period
      const wasHorizontal = d % 2 === 0
      const previous = wasHorizontal ? this.vy : this.vx
      if (dt >= 90) this.vx = this.vy = 0
      this.vx = this.vx * k + (x - this.x) * gain
      this.vy = this.vy * k + (y - this.y) * gain
      const along = wasHorizontal ? ax : ay
      const across = wasHorizontal ? dy : dx
      const speed = (wasHorizontal ? this.vy : this.vx) * Math.sign(across)
      const forward = wasHorizontal ? this.vx : this.vy
      // Slow diagonal drift keeps the current lane. Two consistent samples
      // toward a new axis can request the turn before crossing the diagonal.
      const turning = dt < 90 && previous * across > 0 && speed > Math.abs(forward) * 1.5
      // Blend from a firm 56° lane lock to a 37° turn as the thumb
      // travels from 1.5 to 3.5 units per 100 ms across the old heading.
      const confidence = turning ? Math.min(1, Math.max(0, (speed * 100) / unit - 1.5) / 2) : 0
      const turn = Math.abs(across) > Math.max(unit * 0.9, along * (1.5 - 0.75 * confidence))
      if (!turn && along < unit * 0.4) return (this.direction = 0)
      horizontal = turn ? !wasHorizontal : wasHorizontal
    }
    this.x = x
    this.y = y
    this.time = time
    const next = horizontal ? (dx < 0 ? 4 : 2) : dy < 0 ? 1 : 3
    if (next !== d) this.vx = this.vy = 0
    this.direction = next
    return next
  }
}
