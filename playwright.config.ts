import { defineConfig } from '@playwright/test';

const PREVIEW_PORT = 4173;
const PREVIEW_URL = `http://127.0.0.1:${String(PREVIEW_PORT)}`;
const skipWebServer = process.env.PW_SKIP_WEBSERVER === '1';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 60_000,
  reporter: [['list'], ['html', { open: 'never' }]],
  outputDir: 'test-results',
  ...(skipWebServer
    ? {}
    : {
        webServer: {
          command: `node ./node_modules/vite/bin/vite.js preview --outDir out/renderer --host 127.0.0.1 --port ${String(PREVIEW_PORT)} --strictPort`,
          url: PREVIEW_URL,
          reuseExistingServer: !process.env.CI,
          timeout: 30_000,
          gracefulShutdown: { signal: 'SIGTERM', timeout: 1000 },
        },
      }),
  projects: [
    {
      name: 'chromium-renderer',
      testMatch: /ui-layout\.spec\.ts/,
      use: {
        baseURL: PREVIEW_URL,
        browserName: 'chromium',
        headless: true,
        launchOptions: {
          args: [
            '--use-gl=angle',
            '--use-angle=swiftshader',
            '--enable-unsafe-swiftshader',
            '--ignore-gpu-blocklist',
            '--autoplay-policy=no-user-gesture-required',
          ],
        },
      },
    },
    {
      name: 'electron-smoke',
      testMatch: /electron-smoke\.spec\.ts/,
    },
  ],
});
