import { silenceSpeakers } from './silent-page.ts'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
await mkdir('target', { recursive: true })
const browser = await chromium.launch()
try {
  const p = await browser.newPage({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true })
  await silenceSpeakers(p)
  const errors: string[] = []
  p.on('pageerror', (e) => errors.push(String(e)))
  await p.addInitScript(() => {
    window.requestAnimationFrame = () => 0
    window.finishHold = () => {
      if (mode !== 'ending') throw Error('duel did not end')
      const frozen = s.slice()
      const campaign = !reduce.matches && practice < 0 && !replayInput && !s[39] && s[2] === 1 && s[5] === 3
      if (!!finale !== campaign || $('skip').hidden === campaign) throw Error('unexpected finale')
      for (let j = 0; j < (campaign ? 44 : 11) && mode === 'ending'; j++) {
        loop(last + 110)
        if (campaign && j === 14 && !((finale?.image?.ink.length ?? 0) > 3000))
          throw Error('missing heart print')
        if (j === 2 && !reduce.matches) {
          for (const id of [0, 1]) {
            if (s[2] !== id + 1 && fragments[id].length < 200) throw Error('missing knockout ink')
          }
        }
      }
      if (!s.every((v, i) => v === frozen[i])) throw Error('ending changed the simulation')
      if (finale || $('rail').style.opacity || (lives[0].children[1] as SVGElement).style.transform)
        throw Error('stale finale')
    }
  })
  // Exercise sharing on a web origin, with all requests fulfilled locally.
  const url = 'https://bloodman.test/?seed=1'
  const body = await readFile(new URL('index.html', import.meta.url))
  await p.route('https://bloodman.test/**', (route) => route.fulfill({ contentType: 'text/html', body }))
  await p.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          window.copiedReplay = text
        },
      },
    })
  })
  await p.goto(url)
  await p.evaluate(() => document.fonts.ready)
  const snap = async (label: string | number) => {
    await p.evaluate(() => draw(0.37))
    await p.screenshot({ path: 'target/arena-' + label + '.png' })
  }
  const panelFits = async () => {
    assert(
      await p.evaluate(() => {
        const area = $('arena').getBoundingClientRect()
        return [...$('panel').children].every((el) => {
          if (el instanceof HTMLElement && el.hidden) return true
          const rect = el.getBoundingClientRect()
          return (
            rect.top >= area.top &&
            rect.bottom <= area.bottom &&
            rect.left >= area.left &&
            rect.right <= area.right
          )
        })
      }),
      'arena summary exceeds the board',
    )
  }
  const finish = async (draw = false) =>
    p.evaluate((draw) => {
      if (mode === 'ready' || mode === 'intro') start(true)
      if (draw) s[FIRE + 16] = 5
      s[FIRE + 148] = 5
      s[SOURCE + 148] = YOU
      advance()
      finishHold()
      return [mode, s[2], s[5], s[1], checkpoint.arena, checkpoint.score]
    }, draw)
  const state = () => p.evaluate(() => [mode, s[5], s[1]])
  const stored = () => p.evaluate(() => JSON.parse(localStorage.bloodmanArena))
  const names = ['Pulse', 'Vein', 'Clot', 'Systole']
  const count = names.length
  for (let i = 0; i < count; i++) {
    await p.keyboard.press(String(((i + 1) % count) + 1))
    assert.equal(await p.textContent('#stage-name'), names[i])
    assert.equal(await p.textContent('#rival b'), 'CPU')
    assert.equal(await p.getAttribute('#rival', 'aria-label'), 'CPU')
    assert.equal(await p.textContent('#start-label'), i ? 'Continue' : 'Play')
    assert.equal(await p.evaluate(() => s[5]), i)
    await snap(i)
    await p.dispatchEvent('#start', 'click')
    assert.deepEqual(await state(), ['intro', i, 250 * i])
    await p.evaluate(() => {
      for (let j = 0; j < 9; j++) loop(last + 100)
    })
    assert.equal(await p.evaluate(() => s[0]), 0)
    await snap('intro-' + i)
    if (i === 0)
      await p.evaluate(() => {
        for (let j = 0; j < 6; j++) loop(last + 100)
      })
    if (i === 1) await p.tap('#skip')
    if (i === 2) await p.keyboard.press('Enter')
    if (i === 3) await p.tap('#board')
    assert.deepEqual(await state(), ['running', i, 250 * i])
    assert.equal(await p.evaluate(() => s[0]), 0)
    if (i === 1) {
      assert(
        await p.evaluate(() => {
          start()
          s[TILE + 49] = 0
          s[FUSE + 48] = 133
          s[REACH + 48] = 2
          s[OWNER + 48] = CPU
          for (let j = 0; j < 20; j++) advance()
          return s[FUSE + 49] === 113 && rolling(49).every(Number.isFinite)
        }),
      )
      await p.evaluate(() => reset())
    }
    if (i === 2) {
      await p.evaluate(() => {
        start()
        s[TILE + 49] = 0
        s[DROP + 49] = 0
        s[ZONE + 49] = 24
        scenery()
      })
      await snap('clot')
      assert(
        await p.evaluate(() => {
          for (let j = 0; j < 24; j++) advance()
          return s[TILE + 49] === 2
        }),
      )
      await p.evaluate(() => reset())
    }
    if (i === 3) {
      await p.evaluate(() => {
        start()
        s[YOU] = s[YOU + 1] = 81
        s[CPU] = s[CPU + 1] = 83
        s[CPU + 7] = 999
        s[0] = 359
        advance()
      })
      await snap('warning')
      assert(
        await p.evaluate(() => {
          s[0] = 599
          advance()
          return s[SQUEEZE] === -120 && $('status').textContent.includes('Reopens')
        }),
      )
      await snap('closed')
      assert(
        await p.evaluate(() => {
          s[0] = 719
          advance()
          return s[SQUEEZE] === 0 && !$('status').textContent.includes('Reopens')
        }),
      )
      await p.evaluate(() => reset())
    }
    const bank = i * 250
    // Score some points in a draw. None can be collected twice on retry.
    assert.deepEqual(await finish(true), ['over', 3, i, bank + 250, i, bank])
    assert.equal(await p.textContent('#go'), 'Retry ' + names[i])
    await p.dispatchEvent('#go', 'click')
    assert.deepEqual(await state(), ['running', i, bank])
    const text = await p.evaluate(() => {
      plant()
      for (let j = 0; j < 180 && mode === 'running'; j++) advance()
      finishHold()
      return btoa(encodeMatch(rules, saved!))
    })
    assert.deepEqual(await state(), ['over', i, bank])
    assert.equal(await p.textContent('#message h2'), 'CPU wins')
    assert.equal(await p.textContent('#go'), 'Retry ' + names[i])
    await panelFits()
    assert(await p.isVisible('#copy'))
    await p.dispatchEvent('#copy', 'click')
    const link = await p.evaluate(() => window.copiedReplay)
    assert.equal(link, url + '#watch=' + text)
    await p.keyboard.press('Escape')
    assert.deepEqual(await state(), ['ready', i, bank])
    assert.equal(await p.evaluate(() => btoa(encodeMatch(rules, saved!))), text)
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'start')
    await p.goto('about:blank')
    await p.goto(link)
    assert.equal(await p.textContent('#start-label'), 'Watch replay')
    await p.dispatchEvent('#start', 'click')
    const result = await p.evaluate(() => {
      for (let j = 0; j < 180 && mode === 'running'; j++) advance()
      finishHold()
      return [mode, s[2], s[5], s[1], checkpoint.arena, checkpoint.score]
    })
    assert.deepEqual(result, ['over', 2, i, bank, i, bank])
    assert.equal(await p.textContent('#rival b'), 'CPU')
    assert.equal(await p.textContent('#message h2'), 'CPU wins')
    await p.dispatchEvent('#go', 'click')
    assert.deepEqual(await state(), ['intro', i, bank])
    assert.equal(p.url(), url, 'leaving playback clears only the replay fragment')
    await p.dispatchEvent('#skip', 'click')
    assert.deepEqual(await state(), ['running', i, bank])

    const next = (i + 1) % count
    assert.deepEqual(await finish(), ['over', 1, i, bank + 250, next, next * 250])
    await panelFits()
    await snap('cleared-' + i)
    assert.deepEqual(await stored(), { arena: next, score: next * 250 })
    assert.equal(await p.textContent('#go'), next ? 'Next arena' : 'Play again')
    assert((await p.textContent('#message'))?.includes(next ? names[next] : 'Run complete'))
    await p.dispatchEvent('#home', 'click')
    assert.deepEqual(await state(), ['ready', next, next * 250])
    assert.equal(await p.textContent('#start-label'), next ? 'Continue' : 'Play')
    await p.dispatchEvent('#start', 'click')
    assert.deepEqual(await state(), ['intro', next, next * 250])
    await p.goto(url)
    assert.deepEqual(await state(), ['ready', next, next * 250])
  }
  await p.goto(url + '&arena=clot')
  assert.equal(await p.textContent('#start-label'), 'Play')
  assert.deepEqual(await finish(), ['over', 1, 2, 250, 3, 250])
  await p.dispatchEvent('#go', 'click')
  assert.deepEqual(await finish(), ['over', 1, 3, 500, 0, 0])
  assert.match((await p.textContent('#message')) ?? '', /Final arena cleared/)
  assert.deepEqual(await stored(), { arena: 0, score: 0 })
  for (const skip of ['Enter', 'board', 'skip', 'reduce']) {
    await p.goto(url)
    if (skip === 'reduce') await p.emulateMedia({ reducedMotion: 'reduce' })
    await p.evaluate(() => {
      loadRound(newRound(1, 3, 750), false)
      start(true)
      s[FIRE + 148] = 5
      s[SOURCE + 148] = YOU
      advance()
      if (reduce.matches) return finishHold()
      for (let i = 0; i < 38; i++) loop(last + 110)
      if (!finale?.life?.style.transform) throw Error('heart never left the board')
    })
    if (skip === 'Enter') await p.keyboard.press('Enter')
    else if (skip !== 'reduce') await p.dispatchEvent('#' + skip, 'click')
    assert.deepEqual(await state(), ['over', 3, 1000])
    assert.equal(await p.textContent('#message h2'), 'Run complete')
    const cleanup = await p.evaluate(() => [
      !!finale,
      $('rail').style.opacity,
      (lives[0].children[1] as SVGElement).style.transform,
      music.size,
    ])
    assert.deepEqual(cleanup.slice(0, 3), [false, '', ''], skip)
    if (skip !== 'reduce') assert.equal(cleanup[3], 0, skip)
    assert.deepEqual(await stored(), { arena: 0, score: 0 })
  }
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  // Existing arena-only saves and three-round recordings still load.
  await p.evaluate(() => {
    localStorage.bloodmanArena = '2'
  })
  await p.goto(url)
  assert.deepEqual(await state(), ['ready', 2, 0])
  // The pause hint must describe the recording's rules, even after the
  // current arena changed to a six-second regrowth cycle.
  for (const [originalRules, seconds] of [
    ['1b8500966e18086a', 10],
    ['f949f330d375c34a', 10],
    ['7dcdeff81e69892b', 6],
    ['9fc9774cbef5d3aa', 6],
  ] as const) {
    const hint = await p.evaluate((originalRules) => {
      loadRound({ ...newRound(1, 2), originalRules }, true)
      change('paused')
      return $('message').textContent
    }, originalRules)
    assert(hint?.includes('Broken crates grow back in ' + seconds + ' s.'), originalRules)
  }
  // Recorded before the rival refactor. The Hunter reaches a stationary
  // player on tick 1092 without changing the banked score.
  const hunter = {
    version: 1,
    rules: '9fc9774cbef5d3aa',
    rounds: [{ seed: 1, arena: 2, startScore: 500, inputs: [], ticks: 1092, result: 2, score: 500 }],
  }
  await p.goto(url + '&hunter=1#watch=' + Buffer.from(JSON.stringify(hunter)).toString('base64'))
  assert.equal(await p.textContent('#start-label'), 'Watch replay')
  await p.dispatchEvent('#start', 'click')
  assert.deepEqual(
    await p.evaluate(() => {
      for (let i = 0; i < 1092 && mode === 'running'; i++) advance()
      finishHold()
      return [s[0], s[2], s[1]]
    }),
    [1092, 2, 500],
  )
  const legacy = {
    version: 1,
    rules: 'f2c716e5869f7293',
    rounds: [1, 2, 3].map((seed) => ({
      seed,
      arena: 0,
      ticks: 133,
      result: 2,
      inputs: [
        [0, 8],
        [1, 0],
      ],
      score: 0,
    })),
  }
  await p.goto(url + '&old=1#watch=' + Buffer.from(JSON.stringify(legacy)).toString('base64'))
  assert.equal(await p.textContent('#start-label'), 'Watch replay')
  await p.dispatchEvent('#start', 'click')
  for (const expected of ['round', 'round', 'over']) {
    assert.equal(
      await p.evaluate(() => {
        if (mode === 'round') primary()
        for (let j = 0; j < 133; j++) advance()
        finishHold()
        return mode
      }),
      expected,
    )
  }
  await p.dispatchEvent('#go', 'click')
  assert.deepEqual(await state(), ['intro', 2, 0])
  await p.keyboard.press('ArrowRight')
  assert.deepEqual(await state(), ['running', 2, 0])
  assert.equal(
    await p.evaluate(() => {
      advance()
      return s[YOU]
    }),
    17,
  )
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.reload()
  await p.dispatchEvent('#start', 'click')
  assert.deepEqual(await state(), ['running', 2, 0])
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await p.evaluate(() => {
    localStorage.bloodmanArena = 'bogus'
  })
  await p.goto(url)
  assert.deepEqual(await state(), ['ready', 0, 0])
  await p.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw Error('Storage disabled')
      },
    })
  })
  await p.reload()
  assert.deepEqual(await finish(), ['over', 1, 0, 250, 1, 250])
  // Render the live mixer offline. The rival answers on the right, the
  // heartbeat advances under pressure and the final phrase resolves.
  await p.goto(url + '&audio')
  const mix = await p.evaluate(async () => {
    setup(new OfflineAudioContext(2, 48000 * 10, 48000))
    const motifs: number[][] = []
    const emit = play
    window.play = (...args) => {
      if (args[0] === GLASS && args[1] === 0.46) motifs.at(-1)!.push(args[2]!)
      return emit(...args)
    }
    for (let i = 0; i < 4; i++) {
      mixOffset = i * 0.7
      s[5] = i
      tuneArena()
      motifs.push([])
      entrance(1)
    }
    mixOffset = 2.8
    s[5] = 0
    tuneArena()
    s[0] = 42
    heartbeat()
    s[0] = 72
    heartbeat()
    const calm = heartbeatAt
    mixOffset = 3.3
    poses[0].danger = 1
    heartbeat()
    const urgent = heartbeatAt
    mixOffset = 3.6
    s[LINK + 82] = 3
    impact(82, 0, 0)
    mixOffset = 4
    s[5] = 3
    tuneArena()
    s[2] = 1
    beginFinale()
    outcome(1)
    const result = await (audio as OfflineAudioContext).startRendering()
    const energy = (channel: number, from: number, to: number) =>
      result
        .getChannelData(channel)
        .subarray(from * 48000, to * 48000)
        .reduce((sum, x) => sum + x * x, 0)
    return {
      calls: new Set(motifs.map((x) => x.join(','))).size,
      calm,
      urgent,
      right: energy(1, 0, 2.7),
      left: energy(0, 0, 2.7),
      pulses: downbeats.map((at) => energy(0, 4 + at, 4.18 + at)),
      final: energy(0, 8.46, 8.92),
      finite: [0, 1].every((c) => result.getChannelData(c).every(Number.isFinite)),
    }
  })
  assert.equal(mix.calls, 4)
  assert.deepEqual([mix.calm, mix.urgent], [42, 72])
  assert(
    mix.finite && mix.right > mix.left && mix.left > 0 && mix.final > 1 && mix.pulses.every((v) => v > 1),
    JSON.stringify(mix),
  )
  assert.deepEqual(errors, [])
  console.log(count, 'one-win arenas, scores, retries, saved progression and shared replays passed')
} finally {
  await browser.close()
}
