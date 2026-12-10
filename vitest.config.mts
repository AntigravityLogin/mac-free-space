import { defineConfig } from 'vitest/config'

// Separate from vite.config.ts: the Electron renderer plugin breaks Node tests.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
