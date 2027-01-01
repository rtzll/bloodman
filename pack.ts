import { readFileSync as file, writeFileSync } from 'node:fs'
import { buildSync, transformSync } from 'esbuild'
import { createHash } from 'node:crypto'
const build = createHash('sha256').update(file('web/duel.wasm')).digest('hex').slice(0, 16)
export const engineFile = 'duel-' + build + '.wasm'
// These builds match the original simulation tick for tick. Keep replay
// links and duel handshakes compatible. New binaries default to a new ID.
const compatible = [
  '22231af61592b310',
  '07d92999a0dd0f86',
  '332751ebcd420aca',
  'e3c90677d4e2dbcc',
  'b4fc8ec1de085489',
]
const rules = compatible.includes(build) ? '9fc9774cbef5d3aa' : build
// Series scoring determines the next arena. Keep older duel clients out
// of the same room without invalidating single-round replay links.
const duelRules = createHash('sha256')
  .update(rules + ':best-of-five')
  .digest('hex')
  .slice(0, 16)
const read = (f: string) => file(f, 'utf8')
const data = (f: string) => file(f).toString('base64')

// Keep each tap independently decodable. Neighbouring samples tend to be
// close, so the high bytes of their differences compress well together.
function packFoley() {
  const pcm = file('assets/foley.pcm')
  const frames = 4800
  if (pcm.length !== 8 * frames * 2) throw Error('Expected eight 100 ms PCM16 taps at 48 kHz')
  return Array.from({ length: 8 }, (_, i) => {
    const tap = pcm.subarray(i * frames * 2, (i + 1) * frames * 2)
    let length = frames
    while (length && tap.readInt16LE((length - 1) * 2) === 0) length--
    const bytes = Buffer.alloc(length * 2)
    let previous = 0
    for (let j = 0; j < length; j++) {
      const sample = tap.readInt16LE(j * 2)
      const delta = sample - previous
      bytes[j] = delta & 255
      bytes[j + length] = (delta >> 8) & 255
      previous = sample
    }
    return bytes.toString('base64')
  })
}

// Bundle imported libraries once. The rest of the page stays a classic
// script so the offline file and the capture tools share the same globals.
export function script(name: string) {
  return transformSync(read('web/' + name + '.ts'), { loader: 'ts', target: 'es2022', minify: true }).code
}

function libraries(online: boolean) {
  const sources = ['snapshot', 'replay', 'steering']
  if (online) sources.push('pair', 'session', 'hosted')
  const result = buildSync({
    stdin: {
      contents: [
        "export * as Platform from './web/platform.ts'",
        ...sources.map((name) => "export * from './web/" + name + ".ts'"),
      ].join('\n'),
      resolveDir: process.cwd(),
    },
    format: 'iife',
    globalName: 'Bloodman',
    target: 'es2022',
    bundle: true,
    minify: true,
    write: false,
  })
  return result.outputFiles[0].text
}

export function gamePage(online = false) {
  const styles = [read('web/style.css')]
  if (online) styles.push(read('web/friend.css'))
  const css = transformSync(styles.join('\n'), { loader: 'css', minify: true }).code
  return read('web/page.html')
    .replace('@ICON@', data('web/favicon.svg'))
    .replace('@FONT@', data('assets/openmono-game.woff2'))
    .replace('@CSS@', () => css)
    .replace('@LICENSES@', () =>
      [
        'LICENSE',
        'node_modules/effect/LICENSE',
        'assets/OpenMono-OFL.txt',
        'assets/Rose-LICENSE.txt',
        'assets/Blood-sounds-LICENSE.txt',
        'THIRD_PARTY_NOTICES.txt',
      ]
        .map(read)
        .join('\n'),
    )
    .replace('@CODE@', () =>
      [
        'const rules="' + rules + '";',
        ...(online ? ['const duelRules="' + duelRules + '";'] : []),
        libraries(online),
        'const {Platform,Slot,Actor,stateWords,maxTicks,newRound,recordInput,playback,finishRound,previousRules,encodeMatch,decodeMatch,StickIntent} = Bloodman;',
        online ? 'const {DuelSeries,PairTimeline,startWait,startDuel,loadQR} = Bloodman;' : '',
        'const foley=' + JSON.stringify(packFoley()) + ';',
        ...['art', 'hud', 'effects', 'audio', 'arenas', 'finish', 'finale', 'intro', 'touch', 'game'].map(
          script,
        ),
        online
          ? 'Bloodman.startHosted(engineDownload,boot);'
          : 'boot(new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(atob("' +
            data('web/duel.wasm') +
            '"),c=>c.charCodeAt(0)))));',
      ].join('\n'),
    )
}

if (import.meta.main) writeFileSync('index.html', gamePage())
