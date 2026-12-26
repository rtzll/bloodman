// cf consumes a prebuilt Worker, the game page and its share card. There is
// deliberately no Wasm module in the server manifest.
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { stripTypeScriptTypes } from 'node:module'
import {
  getWorkerBundleDir,
  writeAssets,
  writeRootConfig,
  writeWorkerConfig,
} from '@cloudflare/build-output-utils'
import project from '../cloudflare.config.ts'

const config = project.worker
const root = process.cwd()
const bundle = getWorkerBundleDir(root)
const code = stripTypeScriptTypes(await readFile(config.entrypoint, 'utf8'))
await mkdir(bundle, { recursive: true })
await writeFile(join(bundle, 'worker.mjs'), code)
const assets = new Set(['index.html', 'preview.jpg'])
await writeAssets({ root, sourceDirectory: 'dist', filter: (path) => assets.has(path) })
await writeWorkerConfig({
  root,
  config,
  manifest: { type: 'complete', mainModule: 'worker.mjs', modules: { 'worker.mjs': { type: 'esm' } } },
})
await writeRootConfig({ root, buildContext: { isPreview: false } })
