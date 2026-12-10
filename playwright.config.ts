import { defineConfig } from '@playwright/test';

// Uses the Microsoft Edge already installed on Windows, so no browser download
// is needed. Change `channel` to 'chrome', or remove it after
// `npx playwright install chromium`, to use another browser.
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:5179',
    channel: 'msedge',
    viewport: { width: 1360, height: 1000 },
  },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js --port 5179 --strictPort',
    url: 'http://localhost:5179',
    reuseExistingServer: true,
  },
});
