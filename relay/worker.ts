import * as Effect from 'effect/Effect'
import { maxTicks } from '../web/commands.ts'
import { readPlayer, type RelayMessage, type Invitation } from '../web/protocol.ts'
import { DurableObject } from 'cloudflare:workers'

interface Env {
  INVITES: RateLimit
}
interface Room {
  keys: string[]
  invite: string
  rules: string
  round: number
  seed: number
  phase: 'waiting' | 'sync' | 'running' | 'done'
  until: number
  reconnect: boolean
}
interface Seat {
  id: number
  next: number
  synced: number
  probeAt: number
  samples: number
  rtt: number
  finish: string
  rematch: boolean
  since: number
  count: number
}

const id = () => crypto.randomUUID().replaceAll('-', '')
const secret = /^[0-9a-f]{32}$/
const version = /^[0-9a-f]{16}$/
const board = () => crypto.getRandomValues(new Uint16Array(1))[0]
const deny = (status = 403) => new Response(null, { status })
const send = (socket: WebSocket, ...data: RelayMessage) => socket.send(JSON.stringify(data))
const seat = (socket: WebSocket): Seat => socket.deserializeAttachment()

// Keep expected binding failures in the invitation effect. Retrying a
// partially completed booking could create a second room.
function route(req: Request, env: Env, ctx: ExecutionContext) {
  return Effect.gen(function* () {
    const url = new URL(req.url)
    // Cloudflare also sends unmatched static paths to this Worker.
    if (url.pathname !== '/duels' && !url.pathname.startsWith('/duels/')) return deny(404)
    if (req.headers.get('Origin') !== url.origin) return deny()
    const creating = url.pathname === '/duels' && req.method === 'POST'
    const name = url.pathname.split('/')[2]
    if (
      !creating &&
      !(
        req.method === 'GET' &&
        url.pathname === '/duels/' + name &&
        secret.test(name) &&
        req.headers.get('Upgrade')?.toLowerCase() === 'websocket'
      )
    )
      return deny(404)

    const key = req.headers.get('CF-Connecting-IP') || 'local'
    const allowance = yield* Effect.tryPromise({
      try: () => env.INVITES.limit({ key }),
      catch: () => ({ _tag: 'LimiterUnavailable' }) as const,
    })
    if (!allowance.success) return deny(429)
    const rooms = ctx.exports.Duel
    const unavailable = () => ({ _tag: 'RoomUnavailable' }) as const
    if (!creating)
      return yield* Effect.tryPromise({ try: () => rooms.getByName(name).fetch(req), catch: unavailable })
    const rules = req.headers.get('X-Bloodman') || ''
    if (!version.test(rules)) return deny(400)
    const room = id()
    const credentials = yield* Effect.tryPromise({
      try: () => rooms.getByName(room).book(rules),
      catch: unavailable,
    })
    return Response.json({ room, ...credentials } satisfies Invitation, {
      headers: { 'cache-control': 'no-store' },
    })
  })
}

export default {
  fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return Effect.runPromise(
      route(req, env, ctx).pipe(
        Effect.catchTags({
          LimiterUnavailable: () => Effect.succeed(deny(503)),
          RoomUnavailable: () => Effect.succeed(deny(503)),
        }),
      ),
    )
  },
}

