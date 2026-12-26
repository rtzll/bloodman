import { chromium, webkit } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
await mkdir('target', { recursive: true })
const url = new URL('index.html?seed=1', import.meta.url).href
for (const [browser, width, height, touch] of [
  [chromium, 1440, 900, false],
  [webkit, 390, 844, true],
  [webkit, 844, 390, true],
  [chromium, 320, 568, true],
]) {
  const b = await browser.launch()
  try {
    const p = await b.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch })
    const errors = []
    p.on('pageerror', (e) => errors.push(String(e)))
    p.on('request', (req) => {
      if (/^https?:/.test(req.url())) errors.push(req.url())
    })
    await p.goto(url)
    await p.waitForFunction(() => typeof mode !== 'undefined' && mode === 'ready')
    await p.evaluate(() => document.fonts.ready)
    const image = (label) => p.screenshot({ path: 'target/' + width + '-' + label + '.png' })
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
    assert.match(await p.textContent('#message'), /Win to advance/)
    await image('help')
    const inside = await p.evaluate(() => {
      const bounds = (id) => document.getElementById(id).getBoundingClientRect()
      return bounds('message').top >= bounds('arena').top && bounds('go').bottom <= bounds('arena').bottom
    })
    assert(inside, 'help exceeds playfield ' + width)
    await p.click('#go')
    if (touch) {
      await p.tap('[data-dir="2"]')
      await p.waitForFunction(() => s[8] === 17 && s[10] === 0)
      await p.tap('#plant')
      await p.tap('[data-dir="4"]')
      await p.waitForFunction(() => s[8] === 16 && s[10] === 0)
      await p.tap('[data-dir="3"]')
    } else {
      await p.click('#start')
      assert.equal(await p.evaluate(() => mode), 'intro')
      await p.keyboard.press('d')
      await p.waitForFunction(() => s[8] === 17 && s[10] === 0)
      await p.keyboard.press('Space')
      await p.keyboard.press('ArrowLeft')
      await p.waitForFunction(() => s[8] === 16 && s[10] === 0)
      await p.keyboard.press('ArrowDown')
    }
    await p.waitForFunction(() => s[210 + 17] > 0 && s[8] === 31, null, { timeout: 3000 })
    assert.deepEqual(await buttons(), ['pause', 'sound'])
    await image('live')
    await p.click('#pause')
    assert.deepEqual(await buttons(), ['help', 'sound', 'go', 'again'])
    await image('paused')
    assert(
      await p.evaluate(() => {
        const area = (id) => document.getElementById(id).getBoundingClientRect()
        const exact = (id) =>
          ['left', 'right', 'top', 'bottom'].every((edge) => area(id)[edge] === area('board')[edge])
        return exact('panel') && exact('rail')
      }),
      'the overlay and frame must cover the whole canvas',
    )
    const tick = await p.evaluate(() => s[0])
    await p.waitForTimeout(140)
    assert.equal(await p.evaluate(() => s[0]), tick)
    await p.click('#go')
    await p.waitForFunction(() => s[1] === 10, null, { timeout: 4500 })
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
    await p.evaluate(() => {
      window.taps = []
      const emit = play
      play = (...args) => {
        window.taps.push(args)
        emit(...args)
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
      await p.evaluate(() => {
        for (let i = 0; i < 5400 && mode === 'running'; i++) advance()
      })
      await p.waitForFunction(() => mode === 'over', null, { timeout: 3500 })
    }
    await finish()
    assert.deepEqual(await p.evaluate(() => [s[2], saved.length, $('go').textContent]), [2, 1, 'Retry Pulse'])
    assert.deepEqual(await buttons(), ['sound', 'go', 'watch', 'copy'])
    await image('over')
    const original = await p.evaluate(() => [...s, best])
    await p.click('#watch')
    await p.click('#pause')
    assert.equal(await p.textContent('#again'), 'Exit replay')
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
    const result = await p.evaluate(() => {
      change('running')
      const run = (d, n, drop = false) => {
        if (d) press('test', d)
        if (drop) plant()
        for (let i = 0; i < n; i++) advance()
        held.clear()
      }
      run(2, 18)
      run(3, 18, true)
      run(4, 18, true)
      run(1, 9)
      run(0, 117)
      run(1, 9)
      run(2, 27)
      run(4, 18)
      run(4, 9, true)
      const fuse = s[FUSE + 17]
      run(2, 3)
      draw(s[0] / 60)
      window.runSteps = run
      return [s[12], s[DIR + 18], s[FUSE + 18] === fuse - 3, $('status').textContent.trim()]
    })
    assert.deepEqual(result, [1, 2, true, 'Kick'])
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
    assert.deepEqual(errors, [])
    console.log(browser.name(), width, height, 'passed')
  } finally {
    await b.close()
  }
}
