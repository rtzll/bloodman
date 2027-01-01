import { silenceSpeakers } from './silent-page.ts'
import { gameplayFrames } from './render-test.ts'
import { chromium, webkit } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
await mkdir('target', { recursive: true })
const originalPCM = (await readFile('assets/foley.pcm')).toString('base64')
const url = new URL('index.html?seed=1', import.meta.url).href
// One WebKit and one Chromium viewport per CI job. Local runs cover all four.
const orientation = process.argv[2]
const viewports = [
  [chromium, 1440, 900, false],
  [webkit, 390, 844, true],
  [webkit, 844, 390, true],
  [chromium, 320, 568, true],
] as const
const selected = viewports.filter(
  ([, width, height]) =>
    orientation === undefined || orientation === (width > height ? 'landscape' : 'portrait'),
)
assert(selected.length, 'Expected portrait or landscape')
for (const [browser, width, height, touch] of selected) {
  const b = await browser.launch()
  try {
    const p = await b.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch })
    await silenceSpeakers(p)
    const errors: string[] = []
    p.on('pageerror', (e) => errors.push(String(e)))
    p.on('request', (req) => {
      if (/^https?:/.test(req.url())) errors.push(req.url())
    })
    await p.goto(url)
    await p.waitForFunction(() => typeof mode !== 'undefined' && mode === 'ready')
    await p.evaluate(() => document.fonts.ready)
    assert(
      await p.evaluate(() =>
        Array.from(document.fonts).some((font) => font.family === 'OpenMono' && font.status === 'loaded'),
      ),
      'the embedded game font must load from the offline file',
    )
    const image = (label: string) => p.screenshot({ path: 'target/' + width + '-' + label + '.png' })
    const buttons = () =>
      p
        .locator('nav button:visible, #launch button:visible, #panel button:visible')
        .evaluateAll((nodes) => nodes.map((node) => node.id))
    assert.deepEqual(await buttons(), ['help', 'sound', 'start'])
    assert.equal(await p.textContent('#start-label'), 'Play')
    assert.equal(await p.locator('.wins').count(), 0)
    await image('ready')
    const dims = await p.evaluate(() => [
      innerWidth,
      innerHeight,
      document.body.scrollWidth,
      document.body.scrollHeight,
    ])
    assert(dims[2] <= width && dims[3] <= height, JSON.stringify(dims))
    await p.click('#help')
    assert.match((await p.textContent('#message')) ?? '', /Win to advance/)
    await image('help')
    const inside = await p.evaluate(() => {
      const bounds = (id: string) => document.getElementById(id)!.getBoundingClientRect()
      return bounds('message').top >= bounds('arena').top && bounds('go').bottom <= bounds('arena').bottom
    })
    assert(inside, 'help exceeds playfield ' + width)
    await p.click('#go')
    // Keep the fuse on the simulation clock while Playwright waits for
    // buttons to settle. Slow WebKit paints can otherwise eat a whole fuse.
    await p.evaluate(async () => {
      const frame = window.requestAnimationFrame
      window.requestAnimationFrame = (cb) => (cb === loop ? 0 : frame(cb))
      await new Promise((resolve) => frame(resolve))
      window.resumeFrames = () => {
        window.requestAnimationFrame = frame
        frame(loop)
      }
    })
    const step = async (direction: number, key: string, tile: number) => {
      if (touch) await p.tap(`[data-dir="${direction}"]`)
      else await p.keyboard.press(key)
      const state = await p.evaluate(() => {
        // Two five-tick frames finish one move, below the catch-up cap.
        loop(last + 84)
        loop(last + 84)
        return [mode, s[8], s[10]]
      })
      assert.deepEqual(state, ['running', tile, 0], key + ' should move one tile')
    }
    if (!touch) {
      await p.click('#start')
      assert.equal(await p.evaluate(() => mode), 'intro')
    }
    await step(2, 'd', 17)
    assert(
      await p.evaluate(() => audio.destination instanceof GainNode && audio.destination.gain.value === 0),
      'the test mixer must never play through speakers',
    )
    if (touch) await p.tap('#plant')
    else await p.keyboard.press('Space')
    await step(4, 'ArrowLeft', 16)
    await step(3, 'ArrowDown', 31)
    assert(await p.evaluate(() => s[FUSE + 17] > 0), 'the drop is still armed around the corner')
    assert.deepEqual(await buttons(), ['pause', 'sound'])
    await image('live')
    await p.click('#pause')
    await p.evaluate(() => window.resumeFrames())
    assert.deepEqual(await buttons(), ['home', 'help', 'sound', 'go', 'again'])
    await image('paused')
    assert(
      await p.evaluate(() => {
        const area = (id: string) => document.getElementById(id)!.getBoundingClientRect()
        const exact = (id: string) =>
          (['left', 'right', 'top', 'bottom'] as const).every(
            (edge) => area(id)[edge] === area('board')[edge],
          )
        return exact('panel') && exact('rail')
      }),
      'the overlay and frame must cover the whole canvas',
    )
    const tick = await p.evaluate(() => s[0])
    await p.waitForTimeout(140)
    assert.equal(await p.evaluate(() => s[0]), tick)
    await p.click('#go')
    await p.waitForFunction(() => s[1] === 10)
    await image('splash')
    await p.waitForFunction(() => s[720 + 17] === 0)
    assert(
      await p.evaluate(
        () =>
          s[11] === 1 &&
          s[40 + 19] === 0 &&
          bank.length === 17 &&
          smears.getImageData(80, 80, 480, 120).data.some((x) => x > 0),
      ),
    )
    // Preparing sounds early or on first use must produce identical PCM.
    assert.equal(
      await p.evaluate((pcm) => {
        const original = new Int16Array(Uint8Array.from(atob(pcm), (c) => c.charCodeAt(0)).buffer)
        for (let i = 0; i < bank.length; i++) {
          const samples = voiceBuffer(i).getChannelData(0)
          if (i < 9) {
            w.duel_voice(buf, samples.length, i)
            const expected = new Float32Array(w.memory.buffer, buf, samples.length)
            if (!samples.every((v, j) => v === expected[j])) return false
          } else if (
            samples.length !== 4800 ||
            !samples.every((v, j) => v === original[(i - 9) * 4800 + j] / 32768)
          )
            return false
        }
        return true
      }, originalPCM),
      true,
    )
    await p.evaluate(() => {
      window.taps = []
      const emit = play
      window.play = (...args) => {
        window.taps.push(args)
        return emit(...args)
      }
    })
    for (let i = 0; i < 4; i++) {
      await p.keyboard.press('p')
      await p.waitForTimeout(96)
    }
    const variation = await p.evaluate(
      () => new Set(window.taps.filter((a) => a[1] === 0.15).map((a) => a[2])).size,
    )
    assert(variation >= 3, 'rapid presses should articulate differently')
    await p.click('#sound')
    await p.waitForTimeout(100)
    assert(await p.evaluate(() => master.gain.value < 0.002))
    assert.equal(await p.evaluate(() => soundOn), false)
    await p.click('#pause')
    await p.click('#help')
    await p.click('#go')
    assert.equal(await p.evaluate(() => mode), 'paused')
    await p.click('#again')
    assert.deepEqual(await p.evaluate(() => [s[1], mode, best]), [0, 'running', 10])
    const finish = async () => {
      const ending = await p.evaluate(() => {
        for (let i = 0; i < 5400 && mode === 'running'; i++) advance()
        return [mode, s[0]]
      })
      assert.equal(ending[0], 'ending')
      // Check the actual hold on the simulation clock. Software rendering
      // can take longer than the animation itself on a hosted runner.
      await p.waitForFunction(() => mode === 'over')
      const [tick, duration, target] = await p.evaluate(() => [s[0], sinceHit(), reduce.matches ? 0.36 : 1])
      assert.equal(tick, ending[1])
      assert(duration >= target && duration <= target + 0.12)
    }
    await finish()
    assert.deepEqual(await p.evaluate(() => [s[2], saved?.length, $('go').textContent]), [
      2,
      1,
      'Retry Pulse',
    ])
    assert.deepEqual(await buttons(), ['home', 'sound', 'go', 'watch'])
    await image('over')
    const original = await p.evaluate(() => [...s, best])
    await p.click('#watch')
    await p.click('#pause')
    assert.equal(await p.textContent('#again'), 'Exit replay')
    assert(await p.isHidden('#home'))
    await p.click('#again')
    assert.deepEqual(await buttons(), ['help', 'sound', 'start'])
    await p.keyboard.press('v')
    await p.keyboard.press('Space')
    await finish()
    assert.deepEqual(await p.evaluate(() => [...s, best]), original)
    assert(await p.evaluate(() => !!replayInput))
    await p.click('#go')
    assert(await p.evaluate(() => mode === 'running' && s[11] === 1))
    // Clock a chain, both permanent upgrades and a kick using real input
    // functions. Stop on the moving frame before the fuse hits the wall.
    await p.addInitScript(() => {
      window.requestAnimationFrame = () => 0
    })
    await p.reload()
    await p.evaluate(() => document.fonts.ready)
    assert.deepEqual(
      await p.evaluate(() => {
        press('right', 2)
        advance()
        press('down', 3)
        for (let i = 0; i < 18; i++) advance()
        const turn = [s[8], s[13]]
        clear()
        for (let i = 0; i < 18; i++) advance()
        reset()
        return turn
      }),
      [33, 3],
    )
    // A three-tick key rollover has the same safe corner behavior as
    // overlapping keys. A longer release, a stop or a reversal must win.
    assert.deepEqual(
      await p.evaluate(() => {
        const run = (gap: number, next: number, ticks: number) => {
          reset()
          change('running')
          press('ArrowRight', 2)
          advance()
          releaseDirection('ArrowRight')
          for (let i = 0; i < gap; i++) advance()
          if (next) press('turn', next)
          while (s[0] < ticks) advance()
          return s[YOU]
        }
        const positions = [run(3, 3, 19), run(4, 3, 19), run(0, 0, 19), run(2, 4, 10)]
        reset()
        return positions
      }),
      [33, 17, 17, 16],
    )
    // A kick changes the imminent lane. Drawing it must never commit a
    // future step, and an incoming correction can replace it on the same tick.
    assert.deepEqual(
      await p.evaluate(() => {
        w.duel_pair(ptr, s.length, 1, 0)
        for (let p = 16; p <= 24; p++) s[TILE + p] = 0
        s[YOU + 4] = 1
        s[FUSE + 17] = 12
        s[OWNER + 17] = CPU
        s[REACH + 17] = 2
        s[LINK + 17] = 1
        const start = s.slice()
        w.duel_step_pair(ptr, s.length, 2, 0)
        scenery()
        const kicked = s.slice()
        draw(0)
        const check = [incoming[16], incoming[22], s.every((word, i) => word === kicked[i])]
        s.set(start)
        w.duel_step_pair(ptr, s.length, 0, 0)
        draw(0)
        return [...check, incoming[16], incoming[22]]
      }),
      [0, 10, true, 10, 0],
    )
    await image('warning')
    await p.evaluate(() => reset())
    const result = await p.evaluate(() => {
      change('running')
      const run = (d: number, n: number, drop = false) => {
        if (d) press('test', d)
        if (drop) plant()
        for (let i = 0; i < n; i++) advance()
        held.clear()
      }
      run(2, 18)
      run(3, 18, true)
      run(4, 18, true)
      const spent = document.querySelectorAll('.reserve .empty').length
      run(1, 9)
      run(0, 117)
      const refills = Array.from(
        document.querySelectorAll('.reserve svg:not(.empty)'),
        (slot) => slot.getAnimations().length,
      )
      run(1, 9)
      run(2, 27)
      run(4, 18)
      run(4, 9, true)
      const fuse = s[FUSE + 17]
      run(2, 3)
      draw(s[0] / 60)
      window.runSteps = run
      return [spent, refills, s[12], s[DIR + 18], s[FUSE + 18] === fuse - 3, $('status').textContent.trim()]
    })
    assert.deepEqual(result, [2, [1, 1], 1, 2, true, 'Kick'])
    assert(await p.evaluate(() => poses[0].stretch > 0 && s[0] - poses[0].kick === 2))
    await image('kick')
    assert(
      await p.evaluate(() => {
        // Return to the pillar and take the third slot under the second gate.
        runSteps(0, 6)
        runSteps(4, 9)
        runSteps(3, 18)
        runSteps(2, 27)
        draw(s[0] / 60)
        return s[17] === 3 && $('status').querySelectorAll('svg').length === 3
      }),
    )
    await image('perks')
    assert(
      await p.evaluate(() => {
        reset()
        change('running')
        for (const p of cells) {
          if (s[TILE + p] === 2) s[TILE + p] = 0
          s[DROP + p] = 0
        }
        scenery()
        s[YOU] = s[YOU + 1] = 81
        s[CPU] = s[CPU + 1] = 83
        s[CPU + 7] = 1000
        runSteps(0, 362)
        draw(s[0] / 60)
        return s[PULSE] === 362 && $('status').textContent.includes('Move in')
      }),
    )
    await image('overtime')
    // Use real directional input to meet a moving rival drop head-on.
    assert.deepEqual(
      await p.evaluate(() => {
        reset()
        change('running')
        s[YOU + 4] = 1
        s[FUSE + 17] = 56
        s[OWNER + 17] = CPU
        s[REACH + 17] = 2
        s[DIR + 17] = 4
        s[TRAVEL + 17] = 3
        press('return', 2)
        for (let j = 0; j < 4; j++) advance()
        draw(4 / 60)
        return [s[DIR + 18], s[FUSE + 18], ...rolling(18), points.at(-1)?.text]
      }),
      [10, 52, 336, 140, 'VOLLEY'],
    )
    await image('volley')
    assert.deepEqual(
      await p.evaluate(() => {
        reset()
        s[CPU] = 18
        s[CPU + 1] = 18
        change('running')
        plant()
        advance()
        const aim = expression(0, 0)
        s[FUSE + 16] = 15
        advance()
        const danger = expression(1, 0)
        s[TILE + 17] = 2
        advance()
        return [aim > 0, danger < 0, poses[1].relief, s[0]]
      }),
      [true, true, 3, 3],
    )
    // Replay the peak of the face-off with the frame clock stopped. The
    // lettering must stay cached and the arena must return to native size.
    const intro = await p.evaluate(() => {
      reset()
      introduced = -1
      start()
      const width = board.canvas.width
      const blit = board.drawImage.bind(board)
      let images = 0
      board.drawImage = function (...args: unknown[]) {
        images++
        Reflect.apply(blit, this, args)
      }
      advanceIntro(0.91)
      draw(0.91)
      Reflect.deleteProperty(board, 'drawImage')
      return [width, images, s[0]]
    })
    assert.equal(intro[0], touch ? 912 : 1824)
    assert(intro[1] > 0 && intro[1] < 200, 'VS drawing budget')
    assert.equal(intro[2], 0)
    await image('versus')
    assert.deepEqual(
      await p.evaluate(() => {
        advanceIntro(0.6)
        return [mode, board.canvas.width, board.getTransform().a]
      }),
      ['running', 1824, 1],
    )
    if (touch) {
      await checkStick(p, image, browser === chromium)
      await checkTouchLayout(p, width, height)
    }
    await gameplayFrames(p)
    assert.deepEqual(errors, [])
    console.log(browser.name(), width, height, 'passed')
  } finally {
    await b.close()
  }
}

