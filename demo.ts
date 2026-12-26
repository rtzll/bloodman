// Take one short sample from the offline build. Clock the real engine at
// 60 Hz and the screen at 30 Hz, with the same event cues on an offline mix.
import { silenceSpeakers } from './silent-page.ts'
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
await mkdir('target/demo', { recursive: true })
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 784 }, deviceScaleFactor: 1 })
  await silenceSpeakers(page)
  await page.addInitScript(() => {
    window.requestAnimationFrame = () => 0
  })
  await page.goto(new URL('index.html?seed=1', import.meta.url).href)
  await page.evaluate(async () => {
    await document.fonts.ready
    setup(new OfflineAudioContext(2, 48000 * 6, 48000))
    start()
    window.frame = (index) => {
      mixOffset = index / 30
      if (index < 45) {
        advanceIntro(1 / 30)
      } else {
        for (let j = 0; j < 2; j++) {
          mixOffset = (index * 2 + j) / 60
          const step = s[0]
          if (step === 0) press('demo', 2)
          if (step === 18) {
            plant()
            press('demo', 3)
          }
          if (step === 36) {
            plant()
            press('demo', 4)
          }
          if (step === 54) press('demo', 1)
          if (step === 63 || step === 270) held.clear()
          // Collect Kick, plant on the way back and send it down the lane.
          if (step === 180) press('demo', 1)
          if (step === 189) press('demo', 2)
          if (step === 216 || step === 252) press('demo', 4)
          if (step === 234) plant()
          if (step === 243) press('demo', 2)
          if (step === 261) press('demo', 3)
          advance()
        }
      }
      draw(index / 30)
    }
  })
  for (let i = 0; i < 180; i++) {
    await page.evaluate((i) => window.frame(i), i)
    await page.screenshot({ path: 'target/demo/' + String(i).padStart(3, '0') + '.png' })
  }
  console.log(await page.evaluate(() => [s[0], s[1], s[11], s[23]]))
  const samples = await page.evaluate(async () => {
    const mix = await (audio as OfflineAudioContext).startRendering()
    const l = mix.getChannelData(0),
      r = mix.getChannelData(1)
    const bytes = new Int16Array(2 * l.length)
    for (let i = 0; i < l.length; i++) {
      const level = 30000 * min(1, (l.length - i) / 3600)
      bytes[2 * i] = level * Math.tanh(l[i] * 1.3)
      bytes[2 * i + 1] = level * Math.tanh(r[i] * 1.3)
    }
    const raw = new Uint8Array(bytes.buffer)
    let str = ''
    for (let i = 0; i < raw.length; i += 16384) str += String.fromCharCode(...raw.subarray(i, i + 16384))
    return btoa(str)
  })
  await writeFile('target/demo.pcm', Buffer.from(samples, 'base64'))
} finally {
  await browser.close()
}
function ffmpeg(...args: string[]) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' })
}
ffmpeg(
  '-framerate',
  '30',
  '-i',
  'target/demo/%03d.png',
  '-f',
  's16le',
  '-ar',
  '48000',
  '-ac',
  '2',
  '-i',
  'target/demo.pcm',
  '-frames:v',
  '180',
  '-c:v',
  'libx264',
  '-preset',
  'fast',
  '-crf',
  '15',
  '-pix_fmt',
  'yuv420p',
  '-c:a',
  'aac',
  '-b:a',
  '160k',
  '-movflags',
  '+faststart',
  'target/demo.mp4',
)
ffmpeg(
  '-i',
  'target/demo.mp4',
  '-vf',
  'fps=15,scale=760:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
  '-loop',
  '0',
  'target/demo/raw.gif',
)
execFileSync('gifsicle', ['-O2', '--lossy=32', 'target/demo/raw.gif', '-o', 'target/demo.gif'])
