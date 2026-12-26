import { cloudflareTest } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [cloudflareTest({ config: true, remoteBindings: false })],
  test: { include: ['relay/*.test.ts'], testTimeout: 15000 },
})
