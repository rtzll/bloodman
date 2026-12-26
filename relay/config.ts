import { buildSync } from 'esbuild'
import project from '../cloudflare.config.ts'

// The prebuilt manifest accepts resolved exports, without cf's optional
// container factory. Duel only uses the two SQLite binding fields.
const { type, storage } = project.worker.exports.Duel
if (storage !== 'sqlite') throw Error('Duel requires SQLite storage')
export const config = { ...project.worker, exports: { Duel: { type, storage } } }

// Use exactly the same ESM bundle for Miniflare and the prebuilt upload.
export function workerSource() {
  return buildSync({
    entryPoints: [config.entrypoint],
    bundle: true,
    minify: true,
    format: 'esm',
    platform: 'neutral',
    external: ['cloudflare:*'],
    target: 'es2022',
    write: false,
  }).outputFiles[0].text
}
