type Heard = { step: number | false; plant: number | false }
let bursts: { p: number; dx: number; dy: number; seed: number; t: number; last: number }[] = [],
  points: { p: number; text: string; t: number }[] = [],
  shake = 0
function award(p: number, text: string) {
  points.push({ p, text, t: s[Slot.TICK] })
}
// The liquid is harmless as soon as the white core disappears. Stamps are
// permanent for the duel. Lightly lift old pigment before each new impact.
function puddle(p: number, seed: number) {
  const x = X(p),
    y = Y(p)
  halo(smears, x, y, 93, 0.19)
  for (let i = 0; i < 80; i++) {
    const h = noise(seed + i * 6),
      a = noise(seed + i * 6 + 1) * TAU
    const r = h * h * 67
    const px = round((x + cos(a) * r) / 8) * 8,
      py = round((y + sin(a) * r * 0.83) / 10) * 10
    char(smears, px, py, [9, 15, 7, 10, 5][i % 5], 0.12 + 0.14 * noise(seed + i) + 0.07 * (1 - h))
  }
}
function splash(p: number, dx: number, dy: number) {
  const seed = s[Slot.TICK] * 193 + p
  puddle(p, seed)
  if (!reduce.matches) bursts.push({ p, dx, dy, seed, t: s[Slot.TICK], last: -1 })
}
function events(old: Int32Array, heard?: Heard) {
  let rebuild = false,
    count = 0,
    boxes = 0
  react(YOU, 0)
  react(CPU, 1)
  for (const a of [YOU, CPU]) {
    if (old[a] !== s[a] && heard?.step !== a) footstep(a, old[a + Actor.FACING])
  }
  const closed = s[SQUEEZE] === -120
  const opened = old[SQUEEZE] < 0 && !s[SQUEEZE]
  if (opened) {
    play(LIFT, 0, 0.8 * vary(0.05), 0.67)
    play(GLASS, 0, 1.5 * vary(0.02), 0.44, 0.05)
  }
  heartbeat()
  if (closed || (s[PULSE] && s[PULSE] % INTERVAL === 0)) {
    play(SPRAY, -0.6, vary(0.07), 0.54)
    play(BRUSH, 0.6, 0.75 * vary(0.06), 0.67, 0.024)
  }
  for (const a of [YOU, CPU]) {
    if (s[a + Actor.LAST_KICK]) kickSound(s[a + Actor.LAST_KICK], s[a + Actor.FACING])
    const volley = s[a === YOU ? Slot.VOLLEY : Slot.VOLLEY + 1]
    if (volley) {
      award(volley, 'VOLLEY')
      const pan = (X(volley) / W - 0.5) * 1.6
      play(RING, pan, 1.52 * vary(0.07), 0.73)
      play(GLASS, pan, 1.89 * vary(0.02), 0.52, 0.036)
    }
  }
  for (let p of cells) {
    let pan = (X(p) / W - 0.5) * 1.6
    if (s[Slot.ARENA] === 2 && s[TILE + p] === 2 && !old[TILE + p]) {
      rebuild = true
      play(STOP, pan, 0.63 * vary(0.05), 0.7)
      play(WET, pan, 0.75 * vary(0.09), 0.55, 0.032)
    }
    if (s[FUSE + p]) fuse(p, pan, heard?.plant === s[OWNER + p])
    if (s[DIR + p] > 4 && s[TRAVEL + p] === 18) play(WET, pan, 1.12 * vary(0.14), 0.36)
    if (s[LINK + p] > 1 && old[LINK + p] <= 1) play(LIFT, pan, 1.3 * vary(0.06), 0.5)
    if (s[FIRE + p] === 24) {
      stains[p] = min(255, stains[p] + 104)
      if (s[FUSE + p] === 0 && s[REACH + p] > 0) {
        impact(p, pan, count)
        if (!count++) {
          shake = reduce.matches ? 0 : 8
          smears.save()
          smears.globalCompositeOperation = 'destination-out'
          smears.fillStyle = 'rgba(0,0,0,.042)'
          smears.fillRect(0, 0, W, H)
          smears.restore()
        }
      }
      const dx = +(s[FIRE + p - 1] === 24) - +(s[FIRE + p + 1] === 24)
      const dy = +(s[FIRE + p - 15] === 24) - +(s[FIRE + p + 15] === 24)
      splash(p, dx, dy)
      if (old[TILE + p] === 2) {
        fracture(p, pan, boxes++)
        rebuild = true
        if (!s[Slot.PAIR] && [YOU, BACK].includes(s[SOURCE + p]) && (s[Slot.ARENA] !== 2 || !old[ZONE + p]))
          award(p, '+10')
      }
    }
    if (old[TRAVEL + p] === 1 && !s[DIR + p] && s[FUSE + p]) play(STOP, pan, 0.69 * vary(0.07), 0.64)
    if (old[DROP + p] && !s[DROP + p]) {
      const me = p === standing(YOU)
      const a = me ? YOU : CPU
      const gainedKick = s[a + Actor.CAN_KICK] !== old[a + Actor.CAN_KICK]
      const kind = gainedKick ? 3 : s[a + Actor.CAPACITY] !== old[a + Actor.CAPACITY] ? 2 : 1
      play(PICK, pan, (me ? 1 : 0.75) * vary(0.024), 0.79)
      if (kind > 1) play(kind === 2 ? GLASS : LIFT, pan, (kind === 2 ? 1.5 : 0.94) * vary(0.04), 0.62, 0.076)
      if (a === controlled()) award(p, ['', '2× RANGE', '+1 DROP', 'KICK'][kind])
    }
  }
  const earned = s[Slot.BONUSES] & ~old[Slot.BONUSES]
  if (earned & 1) {
    award(s[CPU], 'RETURN +350')
    play(LIFT, 0.2, 1.15 * vary(0.05), 0.73)
    play(PICK, -0.1, 1.5 * vary(0.03), 0.55, 0.082)
  }
  if (earned & 2) {
    award(s[Slot.CHAIN_CELL], 'CHAIN ×3 +75')
    play(GLASS, 0, 2 * vary(0.02), 0.52, 0.092)
  }
  if (earned & 4) {
    poses[0].relief = s[Slot.TICK]
    award(s[YOU], 'CLOSE CALL +25')
    play(BRUSH, -0.2, 1.37 * vary(0.08), 0.7)
    play(BEAT, -0.05, 1.19 * vary(0.03), 0.65, 0.042)
  }
  if (rebuild || closed || opened || (s[PULSE] && s[PULSE] % INTERVAL === 0)) scenery()
  for (let a of [YOU, CPU]) {
    if (s[a + Actor.ALIVE] < old[a + Actor.ALIVE]) {
      play(HURT, a === YOU ? -0.35 : 0.35, (a === YOU ? 0.8 : 1.16) * vary(0.054))
      if (a === CPU && !(earned & 1) && s[Slot.SCORE] - old[Slot.SCORE] >= 250) award(s[a], '+250')
    }
  }
}
// Only the next ring pulses. A solid field of dark crosshatches marks
// lost ground, with brighter marks on the safe side of the boundary.
function perimeter(_t: number) {
  for (const p of cells) {
    const left = edgeTime(p)
    if (left <= 0 || left > INTERVAL) continue
    const x = X(p),
      y = Y(p)
    const beat = reduce.matches ? 0.7 : 0.55 + 0.3 * cos((left / 60) * TAU) + 0.15 * (1 - left / INTERVAL)
    halo(board, x, y, 112, beat)
    for (let i = -3; i <= 3; i++) {
      for (const sign of [-1, 1]) {
        char(board, x + sign * 56, y + i * 16, 15, beat, false, 1.66)
        char(board, x + i * 16, y + sign * 52, 15, beat, false, 1.66)
      }
    }
  }
}
function warning(p: number) {
  const hue = s[OWNER + p] !== YOU,
    v = 1 - (s[FUSE + p] - 1) / 132
  for (const d of [1, -1, 15, -15]) {
    for (let j = 1; j <= s[REACH + p]; j++) {
      const q = p + j * d
      if (s[TILE + q] === 1) break
      const x = X(q),
        y = Y(q)
      halo(board, x, y, 79, 0.14 + v * 0.28)
      for (let k = -2; k <= 2; k++) {
        const a = k * (abs(d) === 1 ? 22 : 21)
        char(
          board,
          x + (abs(d) === 1 ? a : 0),
          y + (abs(d) === 1 ? 0 : a),
          k === 0 ? 6 : 4,
          0.36 + 0.5 * v,
          hue,
          1.6,
        )
      }
      if (s[TILE + q] === 2) break
    }
  }
}
// Every draw reads the latest snapshot, including a correction on the same
// tick. Bright pluses mark future fire. Only solid white cores can hurt.
function imminentLanes() {
  w.duel_warning(ptr, s.length, warningPtr, incoming.length)
  for (const p of cells) {
    const ticks = incoming[p]
    if (!ticks || s[FIRE + p] || s[TILE + p] || edgeTime(p) <= 0) continue
    const x = X(p)
    const y = Y(p)
    const strength = reduce.matches ? 0.8 : 1 - (ticks - 1) / 18
    halo(board, x, y, 100, 0.44 + strength * 0.36)
    // Keep a dark gap between marks. The line tightens toward each hit.
    for (const d of [-1, 1, -15, 15]) {
      if (!incoming[p + d] || s[TILE + p + d]) continue
      const dx = abs(d) === 1 ? d : 0
      const dy = abs(d) === 15 ? d / 15 : 0
      for (let i = 0; i < 2; i++) {
        const gap = 28 + i * 22 - strength * 9
        char(board, x + dx * gap, y + dy * gap, 4, 0.85 + strength * 0.15, false, 3)
      }
    }
    if (!s[FUSE + p]) char(board, x, y, 6, 0.76 + strength * 0.24, true, 3 + strength)
    // The local sprite covers the center. Leave a pair of flanking marks
    // visible outside its shadow, even on a narrow phone.
    if (p === standing(controlled())) {
      for (const sign of [-1, 1]) char(board, x + sign * 55, y, 0, 0.92, true, 3)
    }
  }
}
function flash(p: number) {
  const x = X(p),
    y = Y(p),
    f = (s[FIRE + p] - (inkTick() - s[Slot.TICK])) / 24
  if (f <= 0) return
  const lit = (q: number) => s[FIRE + q] > 0
  halo(board, x, y, 173, 0.5 + 0.48 * f)
  halo(board, x, y, 82, f * 0.85, pearl)
  for (let j = -6; j <= 6; j++)
    for (let i = -8; i <= 8; i++) {
      const u = abs(i) / 8,
        v = abs(j) / 6,
        g = noise(p * 997 + i * 71 + j + floor(f * 8))
      const a = lit(p + (i < 0 ? -1 : 1)) ? v : 10,
        b = lit(p + (j < 0 ? -15 : 15)) ? u : 10
      const d = min(a, b, sqrt(u * u + v * v)) + 0.35 * g
      if (d > 0.59 + 0.53 * f) continue
      const core = d < 0.21 + 0.32 * f
      char(
        board,
        x + i * 8,
        y + j * 10,
        [12, 15, 7, 10, 18, 19][floor(g * 6)],
        0.55 + 0.45 * f - 0.24 * d,
        core,
        core ? 1.4 : 1.1,
      )
    }
}
function effects(_t: number) {
  for (let p of cells) if (s[FIRE + p] > 0) flash(p)
  for (let b of bursts) {
    const elapsed = (inkTick() - b.t) / 60
    w.duel_spray(sprayPtr, spray.length, b.seed, b.last, elapsed, b.dx, b.dy)
    b.last = elapsed
    for (let k = 0; k < spray.length; k += 4) {
      const x = X(b.p) + spray[k],
        y = Y(b.p) + spray[k + 1],
        sz = spray[k + 2]
      if (sz === 0) continue
      if (sz < 0) {
        if (x > 80 && x < W - 80 && y > 80 && y < H - 80) {
          const q = 16 + floor((x - 80) / 128) + 15 * floor((y - 80) / 120)
          if (!s[TILE + q]) char(smears, x, y, k % 8 ? 7 : 15, 0.27, false, -sz)
        }
      } else {
        if (sz > 1.3) halo(board, x, y, sz * 14, 0.54)
        char(board, x, y, [16, 12, 15, 6, 7, 18, 4][k % 7], spray[k + 3], k % 13 === 0, sz)
      }
    }
  }
  bursts = bursts.filter((b) => b.last < 0.8)
}
function labels() {
  for (const p of cells)
    if (s[FUSE + p] > 0) {
      const f = (s[FUSE + p] - 1) / 132
      const [x, y] = rolling(p)
      if (s[LINK + p] > 1) {
        ring(board, x, y, 58, 54, -PI / 2, 1, true)
        glint(board, x, y, 1.5)
      }
      ring(board, x, y, 57, 55, -PI / 2, f, true)
      const a = f * TAU - PI / 2
      glint(board, x + 57 * cos(a), y + 55 * sin(a), 1)
    }
  points = points.filter((q) => inkTick() - q.t < 59)
  for (const q of points) {
    const f = (inkTick() - q.t) / 60
    board.save()
    board.globalAlpha = clip((1 - f) * 3)
    board.font = 'bold 34px OpenMono, monospace'
    board.textAlign = 'center'
    const pad = 16 + board.measureText(q.text).width / 2
    const x = min(W - pad, max(pad, X(q.p))),
      y = Y(q.p) - 14 - (reduce.matches ? 0 : sqrt(f) * 88)
    board.lineWidth = 7
    board.strokeStyle = '#14070a'
    board.fillStyle = white
    board.strokeText(q.text, x, y)
    board.fillText(q.text, x, y)
    board.restore()
  }
}
