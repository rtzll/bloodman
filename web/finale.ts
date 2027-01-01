// The last hit freezes Blood just as it does on any other win. All of
// this ink, including the return to the life icon, lives on the UI clock.
const downbeats = [1.32, 1.94, 2.56, 3.18]
const resolveAt = 3.7,
  landAt = 4.46,
  finaleLength = 4.65
interface Finale {
  duration: number
  audioStart?: number
  draw: (time: number) => void
  cleanup: () => void
  life?: HTMLElement
  image?: ReturnType<typeof gatherInk>
}
let finale: Finale | null = null
function playFinale(duration: number, draw: (time: number) => void, cleanup: () => void) {
  finale = { duration, draw, cleanup, audioStart: audio?.currentTime }
  $('skip').hidden = false
}
function beginFinale() {
  if (reduce.matches || replayInput || practice >= 0 || s[Slot.PAIR]) return
  if (s[Slot.RESULT] !== 1 || s[Slot.ARENA] !== arenas.length - 1) return
  const life = lives[0].children[1] as HTMLElement
  playFinale(finaleLength, pulseHeart, () => {
    life.style.transform = life.style.opacity = life.style.filter = ''
    $('human').style.zIndex = $('rail').style.opacity = ''
  })
  finale!.life = life
  $('human').style.zIndex = '2'
}
function clearFinale() {
  if (!finale) return
  if (sinceHit() < finale.duration) cutPhrase()
  finale.cleanup()
  finale = null
  rendered = -99
}
const easeInk = (t: number) => {
  const x = clip(t)
  return x * x * (3 - 2 * x)
}

// Paint a small relief map once. Red measures light on the muscle and
// green picks out wet highlights. Only the game's type atlas goes on screen.
function heartPrint() {
  const c = layer(180, 230)
  c.scale(0.25, 0.25)
  function muscle(outline: string, x: number, y: number, radius: number, light: string) {
    const g = c.createRadialGradient(x, y, 0, x, y, radius)
    for (const [at, ink] of [
      [0, light],
      [0.33, '#dc0000'],
      [0.65, '#8e0000'],
      [0.93, '#340000'],
      [1, '#750000'],
    ] as const)
      g.addColorStop(at, ink)
    c.fillStyle = g
    c.fill(new Path2D(outline))
  }
  function line(path: Path2D, width: number, ink: string, x = 0, y = 0) {
    c.save()
    c.translate(x, y)
    c.lineWidth = width
    c.strokeStyle = ink
    c.stroke(path)
    c.restore()
  }
  function vessel(route: string, width: number) {
    const p = new Path2D(route)
    line(p, width, '#430000')
    line(p, width * 0.79, '#8d0000', -width * 0.09)
    line(p, width * 0.48, '#db0000', -width * 0.2, -width * 0.08)
    line(p, width * 0.14, '#ff8900', -width * 0.26, -width * 0.16)
  }
  // Vena cava, arch and its three outlets, then the pulmonary branches.
  vessel('M140 112 Q196 237 155 381', 96)
  vessel('M303 169 L265 54', 64)
  vessel('M371 118 L366 23', 57)
  vessel('M431 137 Q431 95 460 53', 55)
  vessel('M481 325 C527 83 234 36 286 370', 142)
  vessel('M124 325 L48 310 M512 352 L656 301 M529 401 L675 355', 53)
  muscle(
    'M106 389 Q96 267 209 260 L409 263 Q566 235 592 362 Q696 565 556 827 Q510 935 333 819 Q-1 668 106 389Z',
    455,
    521,
    375,
    '#ff9300',
  )
  vessel('M342 441 Q335 240 618 201', 112)
  for (const [x, y, w, tilt] of [
    [140, 112, 48, -0.23],
    [265, 54, 32, -0.2],
    [366, 23, 29, 0],
    [460, 53, 28, 0.38],
    [618, 201, 37, 1.15],
  ]) {
    c.beginPath()
    c.ellipse(x, y, w, w * 0.48, tilt, 0, TAU)
    c.fillStyle = '#220000'
    c.fill()
    c.lineWidth = 9
    c.strokeStyle = '#f05a00'
    c.stroke()
  }
  // The left ventricle curls behind the right and forms the apex.
  muscle(
    'M326 434 C412 381 489 294 562 366 C677 468 608 761 543 852 Q512 898 435 868 Q358 784 343 594Z',
    522,
    486,
    335,
    '#ffb500',
  )
  muscle(
    'M64 487 C98 362 233 405 309 345 C369 307 383 439 407 510 C446 622 413 785 501 877 C341 859 147 721 84 612 Q49 547 64 487Z',
    237,
    498,
    340,
    '#ff7a00',
  )
  muscle(
    'M65 500 Q44 359 111 289 C142 257 231 277 258 333 Q289 401 211 398 Q121 405 65 500Z',
    150,
    334,
    139,
    '#ffb700',
  )
  muscle('M401 393 C418 335 525 263 556 286 Q612 310 594 409 Q505 343 401 393Z', 495, 331, 107, '#ff5300')
  // Recessed coronary grooves with a narrow illuminated lip.
  c.lineCap = 'round'
  for (const [route, width] of [
    ['M392 402 C398 488 455 527 430 660 Q418 715 479 822', 25],
    ['M395 405 Q468 353 545 379 L590 407', 23],
    ['M66 523 Q108 389 219 408 Q258 409 295 361', 21],
    ['M430 560 Q358 604 331 679 L259 731', 13],
    ['M426 646 Q490 565 578 526', 14],
    ['M457 595 L480 528 Q495 486 541 451', 9],
    ['M401 465 Q324 452 281 510 L188 562', 15],
    ['M318 477 Q254 473 212 492', 8],
    ['M333 674 Q334 735 385 782', 9],
    ['M448 757 Q479 704 531 673 L575 618', 11],
    ['M476 706 L496 645', 8],
    ['M142 421 Q100 518 138 584 L154 646', 11],
    ['M249 406 Q173 451 166 526', 9],
    ['M382 605 L307 606 L255 632', 9],
    ['M491 379 Q533 381 553 436 L600 483', 9],
  ] as const) {
    const p = new Path2D(route)
    line(p, width * 1.7, '#370000')
    line(p, width * 0.75, '#b70000', -width * 0.4)
    line(p, width * 0.4, '#ffb000', -width * 0.5, -width * 0.35)
  }
  return c.getImageData(0, 0, 180, 230).data
}

