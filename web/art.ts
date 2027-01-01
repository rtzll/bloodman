// Fixed type grid. One map cell is 16 × 12 characters. Radiance is drawn
// underneath the ink so the white points stay legible in a chain reaction.
type GameElement<Id> = Id extends 'board' | 'rail' | 'qr'
  ? HTMLCanvasElement
  : Id extends 'invite'
    ? HTMLDialogElement
    : Id extends 'go' | 'start' | 'join'
      ? HTMLButtonElement
      : HTMLElement
function $<Id extends string>(id: Id): GameElement<Id> {
  const element = document.getElementById(id)
  if (!element) throw new Error('Missing element ' + id)
  return element as GameElement<Id>
}
let w: import('./engine.ts').Engine
let ptr: number, atlasPtr: number, figPtr: number, buf: number, imagePtr: number
let sprayPtr: number, warningPtr: number
let s: Int32Array, spray: Float32Array, incoming: Int32Array, face: ImageData
let masonry: HTMLCanvasElement, crate: HTMLCanvasElement

// The hosted game streams the engine. Bind all memory views and print
// the shared glyph atlas before drawing any textures or accepting input.
function initArt(instance: WebAssembly.Instance) {
  w = instance.exports as import('./engine.ts').Engine
  w.__wasm_call_ctors?.()
  const alloc = (n: number) => {
    const p = w.blood_alloc(n * 4, 16) >>> 0
    if (!p) throw new Error('Wasm allocation failed')
    return p
  }
  ptr = alloc(stateWords)
  atlasPtr = alloc(160 * 640)
  figPtr = alloc(60 * 50)
  buf = alloc(36000)
  sprayPtr = alloc(288)
  warningPtr = alloc(165)
  imagePtr = alloc(480 * 500)
  const memory = w.memory.buffer
  s = new Int32Array(memory, ptr, stateWords)
  spray = new Float32Array(memory, sprayPtr, 288)
  incoming = new Int32Array(memory, warningPtr, 165)
  face = new ImageData(new Uint8ClampedArray(memory, imagePtr, 480 * 500 * 4), 480)
  w.duel_atlas(atlasPtr, 160 * 640)
  type.putImageData(new ImageData(new Uint8ClampedArray(memory, atlasPtr, 160 * 640 * 4), 160), 0, 0)
  masonry = sprite('wall')
  crate = sprite('box')
  floorPrint()
  printRail()
}
const {
  YOU,
  CPU,
  TILE,
  FUSE,
  OWNER,
  REACH,
  FIRE,
  SOURCE,
  DROP,
  DIR,
  TRAVEL,
  EDGE,
  LINK,
  ZONE,
  RECORDING,
  PULSE,
  SQUEEZE,
} = Slot
const BACK = 9,
  INTERVAL = 300
const W = 1824,
  H = 1240,
  X = (p: number) => 144 + ((p % 15) - 1) * 128,
  Y = (p: number) => 140 + (Math.floor(p / 15) - 1) * 120
const cells = Array.from({ length: 117 }, (_, i) => 16 + (i % 13) + 15 * Math.floor(i / 13))
const board = $('board').getContext('2d')!,
  red = '#ff1639',
  white = '#f9f8f2'
const reduce = matchMedia('(prefers-reduced-motion: reduce)')
const { sin, cos, sqrt, abs, min, max, round, floor, PI } = Math,
  TAU = 2 * PI
const clip = (x: number) => min(1, max(0, x)),
  noise = (n: number) => {
    let v = sin(n * 123.45 + 17.6) * 43758.5453
    return v - floor(v)
  }
function layer(width: number, height: number) {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  return c.getContext('2d')!
}
const type = layer(160, 640)
function char(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  k: number,
  b: number,
  light = false,
  scale = 1,
) {
  c.drawImage(
    type.canvas,
    k * 8,
    10 * (round(31 * clip(b)) + (light ? 32 : 0)),
    8,
    10,
    round(x - 4 * scale),
    round(y - 5 * scale),
    8 * scale,
    10 * scale,
  )
}
function haze(rgb: string) {
  let c = layer(256, 256),
    g = c.createRadialGradient(128, 128, 0, 128, 128, 128)
  for (let i = 0; i <= 12; i++) g.addColorStop(i / 12, 'rgba(' + rgb + ',' + (1 - i / 12) ** 2 + ')')
  c.fillStyle = g
  c.fillRect(0, 0, 256, 256)
  return c.canvas
}
const ruby = haze('255,0,32'),
  pearl = haze('255,252,239'),
  black = haze('0,0,0')