async function checkTouchLayout(p: import('playwright').Page, width: number, height: number) {
  // WebKit's emulated phones report zero safe insets. Exercise the
  // notched layout too, including a short viewport with browser bars.
  const views =
    width > height
      ? [
          [width, height],
          [568, 320],
          [844, 390, 59, 21],
        ]
      : [
          [width, height],
          [390, 664, 0, 34],
          [320, 510],
        ]
  for (const [w, h, sides = 0, bottom = 0] of views) {
    await p.setViewportSize({ width: w, height: h })
    const layout = await p.evaluate(
      ([sides, bottom]) => {
        const root = document.documentElement
        root.style.setProperty('--safe-left', sides + 'px')
        root.style.setProperty('--safe-right', sides + 'px')
        root.style.setProperty('--safe-bottom', bottom + 'px')
        const bounds = [...arrows, pad, $('plant')].map((el) => el.getBoundingClientRect())
        return {
          left: Math.min(...bounds.map((r) => r.left)),
          right: innerWidth - Math.max(...bounds.map((r) => r.right)),
          bottom: innerHeight - Math.max(...bounds.map((r) => r.bottom)),
          title: document.querySelector('h1')!.getBoundingClientRect().top,
          overflow: root.scrollWidth > innerWidth || root.scrollHeight > innerHeight,
          pan: getComputedStyle($('shell')).touchAction,
        }
      },
      [sides, bottom],
    )
    const label = w + '×' + h + ' ' + JSON.stringify(layout)
    assert(Math.min(layout.left, layout.right) >= Math.max(24, sides), label)
    assert(layout.bottom >= Math.max(24, bottom), label)
    assert(layout.title >= 0 && !layout.overflow, label)
    assert.equal(layout.pan, 'pinch-zoom', label)
  }
}

