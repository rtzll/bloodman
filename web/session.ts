import * as Effect from 'effect/Effect'
import * as FiberMap from 'effect/FiberMap'
import * as Result from 'effect/Result'
import { readInvitation, readRelay, type PlayerMessage, type RelayMessage } from './protocol.ts'

export type SyncIssue = 'MissingInputs' | 'InvalidSequence' | 'UnexpectedRound' | 'InvalidMessage'

type Credentials = { room: string; key: string; ticket?: string }
type Failure =
  | {
      _tag: 'RelayUnavailable' | 'RateLimited' | 'InviteUnavailable' | 'ConnectionLost' | 'SeatUnavailable'
    }
  | { _tag: 'OutOfSync'; reason: SyncIssue }
  | { _tag: 'Ended'; reason: string }

const messages = {
  RelayUnavailable: 'Relay unavailable',
  RateLimited: 'Try again in a minute',
  InviteUnavailable: 'Invite unavailable',
  ConnectionLost: 'Connection lost',
  OutOfSync: 'Out of sync',
  SeatUnavailable: 'Seat unavailable',
} satisfies Record<Exclude<Failure['_tag'], 'Ended'>, string>

export interface Channel {
  send(...packet: PlayerMessage): void
  interrupt(): void
  waitingLabel(action: () => void): void
}
interface Options {
  rules: string
  guest?: Credentials
  onOpen(channel: Channel): void
  onInvitation(fragment: string): void
  onWait(): void
  onPacket(...packet: RelayMessage): void | SyncIssue
  canResume(): boolean
  playing(): boolean
}
export interface Network {
  create(rules: string, signal: AbortSignal): Promise<Pick<Response, 'ok' | 'status' | 'json'>>
  open(
    room: string,
    protocols: string[],
  ): Pick<WebSocket, 'readyState' | 'onmessage' | 'onclose' | 'send' | 'close'>
  visibility: Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>
}

function book(rules: string, net: Network) {
  const unavailable = () => ({ _tag: 'RelayUnavailable' }) as const
  return Effect.gen(function* () {
    const response = yield* Effect.tryPromise({
      try: (signal) => net.create(rules, signal),
      catch: unavailable,
    })
    if (!response.ok)
      return yield* Effect.fail(response.status === 429 ? ({ _tag: 'RateLimited' } as const) : unavailable())
    const body: unknown = yield* Effect.tryPromise({ try: () => response.json(), catch: unavailable })
    const info = yield* readInvitation(body).pipe(Effect.mapError(unavailable))
    return { room: info.room, key: info.host, fragment: '#duel=' + info.room + '.' + info.invite }
  }).pipe(
    Effect.timeout(8000),
    Effect.catchTag('TimeoutError', () => Effect.fail(unavailable())),
  )
}

