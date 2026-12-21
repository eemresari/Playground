// F21 ölçüm koşucusu yapılandırması (`npm run olcum:vision`). Normal test:e2e paketi bu dosyaları görmez (testMatch *.spec.js).
// Tarayıcı/sunucu ayarları playwright.config.js ile aynı; tek proje, adı 'chromium' (fixture helpers/studio.js proje adına bakar).
import { defineConfig } from '@playwright/test';
import { e2e } from './test/e2e/e2e.config.js';

export default defineConfig({
  testDir: 'test/perf',
  testMatch: '**/*.perf.js',
  outputDir: 'test-results',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: e2e.perf.testTimeoutMs,
  expect: { timeout: e2e.timeouts.expect },
  reporter: [['list']],
  globalSetup: './test/e2e/global-setup.js',
  webServer: {
    command: `npx vite --port ${e2e.port} --strictPort`,
    url: `http://localhost:${e2e.port}/`,
    env: { BROWSER: 'none' },
    reuseExistingServer: false,
    timeout: e2e.timeouts.webServer,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        baseURL: `http://localhost:${e2e.port}`,
        viewport: e2e.viewport,
        headless: e2e.launch.headless,
        channel: e2e.launch.channel,
        launchOptions: { args: e2e.launch.args },
      },
    },
  ],
});
