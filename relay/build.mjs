// cf consumes a prebuilt Worker and a single static HTML asset. There is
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
await writeAssets({ root, sourceDirectory: 'dist', filter: (path) => path === 'index.html' })
await writeWorkerConfig({
  root,
  config,
  manifest: { type: 'complete', mainModule: 'worker.mjs', modules: { 'worker.mjs': { type: 'esm' } } },
})
await writeRootConfig({ root, buildContext: { isPreview: false } })
