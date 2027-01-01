import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import {
  stateWords,
  maxTicks,
  newRound,
  recordInput,
  playback,
  finishRound,
  encodeMatch,
  decodeMatch,
} from './web/replay.ts'
const module = new WebAssembly.Module(readFileSync('web/duel.wasm'))
function engine() {
  const w = new WebAssembly.Instance(module).exports as import('./web/engine.ts').Engine
  w.__wasm_call_ctors?.()
  const ptr = w.blood_alloc(stateWords * 4, 16) >>> 0
  assert(ptr !== 0)
  return {
    state: new Int32Array(w.memory.buffer, ptr, stateWords),
    bytes: Buffer.from(w.memory.buffer, ptr, stateWords * 4),
    reset: ({ seed, arena, startScore }: ReturnType<typeof newRound>) =>
      w.duel_start(ptr, stateWords, seed, arena, startScore),
    step: (d: number, b: number) => w.duel_step(ptr, stateWords, d, b),
  }
}
const live = engine(),
  replay = engine(),
  s = live.state
// Independent sparring partner. It sees every fuse, queues one move per
// tile and weighs cover, proximity and pickups. Use for relative comparisons.
let dirs = [0, -15, 1, 15, -1]
function dist(a: number, b: number) {
  return Math.abs((a % 15) - (b % 15)) + Math.abs(Math.floor(a / 15) - Math.floor(b / 15))
}
function move(seed: number) {
  const danger = new Int32Array(165)
  let pos = s[8],
    enemy = s[20]
  function warn(p: number, length: number) {
    danger[p] = 1
    for (const d of dirs.slice(1))
      for (let i = 1; i <= length; i++) {
        let q = p + d * i
        if (s[40 + q]) break
        danger[q] = 1
      }
  }
  for (let p = 0; p < 165; p++) if (s[210 + p]) warn(p, s[550 + p])
  // Treat the flashing rim like a fuse. Avoid returning to the closed
  // lanes even while fleeing a nearer blast.
  const closed = new Set()
  if (s[4] || s[7]) {
    for (let p = 16; p <= 148; p++) {
      const remaining = s[4] ? s[1570 + p] - s[4] : s[1570 + p] === 300 ? s[7] : Infinity
      if (remaining <= 120) danger[p] = 1
      if (remaining <= 9) closed.add(p)
    }
  }
  let bomb =
    !danger[pos] && !s[15] && (dist(pos, enemy) < 4 || dirs.slice(1).some((d) => s[pos + 40 + d] === 2))
  if (bomb && !s[210 + pos]) warn(pos, s[14] ? 4 : 2)
  let list = [[pos, 0, 0]],
    seen = new Set([pos]),
    best = -1000,
    act = 0
  for (const [p, d, n] of list) {
    if (!danger[p]) {
      let v = danger[pos]
        ? -n * 5 - dist(enemy, p) * 0.2
        : -dist(enemy, p) * 2 -
          n * 0.8 +
          (s[1060 + p] ? 4 : 0) +
          Math.sin(seed * 0.339 + s[0] * 2 + p * 4) * 1.3
      if (v > best) {
        best = v
        act = d
      }
    }
    for (let i = 1; i <= 4; i++) {
      let q = p + dirs[i]
      if (
        seen.has(q) ||
        closed.has(q) ||
        s[40 + q] ||
        s[210 + q] ||
        s[720 + q] ||
        (!danger[pos] && danger[q])
      )
        continue
      seen.add(q)
      list.push([q, d || i, n + 1])
    }
  }
  return [act, +bomb]
}
const arena = Number(process.argv[3] ?? 0)
assert(Number.isInteger(arena) && arena >= 0 && arena <= 3)
const count = Number(process.argv[2] ?? 256)
assert(Number.isInteger(count) && count > 0 && count <= 65536)
const outcomes = [0, 0, 0, 0]
let ticks = 0,
  kicks = 0
const frames = Buffer.alloc(maxTicks * live.bytes.length)
for (let i = 0; i < count; i++) {
  const seed = (i * 7919) & 65535
  const round = newRound(seed, arena, arena * 250)
  live.reset(round)
  for (let t = 0; t < maxTicks && !s[2]; t++) {
    const [d, b] = t % 9 ? [0, 0] : move(seed)
    recordInput(round, t, d, b)
    live.step(d, b)
    live.bytes.copy(frames, t * live.bytes.length)
    if (s[18] || s[30]) kicks++
  }
  assert(s[2], 'unfinished duel ' + seed)
  const nextArena = s[2] === 1 ? (arena + 1) % 4 : arena
  assert.equal(s[31], nextArena)
  assert.equal(s[32], s[2] !== 1 ? round.startScore : nextArena === 0 ? 0 : s[1])
  finishRound(round, s)
  const saved = encodeMatch('test', [round])
  assert.equal(decodeMatch(saved, 'wrong'), null)
  const [copy] = decodeMatch(saved, 'test')!
  const next = playback(copy)
  replay.reset(copy)
  for (let t = 0; t < copy.ticks; t++) {
    replay.step(...next(t))
    const offset = t * live.bytes.length
    assert(
      replay.bytes.equals(frames.subarray(offset, offset + live.bytes.length)),
      'desync seed ' + seed + ' tick ' + (t + 1),
    )
  }
  outcomes[s[2]]++
  ticks += s[0]
}
console.log(
  'Arena',
  arena,
  count,
  'duels and replays,',
  ticks,
  'identical ticks,',
  kicks,
  'kicks,',
  outcomes.slice(1).join('/'),
  'bot/CPU/draw, mean',
  (ticks / (60 * count)).toFixed(2),
  'seconds',
)
