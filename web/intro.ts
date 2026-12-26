// Live cut of the launch film. The split and the VS stamp are drawn
// on the same board as the game. Neither the AI nor the fuses run here.
let introTime = 0,
  introduced = -1
// The moving version does not need a 2.3 MP backing store on a phone.
// Keep the exact aspect ratio and logical coordinates. Gameplay and the
// printed rail retain their full resolution, even when skipping the intro.
function sizeFaceOff(active: boolean) {
  const scale = active && board.canvas.clientWidth <= 500 ? 0.5 : 1
  if (board.canvas.width === W * scale) return
  board.canvas.width = W * scale
  board.canvas.height = H * scale
  board.scale(scale, scale)
}
const stampLetters: Record<string, string[]> = {
  V: [
    '###.....###',
    '###.....###',
    '###.....###',
    '###.....###',
    '###.....###',
    '.###...###.',
    '.###...###.',
    '..###.###..',
    '..#######..',
    '...#####...',
    '....###....',
  ],
  S: [
    '..#######.',
    '.#########',
    '###.....##',
    '###.......',
    '########..',
    '.########.',
    '..########',
    '.......###',
    '##.....###',
    '#########.',
    '.#######..',
  ],
}

// Print the VS ink and the two type bands once. Their placement and
// opacity animate, but the thousands of individual glyphs never change.
function printStamp() {
  const c = layer(448, 224)
  const size = 16
  c.translate(224, 112)
  c.transform(1, 0, -0.17, 1, 0, 0)
  const path = new Path2D()
  let offset = -11
  for (const rows of Object.values(stampLetters)) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++)
        if (row[i] === '#') path.rect((offset + i) * size, (j - 5) * size, size + 0.6, size + 0.6)
    })
    offset += rows[0].length + 1
  }
  c.lineWidth = size * 1.7
  c.strokeStyle = '#09090a'
  c.stroke(path)
  c.fillStyle = white
  c.fill(path)
  c.clip(path)
  for (let i = 0; i < 600; i++)
    char(
      c,
      ((i % 40) - 20) * 10,
      (floor(i / 40) - 7) * 12,
      i % 3 ? 15 : 10,
      0.6 + noise(i) * 0.4,
      true,
      1.3,
    )
  return c.canvas
}
function printBand(id: number) {
  const c = layer(428, 966)
  for (let j = 0; j < 80; j++) {
    const y = 8 + j * 12
    const n = 7 + noise(37 * j + 15) * 31
    for (let i = 0; i < n; i++)
      char(c, 8 + i * 11, y, noise(i * j + 57) > 0.66 ? 10 : 2, (1 - i / n) * 0.52, !!id, 1.22)
  }
  return c.canvas
}
let stamp: HTMLCanvasElement, bands: HTMLCanvasElement[]
function printIntro() {
  stamp = printStamp()
  bands = [printBand(0), printBand(1)]
}

