import { gamePage } from './pack.ts'
import { Actor, Slot, stateWords } from './web/snapshot.ts'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

// Catch drift on the Blood side even when CI uses the checked-in Wasm.
const offsets = new Map<string, number>()
const snapshotSource = readFileSync('engine/snapshot.blood', 'utf8')
for (const [, field, word] of snapshotSource.matchAll(/^priv const (\w+): u64 = (\d+)$/gm))
  offsets.set(field, Number(word))
for (const [field, word] of Object.entries({ ...Slot, ...Actor, STATE_WORDS: stateWords }))
  assert.equal(offsets.get(field), word, 'Blood snapshot field ' + field)

const bytes = readFileSync('web/duel.wasm')
const w = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports as import('./web/engine.ts').Engine
w.__wasm_call_ctors?.()
const ptr = w.blood_alloc(stateWords * 4, 16) >>> 0,
  audio = w.blood_alloc(36000 * 4, 16) >>> 0
assert(ptr !== 0 && audio !== 0)
const s = new Int32Array(w.memory.buffer, ptr, stateWords)
const reset = (seed: number) => w.duel_reset(ptr, s.length, seed)
const tick = (move = 0, bomb = 0) => w.duel_step(ptr, s.length, move, bomb)
const page = readFileSync('index.html', 'utf8')
assert(page.includes(bytes.toString('base64')))
assert(!page.includes('.wasm"'))
assert(!page.includes('qr.js'))
const hosted = gamePage(true)
// A compiler upgrade can change the Wasm hash without changing a single tick.
// Compare both engines before marking a new build compatible in pack.ts.
for (const build of [page, hosted])
  assert(build.includes('const rules="9fc9774cbef5d3aa"'), 'Replay rules changed')
assert(hosted.includes('const duelRules="d830bd88b9623e8b"'), 'Duel handshake changed')
assert(!hosted.includes(bytes.toString('base64')))
assert(!hosted.includes('getModuleCount'))
assert(hosted.includes('Bloodman.startHosted(engineDownload,boot)'))
assert(page.includes('data:image/svg+xml;base64,' + readFileSync('web/favicon.svg').toString('base64')))
assert(page === gamePage(), 'Repack the offline page with just pack')
assert(!page.includes('new WebSocket('))
assert(!page.includes('<script src='))
for (const notice of [
  'LICENSE',
  'node_modules/effect/LICENSE',
  'THIRD_PARTY_NOTICES.txt',
  'assets/OpenMono-OFL.txt',
  'assets/Rose-LICENSE.txt',
  'assets/Blood-sounds-LICENSE.txt',
]) {
  assert(page.includes(readFileSync(notice, 'utf8')), 'Missing notice in index.html: ' + notice)
}
const cells = Array.from({ length: 117 }, (_, i) => 16 + (i % 13) + 15 * Math.floor(i / 13))
const dirs = [-15, 1, 15, -1]
// Independent check using the cost of the cheapest path to each square.
// A short queue is enough because only costs 0, 1 and 2 can be accepted.
const q = new Int32Array(500),
  cost = new Uint8Array(165)
let boards = new Set(),
  counts = [0, 0, 0]
const total = 65536
for (let seed = 0; seed < total; seed++) {
  reset(seed)
  let boxes = 0,
    id = 0n
  for (let p of cells) {
    const type = s[40 + p]
    assert.equal(type, s[40 + 164 - p])
    assert.equal(s[1060 + p], s[1060 + 164 - p])
    if (p !== 82 && type !== 2) assert.equal(s[1060 + p], 0)
    assert.equal(type === 1, (p % 15) % 2 === 0 && Math.floor(p / 15) % 2 === 0)
    if (type === 2) {
      boxes++
      if (p < 82) id |= 1n << BigInt(p)
      for (let d of [1, 15]) assert(!(s[40 + p + d] === 2 && s[40 + p + d * 2] === 2))
    }
  }
  boards.add(id)
  assert([24, 26, 28].includes(boxes))
  for (let p of [16, 17, 18, 31, 33, 46, 47, 48, 67, 81, 82, 83, 97]) assert.equal(s[40 + p], 0)
  assert.equal(s[1060 + 82], 1)
  assert.deepEqual(
    [19, 49, 61, 63].map((p) => s[1060 + p]).sort((a, b) => a - b),
    [0, 1, 2, 3],
  )
  assert.equal(s[11], 1)
  assert.equal(s[23], 1)
  q[0] = 16
  cost.fill(255)
  cost[16] = 0
  let end = 1
  for (let i = 0; i < end; i++) {
    const p = q[i]
    for (const d of dirs) {
      const k = p + d,
        v = s[40 + k]
      if (v === 1) continue
      const next = cost[p] + Number(v === 2)
      if (next <= 2 && next < cost[k]) {
        cost[k] = next
        q[end++] = k
      }
    }
  }
  let free = 0
  for (let p of cells) if (cost[p] === 0) free++
  assert(free >= 9 && free <= 22)
  assert([1, 2].includes(cost[82]))
  counts[cost[82]]++
}
console.log(
  total,
  'seeds,',
  boards.size,
  'unique maps,',
  counts[1],
  'one-break and',
  counts[2],
  'two-break center routes',
)
assert(boards.size > 63000)
let seconds = []
for (let i = 0; i < 512; i++) {
  const seed = (i * 7919) % 65536
  reset(seed)
  for (let t = 0; t < 5400 && !s[2]; t++) tick()
  assert.equal(s[2], 2, 'stationary player should lose on seed ' + seed)
  seconds.push(s[0] / 60)
  const frozen = s.slice()
  tick(2, 1)
  assert.deepEqual(s, frozen)
}
console.log(
  '512 stationary opponents defeated in',
  Math.min(...seconds),
  'to',
  Math.max(...seconds),
  'seconds',
)
const wave = new Float32Array(w.memory.buffer, audio, 36000)
for (let i = 0; i < 9; i++) {
  w.duel_voice(audio, 36000, i)
  assert(wave.every((x) => Number.isFinite(x) && Math.abs(x) <= 1))
  assert(wave.some((x) => Math.abs(x) > 0.1))
  assert(wave[0] === 0 && wave.at(-1) === 0)
}
console.log('9 audio signals and offline package passed')
