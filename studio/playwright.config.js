import { defineConfig } from '@playwright/test';
import { e2e } from './test/e2e/e2e.config.js';

export default defineConfig({
  testDir: 'test/e2e',
  testMatch: '**/*.spec.js',
  outputDir: 'test-results',
  workers: 1, // tek GPU, ölçüm tutarlılığı
  fullyParallel: false,
  retries: 0,
  timeout: e2e.timeouts.test,
  expect: { timeout: e2e.timeouts.expect },
  // Claude Code kabuğunda (CLAUDECODE=1) kısa çıktı: agent bağlamına her testin satırı girmesin, düşenler yine tam basılır.
  reporter: process.env.CLAUDECODE ? [['dot']] : [['list']],
  globalSetup: './test/e2e/global-setup.js',
  webServer: {
    // npm run dev değil: --host (LAN) açmak istemiyoruz. Port e2e.config.js'te (5299; legacy 5199, dev 5280)
    command: `npx vite --port ${e2e.port} --strictPort`,
    url: `http://localhost:${e2e.port}/`,
    env: { BROWSER: 'none' },
    reuseExistingServer: false,
    timeout: e2e.timeouts.webServer,
  },
  // İki proje (ADR-0031): chromium (headless Chromium) genel spec'leri, electron (_electron.launch; fixture
  // helpers/studio.js) yalnız test/e2e/electron/ altındaki kabuk spec'lerini koşar. Aynı spec iki kez koşmaz.
  projects: [
    {
      name: 'chromium',
      testIgnore: '**/electron/**',
      use: {
        baseURL: `http://localhost:${e2e.port}`,
        viewport: e2e.viewport,
        headless: e2e.launch.headless,
        channel: e2e.launch.channel,
        launchOptions: { args: e2e.launch.args },
      },
    },
    {
      name: 'electron',
      testMatch: 'electron/**/*.spec.js',
      timeout: e2e.timeouts.electronTest,
      // Tarayıcı seçenekleri yok: pencereyi, anahtarları ve geçici userData'yı helpers/electron.js verir
      use: { baseURL: `http://localhost:${e2e.port}` },
    },
  ],
});