function contender(id: number, age: number, release: number, drift: number) {
  if (age < 0) return
  const side = id ? -1 : 1,
    color = id ? white : red,
    light = id ? pearl : ruby
  const arrive = 1 - (1 - clip(age / 0.25)) ** 3
  const x = 460 + drift * 20 - 260 * (1 - arrive)
  board.save()
  if (id) {
    board.translate(W, 0)
    board.scale(-1, 1)
  }
  board.globalAlpha = arrive * (1 - release)
  halo(board, 350, 610, 910, id ? 0.27 : 0.62, light, 760)
  // Streaks thin out near the eye line. Two ragged bands hold the frame.
  board.fillStyle = color
  for (let j = 0; j < 110; j++) {
    const y = 95 + noise(j + 24) * 1040
    const px = ((noise(j * 13 + 1) + 0.4 * arrive + age * (0.1 + noise(j) * 0.4)) % 1) * 1600 - 720
    const strength = clip((abs(y - 602) - 40) / 260)
    board.globalAlpha = arrive * (1 - release) * strength * (0.08 + noise(j + 2) ** 4 * 0.49)
    board.fillRect(px, y - 0.058 * px, 100 + noise(j + 3) * 565, j % 9 ? 3 : 8)
  }
  board.globalAlpha = arrive * (1 - release)
  board.drawImage(bands[id], 72, 138)
  halo(board, x, 594, 512, 0.94, black)
  board.save()
  board.globalAlpha *= clip(1 - release * 4)
  board.translate(x, 1016)
  board.scale(side, 1)
  board.font = 'bold 72px OpenMono, monospace'
  board.textAlign = 'center'
  board.fillStyle = color
  board.fillText(playerLabel(id).toUpperCase(), 0, 0)
  board.restore()
  board.restore()
}
function faceOff() {
  const t = introTime
  const land = clip((t - 1.18) / 0.32)
  const release = land * land * (3 - 2 * land)
  const drift = clip((t - 0.55) / 0.63)
  const seam = (y: number) => round((W / 2 + (H / 2 - y) * 0.25) / 8) * 8
  board.save()
  board.beginPath()
  board.rect(68, 65, W - 136, H - 130)
  board.clip()
  board.fillStyle = '#09090b'
  board.globalAlpha = 1 - release
  board.fillRect(0, 0, W, H)
  for (const id of [0, 1]) {
    board.save()
    board.beginPath()
    board.moveTo(id ? W : 0, 0)
    for (let y = 0; y < H; y += 12) {
      board.lineTo(seam(y), y)
      board.lineTo(seam(y), y + 12)
    }
    board.lineTo(id ? W : 0, H)
    board.clip()
    contender(id, t - id * 0.3, release, drift)
    board.restore()
  }
  for (const id of [0, 1]) {
    const age = t - id * 0.3
    if (age < 0) continue
    const p = s[id ? CPU : YOU]
    const arrive = 1 - (1 - clip(age / 0.25)) ** 3
    const side = id ? -1 : 1
    const dx = 460 + 20 * drift - 260 * (1 - arrive)
    const x = (id ? W - dx : dx) * (1 - release) + X(p) * release
    const y = (560 + 10 * sin(t * 6 + id)) * (1 - release) + (Y(p) - 9) * release
    const size = (1.39 + 0.065 * drift) * (1 - release) + 0.304 * release
    board.save()
    board.globalAlpha = arrive
    board.translate(x, y)
    board.scale(side * size, size)
    halo(board, 0, 204, 238, 0.8, id ? pearl : ruby, 33)
    board.drawImage(sprites[id].canvas, -240, -250)
    glint(board, -66, -119, 1.55 * sin(PI * clip((age - 0.1) / 0.47)) ** 3, !!id)
    board.restore()
  }
  board.globalAlpha = clip((t - 0.29) / 0.19) * clip(1 - 2 * release)
  for (let y = 0; y < H; y += 12) {
    const x = seam(y)
    board.fillStyle = red
    board.fillRect(x - 8, y, 12, 12)
    board.fillStyle = white
    board.fillRect(x + 4, y, 5, 12)
  }
  if (t >= 0.6) {
    const age = t - 0.6
    const hit = 1 - (1 - clip(age / 0.12)) ** 3
    halo(board, W / 2, H / 2, 480, 1, black)
    halo(board, W / 2, H / 2, 360, sin(PI * clip(age / 0.22)))
    for (let i = 0; i < 84; i++) {
      const u = clip(age / (0.18 + 0.46 * noise(i + 9)))
      const r = 120 + (1 - (1 - u) ** 3) * (130 + noise(i) * 402)
      const a = noise(i + 2) * TAU
      char(board, W / 2 + r * cos(a), H / 2 + r * sin(a), i % 2 ? 6 : 9, 1 - u, i % 3 === 0, 2.4 - u)
    }
    const scale = 1 + 0.625 * (1 - hit)
    const width = stamp.width * scale
    const height = stamp.height * scale
    board.drawImage(stamp, (W - width) / 2, (H - height) / 2, width, height)
    glint(board, 1068, 526, 2.5 * sin(PI * clip(age / 0.38)) ** 4, true)
  }
  board.restore()
}
function advanceIntro(dt: number) {
  const before = introTime
  introTime += dt
  if (before < 0.3 && introTime >= 0.3) {
    entrance(1)
    play(BRUSH, 0.6, 0.86, 0.82)
  }
  if (before < 0.6 && introTime >= 0.6) {
    play(STOP, 0, 0.66, 1.2)
    play(RING, 0, 0.91, 1.1)
    play(BEAT, 0, 0.83, 0.92)
  }
  if (before < 1.18 && introTime >= 1.18) play(LIFT, 0, 0.86, 0.8)
  if (introTime >= 1.5 || reduce.matches) {
    if (friend) friend.ready()
    else change('running')
  }
}
