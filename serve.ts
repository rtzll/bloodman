import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
const host = '127.0.0.1',
  port = 5192
createServer(async (req, res) => {
  const path = req.url?.split('?')[0]
  if (path !== '/' && path !== '/index.html') {
    res.writeHead(404).end()
    return
  }
  try {
    const page = await readFile(new URL('index.html', import.meta.url))
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(page)
  } catch {
    res.writeHead(500).end('Build Bloodman with just build.')
  }
}).listen(port, host, () => console.log('Play at http://' + host + ':' + port + '/'))
