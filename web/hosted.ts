import * as Effect from 'effect/Effect'

// This module is built separately. A failed download leaves Copy and
// Share available and must never fail the room connection.
export function loadQR() {
  const url = './qr.js'
  return Effect.runPromise(
    Effect.tryPromise({
      try: (): Promise<typeof import('./qr.ts')> => import(url),
      catch: (cause) => ({ _tag: 'QrUnavailable', cause }) as const,
    }).pipe(Effect.timeout(10000), Effect.orElseSucceed(() => null)),
  )
}

// Only the hosted build has an engine request. Keep a slow or failed
// download out of the game loop and preserve the invitation on retry.
export function startHosted(download: Promise<Response>, boot: (engine: WebAssembly.Instance) => void) {
  const status = document.getElementById('startup')!
  const load = Effect.tryPromise({
    try: () => WebAssembly.instantiateStreaming(download),
    catch: (cause) => ({ _tag: 'EngineUnavailable', cause }) as const,
  })
  return Effect.runPromise(
    load.pipe(
      Effect.timeout(15000),
      Effect.match({
        onSuccess: ({ instance }) => {
          status.remove()
          boot(instance)
        },
        onFailure: () => {
          status.querySelector('span')!.textContent = 'Couldn’t load Bloodman.'
          const retry = status.querySelector('button')!
          retry.hidden = false
          retry.onclick = () => location.reload()
        },
      }),
    ),
  )
}