async function checkStick(
  p: import('playwright').Page,
  image: (label: string) => Promise<Buffer>,
  testMultiTouch: boolean,
) {
  await p.evaluate(() => {
    reset()
    change('running')
    draw(0)
  })
  const pad = await p.locator('#pad').boundingBox()
  assert(pad)
  const x = Math.round(pad.x + pad.width / 2)
  const y = Math.round(pad.y + pad.height / 2)
  const move = async (dx: number, dy: number, expected: number) => {
    await p.mouse.move(x + dx, y + dy)
    assert.equal(await p.evaluate(() => readControls()[0]), expected, 'steer ' + dx + ', ' + dy)
  }
  await p.mouse.move(x, y)
  await p.mouse.down()
  await move(3, -3, 0) // rest
  await move(24, 0, 2)
  await move(24, 26, 2) // a wobble at 45 degrees should keep the prior axis
  await move(18, 30, 3)
  await move(25, 24, 3)
  await move(0, 0, 0)
  await move(pad.width, 0, 2) // keep control past the rim
  await image('stick')
  await p.mouse.up()
  assert.equal(await p.evaluate(() => stick === null && held.size === 0), true)
  // A cancelled press may still target the original arrow before the
  // browser delivers gotpointercapture on its parent.
  await p.mouse.move(x - pad.width * 0.38, y)
  await p.mouse.down()
  assert.equal(await p.evaluate(() => readControls()[0]), 4)
  await p.evaluate(() => {
    const left = $('pad').querySelector('[data-dir="4"]')!
    left.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: stick!.id }))
  })
  assert.equal(await p.evaluate(() => !stick && readControls()[0] === 0 && !held.size), true)
  await p.mouse.up()
  if (!testMultiTouch) return

  await p.evaluate(() => clear())
  // Two touch points through Chromium's input pipeline. A second
  // finger can plant while the first one moves, then cancellation stops it.
  const input = await p.context().newCDPSession(p)
  const touch = (
    type: 'touchStart' | 'touchMove' | 'touchCancel',
    ...touchPoints: { id: number; x: number; y: number }[]
  ) => input.send('Input.dispatchTouchEvent', { type, touchPoints })
  const button = await p.locator('#plant').boundingBox()
  assert(button)
  const thumb = { id: 1, x: x + 24, y }
  await touch('touchStart', { id: 1, x, y })
  await touch('touchMove', thumb)
  await touch('touchStart', thumb, { id: 2, x: button.x + button.width / 2, y: button.y + button.height / 2 })
  assert.deepEqual(
    await p.evaluate(() => {
      advance()
      return [s[YOU], s[FUSE + 16], s[OWNER + 16], readControls()[0]]
    }),
    [17, 133, 8, 2],
  )
  await touch('touchCancel')
  assert.equal(await p.evaluate(() => stick === null && readControls()[0] === 0), true)
  await touch('touchStart', { id: 1, x, y })
  await touch('touchMove', { id: 1, x: 2, y })
  assert.deepEqual(await p.evaluate(() => [readControls()[0], scrollX, scrollY]), [4, 0, 0])
  await touch('touchCancel')
  await input.detach()
}
