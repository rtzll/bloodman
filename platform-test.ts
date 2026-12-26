import assert from 'node:assert/strict'
import * as Platform from './web/platform.ts'

// The browser may deny access even when reading the storage object itself.
const values = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  },
})
assert.equal(Platform.load('bloodmanBest'), null)
assert(Platform.save('bloodmanBest', '150'))
assert.equal(Platform.load('bloodmanBest'), '150')
assert.deepEqual(Platform.progress(), { arena: 0, score: 0 })
for (const [saved, arena, score] of [
  ['2', 2, 0],
  ['{"arena":3,"score":960}', 3, 960],
  ['garbage', 0, 0],
  ['42', 0, 0],
  ['{"arena":0,"score":-1}', 0, 0],
] as const) {
  Platform.save('bloodmanArena', saved)
  assert.deepEqual(Platform.progress(), { arena, score })
}

const denied = () => {
  throw new DOMException('Denied', 'SecurityError')
}
Object.defineProperty(globalThis, 'localStorage', { get: denied })
assert.equal(Platform.save('bloodmanBest', '389'), false)
assert.equal(Platform.load('bloodmanBest'), null)
assert.deepEqual(Platform.progress(), { arena: 0, score: 0 })
assert.equal(Platform.link(btoa('example')), 'example')
assert.equal(Platform.link('%%!'), null)
assert.equal(Platform.link('A'.repeat(1_333_337)), null)
Object.defineProperty(globalThis, 'AudioContext', { get: denied })
assert.equal(Platform.audioContext(), null)
console.log('Saved progress, blocked storage and audio, and replay link decoding passed')
