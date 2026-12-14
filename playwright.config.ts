import { defineConfig, devices } from '@playwright/test';

// Set BASE_URL to test a deployed site instead of a local dev server, e.g.
//   BASE_URL=https://asterism-beryl.vercel.app npm run test:e2e
declare const process: { env: Record<string, string | undefined> };
const BASE_URL = process.env.BASE_URL;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  use: BASE_URL ? { baseURL: BASE_URL } : undefined,
  projects: [
    {
      name: 'desktop',
      testIgnore: /phone/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1360, height: 1000 } },
    },
    {
      name: 'phone',
      testMatch: /phone/,
      use: { ...devices['Pixel 7'] },
    },
  ],
  webServer: BASE_URL
    ? undefined
    : {
        command: 'vite --host 127.0.0.1 --port 5179',
        // Use only the address reported by the Vite instance this run starts.
        wait: { stdout: /Local:\s+(?<playwright_test_base_url>http:\/\/127\.0\.0\.1:\d+)/ },
      },
});