// The scope owns the seat, including its replacement sockets. A transport
// interruption keeps the same key and the original 15-second deadline.
export function duelSession(options: Options, net: Network): Effect.Effect<never, Failure> {
  return Effect.scoped(
    Effect.gen(function* () {
      const host = options.guest ? undefined : yield* book(options.rules, net)
      const { room, key } = options.guest ?? host!
      let ticket = options.guest?.ticket
      const visibility = net.visibility
      let socket: ReturnType<Network['open']> | undefined
      let connected = false
      let recovering = false
      let closed = false
      type Timer = 'retry' | 'handshake' | 'deadline' | 'label'
      // Reusing a key replaces that timer. The session scope cancels all
      // remaining work, including timers started by socket callbacks.
      const timers = yield* FiberMap.make<Timer, void, never>()
      const schedule = yield* FiberMap.runtime(timers)()
      function cancel(id: Timer) {
        Effect.runFork(FiberMap.remove(timers, id))
      }
      function after(id: Timer, ms: number, action: () => void) {
        schedule(
          id,
          Effect.sleep(ms).pipe(
            Effect.map(() => {
              if (!closed) action()
            }),
          ),
        )
      }
      function detach(leave: boolean) {
        cancel('handshake')
        const previous = socket
        socket = undefined
        if (!previous) return
        previous.onmessage = previous.onclose = null
        if (leave && previous.readyState === 1) Result.try(() => previous.send('["leave"]'))
        previous.close()
      }

      let unsubscribe: (() => void) | undefined
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          closed = true
          unsubscribe?.()
          detach(true)
        }),
      )

      return yield* Effect.callback<never, Failure>((resume) => {
        function fail(error: Failure) {
          if (closed) return
          closed = true
          resume(Effect.fail(error))
        }
        function wait() {
          if (recovering || closed) return
          recovering = true
          cancel('label')
          options.onWait()
          after('deadline', 15000, () => fail({ _tag: 'ConnectionLost' }))
        }
        function interrupt() {
          if (closed) return
          wait()
          // The relay can release a seat before the old close event arrives.
          detach(false)
          if (!visibility.hidden) after('retry', 650, connect)
        }
        function visibilityChanged() {
          if (visibility.hidden && options.playing() && !recovering) interrupt()
          else if (!visibility.hidden && recovering && !socket) connect()
        }
        function connect() {
          if (closed || socket || (recovering && visibility.hidden)) return
          cancel('retry')
          const opened = Result.try(() =>
            net.open(room, ['bloodman', options.rules, key, ...(ticket ? [ticket] : [])]),
          )
          if (Result.isFailure(opened)) return fail({ _tag: 'RelayUnavailable' })
          const ws = opened.success
          socket = ws
          after('handshake', 8000, () => fail({ _tag: 'RelayUnavailable' }))
          ws.onclose = (event) => {
            if (closed || socket !== ws) return
            if (event.code === 4000) return fail({ _tag: 'Ended', reason: event.reason || 'Duel ended' })
            if (!connected || !options.canResume())
              return fail({ _tag: options.guest ? 'InviteUnavailable' : 'ConnectionLost' })
            interrupt()
          }
          ws.onmessage = (event) => {
            if (closed || socket !== ws || ws.readyState !== 1) return
            const packet = readRelay(event.data)
            if (!packet) return fail({ _tag: 'OutOfSync', reason: 'InvalidMessage' })
            if (packet[0] === 'seat') {
              if (packet[1] !== Number(!!options.guest)) return fail({ _tag: 'SeatUnavailable' })
              cancel('handshake')
              if (!connected && host) options.onInvitation(host.fragment)
              connected = true
              ticket = undefined
              return
            }
            if (packet[0] === 'wait') return wait()
            if (packet[0] === 'sync' && packet[4] === 'hold' && !recovering)
              after('deadline', 4000, interrupt)
            if (packet[0] === 'go') {
              recovering = false
              cancel('deadline')
              cancel('label')
            }
            const delivered = Result.try(() => options.onPacket(...packet))
            if (Result.isFailure(delivered)) {
              // Keep unexpected rendering or Wasm defects distinct from malformed input.
              closed = true
              return resume(Effect.die(delivered.failure))
            }
            if (delivered.success) fail({ _tag: 'OutOfSync', reason: delivered.success })
          }
        }
        visibility.addEventListener('visibilitychange', visibilityChanged)
        unsubscribe = () => visibility.removeEventListener('visibilitychange', visibilityChanged)
        options.onOpen({
          send(...packet) {
            const ws = socket
            if (closed || ws?.readyState !== 1) return
            if (Result.isFailure(Result.try(() => ws.send(JSON.stringify(packet))))) interrupt()
          },
          interrupt,
          waitingLabel: (action) => after('label', 500, action),
        })
        connect()
      })
    }),
  )
}

export function startDuel(options: Options, stop: (message: string) => void) {
  const session = duelSession(options, {
    create: (rules, signal) => fetch('/duels', { method: 'POST', headers: { 'X-Bloodman': rules }, signal }),
    open(room, protocols) {
      const url = new URL('/duels/' + room, location.href)
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
      return new WebSocket(url, protocols)
    },
    visibility: document,
  })
  return Effect.runCallback(
    session.pipe(
      Effect.catch((error) =>
        Effect.sync(() => stop(error._tag === 'Ended' ? error.reason : messages[error._tag])),
      ),
      Effect.catchDefect((defect) =>
        Effect.sync(() => {
          console.error(defect)
          stop('Duel ended')
        }),
      ),
    ),
  )
}
