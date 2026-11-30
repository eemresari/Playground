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
  reporter: [['list']],
  globalSetup: './test/e2e/global-setup.js',
  webServer: {
    // npm run dev değil: --host (LAN) ve server.open (tarayıcı açma) istemiyoruz
    command: `npx vite --port ${e2e.port} --strictPort`,
    url: `http://localhost:${e2e.port}/`,
    env: { BROWSER: 'none' },
    reuseExistingServer: false,
    timeout: e2e.timeouts.webServer,
  },
  // İki proje, aynı spec'ler: chromium (headless Chromium) ve electron (T1 kabuğu, _electron.launch; fixture helpers/studio.js).
  // Electron'a özel spec'ler test/e2e/electron/ altındadır; chromium projesi onları almaz.
  projects: [
    {
      name: 'chromium',
      testIgnore: '**/electron/**',
      use: {
        baseURL: `http://localhost:${e2e.port}`,
        viewport: e2e.viewport,
        permissions: ['camera'],
        headless: e2e.launch.headless,
        channel: e2e.launch.channel,
        launchOptions: {
          args: [...e2e.launch.args, ...e2e.fakeCameraArgs, `--use-file-for-fake-video-capture=${e2e.paths.fakeVideo}`],
        },
      },
    },
    {
      name: 'electron',
      // Tarayıcı seçenekleri yok: pencereyi, anahtarları ve sahte kamerayı helpers/electron.js verir (e2e.config.js electron bloğu)
      use: { baseURL: `http://localhost:${e2e.port}` },
    },
  ],
});
