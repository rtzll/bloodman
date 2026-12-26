import { readFileSync as file, writeFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import { createHash } from 'node:crypto'
const build = createHash('sha256').update(file('web/duel.wasm')).digest('hex').slice(0, 16)
const read = (f: string) => file(f, 'utf8')
const data = (f: string) => file(f).toString('base64')
const moduleCode = (path: string) => transformSync(read(path), { loader: 'ts' }).code.replace(/^export /gm, '')
const page = read('web/page.html')
  .replace('@ICON@', data('web/favicon.svg'))
  .replace('@FONT@', data('assets/openmono-kinky-400.woff2'))
  .replace('@CSS@', () => read('web/style.css'))
  .replace('@LICENSES@', () =>
    [
      'LICENSE',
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
      'const rules="' + build + '";',
      moduleCode('web/replay.ts'),
      moduleCode('web/steering.ts'),
      'const binary="' + data('web/duel.wasm') + '";',
      'const foley="' + data('assets/foley.pcm') + '";',
      ...['art', 'hud', 'effects', 'audio', 'arenas', 'finish', 'finale', 'intro', 'touch', 'game'].map((name) => moduleCode('web/' + name + '.ts')),
    ].join('\n'),
  )
writeFileSync('index.html', page)