// Only invitation and lifecycle state go to SQLite. Each live socket keeps
// its own cursor across hibernation. Input history stays on the two devices.
export class Duel extends DurableObject<Env> {
  private get room() {
    return this.ctx.storage.kv.get<Room>('room')
  }
  private save(room: Room) {
    this.ctx.storage.kv.put('room', room)
  }
  private sockets() {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN)
  }
  private schedule(room: Room, ms: number) {
    room.until = Date.now() + ms
    this.save(room)
    this.ctx.waitUntil(this.ctx.storage.setAlarm(room.until))
  }

  async book(rules: string) {
    if (this.room) throw Error('Already booked')
    const host = id(),
      invite = id()
    this.schedule(
      { keys: [host], invite, rules, round: 0, seed: board(), phase: 'waiting', reconnect: false, until: 0 },
      300_000,
    )
    return { host, invite }
  }

  async fetch(req: Request) {
    const room = this.room
    if (!room || room.until <= Date.now()) return deny(410)
    // Credentials travel in the handshake, never in the request URL.
    const [protocol, rules, key, invite, ...rest] = (req.headers.get('Sec-WebSocket-Protocol') || '').split(
      /,\s*/,
    )
    if (protocol !== 'bloodman' || rules !== room.rules || !secret.test(key) || rest.length) return deny()
    let player = room.keys.indexOf(key)
    if (player === -1) {
      if (!room.invite || invite !== room.invite || !this.sockets().length) return deny()
      player = 1
      room.keys.push(key)
      room.invite = ''
    }
    if (this.sockets().some((ws) => seat(ws).id === player)) return deny(409)
    const [client, socket] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(socket)
    socket.serializeAttachment({
      id: player,
      next: 0,
      synced: -1,
      probeAt: 0,
      samples: 0,
      rtt: 0,
      finish: '',
      rematch: false,
      since: Date.now(),
      count: 0,
    } satisfies Seat)
    send(socket, 'seat', player)
    if (this.sockets().length === 2) this.sync(room)
    else this.save(room)
    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: { 'Sec-WebSocket-Protocol': 'bloodman' },
    })
  }

  private sync(room: Room, hold = false) {
    // Fresh rounds acknowledge sync after the local VS animation. A
    // reconnect skips the animation and reports a confirmed tick instead.
    room.phase = 'sync'
    this.schedule(room, room.reconnect ? 15_000 : 30_000)
    for (const ws of this.sockets()) {
      const a = seat(ws)
      a.synced = -1
      a.probeAt = Date.now()
      a.samples = 0
      ws.serializeAttachment(a)
      send(ws, 'sync', room.round, room.seed, room.reconnect, hold ? 'hold' : true)
    }
  }

  private start(room: Room, offset: number) {
    room.phase = 'running'
    const reconnect = room.reconnect
    room.reconnect = false
    this.schedule(room, 180_000)
    const sockets = this.sockets()
    const seats = sockets.map(seat).sort((a, b) => a.id - b.id)
    const timing: [number, number] | undefined = seats.every((a) => a.samples)
      ? [seats[0].rtt, seats[1].rtt]
      : undefined
    for (const ws of sockets) {
      const a = seat(ws)
      a.next = offset
      a.finish = ''
      a.rematch = false
      ws.serializeAttachment(a)
      if (timing) send(ws, 'go', room.round, room.seed, offset, reconnect, timing)
      else send(ws, 'go', room.round, room.seed, offset, reconnect)
    }
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    const room = this.room
    if (!room || room.until <= Date.now()) return this.end('Expired')
    const a = seat(ws)
    if (Date.now() - a.since >= 1000) {
      a.since = Date.now()
      a.count = 0
    }
    const reject = () => this.end('Invalid input')
    if (++a.count > 96) return reject()
    const data = readPlayer(message)
    if (!data) return reject()
    const [op, round, at, arg] = data
    if (op === 'leave') return this.end('Player left')
    ws.serializeAttachment(a)
    const peer = this.sockets().find((other) => seat(other).id !== a.id)
    // Ignore commands already in transit when a connection disappears.
    if (!peer || room.phase === 'waiting') return
    const b = seat(peer)
    if (round !== room.round) return reject()
    if (room.phase === 'sync') {
      // The still-connected peer can have queued input from just before
      // the disconnect. Its sync response is the boundary on this socket.
      if (room.reconnect && a.synced === -1 && ['keys', 'end', 'echo', 'hold'].includes(op)) return
      // Time three immediate echoes during the intro. Keep the quickest so
      // rendering a slow frame cannot give one player a lasting head start.
      if (op === 'echo' && !room.reconnect && a.synced < 0) {
        if (at !== a.samples || a.samples >= 3) return reject()
        const now = Date.now()
        const ms = Math.max(0, now - a.probeAt)
        a.rtt = a.samples ? Math.min(a.rtt, ms) : ms
        a.probeAt = now
        a.samples++
        ws.serializeAttachment(a)
        if (a.samples < 3) send(ws, 'echo', room.round, a.samples)
        return
      }
      if (op !== 'sync' || (!room.reconnect && at !== 0) || a.synced >= 0) return reject()
      if (room.reconnect) {
        a.rtt = Math.max(0, Date.now() - a.probeAt)
        a.samples = 1
      }
      a.synced = at
      ws.serializeAttachment(a)
      if (b.synced >= 0) this.start(room, Math.min(at, b.synced))
      return
    }
    if (room.phase === 'done') {
      if (op !== 'again' || a.rematch) return reject()
      a.rematch = true
      ws.serializeAttachment(a)
      if (b.rematch) {
        room.round++
        room.seed = board()
        this.sync(room)
      } else send(peer, 'again')
      return
    }
    // A long gap on an open socket uses the same ordered barrier as a
    // reconnect. Do not rewind a result already submitted by either seat.
    if (op === 'hold') {
      if (a.finish || b.finish) return
      room.reconnect = true
      this.sync(room, true)
      return
    }
    if (a.finish) return reject()
    if (op === 'keys' && at === a.next) {
      a.next += arg.length
      if (a.next > maxTicks || a.next > b.next + 36) return reject()
      ws.serializeAttachment(a)
      send(peer, 'keys', round, at, arg)
    } else if (op === 'end' && at > 0 && at <= Math.min(a.next, b.next)) {
      a.finish = at + '-' + arg
      ws.serializeAttachment(a)
      if (b.finish) {
        if (b.finish !== a.finish) return this.end('Out of sync')
        room.phase = 'done'
        this.schedule(room, 120_000)
        for (const player of this.sockets()) send(player, 'done')
      }
    } else reject()
  }

  private end(reason: string) {
    this.ctx.storage.kv.delete('room')
    this.ctx.waitUntil(this.ctx.storage.deleteAlarm())
    for (const socket of this.sockets()) socket.close(4000, reason)
  }

  webSocketClose(ws: WebSocket) {
    const room = this.room
    if (!room) return
    const remaining = this.sockets().filter((other) => other !== ws)
    if (!remaining.length && room.keys.length === 1) return this.end('Closed')
    if (room.phase === 'done') return this.end('Player left')
    room.phase = 'waiting'
    room.reconnect = true
    this.schedule(room, 15_000)
    for (const other of remaining) send(other, 'wait')
  }

  webSocketError(ws: WebSocket) {
    this.webSocketClose(ws)
  }
  async alarm() {
    const room = this.room
    if (room && room.until <= Date.now()) this.end('Expired')
    else if (room) await this.ctx.storage.setAlarm(room.until)
  }
}
