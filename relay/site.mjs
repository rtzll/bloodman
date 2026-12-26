// The downloadable index stays standalone. Only this build has online controls,
// a QR encoder or networking code. No dev server or source tree in the upload.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
const read = (path) => readFileSync(path, 'utf8')
const online = [
  '/* QR Code Generator for JavaScript\n' + read('relay/QR-LICENSE.txt') + '*/',
  read('node_modules/qrcode-generator/dist/qrcode.js'),
  read('web/pair.mjs').replace(/^export /gm, ''),
  read('web/friend.js'),
].join('\n')
const page = read('index.html')
  .replace('</style>', () => read('web/friend.css') + '</style>')
  .replace('</main>', () => '</main>' + read('web/friend.html'))
  .replace('<script>', () => '<script>\n' + online + '\n</script>\n<script>')
mkdirSync('dist', { recursive: true })
writeFileSync('dist/index.html', page)