function gatherInk() {
  const still = layer(W, H)
  still.drawImage(board.canvas, 0, 0, W, H)
  still.drawImage($('rail'), 0, 0)
  const grid = layer(114, 62)
  grid.drawImage(still.canvas, 0, 0, 114, 62)
  const rgba = grid.getImageData(0, 0, 114, 62).data
  const source = []
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i] < 21 || rgba[i + 3] < 24) continue
    source.push({
      x: (((i / 4) % 114) - 56.5) * 16,
      y: (floor(i / 456) - 30.5) * 20,
      paper: rgba[i + 1] > rgba[i] * 0.6,
    })
  }
  const relief = heartPrint()
  const ink = []
  for (let y = 1; y < 230; y += 2.5) {
    for (let x = 1; x < 180; x += 2) {
      const i = (floor(y) * 180 + x) * 4
      if (relief[i + 3] < 100) continue
      const k: number = ink.length,
        r = noise(k * 13)
      const u = (x - 90) * 4,
        v = (y - 115) * 4
      const b = relief[i] / 255
      ink.push({
        x: u,
        y: v,
        r,
        start: source[floor(noise(k + 31) * source.length)] ?? { x: 0, y: 0 },
        light: 0.08 + b * b * 0.74 + (r - 0.5) * 0.16,
        paper: relief[i + 1] > 45 && r < 0.55,
        mark: [4, 5, 6, 7, 9, 8, 13, 10, 11, 15][floor(9 * clip(b * 0.82 + noise(k) * 0.31))],
        distance: Math.hypot(u + 95, v + 140),
      })
    }
  }
  return { still, ink }
}

