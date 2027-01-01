// Blood stops on the deciding tick. The last blast, falling ink and
// portraits keep their own short clock, including on replay and a draw.
function sinceHit() {
  return s[Slot.RESULT] ? max(0, clock - ended) : 0
}
function inkTick() {
  return s[Slot.TICK] + max(0, sinceHit() - 0.1) * 60
}
interface Fragment {
  x: number
  y: number
  dx: number
  dy: number
  glyph: number
  paper: boolean
  shade: number
  start: number
  life: number
  height: number
}
const fragments: Fragment[][] = [[], []]
function shatter(id: number) {
  // Capture the losing pose directly from the 60 x 50 Blood print.
  const glyphs = new Uint32Array(w.memory.buffer, figPtr, 3000)
  for (let k = 0; k < glyphs.length; k += 2) {
    if (!glyphs[k]) continue
    const code = glyphs[k] - 1
    const seed = s[Slot.TICK] + 7 * k + id
    const x = (k % 60) * 8 - 236
    const y = floor(k / 60) * 10 - 245
    const angle = Math.atan2(y, x) + noise(seed) - 0.5
    const speed = 120 + 470 * noise(seed + 1)
    fragments[id].push({
      x,
      y,
      glyph: code % 20,
      paper: code >= 640,
      shade: (floor(code / 20) % 32) / 31,
      dx: cos(angle) * speed,
      dy: sin(angle) * speed * 0.68,
      start: 0.14 + 0.09 * noise(seed + 2),
      life: 0.3 + 0.39 * noise(seed + 3),
      height: 140 + 320 * noise(seed + 4),
    })
  }
}
function scatter(c: CanvasRenderingContext2D, id: number, time: number, onBoard: boolean) {
  for (const b of fragments[id]) {
    const u = clip((time - b.start) / b.life)
    if (!u || (!onBoard && u === 1)) continue
    const x = b.x + b.dx * u * (2 - u)
    const y = b.y + b.dy * u - b.height * 4 * u * (1 - u) + 145 * u * u
    const light = (b.shade + 0.38) * (1 - u) + 0.2
    if (onBoard) {
      // The white rival leaves a little ash in the ruby stain.
      char(c, x * 0.4, y * 0.4, b.glyph, light, b.paper, 1.65 - u * 0.84)
    } else {
      // Keep fragments inside the portrait, even at the crest of their arc.
      const px = b.x + (x - b.x) * 0.21
      const py = b.y * (1 - u) + y * 0.22 + 260 * u * u
      c.globalAlpha = clip((260 - max(abs(px), abs(py))) / 65) * (1 - u)
      char(c, px, py, b.glyph, light, b.paper, 1.15)
    }
  }
}
function knockout(id: number, x: number, y: number) {
  const age = sinceHit()
  const flare = sin(PI * clip((age - 0.06) / 0.24))
  board.save()
  board.translate(x, y)
  halo(board, 0, 0, 235, 0.6)
  halo(board, 0, 0, 200, flare, pearl)
  if (flare > 0) glint(board, 0, 0, flare * 5, true)
  const u = clip((age - 0.12) / 0.38)
  if (u > 0 && u < 1) {
    for (let i = 0; i < 60; i++) {
      const r = 62 + 188 * u * (2 - u)
      char(board, r * cos((i * TAU) / 60), r * sin((i * TAU) / 60), i % 4 ? 4 : 6, 1 - u, !!id, 2 - u)
    }
  }
  scatter(board, id, age, true)
  board.restore()
}
