// Wasm is a static browser asset. The relay never runs the engine.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  cleanBuildOutputDir,
  getWorkerBundleDir,
  writeAssets,
  writeRootConfig,
  writeWorkerConfig,
} from '@cloudflare/build-output-utils'
import { config, workerSource } from './config.ts'
import { engineFile } from '../pack.ts'

const root = process.cwd()
const bundle = getWorkerBundleDir(root)
const code = workerSource()
// writeAssets skips files already present. Repeated builds must publish
// the current HTML and only the version of the engine it references.
await cleanBuildOutputDir(root)
await mkdir(bundle, { recursive: true })
await writeFile(join(bundle, 'worker.mjs'), code)
const assets = new Set(['index.html', 'preview.jpg', 'robots.txt', engineFile, 'qr.js'])
await writeAssets({ root, sourceDirectory: 'dist', filter: (path) => assets.has(path) })
await writeWorkerConfig({
  root,
  config,
  manifest: { type: 'complete', mainModule: 'worker.mjs', modules: { 'worker.mjs': { type: 'esm' } } },
})
await writeRootConfig({ root, buildContext: { mode: 'build', isPreview: false } })
