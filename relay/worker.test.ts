import { exports } from 'cloudflare:workers'
import worker from './worker.ts'
import { createExecutionContext, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test'
import { beforeEach, expect, test } from 'vitest'

let client = 0
beforeEach(() => {
  client++
})
const origin = 'https://bloodman.test'
const rules = 'a'.repeat(16)
const create = (from = origin) =>
  exports.default.fetch(origin + '/duels', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': '192.0.2.' + client, Origin: from, 'X-Bloodman': rules },
  })

test.each(['/missing.js', '/assets/missing.png', '/duels.txt'])(
  'returns 404 for an asset miss at %s',
  async (path) => {
    expect((await exports.default.fetch(origin + path)).status).toBe(404)
  },
)

test.each(['/duels', '/duels/', '/duels/' + 'a'.repeat(32), '/duels/unknown/path'])(
  'checks the origin before validating the relay route at %s',
  async (path) => {
    const url = origin + path
    expect((await exports.default.fetch(url)).status).toBe(403)
    expect((await exports.default.fetch(url, { headers: { Origin: 'https://elsewhere.test' } })).status).toBe(
      403,
    )
    expect((await exports.default.fetch(url, { headers: { Origin: origin } })).status).toBe(404)
  },
)

test('limiter failures fail closed without disclosing binding errors', async () => {
  const request = new Request(origin + '/duels', {
    method: 'POST',
    headers: { Origin: origin, 'X-Bloodman': rules },
  })
  const limit = async () => {
    throw Error('private upstream details')
  }
  const response = await worker.fetch(request, { INVITES: { limit } }, createExecutionContext())
  expect(response.status).toBe(503)
  expect(await response.text()).toBe('')
  const denied = await worker.fetch(
    request,
    {
      INVITES: { limit: async () => ({ success: false }) },
    },
    createExecutionContext(),
  )
  expect(denied.status).toBe(429)
})

async function book() {
  const response = await create()
  expect(response.status).toBe(200)
  return response.json<{ room: string; host: string; invite: string }>()
}
function connect(room: string, key: string, invite?: string, build = rules) {
  return exports.default.fetch(origin + '/duels/' + room, {
    headers: {
      'CF-Connecting-IP': '192.0.2.' + client,
      Origin: origin,
      Upgrade: 'websocket',
      'Sec-WebSocket-Protocol': ['bloodman', build, key, invite].filter(Boolean).join(', '),
    },
  })
}
async function open(room: string, key: string, invite?: string) {
  const response = await connect(room, key, invite)
  expect(response.status).toBe(101)
  const socket = response.webSocket!
  const messages: unknown[][] = []
  let wake: (() => void) | undefined
  socket.addEventListener('message', (e) => {
    messages.push(JSON.parse(e.data as string))
    wake?.()
  })
  const closed = new Promise<string>((resolve) => socket.addEventListener('close', (e) => resolve(e.reason)))
  socket.accept()
  return {
    socket,
    closed,
    send: (...list: unknown[]) => socket.send(JSON.stringify(list)),
    next: async () => {
      if (!messages.length)
        await new Promise<void>((resolve) => {
          wake = resolve
        })
      return messages.shift()!
    },
  }
}
async function pair() {
  const { room, host, invite } = await book()
  const red = await open(room, host)
  expect(await red.next()).toEqual(['seat', 0])
  const key = 'c'.repeat(32)
  const white = await open(room, key, invite)
  expect(await white.next()).toEqual(['seat', 1])
  const setup = await red.next()
  expect(setup).toEqual(['sync', 0, expect.any(Number), false, true])
  expect(await white.next()).toEqual(setup)
  for (const p of [red, white]) p.send('sync', 0, 0)
  for (const p of [red, white]) expect(await p.next()).toEqual(['go', 0, setup[2], 0, false])
  return { room, red, white, key, invite }
}

test('only the two invited seats with matching builds can connect', async () => {
  expect((await create('https://elsewhere.test')).status).toBe(403)
  const { room, host, invite } = await book()
  expect((await connect(room, host, undefined, 'b'.repeat(16))).status).toBe(403)
  const a = await open(room, host)
  expect((await connect(room, host)).status).toBe(409)
  expect((await connect(room, 'd'.repeat(32), 'e'.repeat(32))).status).toBe(403)
  const b = await open(room, 'd'.repeat(32), invite)
  expect((await connect(room, 'b'.repeat(32), invite)).status).toBe(403)
  a.send('leave')
  expect(await b.closed).toBe('Player left')
})

test('relays ordered keys and both must agree to a rematch', async () => {
  const { red, white } = await pair()
  red.send('keys', 0, 0, 'a20')
  expect(await white.next()).toEqual(['keys', 0, 0, 'a20'])
  white.send('keys', 0, 0, '4c0')
  expect(await red.next()).toEqual(['keys', 0, 0, '4c0'])
  for (const p of [red, white]) p.send('end', 0, 3, '12345678')
  for (const p of [red, white]) expect(await p.next()).toEqual(['done'])
  red.send('again', 0)
  expect(await white.next()).toEqual(['again'])
  white.send('again', 0)
  const setup = await red.next()
  expect(setup).toEqual(['sync', 1, expect.any(Number), false, true])
  expect(await white.next()).toEqual(setup)
  white.send('sync', 1, 0)
  red.send('sync', 1, 0)
  for (const p of [red, white]) expect(await p.next()).toEqual(['go', 1, setup[2], 0, false])
  red.send('leave')
  await white.closed
})

