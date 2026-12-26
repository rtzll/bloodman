// The downloadable index stays standalone. Only this build has online controls,
// a QR encoder or networking code. No dev server or source tree in the upload.
import { copyFileSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import project from '../cloudflare.config.ts'
const read = (path: string) => readFileSync(path, 'utf8')
// Invitations and replays all share one card. Never put a room or replay in a preview.
const url = `https://${project.worker.domains[0]}/`
const description = 'One life. Four arenas. Play against the CPU or someone you used to call a friend.'
const alt = 'Red and white drops face off under the Bloodman title.'
const meta = `<meta name="description" content="${description}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:title" content="Bloodman">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${url}preview.jpg">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1280">
<meta property="og:image:height" content="640">
<meta property="og:image:alt" content="${alt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Bloodman">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${url}preview.jpg">
<meta name="twitter:image:alt" content="${alt}">`
const online = [
  '/* QR Code Generator for JavaScript\n' + read('relay/QR-LICENSE.txt') + '*/',
  read('node_modules/qrcode-generator/dist/qrcode.js'),
  transformSync(read('web/pair.ts'), { loader: 'ts' }).code.replace(/^export /gm, ''),
  transformSync(read('web/truce.ts'), { loader: 'ts' }).code,
  transformSync(read('web/friend.ts'), { loader: 'ts' }).code,
].join('\n')
const page = read('index.html')
  .replace(/<meta name="description"[^>]*>/, () => meta)
  .replace('</style>', () => read('web/friend.css') + '</style>')
  .replace('</main>', () => '</main>' + read('web/friend.html'))
  .replace('<script>', () => '<script>\n' + online + '\n</script>\n<script>')
mkdirSync('dist', { recursive: true })
copyFileSync('docs/preview.jpg', 'dist/preview.jpg')
writeFileSync('dist/index.html', page)
