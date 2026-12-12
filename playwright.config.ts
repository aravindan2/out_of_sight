import { defineConfig } from '@playwright/test'

const appPort = process.env.PLAYWRIGHT_APP_PORT || '15173'
const serverPort = process.env.PLAYWRIGHT_SERVER_PORT || '18787'
const hostedOnly = process.env.PLAYWRIGHT_HOSTED === '1'

export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  use: {
    baseURL: `http://127.0.0.1:${appPort}`,
    browserName: 'chromium',
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  webServer: hostedOnly ? [] : [
    {
      command: 'node server/index.mjs',
      url: `http://127.0.0.1:${serverPort}/api/health`,
      env: { PORT: serverPort, DATA_DIR: '.playwright-data', ROUND_CAP_MS: '5000', HIDING_MS: '30000' },
      reuseExistingServer: !process.env.CI,
      timeout: 15_000,
    },
    {
      command: `node_modules/.bin/vite --host 127.0.0.1 --port ${appPort} --strictPort`,
      url: `http://127.0.0.1:${appPort}`,
      env: { API_PROXY_TARGET: `http://127.0.0.1:${serverPort}` },
      reuseExistingServer: !process.env.CI,
      timeout: 15_000,
    },
  ],
})
