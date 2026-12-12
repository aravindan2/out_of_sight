import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  use: {
    baseURL: 'http://127.0.0.1:15173',
    browserName: 'chromium',
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node server/index.mjs',
      url: 'http://127.0.0.1:18787/api/health',
      env: { PORT: '18787', DATA_DIR: '.playwright-data', ROUND_CAP_MS: '5000', HIDING_MS: '30000' },
      reuseExistingServer: !process.env.CI,
      timeout: 15_000,
    },
    {
      command: 'node_modules/.bin/vite --host 127.0.0.1 --port 15173 --strictPort',
      url: 'http://127.0.0.1:15173',
      env: { API_PROXY_TARGET: 'http://127.0.0.1:18787' },
      reuseExistingServer: !process.env.CI,
      timeout: 15_000,
    },
  ],
})
