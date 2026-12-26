// Same Worker, Durable Object and static assets as the hosted build.
// Keep all traffic on loopback unless a LAN address is explicitly requested.
import { readFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { stripTypeScriptTypes } from 'node:module'
import { Miniflare } from 'miniflare'

import project from '../cloudflare.config.ts'
const { name, compatibilityDate, env, assets, exports, entrypoint } = project.worker
const code = stripTypeScriptTypes(readFileSync(entrypoint, 'utf8'))
export function localRelay(port, host = '127.0.0.1') {
  return new Miniflare({
    host,
    port,
    workers: [
      {
        config: {
          name,
          compatibilityDate,
          env,
          exports,
          assets: { ...assets, directory: './dist', hasUserWorker: true },
          manifest: { mainModule: 'worker.mjs', modules: { 'worker.mjs': { type: 'esm', contents: code } } },
        },
      },
    ],
  })
}
// Never guess between, for example, Wi-Fi and a VPN or bind every interface.
function lanAddress() {
  const addresses = Object.values(networkInterfaces())
    .flat()
    .filter(
      (ip) =>
        ip.family === 'IPv4' &&
        !ip.internal &&
        /^(10\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.)/.test(ip.address),
    )
    .map((ip) => ip.address)
  if (addresses.length !== 1) {
    throw Error(
      'Choose your Wi-Fi address with HOST=<private IPv4> npm run dev. Found: ' +
        (addresses.join(', ') || 'none'),
    )
  }
  return addresses[0]
}

if (import.meta.main) {
  const host = process.env.HOST || (process.argv.includes('--lan') ? lanAddress() : '127.0.0.1')
  const port = Number(process.env.PORT || 5193)
  const worker = localRelay(port, host)
  // On a specific network interface Miniflare reports an extra, internal
  // loopback socket as ready. Invite links must use the public-facing socket.
  const ready = await worker.ready
  const address = host.includes(':') ? '[' + host + ']' : host
  console.log('Play at ' + (port ? `http://${address}:${port}/` : ready))
  if (host === '127.0.0.1') console.log('For a phone on the same Wi-Fi, run npm run dev:lan.')
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => worker.dispose())
}