test.each([
  ['keys', 0, 3, '1'],
  ['keys', 0, 0, 'f'],
  ['keys', 0, 0, '0'.repeat(97)],
  ['keys', 9, 0, '0'],
  ['end', 0, 1, '12345678'],
  ['chat', 0, 0, 'hi'],
])('rejects invalid command %j', async (...msg) => {
  const { red, white } = await pair()
  red.send(...msg)
  expect(await white.closed).toBe('Invalid input')
})

test('a disconnect resumes at the last tick both devices confirmed', async () => {
  const { red, white, room, key, invite } = await pair()
  red.send('keys', 0, 0, '22')
  white.send('keys', 0, 0, '44')
  await red.next()
  await white.next()
  white.socket.close()
  expect(await red.next()).toEqual(['wait'])
  expect((await connect(room, 'f'.repeat(32), invite)).status).toBe(403)
  const resumed = await open(room, key)
  await resumed.next()
  for (const p of [red, resumed]) expect((await p.next())[3]).toBe(true)
  red.send('keys', 0, 2, '0') // Before the surviving socket sees the sync request
  red.send('sync', 0, 2)
  resumed.send('sync', 0, 1)
  for (const p of [red, resumed])
    expect(await p.next()).toEqual([
      'go',
      0,
      expect.any(Number),
      1,
      true,
      [expect.any(Number), expect.any(Number)],
    ])
  red.send('keys', 0, 1, '2')
  expect(await resumed.next()).toEqual(['keys', 0, 1, '2'])
  red.send('leave')
  await resumed.closed
})

test('expiry removes only the idle invitation', async () => {
  const one = await book(),
    two = await book()
  const stub = exports.Duel.getByName(one.room)
  await runInDurableObject(stub, (_, ctx) => {
    const room = ctx.storage.kv.get<Record<string, unknown>>('room')
    ctx.storage.kv.put('room', { ...room, until: 0 })
  })
  expect(await runDurableObjectAlarm(stub)).toBe(true)
  expect((await connect(one.room, one.host)).status).toBe(410)
  const other = await open(two.room, two.host)
  other.send('leave')
  await other.closed
})

test('mismatched final state cannot start another round', async () => {
  const { red, white } = await pair()
  for (const p of [red, white]) p.send('keys', 0, 0, '0')
  await red.next()
  await white.next()
  red.send('end', 0, 1, 'cccccccc')
  white.send('end', 0, 1, 'eeeeeeee')
  expect(await red.closed).toBe('Out of sync')
  expect(await white.closed).toBe('Out of sync')
})

test('one stalled peer cannot be flooded with future inputs', async () => {
  const { red, white } = await pair()
  for (let i = 0; i < 42; i += 6) red.send('keys', 0, i, '000000')
  expect(await white.closed).toBe('Invalid input')
})

test('invitation creation has a per-address limit', async () => {
  for (let i = 0; i < 30; i++) expect((await create()).status).toBe(200)
  expect((await create()).status).toBe(429)
})

test('intro echoes stay on their socket and go includes both relay timings', async () => {
  const { room, host, invite } = await book()
  const red = await open(room, host)
  const white = await open(room, 'd'.repeat(32), invite)
  for (const p of [red, white]) {
    await p.next()
    expect((await p.next())[4]).toBe(true)
    for (let i = 0; i < 3; i++) {
      p.send('echo', 0, i)
      if (i < 2) expect(await p.next()).toEqual(['echo', 0, i + 1])
    }
    p.send('sync', 0, 0)
  }
  const go = await red.next()
  expect(await white.next()).toEqual(go)
  expect(go).toEqual(['go', 0, expect.any(Number), 0, false, [expect.any(Number), expect.any(Number)]])
  red.send('leave')
  await white.closed
})

test('overlapping holds drain in-flight keys and resume on the same sockets', async () => {
  const { red, white } = await pair()
  red.send('keys', 0, 0, '220')
  expect(await white.next()).toEqual(['keys', 0, 0, '220'])
  white.send('keys', 0, 0, '44')
  expect(await red.next()).toEqual(['keys', 0, 0, '44'])
  red.send('hold', 0)
  const pause = await white.next()
  expect(pause).toEqual(['sync', 0, expect.any(Number), true, 'hold'])
  expect(await red.next()).toEqual(pause)
  white.send('hold', 0)
  white.send('keys', 0, 2, '0')
  white.send('sync', 0, 2)
  red.send('sync', 0, 2)
  for (const p of [red, white]) {
    expect(await p.next()).toEqual(['go', 0, pause[2], 2, true, [expect.any(Number), expect.any(Number)]])
  }
  red.send('keys', 0, 2, '1')
  expect(await white.next()).toEqual(['keys', 0, 2, '1'])
  red.send('leave')
  await white.closed
})
