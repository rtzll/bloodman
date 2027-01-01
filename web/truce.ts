// Both seats see red offer the heart. The relay has already signed off on
// the result, so neither the animation nor a local skip sends any input.
function stillFriends() {
  const age = min(0.4, sinceHit())
  // A slow acknowledgement can arrive after the ordinary KO hold.
  if (mode === 'over') change('ending')
  ended = clock - age
  cutPhrase()
  const kick = 3.04,
    pop = 3.65,
    end = 5.32
  // WebKit can defer sampling a canvas until both figures have been
  // submitted. Give each print its own surface for the whole frame.
  const prints = [layer(480, 500), layer(480, 500)]
  const hearts = [false, true].map((paper) => {
    const c = layer(132, 120)
    icons.heart.forEach((row, j) =>
      // oxlint-disable-next-line typescript/no-misused-spread -- Each ASCII cell is one pixel.
      [...row].forEach((cell, i) => {
        if (cell !== '#') return
        const gloss = i === 2 && j === 1
        c.fillStyle = gloss || paper ? white : j > 6 ? '#b40f31' : red
        c.fillRect(i * 12, j * 12, 12, 12)
        char(c, i * 12 + 6, j * 12 + 6, (i + j) % 3 ? 10 : 15, 0.88 - j * 0.052, paper || gloss, 1.4)
      }),
    )
    return c.canvas
  })
  const sides = [$('human'), $('rival')]
  let still: CanvasRenderingContext2D | undefined
  playFinale(end, drawTruce, () => {
    for (const el of sides) el.style.opacity = ''
  })
  if (finale?.audioStart != null) finale.audioStart -= age
  // Schedule from the deciding hit, even when confirmation takes a few frames.
  const cue = (t: number, kind: number, pitch: number, volume: number, pan = 0) =>
    note(kind, pan, pitch, volume, t - age)
  for (let i = 0; i < 6; i++)
    cue(0.69 + i * 0.12, i % 2 ? PAPER : TOOTH, 0.82 + i * 0.09, 0.74, i % 2 ? 0.46 : -0.46)
  cue(1.33, PLANT, 1.43, 0.75, -0.26)
  cue(1.44, GLASS, 0.75, 0.65, -0.21)
  cue(1.77, LIFT, 0.87, 0.83, -0.15)
  cue(1.85, GLASS, 1, 0.43)
  cue(2.2, WET, 1.49, 0.65, 0.24)
  cue(2.22, GLASS, 1.4983, 0.64, 0.21)
  cue(2.35, GLASS, 2, 0.43, 0.21)
  cue(2.77, STOP, 0.59, 0.9, 0.28)
  cue(kick, TOOTH, 0.7, 1.15, 0.22)
  cue(kick, BEAT, 1.28, 0.88, 0.23)
  cue(kick + 0.018, WET, 1.48, 0.67)
  cue(kick + 0.035, BRUSH, 0.64, 0.95, -0.28)
  cue(3.3, TICK, 1.32, 0.7, -0.28)
  cue(3.43, TICK, 1.64, 0.74, -0.28)
  cue(pop, BOOM, 1.46, 0.76, -0.14)
  cue(pop + 0.02, SPRAY, 1.26, 0.83)
  for (let i = 0; i < 14; i++)
    cue(
      pop + 0.04 + i * 0.032,
      i % 2 ? WET : PIN,
      0.9 + noise(i) * 1.18,
      0.43 - i * 0.018,
      noise(i + 5) * 1.6 - 0.8,
    )
  for (const [i, pitch] of [0.5, 0.75, 1, 1.4983, 2].entries())
    cue(pop + 0.1 + i * 0.082, GLASS, pitch, 0.53, (i - 2) * 0.25)
  cue(4.63, BEAT, 1, 0.55)
  cue(4.8, BEAT, 1.19, 0.35)

  const step = (t: number, start: number, stop: number) => easeInk((t - start) / (stop - start))
  const arc = (u: number) => 4 * u * (1 - u)
  function heart(x: number, y: number, size: number, paper = false) {
    board.drawImage(hearts[+paper], x - size * 0.55, y - size * 0.5, size * 1.1, size)
  }

  function drop(id: number, t: number) {
    const arrive = step(t, 0.5 + id * 0.09, 1.32)
    const walk = sin(3 * PI * arrive)
    const kickOut = id ? step(t, 2.92, kick) * (1 - step(t, 3.14, 3.43)) : 0
    const recoil = step(t, pop, pop + 0.28)
    const jump = arc(clip((t - pop) / 0.58))
    const lean =
      (id
        ? -kickOut * 0.26 + 0.08 * arc(step(t, 2.17, 2.75))
        : 0.14 * arc(step(t, 1.35, 2.02)) - 0.19 * step(t, 3.2, 3.42)) *
      (1 - recoil)
    const surprise = step(t, 3.22, 3.35) * (1 - recoil)
    const smitten = (id && t >= 2.2 && t < 2.74) || t >= 4.12
    const blink = smitten
      ? 1
      : id
        ? step(t, 2.69, 2.84) * 0.9 * (1 - recoil)
        : 0.72 * arc(step(t, 1.92, 2.28)) - 0.58 * surprise
    const x = 494 - (1 - arrive) * 508 - recoil * (id ? 72 : 116)
    const lift = abs(walk) * 49 + jump * (id ? 87 : 148)
    const squash = 0.12 * arc(step(t, 4.18, 4.39)) - 0.075 * jump
    board.save()
    if (id) {
      board.translate(W, 0)
      board.scale(-1, 1)
    }
    const map = id ? pearl : ruby
    halo(board, x, 646, 502, id ? 0.19 : 0.47, map)
    halo(board, x, 913, 305 - lift * 0.6, 0.55, map, 35)
    board.translate(x, 908 - lift - abs(lean) * 76)
    board.rotate(lean)
    board.scale(1.24 + squash, 1.24 - squash)
    // Keep the Blood figure's live lighting, stride and gaze. Isolate
    // the front foot from the standing print before swinging it up.
    w.duel_figure(figPtr, 3000, 60, id, t, walk, blink, 1 - 2 * recoil)
    w.duel_print(figPtr, 3000, atlasPtr, 160 * 640, imagePtr, 480 * 500)
    const portrait = prints[id]
    portrait.putImageData(face, 0, 0)
    if (smitten) portrait.clearRect(180, 238, 176, 85)
    if (kickOut) {
      board.save()
      board.beginPath()
      board.rect(-240, -478, 480, 500)
      board.rect(32, -60, 110, 67)
      board.clip('evenodd')
      board.drawImage(portrait.canvas, -240, -478)
      board.restore()
      board.save()
      board.translate(87 + 97 * kickOut, -37 - 26 * kickOut)
      board.rotate(-kickOut * 0.65)
      board.scale(1 + 0.18 * kickOut, 1 + 0.18 * kickOut)
      board.beginPath()
      board.ellipse(0, 0, 47, 36, 0, 0, TAU)
      board.clip()
      board.drawImage(portrait.canvas, -327, -441)
      board.restore()
    } else board.drawImage(portrait.canvas, -240, -478)
    if (smitten) {
      for (const px of [-17, 74]) {
        halo(board, px, -197, 60, 0.42, id ? ruby : pearl)
        heart(px, -197, 46 + 4 * sin(t * 14), !id)
      }
    }
    glint(board, -77, -360, max(0, sin(t * 5 + id)) ** 8 * 1.8, !!id)
    board.restore()
  }

  function gift(t: number) {
    if (t <= 1.29 || t >= pop) return
    const offer = step(t, 1.71, 2.21)
    const fall = clip((t - 2.74) / (kick - 2.74))
    const back = clip((t - kick) / 0.24)
    const alarm = step(t, 3.29, pop)
    const x = 766 + 282 * offer - 354 * back + alarm * sin(104 * t) * 12
    const y = 618 - arc(offer) * 209 + fall * fall * 117 - back * 142 - 52 * arc(back)
    const size = step(t, 1.29, 1.49) * (105 + 11 * sin(12 * t) + 52 * alarm)
    if (t > 1.71 && t < 2.43) {
      for (let i = 1; i <= 14; i++) {
        const f = step(t - i * 0.015, 1.71, 2.21)
        if (f > 0 && f < 1)
          char(
            board,
            766 + 282 * f,
            618 - arc(f) * 209 + 21 * sin(i),
            i % 3 ? 6 : 12,
            1 - i / 15,
            !!(i % 2),
            1.9,
          )
      }
    }
    if (back > 0 && back < 1) {
      for (let i = 0; i < 15; i++) {
        const d = min(340 * back, 220 + 70 * noise(i))
        char(board, x + (d * i) / 15, y + (d * 0.33 * i) / 15 + noise(i) * 31, 3, 1 - i / 17, true, 3)
      }
    }
    halo(board, x, y, size * 2.3, 0.83)
    heart(x, y, size)
    glint(board, x - size * 0.29, y - size * 0.36, 1.65 * arc(step(t, 1.36, 1.81)), true)
    glint(board, 1080, 735, 3 * arc(step(t, kick - 0.05, kick + 0.09)), true)
  }

  function confetti(t: number) {
    const age = t - pop
    if (age < 0) return
    const flash = 1 - step(age, 0, 0.26)
    halo(board, 694, 593, 940, flash)
    halo(board, 694, 593, 510, flash, pearl)
    glint(board, 694, 593, flash * 8, true)
    for (let i = 0; i < 380; i++) {
      const dt = age - 0.1 * noise(i + 7)
      if (dt <= 0) continue
      const a = i * 2.4
      const speed = 440 + noise(i + 15) * 1700
      const spread = 1 - Math.exp(-2.2 * dt)
      const x = 694 + (222 + 0.53 * speed * cos(a)) * spread + 23 * sin(9 * dt + i)
      const y = 593 + (speed * sin(a) * 0.53 - 445) * spread + 615 * dt * dt
      if (x < 32 || x > W - 32 || y < 32 || y > H - 32) continue
      // Leave both sets of heart-eyes readable through the falling ink.
      if (age > 0.45 && abs(y - 663) < 90 && (abs(x - 414) < 160 || abs(x - 1367) < 160)) continue
      const paper = noise(i + 994) > 0.5
      const twinkle = 0.5 + 0.5 * sin(i * 13 + 13 * dt)
      if (i % 7 === 0) {
        const size = (19 + noise(i + 70) * 35) * (0.7 + 0.3 * twinkle)
        halo(board, x, y, size * 2.5, 0.38, paper ? pearl : ruby)
        heart(x, y, size, paper)
      } else {
        char(board, x, y, [6, 12, 15, 9, 10][i % 5], 0.45 + twinkle * 0.53, paper, 1.5 + twinkle * 1.5)
        if (i % 13 === 0) glint(board, x, y, 1.5 * twinkle, paper)
      }
    }
  }

  function drawTruce(t: number) {
    if (!still) {
      still = layer(W, H)
      still.drawImage(board.canvas, 0, 0)
    }
    const amount = step(t, 0.4, 0.75) * (1 - step(t, 4.96, end))
    for (const el of sides) el.style.opacity = String(1 - amount)
    board.clearRect(0, 0, W, H)
    board.save()
    board.globalAlpha = t < 1 ? 1 - amount : (1 - amount) * 0.09
    board.drawImage(t < 1 ? still.canvas : map.canvas, 0, 0)
    board.globalAlpha = amount
    board.beginPath()
    board.rect(48, 52, W - 96, H - 104)
    board.clip()
    for (let i = 0; i < 115; i++) {
      const x = noise(i + 7) * W
      const drift = (noise(i) + t * 0.12) % 1
      const y = 937 - drift * 792
      char(board, x, y, [4, 6, 7, 12][i % 4], sin(PI * drift) * 0.52, x > W / 2, 1.6)
      if (i % 15 === 0) glint(board, x, y, max(0, cos(t * 4 + i)) ** 8, true)
    }
    drop(0, t)
    drop(1, t)
    gift(t)
    confetti(t)
    board.restore()
  }
}
