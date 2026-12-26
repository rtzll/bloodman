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

// Use only fake browser capabilities. Cancelling native share is distinct
// from a missing or denied API, which should still offer the same link.
const calls: string[] = []
const link = 'https://example.test/#duel=sample'
let shareError: DOMException | undefined
let clipboardBlocked = false
Object.defineProperty(globalThis, 'navigator', {
  value: {
    share: async ({ url }: ShareData) => {
      calls.push('share ' + url)
      if (shareError) throw shareError
    },
    clipboard: {
      writeText: async (text: string) => {
        calls.push('copy ' + text)
        if (clipboardBlocked) denied()
      },
    },
  },
})
Object.defineProperty(globalThis, 'window', {
  value: { prompt: (label: string, text: string) => calls.push(label + ' ' + text) },
})
const invite = Platform.share(link, 'Invite')
assert.equal(calls.length, 0)
assert.equal(await Platform.runPromise(invite), 'shared')
assert.deepEqual(calls.splice(0), ['share ' + link])
shareError = new DOMException('Cancel', 'AbortError')
assert.equal(await Platform.runPromise(invite), 'cancelled')
assert.deepEqual(calls.splice(0), ['share ' + link])
shareError = new DOMException('Denied', 'NotAllowedError')
assert.equal(await Platform.runPromise(invite), 'copied')
assert.deepEqual(calls.splice(0), ['share ' + link, 'copy ' + link])
clipboardBlocked = true
assert.equal(await Platform.runPromise(invite), 'manual')
assert.deepEqual(calls.splice(0), ['share ' + link, 'copy ' + link, 'Invite ' + link])
assert.equal(await Platform.runPromise(Platform.copy(link, 'Replay')), 'manual')
assert.deepEqual(calls.splice(0), ['copy ' + link, 'Replay ' + link])
console.log('Native sharing, cancellation, clipboard fallback and manual copying passed')
