// The downloadable index stays standalone. Only this build has online controls,
// a QR encoder or networking code. No dev server or source tree in the upload.
import { copyFileSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { buildSync } from 'esbuild'
import { engineFile, gamePage, script } from '../pack.ts'
import project from '../cloudflare.config.ts'
const read = (path: string) => readFileSync(path, 'utf8')
// Invitations and replays all share one card. Never put a room or replay in a preview.
const url = `https://${project.worker.domains[0]}/`
const description = 'One life. Four arenas. Play against the CPU or someone you used to call a friend.'
const alt = 'Red and white drops face off under the Bloodman title.'
// Start the single request before the inline font and scripts arrive.
// WebKit can download a fetch preload twice. Keep even an early network
// failure for the boot effect to handle once the page has parsed.
const meta = `<script>const engineDownload=fetch("${engineFile}").catch(()=>Response.error())</script>
<meta name="description" content="${description}">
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
const online = [script('truce'), script('friend')].join('\n')
const page = gamePage(true)
  .replace('</style>', () => read('web/friend.css') + '</style>')
  .replace('</main>', () => '</main>' + read('web/friend.html'))
  .replace('<script>', () => '<script>\n' + online + '\n</script>\n<script>')
  .replace(/<meta name="description"[^>]*>/, () => meta)
mkdirSync('dist', { recursive: true })
buildSync({
  entryPoints: ['web/qr.ts'],
  outfile: 'dist/qr.js',
  format: 'esm',
  target: 'es2022',
  bundle: true,
  minify: true,
  banner: { js: '/* QR Code Generator for JavaScript\n' + read('relay/QR-LICENSE.txt') + '*/' },
})
copyFileSync('docs/preview.jpg', 'dist/preview.jpg')
copyFileSync('web/duel.wasm', 'dist/' + engineFile)
writeFileSync('dist/index.html', page)
