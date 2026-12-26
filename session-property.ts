import assert from 'node:assert/strict'
import { gen, property } from '@anomaly/tear/pbt'
import * as Effect from 'effect/Effect'
import * as Fiber from 'effect/Fiber'
import * as TestClock from 'effect/testing/TestClock'
import { trial } from './session-test.ts'
import { DuelSeries } from './web/pair.ts'

// Generate event orderings around the real transport. The model knows which
// seat owns the connection, but never reproduces its timer implementation.
const action = gen.constantFrom('drop', 'hide', 'show', 'late', 'input', 'retry', 'rematch', 'draw', 'leave')
const actions = gen.array(action, { minLength: 2, maxLength: 32 })
const run = property(actions, async (steps) => {
  const scenario = Effect.gen(function* () {
    const t = trial()
    const fiber = yield* t.session()
    const stale: (() => void)[] = []
    const series = new DuelSeries()
    let points = 0
    let round = 0
    let delivered = 0
    let stopped = false
    const seat = () => {
      const ws = t.current
      assert.equal(ws.protocols.length, t.sockets.length === 1 ? 4 : 3)
      ws.packet('seat', 1)
      ws.packet('go', round, 3, 0, true)
      series.start(round)
      delivered++
      const message = ws.onmessage!
      const close = ws.onclose!
      stale.push(() => {
        Reflect.apply(message, ws, [new MessageEvent('message', { data: '["keys",0,0,"8"]' })])
        Reflect.apply(close, ws, [new CloseEvent('close', { code: 4000 })])
      })
    }
    seat()
    for (const step of steps) {
      const ws = t.current
      const count = t.sockets.length
      if (step === 'leave') {
        stopped = true
        yield* Fiber.interrupt(fiber)
      } else if (step === 'hide') t.visibility.set(true)
      else if (step === 'show') t.visibility.set(false)
      else if (step === 'retry') yield* TestClock.adjust(650)
      else if (step === 'drop' && ws.readyState === 1) ws.drop()
      else if (step === 'late') {
        const waits = t.waits
        const n = stale.length - Number(ws.readyState === 1)
        for (const event of stale.slice(0, n)) event()
        assert.equal(t.waits, waits)
      } else if (ws.readyState === 1 && step === 'input') {
        ws.packet('keys', round, 0, '2')
        delivered++
      } else if (ws.readyState === 1 && (step === 'rematch' || step === 'draw')) {
        ws.packet('done')
        const winner = step === 'draw' ? 3 : 2
        series.finish(round, winner)
        series.finish(round, winner)
        if (winner === 2) points++
        assert.deepEqual(series.wins, [0, points])
        assert.equal(series.complete, points === 3)
        if (points === 3) points = 0
        t.channel.send('again', round)
        assert.equal(ws.sent.at(-1), JSON.stringify(['again', round]))
        ws.packet('sync', ++round, 3, false, true)
        series.start(round)
        delivered += 2
      }
      if (stopped) {
        assert.equal(t.sockets.length, count)
        t.assertClean()
      } else {
        assert.equal(fiber.pollUnsafe(), undefined)
        assert(t.sockets.filter((socket) => socket.readyState === 1).length <= 1)
        if (t.visibility.hidden) assert.equal(t.current.readyState, 3)
        if (t.sockets.length !== count) seat()
        if (!t.visibility.hidden && (step === 'retry' || step === 'show'))
          assert.equal(t.current.readyState, 1)
      }
      assert.equal(series.number, points + 1)
      assert.deepEqual(series.wins, [0, points])
      assert.equal(t.packets.length, delivered)
    }
    yield* Fiber.interrupt(fiber)
    const count = t.sockets.length
    yield* TestClock.adjust(16000)
    t.visibility.set(false)
    assert.equal(t.sockets.length, count)
    t.assertClean()
  })
  await Effect.runPromise(Effect.provide(scenario, TestClock.layer()))
})
  .example([['drop', 'retry', 'late', 'input', 'rematch', 'hide', 'show', 'late', 'leave', 'retry']])
  .example([['rematch', 'rematch', 'draw', 'drop', 'retry', 'late', 'draw', 'rematch', 'rematch']])
  .example([['hide', 'show', 'hide', 'leave', 'show', 'late']])
const report = await run.check({
  name: 'duel transport',
  testFile: 'session-property.ts',
  testCommand: 'node session-property.ts',
  seed: 20261226,
  maxRuns: 256,
  failureDir: 'target/tear',
})
console.log('Tear checked', report.runs, 'session sequences with seed', String(report.seed))