function halo(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  intensity: number,
  map = ruby,
  ry = r,
) {
  c.save()
  c.globalAlpha *= clip(intensity)
  c.drawImage(map, x - r, y - ry, r * 2, ry * 2)
  c.restore()
}
function glint(c: CanvasRenderingContext2D, x: number, y: number, v: number, paper = false) {
  if (v < 0.05) return
  halo(c, x, y, 36 * v, 0.6, paper ? pearl : ruby)
  c.save()
  c.globalAlpha *= v
  c.fillStyle = white
  c.fillRect(x - 2, y - 13 * v, 4, 26 * v)
  c.fillRect(x - 10 * v, y - 2, 20 * v, 4)
  c.restore()
}
function sprite(kind: string) {
  const c = layer(152, 152),
    box = kind === 'box'
  const tint = box ? '160,0,27' : '100,100,103'
  // Three planes and two chamfers give each stamp a slightly raised face.
  for (let j = 0; j < 12; j++)
    for (let i = 0; i < 16; i++) {
      const a = min(i, 15 - i),
        b = min(j, 11 - j),
        r = noise(37 * i + j * 111)
      if (a + b < 1) continue
      const x = i * 8 + 16,
        y = j * 10 + 12
      let v = 0.16 + 0.045 * r,
        k = 5
      if (box) {
        const u = (i - 7.5) / 7.5,
          l = (j - 4.5) / 5
        const edge = abs(abs(u) - abs(l))
        v = 0.29 + 0.13 * r - 0.062 * l
        k = [7, 13, 9, 10, 14][floor(5 * r)]
        if (edge < 0.19) {
          v = 0.63 + 0.1 * r
          k = u * l > 0 ? 1 : 2
        }
        if (a === 1 || j === 1 || j === 9) {
          v = 0.58 + 0.11 * r
          k = a === 1 ? 0 : 3
        }
        if (a === 0 || j === 0 || j >= 10) {
          v = j === 0 ? 0.81 : j === 10 ? 0.32 : j === 11 ? 0.16 : i === 0 ? 0.52 : 0.35
          k = 18
        }
      } else {
        v = 0.24 - 0.009 * j + 0.037 * r
        k = (i + j) % 3 === 0 ? 2 : 13
        if (a === 1 || j === 1 || j === 8) {
          k = 10
          v = 0.28
        }
        if (a === 0 || j === 0 || j === 9) {
          v = j === 0 ? 0.58 : j === 9 ? 0.32 : i === 0 ? 0.38 : 0.31
          k = 18
        }
        if (j >= 10) {
          v = j === 10 ? 0.16 : 0.09
          k = i % 3 === 0 ? 0 : 10
        }
        if ((a === 2 || a === 3) && (j === 2 || j === 7)) {
          k = 4
          v = 0.54
        }
      }
      c.fillStyle = 'rgba(' + tint + ',' + v * (box ? 0.76 : 0.59) + ')'
      c.fillRect(x - 4, y - 5, 8, 10)
      char(c, x, y, k, v, !box)
    }
  return c.canvas
}
const base = layer(W, H),
  smears = layer(W, H),
  map = layer(W, H)
