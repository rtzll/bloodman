import { silenceSpeakers } from '../silent-page.ts'
import { chromium, webkit, type Page } from 'playwright'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

import { localRelay } from './dev.ts'
import project from '../cloudflare.config.ts'

// Only an explicit manual smoke test opens two real, short-lived invitations.
const live = process.argv.includes('--live')
const paintOnDemand = !live && process.argv.includes('--paint-on-demand')
const relay = live ? null : localRelay(0)
const url = live ? `https://${project.worker.domains[0]}/` : (await relay!.ready).href
const desk = await chromium.launch()
const phone = await webkit.launch()
const errors: string[] = []
const timeout = { timeout: 14000 }
await mkdir('target', { recursive: true })
const red = await desk.newPage({ viewport: { width: 1280, height: 800 } })
const white = await phone.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
const both = [red, white]
const photo = (page: Page, slug: string) => page.screenshot({ path: 'target/pair-' + slug + '.png' })
async function wait(page: Page, state: string) {
  await page.waitForFunction((modeToWaitFor) => mode === modeToWaitFor, state, timeout)
}
try {
  for (const p of both) {
    await silenceSpeakers(p)
    p.setDefaultTimeout(10000)
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e.message)
    })
    p.on('console', (m) => {
      if (m.type() === 'error') console.error(m.text().slice(0, 125))
    })
    p.on('response', (r) => {
      if (r.status() >= 400) console.error(r.status(), new URL(r.url()).pathname.slice(0, 15))
    })
    // Never touch the user's clipboard. Simulate an interrupted mobile socket once.
    await p.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text: string) => {
            window.copied = text
          },
        },
      })
      window.WebSocket = class extends WebSocket {
        constructor(...args: ConstructorParameters<typeof WebSocket>) {
          super(...args)
          window.peerSocket = this
        }
      }
    })
  }
  await white.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      value: async ({ url }: { url: string }) => {
        window.sharedUrl = url
      },
    })
  })
  await white.setViewportSize({ width: 320, height: 568 })
  const engineRequests = new Map<Page, number>()
  const qrRequests: Page[] = []
  for (const p of both)
    p.on('request', (req) => {
      if (req.url().endsWith('.wasm')) engineRequests.set(p, (engineRequests.get(p) ?? 0) + 1)
      if (new URL(req.url()).pathname === '/qr.js') qrRequests.push(p)
    })
  if (!live) {
    const robots = await fetch(new URL('robots.txt', url))
    assert.equal(robots.status, 200)
    assert.match(robots.headers.get('content-type') ?? '', /^text\/plain\b/)
    assert.equal(await robots.text(), 'User-agent: *\nAllow: /\nDisallow: /duels\n')
    assert.equal((await fetch(new URL('missing.js', url))).status, 404)

    // A failed preload must leave an actionable screen. The game must
    // not accept input before it owns an initialized Wasm instance.
    await white.route('**/*.wasm', (route) =>
      route.fulfill({ contentType: 'application/wasm', body: 'invalid' }),
    )
    await white.goto(url)
    await white.waitForSelector('#startup button')
    assert.equal(await white.isVisible('#shell'), false)
    await white.keyboard.press('Enter')
    await white.unroute('**/*.wasm')
    engineRequests.clear()
    await white.tap('#startup button')
  } else {
    await white.goto(url)
  }
  await white.waitForSelector('#challenge')
  assert.equal(await white.locator('#startup').count(), 0)
  // Try solo first, lose, then invite from the same tab without reloading.
  await white.tap('#plant')
  if (!live) {
    // Cancel with a live fuse. Even restarting the same seed would lose
    // the remaining fuse time and the replay's input history.
    await white.waitForFunction(() => s[FUSE + s[YOU]] > 0)
    await white.tap('#pause')
    await wait(white, 'paused')
    await photo(white, 'paused')
    const buttons = white.locator('#panel button:visible')
    assert.deepEqual(await buttons.allTextContents(), ['Resume', 'Restart arena', 'Challenge a friend'])
    assert(
      await buttons.evaluateAll((items) => {
        const bounds = items.map((button) => button.getBoundingClientRect())
        return bounds.every((rect, i) => !i || rect.top >= bounds[i - 1].bottom)
      }),
    )
    const snapshot = () => white.evaluate(() => ({ state: Array.from(s), recording, clock }))
    const paused = await snapshot()
    await white.tap('#pause-challenge')
    await white.waitForSelector('#duplicate')
    await white.tap('#cancel')
    await wait(white, 'paused')
    assert.deepEqual(await snapshot(), paused)
    assert(await white.evaluate(() => !friend && !held.size && !$('invite').open))
    await white.tap('#go')
    await wait(white, 'running')
    console.log('Canceled invitation preserved the paused CPU round, live fuse and recording')
  }
  await wait(white, 'over')
  assert.equal(await white.textContent('#message h2'), 'CPU wins')
  await photo(white, 'solo-loss')
  await white.tap('#home')
  await wait(white, 'ready')
  assert.equal(await white.evaluate(() => !!saved && !friend && !replayInput), true)
  await white.tap('#challenge')
  await white.waitForSelector('#duplicate')
  console.log('Solo loss → Home → Challenge a friend on touch')
  if (!live) {
    assert.equal(await white.isVisible('#qr'), false)
    assert.equal(await white.isVisible('#share'), false)
    assert.match((await white.textContent('#invite-detail')) ?? '', /on this device/)
    assert.equal(qrRequests.length, 0, 'solo and loopback invitations need no encoder')
    await white.tap('#cancel')
    // Simulate a LAN host without binding the test relay to the network.
    await white.evaluate(() => {
      window.canScan = () => true
    })
    let release!: () => void
    const stalled = new Promise<void>((resolve) => {
      release = resolve
    })
    await white.route('**/qr.js', async (route) => {
      await stalled
      await route.continue()
    })
    await white.tap('#challenge')
    await white.waitForSelector('#duplicate')
    assert.equal(qrRequests.length, 1)
    assert.equal(await white.isVisible('#qr'), false)
    await white.tap('#share')
    await white.tap('#duplicate')
    assert.equal(await white.evaluate(() => window.sharedUrl === window.copied && !!window.copied), true)
    release()
  }
  await white.waitForSelector('#qr')
  if (!live) {
    const [frame, paint] = await white.evaluate(() => [last, lastDraw])
    await white.waitForFunction((start) => last >= start + 150, frame)
    assert.equal(await white.evaluate(() => lastDraw), paint, 'idle board animated behind invitation')
  }
  await white.tap('#share')
  await white.tap('#duplicate')
  assert.equal(await white.evaluate(() => window.sharedUrl === window.copied && !!window.copied), true)
  for (const [width, height] of [
    [320, 568],
    [844, 390],
  ]) {
    await white.setViewportSize({ width, height })
    await photo(white, 'host-' + width)
    const fits = await white.evaluate(() => {
      const dialog = $('invite')
      const q = $('qr').getBoundingClientRect()
      const btn = $('duplicate').getBoundingClientRect()
      return (
        dialog.scrollHeight <= dialog.clientHeight + 1 &&
        q.width >= 165 &&
        (q.bottom <= btn.top || q.left >= btn.right) &&
        q.right <= innerWidth
      )
    })
    assert(fits, 'invitation must be scannable without overlapping controls at ' + width)
  }
  await white.tap('#cancel')
  if (!live) {
    const paint = await white.evaluate(() => lastDraw)
    await white.waitForFunction((before) => lastDraw > before && mode === 'ready', paint)
  }
  await white.setViewportSize({ width: 390, height: 844 })
  await red.goto(url)
  await red.waitForSelector('#challenge')
  if (!live) {
    for (const p of both) assert.equal(engineRequests.get(p), 1, 'one engine download per page')
    assert.equal(qrRequests.length, 1)
    await red.evaluate(() => {
      window.canScan = () => true
    })
    await red.route('**/qr.js', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: 'throw new Error("Encoder unavailable")',
      }),
    )
    await red.click('#challenge')
    await red.waitForSelector('#duplicate')
    await red.click('#duplicate')
    assert.equal(qrRequests.length, 2)
    assert.equal(await red.isVisible('#qr'), false)
    assert.match(await red.evaluate(() => window.copied), /#duel=/)
    await red.click('#cancel')
    await red.unroute('**/qr.js')
    await red.reload()
    await red.waitForSelector('#challenge')
    await red.evaluate(() => {
      window.canScan = () => true
    })
    console.log('Copy and Share work while QR is pending, and Copy survives encoder failure')
  }
  await photo(red, 'ready')
  if (live) await red.click('#challenge')
  else {
    await red.keyboard.press('ArrowRight')
    await red.click('#pause')
    await red.click('#pause-challenge')
  }
  await red.waitForSelector('#duplicate')
  await red.waitForSelector('#qr')
  await photo(red, 'invite')
  await red.click('#duplicate')
  const invitation = await red.evaluate(() => window.copied)
  const hostDownloads = qrRequests.length
  assert.equal(new URL(invitation).origin, new URL(url).origin)
  assert.match(invitation, /#duel=[0-9a-f]{32}\.[0-9a-f]{32}$/)
  await red.addScriptTag({ path: createRequire(import.meta.url).resolve('jsqr') })
  const decoded = await red.evaluate(() => {
    const canvas = $('qr')
    const { width, height } = canvas
    const data = canvas.getContext('2d')!.getImageData(0, 0, width, height)
    return window.jsQR(data.data, width, height)?.data
  })
  assert.equal(decoded, invitation)
  console.log('Copy and decoded QR match')
  await white.goto(invitation)
  await white.waitForSelector('#join')
  await photo(white, 'join')
  assert.equal(await white.evaluate(() => !!window.peerSocket), false)
  // Two software canvases on the same runner can block packet processing
  // for longer than the 200 ms outage we're trying to inject. Paint the
  // running board on demand in CI. Intro, results, offline tests and the
  // entire default and --live checks keep their normal rendering.
  if (paintOnDemand) {
    for (const p of both) {
      await p.evaluate(() => {
        const paint = draw
        window.draw = (t) => {
          if (mode !== 'running') paint(t)
        }
        window.paintBoard = () => paint(clock)
      })
    }
  }
  // Suspend just the phone's animation past the old four-second stall
  // timeout. The other player must stay on tick zero with the socket open.
  await white.evaluate(() => {
    const next = window.requestAnimationFrame
    window.requestAnimationFrame = (cb) => {
      if (cb === loop && mode === 'intro' && introTime > 0) {
        window.requestAnimationFrame = next
        window.resumeIntro = () => next(cb)
        return 0
      }
      return next(cb)
    }
  })
  await white.tap('#join')
  await wait(red, 'staged')
  await red.waitForTimeout(4500)
  assert.deepEqual(await red.evaluate(() => [mode, s[0], window.peerSocket.readyState]), ['staged', 0, 1])
  assert.equal(await red.getByText('Waiting for white…').isVisible(), true)
  assert.equal(await white.evaluate(() => mode), 'intro')
  // Hold the stick toward the outside wall through the start signal.
  // White must get that input on the first tick and stay on the spawn tile.
  const pad = await white.locator('#pad').boundingBox()
  assert(pad)
  await white.mouse.move(pad.x + pad.width / 2, pad.y + pad.height / 2)
  await white.mouse.down()
  await white.mouse.move(pad.x + pad.width * 0.8, pad.y + pad.height / 2)
  await red.keyboard.down('ArrowUp')
  await white.evaluate(() => window.resumeIntro())
  await Promise.all(both.map((p) => wait(p, 'running')))
  await white.waitForFunction(() => s[0] > 0 && s[25] === 2, null, timeout)
  assert.equal(await white.evaluate(() => s[20]), 148)
  await red.waitForFunction(() => s[0] > 0 && s[13] === 1, null, timeout)
  await red.keyboard.up('ArrowUp')
  await white.mouse.up()
  console.log('Both players waited for the slower intro before tick one')
  assert.equal(await white.evaluate(() => location.hash), '')
  assert.equal(await white.textContent('#stage-number'), 'You · White')
  assert.equal(await red.textContent('#rival b'), 'Friend')
  assert.equal(await white.textContent('#rival b'), 'You')
  if (paintOnDemand) await white.evaluate(() => window.paintBoard())
  await photo(white, 'live')

  // Taking a screenshot on a software renderer can already stall a peer.
  // Both players must exchange fresh inputs before we block the next batch.
  const photographed = await white.evaluate(() => s[0])
  await Promise.all(
    both.map((p) =>
      p.waitForFunction((tick) => mode === 'running' && s[0] > tick + 12, photographed, timeout),
    ),
  )
  // Simulate head-of-line blocking without closing either socket. Keep
  // packet order, including the relay's hold, until the route clears.
  await red.evaluate(() => {
    const ws = window.peerSocket
    const deliver = ws.onmessage!.bind(ws)
    const delayed: MessageEvent[] = []
    ws.onmessage = (e) => delayed.push(e)
    window.restoreDelivery = () => {
      ws.onmessage = deliver
      for (const e of delayed) deliver(e)
    }
  })
  await white.getByText('Syncing…').waitFor({ state: 'visible', ...timeout })
  assert.equal(await white.evaluate(() => mode), 'staged')
  const frozen = await white.evaluate(() => s[0])
  assert(frozen > photographed)
  await white.waitForTimeout(550)
  assert(await white.getByText('Syncing…').isVisible())
  assert.equal(await white.evaluate(() => s[0]), frozen)
  await red.evaluate(() => window.restoreDelivery())
  await Promise.all(
    both.map((p) => p.waitForFunction((tick) => mode === 'running' && s[0] > tick + 12, frozen)),
  )
  console.log('Both clocks recovered from a blocked route without opening a new socket')

  // Reproduce a fast tab switch while the browser is still waiting for
  // the old close handshake. Withhold the event to make this deterministic.
  await red.evaluate(() => {
    window.oldSocket = window.peerSocket
    window.lateClose = window.oldSocket.onclose!.bind(window.oldSocket)
    window.oldSocket.onclose = null
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await wait(white, 'link')
  await red.evaluate(() => {
    Reflect.deleteProperty(document, 'hidden')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await red.waitForFunction(() => window.peerSocket !== window.oldSocket && mode === 'running', null, {
    timeout: 5000,
  })
  await wait(white, 'running')
  await red.evaluate(() => window.lateClose(new CloseEvent('close', { code: 1006 })))
  assert.equal(await red.evaluate(() => mode), 'running')
  console.log('Resumed both players before the stale socket finished closing')
  await white.evaluate(() => {
    $('plant').addEventListener(
      'pointerdown',
      () => {
        window.plantTap = [mode, s[0], planting]
      },
      { once: true },
    )
  })
  await red.keyboard.down('ArrowRight')
  await white.locator('#plant').tap()
  const tap = await white.evaluate(() => window.plantTap)
  assert(tap && tap[0] === 'running' && tap[2] > 0, 'plant input after reconnect: ' + JSON.stringify(tap))
  await red.waitForFunction(() => s[8] === 17 || s[8] === 18, null, timeout)
  await red.keyboard.up('ArrowRight')
  // Reconnect rolls both players back to their last shared tick. Let the
  // plant age past the 12 predicted ticks so neither client can lose it.
  await Promise.all(
    both.map((p) => p.waitForFunction(() => s[210 + 148] > 0 && s[210 + 148] < 133 - 12, null, timeout)),
  )
  await white.evaluate(() => window.peerSocket.close())
  await white.waitForFunction(() => window.peerSocket.readyState === 1 && mode === 'running', null, timeout)
  console.log('Two devices moved, planted and reconnected')
  await Promise.all(both.map((p) => wait(p, 'over')))
  await photo(white, 'over')
  assert(await white.isHidden('#home'))
  assert(await white.isVisible('#leave-after'))
  const snapshots = await Promise.all(
    both.map((p) => p.evaluate(() => [s[0], s[2], localStorage.bloodmanReplay, localStorage.bloodmanArena])),
  )
  assert.deepEqual(snapshots[0], snapshots[1])
  assert.equal(snapshots[0][1], 1)
  assert.equal(snapshots[0][3], undefined)
  assert.equal(await red.textContent('.preview'), 'You 1 – 0 Friend')
  assert.equal(await white.textContent('.preview'), 'You 0 – 1 Friend')
  await red.click('#copy')
  const replay = await red.evaluate(() => window.copied)
  assert(replay.includes('#watch=') && !replay.includes('duel='))
  assert.equal(await red.textContent('#go'), 'Rematch')
  await red.click('#go')
  assert.equal(await red.textContent('#go'), 'Waiting…')
  assert(await red.isDisabled('#go'))
  await white.waitForFunction(() => $('go').textContent === 'Accept rematch', null, timeout)
  assert(await white.isEnabled('#go'))
  // Withhold both input streams until each player reaches the prediction
  // limit. Each walks one tile on tick one and red also plants a drop.
  for (const p of both) {
    await p.evaluate(() => {
      const ws = window.peerSocket
      const deliver = ws.onmessage!.bind(ws)
      const packets: MessageEvent[] = []
      const emit = play
      const sounds: string[] = []
      window.cues = () => [...walks, ...sounds]
      ws.onmessage = (e) => {
        const [op, , , , resuming] = JSON.parse(e.data)
        if (op === 'keys') return packets.push(e)
        deliver(e)
        if (op !== 'go' || resuming) return
        window.play = (kind, ...args) => {
          if (kind === STOP || kind === PLANT) sounds.push(kind === STOP ? 'click' : 'drop')
          return emit(kind, ...args)
        }
        press('step', friend!.seat ? 4 : 2)
        releaseDirection('step')
        if (!friend!.seat) plant()
        // Snapshot and release on this client's twelfth tick. Waiting for
        // Playwright to visit both pages can trigger a real sync barrier.
        const tick = advance
        window.advance = () => {
          tick()
          if (s[0] !== 12) return
          window.predictedCues = window.cues()
          window.advance = tick
          ws.onmessage = deliver
          for (const packet of packets) deliver(packet)
        }
      }
    })
  }
  await white.tap('#go')
  await Promise.all(both.map((p) => p.waitForFunction(() => !!window.predictedCues, null, timeout)))
  assert.equal(await red.textContent('#stage-name'), 'Vein')
  for (const p of both) {
    assert.equal(await p.getAttribute('#human .wins', 'aria-label'), '1 win')
    assert.equal(await p.getAttribute('#rival .wins', 'aria-label'), '0 wins')
  }
  assert.deepEqual(await red.evaluate(() => window.predictedCues), [1, 0, 'click'])
  assert.deepEqual(await white.evaluate(() => window.predictedCues), [0, 1])
  for (const p of both) {
    await p.waitForFunction(() => s[0] > 24, null, timeout)
    assert.deepEqual(await p.evaluate(() => window.cues()), [1, 1, 'click', 'drop'])
  }
  console.log('Local cues played before delivery, confirmed the drop once and never echoed')
  await Promise.all(both.map((p) => wait(p, 'over')))
  assert.equal(await white.evaluate(() => s[2]), 2)
  for (const p of both) assert.equal(await p.textContent('.preview'), 'You 1 – 1 Friend')
  console.log('Matched snapshots, rematch with reversed winner and no campaign changes')
  if (!live && process.argv.includes('--series')) {
    // Split the next two rounds, draw at 2–2, then play the decider again.
    // The players keep their seats when they agree to a new series.
    await white.setViewportSize({ width: 320, height: 568 })
    for (const [number, loser, arena] of [
      [3, red, 'Clot'],
      [4, white, 'Systole'],
      [5, null, 'Pulse'],
      [5, red, 'Pulse'],
      [1, red, 'Pulse'],
    ] as const) {
      if (!loser) {
        // Both players plant at spawn on tick one, regardless of network delay.
        for (const p of both)
          await p.evaluate(() => {
            const tick = advance
            window.advance = () => {
              window.advance = tick
              plant()
              tick()
            }
          })
      }
      if (number !== 1) await red.click('#go')
      await white.getByText(number === 1 ? 'Accept series' : 'Accept rematch', { exact: true }).tap()
      await Promise.all(both.map((p) => wait(p, 'running')))
      for (const p of both) {
        assert.equal(await p.textContent('#stage-name'), arena)
        if (number === 1) {
          assert.deepEqual(await p.locator('.wins').evaluateAll((els) => els.map((e) => e.ariaLabel)), [
            '0 wins',
            '0 wins',
          ])
        }
      }
      if (loser) await loser.keyboard.press('Space')
      const decider = number === 5 && loser
      if (decider) {
        // The first player can skip and offer another series while their
        // friend is still watching. Only the local clock should advance.
        await Promise.all(both.map((p) => p.waitForFunction(() => !!finale, null, timeout)))
        const frozen = await white.evaluate(() => [Array.from(s), localStorage.bloodmanReplay])
        await red.keyboard.press('Enter')
        await wait(red, 'over')
        assert.equal(await red.textContent('#go'), 'New series')
        assert.equal(await red.evaluate(() => !finale && !music.size), true)
        await red.click('#go')
        await white.waitForFunction(() => sinceHit() >= 2.2, null, timeout)
        assert(await white.isVisible('#skip'))
        // A shared scratch canvas made both players white in WebKit.
        const colors = await white.evaluate(() =>
          [494, 1330].map((x) => {
            const data = board.getImageData(x - 120, 450, 240, 150).data
            let red = 0,
              white = 0
            for (let i = 0; i < data.length; i += 4) {
              if (data[i] < 140) continue
              if (data[i + 1] < 120) red++
              else white++
            }
            return red > white ? 'red' : 'white'
          }),
        )
        assert.deepEqual(colors, ['red', 'white'])
        await photo(white, 'truce')
        await wait(white, 'over')
        assert.deepEqual(await white.evaluate(() => [Array.from(s), localStorage.bloodmanReplay]), frozen)
        assert.equal(await white.textContent('#go'), 'Accept series')
      }
      await Promise.all(both.map((p) => wait(p, 'over')))
      for (const p of both) {
        const clean = await p.evaluate(
          () => !finale && $('skip').hidden && !$('human').style.opacity && !$('rival').style.opacity,
        )
        assert(clean)
      }
      if (!loser) {
        for (const p of both) {
          assert.equal(await p.textContent('#message h2'), 'Draw')
          assert.equal(await p.textContent('.preview'), 'You 2 – 2 Friend')
          assert.equal(await p.textContent('#go'), 'Rematch')
        }
        console.log('Draw at 2–2 kept the score and final arena')
      }
      if (decider) {
        assert.equal(await white.textContent('#message h2'), 'Still friends?')
        assert.equal(await white.textContent('.preview'), 'You 3 – 2 Friend')
        await photo(white, 'five')
      } else {
        assert.equal(await white.textContent('.round-label'), 'Round ' + number + ' · Best of 5')
      }
    }
    console.log('Both players opted into a fresh series in the same room')
  }
  await white.tap('#leave-after')
  await red.waitForSelector('#invite[open]')
  await red.click('#cancel')
  await red.goto('about:blank')
  await red.goto(replay)
  await red.waitForSelector('#start')
  assert.equal(await red.textContent('#start-label'), 'Watch replay')
  assert.equal(await red.textContent('#rival b'), 'White')
  assert.equal(await red.locator('.wins').count(), 0)
  await red.click('#start')
  await wait(red, 'over')
  assert.equal(await red.evaluate(() => s[0]), snapshots[0][0])
  assert.equal(await red.evaluate(() => s[2]), 1)
  await red.keyboard.press('Escape')
  assert.equal(red.url(), url)
  assert(await red.isVisible('#challenge'))
  assert.equal(await red.textContent('#start-label'), 'Play')
  assert.equal(qrRequests.length, hostDownloads, 'joining, playing and replaying need no QR download')
  assert.deepEqual(errors, [])
  console.log('Two-player replay reached the recorded result')
} catch (error) {
  for (const [i, p] of both.entries()) {
    await photo(p, 'failure' + i).catch(() => {})
    console.log(
      await p
        .evaluate(() => [
          document.title,
          document.querySelector('dialog[open] h2')?.textContent,
          typeof mode === 'undefined' ? 'none' : mode,
          typeof s === 'undefined' ? [] : [s[0], s[2], s[8], s[20]],
        ])
        .catch(() => null),
    )
  }
  throw error
} finally {
  await Promise.all([desk.close(), phone.close(), relay?.dispose()])
}
