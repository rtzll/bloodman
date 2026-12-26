import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as Result from 'effect/Result'

type Key = 'bloodmanBest' | 'bloodmanSound' | 'bloodmanArena' | 'bloodmanReplay'
type Capability = 'Clipboard' | 'Share' | 'Audio'
const unavailable =
  <K extends Capability>(capability: K) =>
  (cause: unknown) =>
    ({ _tag: capability, cause }) as const

// A denied browser capability must never interrupt a duel. Handle each
// expected failure at the boundary, leaving defects visible to the caller.
export function load(key: Key) {
  return Result.getOrNull(Result.try(() => localStorage.getItem(key)))
}

export function save(key: Key, value: string) {
  return Result.isSuccess(Result.try(() => localStorage.setItem(key, value)))
}

const arena = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 3 }))
const score = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 999999 }))
const checkpoint = Schema.decodeUnknownResult(
  Schema.fromJsonString(Schema.Union([arena, Schema.Struct({ arena, score })])),
)
export function progress() {
  const saved = Result.getOrNull(checkpoint(load('bloodmanArena')))
  // The original save format only contained the arena number.
  return typeof saved === 'number' ? { arena: saved, score: 0 } : saved ?? { arena: 0, score: 0 }
}

export function link(fragment: string) {
  if (fragment.length > 1_333_336) return null
  return Result.getOrNull(Result.try(() => atob(fragment)))
}

export function copy(text: string, label: string) {
  return Effect.runPromise(
    Effect.tryPromise({
      try: () => navigator.clipboard.writeText(text),
      catch: unavailable('Clipboard'),
    }).pipe(
      Effect.match({
        onSuccess: () => true,
        onFailure: () => {
          window.prompt(label, text)
          return false
        },
      }),
    ),
  )
}

export function share(url: string) {
  return Effect.runPromise(
    Effect.tryPromise({
      try: () => navigator.share({ title: 'Bloodman', url }),
      catch: unavailable('Share'),
    }).pipe(
      Effect.match({
        onSuccess: () => 'shared' as const,
        onFailure: ({ cause }) =>
          cause instanceof DOMException && cause.name === 'AbortError'
            ? ('cancelled' as const)
            : ('copy' as const),
      }),
    ),
  )
}

export function audioContext() {
  return Result.getOrNull(Result.try(() => new AudioContext({ latencyHint: 'interactive' })))
}

export function changeAudio(action: () => Promise<void>) {
  return Effect.runPromise(
    Effect.tryPromise({ try: action, catch: unavailable('Audio') }).pipe(Effect.isSuccess),
  )
}
