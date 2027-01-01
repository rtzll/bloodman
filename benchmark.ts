// Alternate local builds in a single browser to reduce warm-up and load bias.
// This measures browser work through the draw call, not network or display latency.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { chromium, webkit } from 'playwright'
import { getWorkerBundleDir } from '@cloudflare/build-output-utils'
import { silenceSpeakers } from './silent-page.ts'
import { gameplayFrames } from './render-test.ts'

const count = Number(process.env.SAMPLES || 12)
assert(Number.isInteger(count) && count >= 2 && count <= 200)
const baseline = process.argv[2]
const versions = baseline ? ['before', 'after'] : ['after']
const engines = new Map<string, Buffer>()
const samples: { engine: string; version: string; build: string; startup: number; input: number }[] = []
const sizes = []
const rendering = []
const files = {
  offline: 'index.html',
  online: 'dist/index.html',
  worker: join(getWorkerBundleDir(process.cwd()), 'worker.mjs'),
}
for (const [build, file] of Object.entries(files)) {
  for (const version of versions) {
    const source =
      version === 'after' ? file : join(baseline, build === 'worker' ? 'worker.mjs' : build + '.html')
    const body = await readFile(source)
    // Historical builds embedded Wasm. Count a separate engine once,
    // including its own compression stream, and serve it to both browsers.
    const parts = [body]
    const engine = build === 'online' && body.toString().match(/"(duel-[a-f0-9]+\.wasm)"/)?.[1]
    if (engine) {
      const wasm = await readFile(join(dirname(source), engine))
      engines.set(engine, wasm)
      parts.push(wasm)
    }
    sizes.push({
      build,
      version,
      bytes: parts.reduce((n, part) => n + part.length, 0),
      gzip: parts.reduce((n, part) => n + gzipSync(part, { level: 9 }).length, 0),
    })
  }
}
console.table(sizes)
const quantile = (values: number[], p: number) => {
  const sorted = values.slice().sort((a, b) => a - b)
  return Number(sorted[Math.ceil(values.length * p) - 1].toFixed(1))
}
for (const driver of [chromium, webkit]) {
  const engine = driver.name()
  const browser = await driver.launch()
  try {
    const mobile = driver === webkit
    const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }
    const p = await browser.newPage({ viewport, isMobile: mobile, hasTouch: mobile })
    await silenceSpeakers(p)
    await p.addInitScript(() => {
      const raf = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = (cb) =>
        raf((time) => {
          cb(time)
          if (
            typeof mode !== 'undefined' &&
            mode === 'ready' &&
            !performance.getEntriesByName('ready-frame').length
          )
            performance.mark('ready-frame')
        })
    })
    for (const build of ['offline', 'online'] as const) {
      const pages = new Map<string, Buffer>()
      for (const version of versions)
        pages.set(
          version,
          await readFile(version === 'after' ? files[build] : join(baseline, build + '.html')),
        )
      await p.route('**/*', (route) => {
        const url = new URL(route.request().url())
        const path = url.pathname.slice(1)
        const wasm = engines.get(path)
        if (wasm) return route.fulfill({ contentType: 'application/wasm', body: wasm })
        const body = pages.get(path)
        return body ? route.fulfill({ contentType: 'text/html', body }) : route.abort()
      })
      for (let i = -1; i < count; i++) {
        for (const version of i % 2 ? [...versions].reverse() : versions) {
          await p.goto('https://bloodman.test/' + version + '?seed=1&arena=pulse')
          await p.waitForFunction(() => performance.getEntriesByName('ready-frame').length === 1)
          const result = await p.evaluate(
            async (delay) => {
              unlock()
              if (!(audio.destination instanceof GainNode) || audio.destination.gain.value !== 0)
                throw Error('Benchmark audio must be silent')
              await new Promise((resolve) => setTimeout(resolve, delay))
              const began = performance.now()
              window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' }))
              while (s[8] !== 17) {
                await new Promise((resolve) => requestAnimationFrame(resolve))
                if (performance.now() - began > 2000) throw Error('First move never reached tile 17')
              }
              const input = performance.now() - began
              window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' }))
              return { startup: performance.getEntriesByName('ready-frame')[0].startTime, input }
            },
            ((i + 1) * 7) % 17,
          )
          if (i >= 0) samples.push({ engine, version, build, ...result })
        }
      }
      for (const version of versions) {
        await p.goto('https://bloodman.test/' + version + '?seed=1&arena=pulse')
        await p.waitForFunction(() => performance.getEntriesByName('ready-frame').length === 1)
        for (const run of await gameplayFrames(p, version === 'after'))
          rendering.push({ engine, version, build, ...run })
        const rows = samples.filter((s) => s.engine === engine && s.version === version && s.build === build)
        const stat = (key: 'startup' | 'input') =>
          [0.5, 0.95]
            .map((q) =>
              quantile(
                rows.map((r) => r[key]),
                q,
              ),
            )
            .join('/')
        console.log(engine, build, version, 'ms p50/p95', 'startup', stat('startup'), 'input', stat('input'))
      }
      await p.unroute('**/*')
    }
  } finally {
    await browser.close()
  }
}
console.table(rendering)
await mkdir('target', { recursive: true })
await writeFile('target/benchmark.json', JSON.stringify({ count, sizes, samples, rendering }, null, 2))
