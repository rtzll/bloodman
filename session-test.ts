import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import * as Effect from 'effect/Effect'
import * as Fiber from 'effect/Fiber'
import * as TestClock from 'effect/testing/TestClock'
import { duelSession, type Channel, type Network } from './web/session.ts'
import type { RelayMessage } from './web/protocol.ts'

// Drive the actual session. Only the browser and the network are simulated.
class PageVisibility extends EventTarget {
  hidden = false
  set(hidden: boolean) {
    this.hidden = hidden
    this.dispatchEvent(new Event('visibilitychange'))
  }
}

class Socket {
  readyState: WebSocket['readyState'] = 1
  onmessage: WebSocket['onmessage'] = null
  onclose: WebSocket['onclose'] = null
  sent: string[] = []
  protocols: string[]
  constructor(protocols: string[]) {
    this.protocols = protocols
  }
  send(data: string) {
    assert.equal(this.readyState, 1)
    this.sent.push(data)
  }
  close() {
    this.readyState = 3
  }
  packet(...data: unknown[]) {
    if (this.onmessage)
      Reflect.apply(this.onmessage, this, [new MessageEvent('message', { data: JSON.stringify(data) })])
  }
  drop(code = 1006) {
    this.close()
    if (this.onclose)
      Reflect.apply(this.onclose, this, [new CloseEvent('close', { code, reason: 'Expired' })])
  }
}

const guest = { room: 'a'.repeat(32), key: 'b'.repeat(32), ticket: 'c'.repeat(32) }
const rules = 'a'.repeat(16)
export function trial() {
  const visibility = new PageVisibility()
  const sockets: Socket[] = []
  const packets: RelayMessage[] = []
  const invitations: string[] = []
  let channel: Channel
  let waits = 0
  let resumable = true
  const net: Network = {
    create: async () => Response.json({ room: guest.room, invite: guest.ticket, host: guest.key }),
    open: (_, protocols) => {
      const ws = new Socket(protocols)
      sockets.push(ws)
      return ws
    },
    visibility,
  }
  const session = (host = false) =>
    duelSession(
      {
        rules,
        guest: host ? undefined : guest,
        onOpen: (c) => {
          channel = c
        },
        onPacket: (...args) => {
          packets.push(args)
        },
        onInvitation: (text) => invitations.push(text),
        onWait: () => {
          waits++
        },
        canResume: () => resumable,
        playing: () => resumable,
      },
      net,
    ).pipe(Effect.flip, Effect.forkChild({ startImmediately: true }))
  function assertClean() {
    assert.equal(getEventListeners(visibility, 'visibilitychange').length, 0)
    for (const ws of sockets) {
      assert.equal(ws.readyState, 3)
      assert.equal(ws.onmessage, null)
      assert.equal(ws.onclose, null)
    }
  }
  return {
    visibility,
    sockets,
    packets,
    invitations,
    net,
    session,
    assertClean,
    get channel() {
      return channel
    },
    get waits() {
      return waits
    },
    get current() {
      return sockets.at(-1)!
    },
    finish() {
      resumable = false
    },
  }
}

