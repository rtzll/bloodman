const arenas = [
  ['Pulse', 'Classic lanes. The edges close in.'],
  ['Vein', 'Currents carry planted drops.'],
  ['Clot', 'Broken crates grow back in 6 s.'],
  ['Systole', 'Edges close for 2 s, then reopen.'],
]
// A direct arena link is a practice run. It never replaces the player's checkpoint.
const arenaParam = new URL(location.href).searchParams.get('arena')
const practice = arenas.findIndex(([name]) => name.toLowerCase() === arenaParam)
function loadCheckpoint() {
  if (practice >= 0) return { arena: practice, score: 0 }
  try {
    const saved = JSON.parse(localStorage.bloodmanArena ?? 'null')
    // Earlier versions stored just the arena number.
    const { arena, score } = typeof saved === 'number' ? { arena: saved, score: 0 } : saved ?? {}
    if (Number.isInteger(arena) && arenas[arena] && Number.isInteger(score) && score >= 0 && score <= 999999)
      return { arena, score }
  } catch {}
  return { arena: 0, score: 0 }
}
let checkpoint = loadCheckpoint()
function finishArena() {
  if (s[2] !== 1) return
  // Blood retains the final score on the board and returns the next start separately.
  checkpoint = { arena: s[31], score: s[32] }
  if (practice < 0) {
    try {
      localStorage.bloodmanArena = JSON.stringify(checkpoint)
    } catch {}
  }
}
function drawArena(t: number) {
  if (s[5] === 1) drawCurrent(t)
  if (s[5] === 2 && !s[PULSE]) drawClot(t)
  if (s[5] === 3 && !s[PULSE]) drawSystole(t)
}
// Flow is made from the same type atlas as the board. Leave a dark gap
// around pillars and unopened crates. Chevrons also work with motion off.
function drawCurrent(t: number) {
  for (const p of cells) {
    if (!s[ZONE + p] || s[TILE + p] || s[EDGE + p] <= s[PULSE]) continue
    const sign = s[ZONE + p] === 2 ? 1 : -1
    const x = X(p),
      y = Y(p)
    halo(board, x, y, 120, 0.5, ruby, 58)
    for (let i = 0; i < 16; i++) {
      const u = i * 8 - 60
      for (const side of [-1, 1]) {
        const v = side * (24 + 4 * sin((x + u) * 0.044 - sign * t * 4))
        const ripple = 0.5 + 0.5 * cos((x + u) * 0.0245 - sign * t * 4 + side * 0.8)
        char(board, x + u, y + v, i % 4 === 0 ? 6 : 4, 0.28 + 0.38 * ripple, false, 1.3)
        char(board, x + u, y + v * 1.45, sign === side ? 2 : 1, 0.12 + 0.23 * ripple, false)
        if (ripple > 0.88) char(board, x + u, y + v * 1.8, 4, 0.36, true, 1.35)
      }
    }
    for (let j = 0; j < 2; j++) {
      const shift = ((t * 64 + j * 64) % 128) - 64
      for (let k = -2; k <= 2; k++)
        char(
          board,
          x + sign * (shift - abs(k) * 7),
          y + k * 7,
          15,
          0.53 + 0.24 * cos(shift * 0.046),
          false,
          1.12,
        )
    }
  }
}
// Print tendrils around intact crates once, then knit loose fibres
// towards the center of a missing tile before its outline hardens.
function fibres(c: CanvasRenderingContext2D, p: number, progress: number) {
  for (let j = 0; j < 12; j++) {
    const seed = p * 47 + j
    const a = (TAU * (j + noise(seed))) / 12
    const length = 4 + floor(4 * noise(seed + 1))
    for (let i = 0; i < length * progress; i++) {
      const r = c === map ? 58 + i * 6 : 60 - i * 7
      const bend = sin(i * 1.65 + seed) * 6
      const x = X(p) + round((r * cos(a) - bend * sin(a)) / 8) * 8
      const y = Y(p) + round((r * sin(a) + bend * cos(a)) / 10) * 10
      const light = (1 - i / length) * 0.32 + 0.14
      char(c, x, y, [6, 9, 15, 4][(i + j) % 4], light)
      if (i === 2) char(c, x + 8, y + 10, 4, light)
    }
  }
}
function drawClot(t: number) {
  for (const p of cells) {
    const left = s[ZONE + p]
    if (left < 1 || s[FIRE + p] || s[FUSE + p] || s[DROP + p]) continue
    fibres(board, p, clip(1 - left / 360))
    if (left > 120) continue
    const f = 1 - left / 120,
      x = X(p),
      y = Y(p)
    halo(board, x, y, 100, 0.12 + f * 0.42)
    for (let i = -6; i <= 6; i++) {
      const a = i * 8
      const light = 0.23 + 0.38 * f + 0.11 * sin(t * 9 + i * 0.65)
      for (const side of [-1, 1]) {
        char(board, x + a, y + side * 48, 15, light)
        char(board, x + side * 48, y + a, 15, light)
        if (abs(i) > 6 - 6 * f) char(board, x + a, y + a * side, 10, light)
      }
    }
  }
}

function drawSystole(t: number) {
  // A soft wave crosses the floor on each double beat. Only the
  // existing brackets at the perimeter signal a lethal boundary.
  const phase = mode === 'ready' ? t : s[0] / 60
  for (const p of cells) {
    if (s[TILE + p] || edgeTime(p) <= 0) continue
    const x = X(p),
      y = Y(p)
    const radius = Math.hypot((x - W / 2) / 128, (y - H / 2) / 120)
    const beat = (phase + 1 - radius * 0.07) % 1
    const wave = reduce.matches ? 0.4 : max(clip(1 - beat * 7), 0.66 * clip(1 - abs(beat - 1 / 6) * 10))
    halo(board, x, y, 138, 0.05 + wave * (s[SQUEEZE] > 0 ? 0.37 : 0.23))
    for (const dx of [-1, 1]) {
      const u = x + dx * (48 - wave * 9)
      char(board, u, y, 3, 0.21 + 0.29 * wave, false, 1.3)
      char(board, u + 8 * dx, y, 4, 0.25 + 0.25 * wave)
    }
  }
}