function floorPrint() {
  const c = base
  c.fillStyle = '#0c0c0e'
  c.fillRect(70, 70, W - 140, H - 140)
  for (let p of cells) {
    let x = X(p),
      y = Y(p)
    c.fillStyle = p % 2 ? '#131315' : '#101012'
    c.fillRect(x - 63, y - 59, 126, 118)
    for (let j = 0; j < 6; j++)
      for (let i = 0; i < 8; i++) {
        const g = noise(p * 600 + j * 8 + i)
        char(c, x + i * 16 - 56, y + j * 20 - 50, g > 0.982 ? 12 : 4, 0.082 + g * 0.058, true)
      }
    char(c, x, y, 6, 0.22, true)
  }
}
// Keep the printed rail above the dimmer. Light, actors and screen shake
// can extend past the outer cells, so the entire play canvas needs shading.
function printRail() {
  const c = $('rail').getContext('2d')!
  for (let side = 0; side < 2; side++) {
    for (let j = 0; j < 4; j++) {
      let v = [0.1, 0.22, 0.29, 0.12][j]
      for (let i = 0; i < 214; i++)
        char(c, 60 + i * 8, side ? H - 38 - j * 10 : 38 + j * 10, i % 8 === 0 ? 0 : 2, v, true)
      for (let i = 0; i < 112; i++)
        char(c, side ? W - 44 - j * 8 : 44 + j * 8, 65 + i * 10, i % 6 === 0 ? 3 : 2, v, true)
    }
  }
  for (let x of [62, W - 62])
    for (let y of [56, H - 56]) {
      c.fillStyle = '#141417'
      c.fillRect(x - 25, y - 23, 50, 46)
      for (let j = -2; j <= 2; j++)
        for (let i = -2; i <= 2; i++)
          char(c, x + i * 8, y + j * 10, i === 0 || j === 0 ? 18 : 4, i === 0 || j === 0 ? 0.8 : 0.2, true)
    }
}
function edgeTime(p: number) {
  if (s[SQUEEZE]) return s[EDGE + p] === INTERVAL ? s[SQUEEZE] : Infinity
  return s[EDGE + p] - s[PULSE]
}
function scenery() {
  map.clearRect(0, 0, W, H)
  map.drawImage(base.canvas, 0, 0)
  if (s[Slot.ARENA] === 2) {
    map.fillStyle = 'rgba(24,0,4,.32)'
    map.fillRect(80, 80, W - 160, H - 160)
    for (const p of cells) if (s[TILE + p] === 2) fibres(map, p, 1)
  }
  for (let p of cells)
    if (s[TILE + p]) {
      const x = X(p),
        y = Y(p)
      halo(map, x, y + 34, 108, 1, black)
      if (s[TILE + p] === 2) halo(map, x, y, 122, 0.24)
    }
  for (let p of cells)
    if (s[TILE + p]) map.drawImage(s[TILE + p] === 1 ? masonry : crate, X(p) - 76, Y(p) - 74)
  // The retired lanes only change when the arena contracts.
  if (s[PULSE] || s[SQUEEZE] < 0)
    for (const p of cells) {
      const left = edgeTime(p)
      const x = X(p),
        y = Y(p)
      if (left <= 0) {
        map.fillStyle = '#210308'
        map.fillRect(x - 64, y - 60, 128, 120)
        for (let i = -3; i <= 3; i++)
          for (let j = -3; j <= 3; j++) {
            const h = noise(p * 29 + i + j * 241)
            char(map, x + i * 18, y + j * 17, (i + j) % 3 ? 9 : 12, 0.1 + h * 0.24, false, 1.45)
          }
      }
    }
}
const sprites = [layer(480, 500), layer(480, 500)]
const portraits = [
  document.querySelector<HTMLCanvasElement>('#human canvas')!.getContext('2d')!,
  document.querySelector<HTMLCanvasElement>('#rival canvas')!.getContext('2d')!,
]
// The actors and portraits share the same pose. All reactions live outside
// the recorded simulation, keyed to its ticks so pausing also holds a pose.
const restingPose = () => ({ kick: -100, aim: -100, relief: -100, danger: 0, stretch: 0, lift: 0 })
const poses = [restingPose(), restingPose()]
function resetPoses() {
  for (const pose of poses) Object.assign(pose, restingPose())
}
function moveDuration(a: number) {
  return a === CPU && !s[Slot.PAIR] ? 14 : 9
}
function standing(a: number) {
  return s[a + Actor.MOVE_TICKS] * 2 > moveDuration(a) ? s[a + Actor.PREVIOUS_CELL] : s[a]
}
// Trace the same straight lanes as the on-board warning, stopping at cover.
function threat(p: number, planted = 0) {
  let left = planted ? Infinity : edgeTime(p)
  if (s[FUSE + p] && (!planted || p === planted)) left = min(left, s[FUSE + p])
  for (const d of [-15, 1, 15, -1]) {
    for (let i = 1; i <= 4; i++) {
      const q = p + i * d
      if (s[TILE + q]) break
      if (s[FUSE + q] && s[REACH + q] >= i && (!planted || q === planted)) left = min(left, s[FUSE + q])
    }
  }
  return left
}
function react(a: number, id: number) {
  const pose = poses[id]
  const danger = clip((54 - threat(standing(a))) / 32)
  if (pose.danger > 0.8 && !danger) pose.relief = s[Slot.TICK]
  pose.danger = danger
  if (s[a + Actor.LAST_KICK]) pose.kick = s[Slot.TICK]
  const p = s[a + Actor.LAST_PLANT]
  if (
    p &&
    s[FUSE + p] === 133 &&
    s[OWNER + p] === a &&
    (s[REACH + p] === 4 || threat(standing(id ? YOU : CPU), p) < Infinity)
  )
    pose.aim = s[Slot.TICK]
}
function expression(id: number, t: number) {
  const pose = poses[id]
  const won = s[Slot.RESULT] === id + 1
  const jump = won ? sin(PI * clip((clock - ended - 0.18) / 0.32)) : 0
  const kick = clip((s[Slot.TICK] - pose.kick) / 12)
  const relief = sin(PI * clip((s[Slot.TICK] - pose.relief) / 27))
  // Compress on contact, rebound through the following step.
  pose.stretch = reduce.matches || s[Slot.RESULT] ? 0 : 0.16 * sin(TAU * kick) * (1 - kick) + 0.055 * relief
  pose.lift = reduce.matches ? 0 : jump * 32
  if (s[Slot.RESULT]) return won ? 0.48 - 0.32 * jump : 1
  if (pose.danger > 0) return -0.55 * pose.danger
  const focus = clip((pose.aim + 28 - s[Slot.TICK]) / 10)
  return max(0.65 * focus, 0.91 * relief, clip((sin(t * 1.77) - 0.988) * 100))
}
let rendered = -99
function characters(time: number, force = false) {
  if (!force && time - rendered < 1 / 26) return
  rendered = time
  for (let id = 0; id < 2; id++) {
    const a = id ? CPU : YOU,
      c = sprites[id],
      big = portraits[id],
      t = time + id * 1.41
    const g = s[a + Actor.FACING] === 4 ? -1 : s[a + Actor.FACING] === 2 ? 1 : 0
    const remaining = s[a + Actor.MOVE_TICKS]
    const swing = remaining ? sin((1 - remaining / moveDuration(a)) * PI) * (s[a] % 2 ? 1 : -1) : 0
    const blink =
      mode === 'intro'
        ? 1 -
          clip((introTime - id * 0.3 - 0.04) / 0.12) +
          0.42 * clip((introTime - 0.55) / 0.09) * (1 - clip((introTime - 0.87) / 0.22))
        : expression(id, t)
    const { stretch, lift } = poses[id]
    w.duel_figure(figPtr, 3000, 60, id ? 1 + s[Slot.ARENA] : 0, t, swing, blink, g * (id ? -1 : 1))
    const lost = !s[a + Actor.ALIVE] && !reduce.matches
    if (lost && !fragments[id].length) shatter(id)
    w.duel_print(figPtr, 3000, atlasPtr, 160 * 640, imagePtr, 480 * 500)
    c.putImageData(face, 0, 0)
    // The side portraits are hidden until the matchup ends.
    if (mode === 'intro' && !force) continue
    big.clearRect(0, 0, 540, 520)
    const bounce = reduce.matches ? 0 : sin(t * 3.1) * 7 - abs(swing) * 25
    halo(big, 270, 240, 264, id ? 0.1 : 0.34, id ? pearl : ruby)
    halo(big, 270, 473, 190, 0.34, id ? pearl : ruby, 25)
    for (let i = 0; i < 36; i++) {
      let f = (noise(i * 3) + time * (0.05 + noise(i) * 0.07)) % 1
      let x = 270 + (i % 2 ? -1 : 1) * (146 + noise(i + 31) * 122) + sin(t + i) * 11
      let y = 470 - f * 425
      char(big, x, y, [4, 4, 6, 7, 12][i % 5], sin(f * PI) * 0.5, !!id, 1.3)
      if (i % 11 === 5) glint(big, x, y, max(0, cos(t * 3.35 + i)) ** 4, !!id)
    }
    big.save()
    if (id) {
      big.translate(540, 0)
      big.scale(-1, 1)
    }
    big.translate(270, 460 - lift)
    big.scale(1 + stretch, 1 - stretch)
    big.translate(-270, -460)
    if (lost) big.globalAlpha = 1 - 0.87 * clip((sinceHit() - 0.13) / 0.16)
    big.drawImage(c.canvas, 30, bounce)
    if (lost) {
      big.globalAlpha = 1
      big.translate(270, 250 + bounce)
      scatter(big, id, sinceHit(), false)
    } else if (!reduce.matches)
      glint(big, 200 + sin(t * 1.7) * 16, 126 + bounce, clip((sin(t * 2.7) - 0.58) * 2.5), !!id)
    big.restore()
  }
}
function position(a: number) {
  const p = s[a],
    q = s[a + Actor.PREVIOUS_CELL],
    f = s[a + Actor.MOVE_TICKS] / moveDuration(a)
  return [X(p) + (X(q) - X(p)) * f, Y(p) + (Y(q) - Y(p)) * f, f]
}
// Crossing is legal. Tuck both characters into the cell together so
// neither one disappears behind the other when they share it.
function actor(a: number, t: number, [cx, cy, f]: number[], overlap: number, horizontal: boolean) {
  const id = +(a === CPU)
  const side = id ? 1 : -1
  const x = cx + (horizontal ? 0 : side * 32 * overlap),
    y = cy - (horizontal ? side * 34 * overlap : 0)
  const scale = 1 - 0.34 * overlap
  const jump = sin(f * PI) * (reduce.matches ? 0 : 10)
  const lost = !s[a + Actor.ALIVE] && !reduce.matches
  if (lost) knockout(id, x, y)
  if (lost && sinceHit() >= 0.25) return
  board.save()
  halo(board, x, y, 113, id ? 0.33 : 0.68, id ? pearl : ruby)
  halo(board, x, y + 45, 75, 1, black, 20)
  if (!s[a + Actor.ALIVE]) board.globalAlpha = lost ? clip((0.25 - sinceHit()) / 0.13) : 0.48
  if (s[a + Actor.CHARGED]) ring(board, x, y + 36, 54, 18, t * 2)
  board.translate(x, y - jump - 9)
  const { stretch, lift } = poses[id]
  board.translate(0, 60 - lift * 0.32)
  board.scale(scale * (1 + stretch), scale * (1 - stretch))
  // Respond on the first rendered frame, even mid-step. Lean from the
  // feet so the shadow and collision position never anticipate a turn.
  if (mode === 'running' && a === controlled() && !replayInput && !reduce.matches) {
    const aim = buffered || [...held.values()].at(-1)
    if (aim === 2 || aim === 4) board.transform(1, 0, aim === 2 ? -0.115 : 0.115, 1, 0, 0)
    if (aim === 1 || aim === 3) board.scale(1, aim === 1 ? 1.075 : 0.925)
  }
  board.translate(0, -60 / scale)
  board.fillStyle = '#0a090a'
  board.beginPath()
  board.ellipse(0, 10, 42, 30, 0, 0, TAU)
  board.fill()
  if (s[a + Actor.FACING] === 4 || (id && s[a + Actor.FACING] !== 2)) board.scale(-1, 1)
  // A second pass gives small glyphs enough coverage over bright hazards.
  const c = sprites[id].canvas
  board.drawImage(c, -73, -73, 146, 152)
  board.globalAlpha *= 0.85
  board.drawImage(c, -73, -73, 146, 152)
  board.restore()
}
function ring(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  angle: number,
  frac = 1,
  paper = false,
) {
  for (let i = 0; i < 44 * frac; i++) {
    const a = angle + (i / 44) * TAU
    char(c, x + cos(a) * rx, y + sin(a) * ry, i % 11 ? 4 : 6, 0.7, paper, 1.4)
  }
}
// Pickups use the very same masks as the rules and portrait indicators.
function pickup(p: number, t: number) {
  const x = X(p),
    y = Y(p) + sin(t * 3.7) * 6
  const kind = s[DROP + p],
    a = controlled()
  // Duplicate permanent perks give this player a range boost instead.
  const shape =
    kind === 2 && s[a + Actor.CAPACITY] === 2
      ? icons.extra
      : kind === 3 && !s[a + Actor.CAN_KICK]
        ? icons.kick
        : icons.range
  const gap = 7
  halo(board, x, y, 92, 0.78)
  shape.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] !== '#') continue
      const dx = i - (shape[0].length - 1) / 2,
        dy = j - (shape.length - 1) / 2
      const gleam = sin(t * 3 - dx * 0.37 - dy * 0.2)
      char(board, x + dx * gap, y + dy * gap, 15, 0.95, gleam > 0.77, 1.24)
    }
  })
  glint(board, x - 15, y - 20, 0.58 + sin(t * 4) * 0.32)
}
function rolling(p: number) {
  const d = s[DIR + p]
  const q = p - [0, -15, 1, 15, -1][d > 8 ? d - 8 : d > 4 ? d - 4 : d]
  const f = s[TRAVEL + p] / (d > 8 ? 2 : d > 4 ? 18 : 4)
  return [X(p) + (X(q) - X(p)) * f, Y(p) + (Y(q) - Y(p)) * f]
}
function bead(p: number, t: number) {
  const f = s[FUSE + p] / 132,
    [x, y] = rolling(p)
  const beat = 0.5 + 0.5 * cos(f * TAU * 5)
  const r = 31 + 7 * beat
  halo(board, x, y, 120, 0.55 + 0.3 * beat)
  if (s[FUSE + p] > 19) warning(p)
  const fast = s[DIR + p] > 8
  if (fast) halo(board, x, y, 95, 0.68, pearl)
  if (s[DIR + p] && (s[DIR + p] <= 4 || fast) && !reduce.matches) {
    const d = s[DIR + p] - (fast ? 8 : 0),
      dx = [0, 0, -1, 0, 1][d],
      dy = [0, 1, 0, -1, 0][d]
    for (let k = 0; k < 14; k++) {
      const along = 30 + k * (fast ? 10 : 5),
        across = (noise(s[Slot.TICK] * 9 + k) - 0.5) * 35
      char(
        board,
        x + dx * along + dy * across,
        y + dy * along + dx * across,
        k % 3 ? 15 : 6,
        0.84 - k * 0.05,
        fast ? k % 3 !== 0 : k === 2,
        1.24,
      )
    }
  }
  for (let j = -8; j < 7; j++)
    for (let i = -6; i <= 6; i++) {
      const u = i / 5,
        v = j / 5,
        z = 1 - u * u - v * v
      if (v < 0 ? abs(u) > 1 + v * 0.63 : z < 0) continue
      const gloss = (u + 0.35) ** 2 + (v + 0.48) ** 2
      char(
        board,
        x + u * r,
        y + v * r + 5,
        gloss < 0.12 ? 18 : (i + j) % 2 ? 15 : 10,
        0.54 + 0.35 * beat - 0.24 * u - 0.22 * v,
        gloss < 0.1,
        r / 29,
      )
    }
  glint(board, x - 8, y - r * 0.56, 0.62 + sin(t * 4) * 0.26)
}
function draw(t: number) {
  characters(
    reduce.matches ? 0 : t,
    (reduce.matches && s[Slot.TICK] % 5 === 0) ||
      (!!s[Slot.RESULT] && !fragments[0].length && !fragments[1].length),
  )
  if (finale && sinceHit() >= 0.4) return finale.draw(sinceHit())
  board.clearRect(0, 0, W, H)
  board.save()
  if (shake) board.translate(sin(s[Slot.TICK] * 13) * shake, cos(s[Slot.TICK] * 8) * shake)
  board.drawImage(map.canvas, 0, 0)
  if (mode === 'intro' && introTime < 1.18) {
    // The arena only shows through once the split starts fading.
    faceOff()
    board.restore()
    return
  }
  board.drawImage(smears.canvas, 0, 0)
  if (s[Slot.ARENA]) drawArena(t)
  if (s[PULSE] || s[SQUEEZE] > 0) perimeter(t)
  for (const p of cells) {
    const x = X(p),
      y = Y(p)
    if (edgeTime(p) <= 0 && !s[FUSE + p]) continue
    if (s[TILE + p]) {
      const phase = noise(p * 17) * 55 + t * 1.8
      const peak = clip(1 - abs((phase % 9) - 4.5) * 3)
      if (peak) glint(board, x - 48 + 24 * peak, y - 55, peak * 0.88, s[TILE + p] === 1)
    } else if (s[FUSE + p] > 0) bead(p, t)
    else if (s[DROP + p] && s[FIRE + p] === 0) pickup(p, t)
  }
  imminentLanes()
  effects(t)
  const human = position(YOU),
    rival = position(CPU)
  const dx = abs(human[0] - rival[0]),
    dy = abs(human[1] - rival[1])
  const overlap = sqrt(clip(1 - Math.hypot(dx, dy) / 96))
  const horizontal = dx === dy ? s[CPU + Actor.FACING] % 2 === 0 : dx > dy
  if (mode === 'intro') faceOff()
  else {
    actor(CPU, t, rival, overlap, horizontal)
    actor(YOU, t, human, overlap, horizontal)
  }
  labels()
  board.restore()
}