const checks = Effect.gen(function* () {
  // A new waiting label replaces the old one. Leaving interrupts the
  // pending label and handshake even when neither has fired yet.
  {
    const t = trial()
    const fiber = yield* t.session()
    const labels: string[] = []
    t.channel.waitingLabel(() => labels.push('old'))
    yield* TestClock.adjust(300)
    t.channel.waitingLabel(() => labels.push('new'))
    yield* TestClock.adjust(499)
    assert.equal(labels.length, 0)
    yield* TestClock.adjust(1)
    assert.deepEqual(labels, ['new'])
    t.channel.waitingLabel(() => labels.push('late'))
    yield* Fiber.interrupt(fiber)
    yield* TestClock.adjust(16000)
    assert.deepEqual(labels, ['new'])
    t.assertClean()
  }
  // The host publishes the invitation once. A settled result is terminal
  // if that seat disconnects before the rematch.
  {
    const t = trial()
    const fiber = yield* t.session(true)
    yield* TestClock.adjust(1)
    t.current.packet('seat', 0)
    assert.deepEqual(t.invitations, ['#duel=' + guest.room + '.' + guest.ticket])
    t.current.drop()
    yield* TestClock.adjust(650)
    t.current.packet('seat', 0)
    assert.equal(t.invitations.length, 1)
    t.finish()
    t.current.drop()
    assert.equal((yield* Fiber.join(fiber))._tag, 'ConnectionLost')
    t.assertClean()
  }
  // The request's AbortSignal fires both at timeout and on explicit exit.
  for (const cancel of [true, false]) {
    const t = trial()
    let aborted = false
    t.net.create = (_, signal) =>
      new Promise((_, reject) => {
        signal.addEventListener('abort', () => {
          aborted = true
          reject(signal.reason)
        })
      })
    const fiber = yield* t.session(true)
    yield* TestClock.adjust(7999)
    assert.equal(aborted, false)
    if (cancel) yield* Fiber.interrupt(fiber)
    else {
      yield* TestClock.adjust(1)
      assert.equal((yield* Fiber.join(fiber))._tag, 'RelayUnavailable')
    }
    assert(aborted)
    assert.equal(t.sockets.length, 0)
    t.assertClean()
  }
  for (const [status, tag] of [
    [429, 'RateLimited'],
    [503, 'RelayUnavailable'],
    [200, 'RelayUnavailable'],
  ] as const) {
    const t = trial()
    t.net.create = async () => Response.json({ room: 'malformed' }, { status })
    const fiber = yield* t.session(true)
    assert.equal((yield* Fiber.join(fiber))._tag, tag)
    t.assertClean()
  }
  for (const reason of ['SeatUnavailable', 'RelayUnavailable', 'OutOfSync', 'Ended', 'InviteUnavailable']) {
    const t = trial()
    const fiber = yield* t.session()
    if (reason === 'SeatUnavailable') t.current.packet('seat', 0)
    if (reason === 'RelayUnavailable') yield* TestClock.adjust(8000)
    if (reason === 'OutOfSync') t.current.packet('keys', 0, 0, 'f')
    if (reason === 'Ended') t.current.drop(4000)
    if (reason === 'InviteUnavailable') t.current.drop()
    assert.equal((yield* Fiber.join(fiber))._tag, reason)
    t.assertClean()
  }
  {
    const t = trial()
    const fiber = yield* t.session()
    t.current.packet('seat', 1)
    let labels = 0
    t.channel.waitingLabel(() => labels++)
    t.current.packet('go', 0, 3, 0, false)
    t.current.packet('sync', 0, 3, true, 'hold')
    yield* TestClock.adjust(3999)
    assert.equal(t.waits, 0)
    yield* TestClock.adjust(1)
    assert.equal(t.waits, 1)
    yield* TestClock.adjust(649)
    assert.equal(t.sockets.length, 1)
    yield* TestClock.adjust(1)
    assert.equal(t.sockets.length, 2)
    assert.deepEqual(t.current.protocols, ['bloodman', rules, guest.key])
    t.current.packet('seat', 1)
    t.current.packet('go', 0, 3, 0, true)
    yield* TestClock.adjust(16000)
    assert.equal(labels, 0)
    assert.equal(fiber.pollUnsafe(), undefined)
    yield* Fiber.interrupt(fiber)
    assert.deepEqual(t.current.sent, ['["leave"]'])
    t.assertClean()
  }
  {
    const t = trial()
    const fiber = yield* t.session()
    t.current.packet('seat', 1)
    t.current.packet('wait')
    yield* TestClock.adjust(12000)
    t.current.packet('wait')
    t.visibility.set(true)
    yield* TestClock.adjust(2999)
    assert.equal(fiber.pollUnsafe(), undefined)
    yield* TestClock.adjust(1)
    assert.equal((yield* Fiber.join(fiber))._tag, 'ConnectionLost')
    assert.equal(t.waits, 1)
    t.assertClean()
  }
})
if (import.meta.main) {
  await Effect.runPromise(Effect.provide(checks, TestClock.layer()))
  console.log('Session errors, cancellation, hold, retry and expiry passed on the virtual clock')
}
