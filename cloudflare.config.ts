import { bindings, defineConfig, exports } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'bloodman',
    entrypoint: './relay/worker.ts',
    compatibilityDate: '2026-12-01',
    domains: ['bloodman.christianrotzoll.com'],
    workersDev: false,
    previewUrls: false,
    exports: { Duel: exports.durableObject({ storage: 'sqlite' }) },
    env: { INVITES: bindings.rateLimit({ namespace: '1001', simple: { limit: 30, period: 60 } }) },
    assets: { runWorkerFirst: ['/duels', '/duels/*'] },
  },
})
