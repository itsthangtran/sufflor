import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { include: ['test/**/*.test.ts'], setupFiles: ['test/setup/locale.ts'], testTimeout: 5_000, hookTimeout: 10_000 } })