function pulseHeart(t: number) {
  if (!finale?.life) return
  const { life } = finale
  const { still, ink } = (finale.image ??= gatherInk())
  const enter = easeInk((t - 0.4) / 0.7)
  const fold = easeInk((t - resolveAt + 0.12) / 0.46)
  const fly = easeInk((t - resolveAt - 0.27) / 0.52)
  $('rail').style.opacity = String(fly)
  board.clearRect(0, 0, W, H)
  board.save()
  board.globalAlpha = 1 - enter
  if (enter < 1) board.drawImage(still.canvas, 0, 0)
  if (fly) {
    board.globalAlpha = fly * 0.09
    board.drawImage(map.canvas, 0, 0)
  }
  board.globalAlpha = 1
  board.translate(W / 2, H / 2)
  const beat = t - (downbeats.findLast((at) => t >= at) ?? -5)
  const thump = (age: number) => (age < 0 ? 0 : (1 - Math.exp(-age * 50)) * Math.exp(-age * 9))
  const squeeze = thump(beat) + 0.56 * thump(beat - 0.16)
  const wave = beat * 1420
  const size = 1 - fold * 0.97
  halo(board, 0, 15, 700 * size, (0.25 + 0.6 * squeeze) * enter)
  // Two travelling traces leave the heart in time with the bass.
  let prev = 36
  for (let x = 284; fold < 1 && x < W / 2; x += 8) {
    const p = x - wave - 218
    const amplitude = Math.exp((-p * p) / 4800)
    const y = 36 + amplitude * (sin(p / 17) * 116 - 37)
    const light =
      enter * (1 - fold) * (0.33 + 0.59 * amplitude) * clip((910 - x) / 150) * clip((x - 284) / 84)
    const n = Math.ceil(Math.hypot(8, y - prev) / 10)
    for (let j = 0; j < n; j++) {
      for (const side of [-1, 1])
        char(
          board,
          (x + 8 * (j / n - 1)) * side,
          prev + ((y - prev) * j) / n,
          n > 1 ? 10 : 3,
          light,
          false,
          1.2,
        )
    }
    prev = y
  }
  if (fold < 1) {
    board.scale(size, size)
    for (const p of ink) {
      const a = easeInk((t - 0.4 - p.r * 0.27) / 0.6)
      if (!a) continue
      const lift = sin(PI * a)
      const pressure = squeeze * (0.14 + 0.00015 * p.y)
      const light = clip(1 - abs(p.distance - wave) / 130)
      const x = p.x * (1 - pressure) + pressure * p.y * 0.24
      const y = p.y * (1 - pressure * 0.58) - pressure * 112
      const ox = p.start.x,
        oy = p.start.y
      const gleam = max(0, cos(p.x * 0.012 + p.y * 0.007 - t * 3)) ** 14
      char(
        board,
        x * a + ox * (1 - a) - oy * lift * 0.42,
        y * a + oy * (1 - a) + ox * lift * 0.37,
        p.mark,
        (p.light + light * 0.28 + gleam * 0.11) * (1 - fold) * (a + lift * 0.25),
        a < 0.63 ? p.start.paper : p.paper,
        1.18 + lift * 0.42,
      )
    }
    for (let i = 0; i < 115; i++) {
      const phase = (noise(i) + t * 0.18) % 1
      const x = (noise(i + 56) - 0.5) * 1390,
        y = 550 - 1070 * phase
      const amount = sin(PI * phase) * enter * (1 - fold)
      char(board, x, y, [4, 6, 7, 12][i % 4], 0.42 * amount, !!(i % 3), 1.5)
      if (i % 9 === 0) glint(board, x, y, amount * max(0, cos(i + t * 5)) ** 8 * 1.5, true)
    }
    for (const [x, y, j] of [
      [-213, -128, 0],
      [112, 95, 1],
      [-84, -313, 2],
      [-64, 125, 3],
    ])
      glint(board, x, y, enter * max(0, cos(t * 3.3 + j * 1.7)) ** 12 * 2.1, true)
  }
  board.restore()
  // Move the real HUD heart. Its destination changes on narrow screens.
  if (!fold) life.style.opacity = String(1 - enter)
  else {
    const box = $('board').getBoundingClientRect()
    const slot = life.parentElement!.getBoundingClientRect()
    const dx = (box.x + box.width / 2 - slot.x - slot.width / 2) * (1 - fly)
    const dy = (box.y + box.height / 2 - slot.y - slot.height / 2) * (1 - fly)
    life.style.transform =
      'translate(' +
      dx +
      'px,' +
      (dy - sin(fly * PI) * box.height * 0.22) +
      'px) scale(' +
      (1 + (1 - fly) * fold * 2.5 + thump(t - landAt)) +
      ')'
    life.style.opacity = String(clip((fold - 0.52) * 2.2))
    life.style.filter = 'drop-shadow(0 0 5px #ff153680)'
  }
}
