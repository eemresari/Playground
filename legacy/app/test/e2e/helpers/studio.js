// Studio fixture: uygulamayı açar (kontrol sayfası + projektör popup'ı), konsolu toplar, ekran görüntüsü alır.
// Sayfa fabrikası projeye göre (testInfo.project.name): `chromium` → Playwright Chromium bağlamı,
// `electron` → _electron.launch (helpers/electron.js; kontrol penceresi = firstWindow, projektör = popup).
// Her test sonunda konsol hatası (error + pageerror) varsa test düşer (zorunlu kontrol).
import { test as base, expect } from '@playwright/test';
import { e2e } from '../e2e.config.js';
import { installSeedAndScene } from './seed.js';
import { collectConsole } from './console.js';
import { gpuInfo } from './gpu.js';
import { decodePng } from './pixels.js';
import { launchElectron, sizeControlWindow, versions } from './electron.js';

export { expect };

export const test = base.extend({
  // Chromium yalnız chromium projesinde başlatılır (yerleşik `browser` fixture'ı Electron projesinde gereksiz Chromium açardı).
  // Seçenekler projenin `use` bloğundan (playwright.config.js) okunur.
  studioBrowser: [
    async ({ playwright }, use, workerInfo) => {
      if (workerInfo.project.name !== 'chromium') return use(null);
      const u = workerInfo.project.use;
      const browser = await playwright.chromium.launch({ headless: u.headless, channel: u.channel, ...u.launchOptions });
      await use(browser);
      await browser.close();
    },
    { scope: 'worker' },
  ],

  studio: async ({ studioBrowser }, use, testInfo) => {
    const isElectron = testInfo.project.name === 'electron';
    const opened = [];
    const electrons = []; // open() yarıda düşse de kapanması için
    const api = {
      /**
       * @param {{scene?:object, query?:string, popup?:boolean, settleMs?:number, env?:Record<string,string>}} [opts]
       * scene: sceneWith(...) çıktısı (yoksa uygulama varsayılanı); query: '?' sonrası (varsayılan testmask=1);
       * env: yalnız Electron, kabuğa ek ortam değişkenleri (ör. STUDIO_FAKE_DISPLAYS)
       */
      async open({ scene, query = 'testmask=1', popup = true, settleMs = e2e.waits.settleMs, env } = {}) {
        const url = `/?${query}`;
        let context, page, errors, browserVersion, electron = null;
        if (isElectron) {
          electron = await launchElectron({ env });
          electrons.push(electron);
          context = electron.app.context();
          errors = collectConsole(context);
          await installSeedAndScene(context, scene);
          page = await electron.app.firstWindow();
          await sizeControlWindow(electron.app);
          const v = await versions(electron.app);
          browserVersion = `Chromium ${v.chrome} (Electron ${v.electron})`;
          await page.goto(`http://localhost:${e2e.port}${url}`);
        } else {
          context = await studioBrowser.newContext({ viewport: e2e.viewport, permissions: ['camera'], baseURL: `http://localhost:${e2e.port}` });
          errors = collectConsole(context);
          await installSeedAndScene(context, scene);
          page = await context.newPage();
          browserVersion = studioBrowser.version();
          await page.goto(url);
        }
        const expectedLayers = scene?.layers ? scene.layers.length : null;
        await page.waitForFunction(
          (n) => {
            const e = window.gommage?.engine;
            return !!e && (n === null || e.layers.list.length === n) && e.stats?.fps > 0;
          },
          expectedLayers,
          { timeout: e2e.timeouts.ready },
        );
        let pop = null;
        let popupMs = null; // projektör düğmesi → engine.output.connected (ms)
        if (popup) {
          const tClick = Date.now();
          // Electron'da popup olayı spike'ta doğrulandı; yine de pencere olayına geri düşülür (Promise.any)
          const popupP = isElectron
            ? Promise.any([
                page.waitForEvent('popup', { timeout: e2e.timeouts.popup }),
                electron.app.waitForEvent('window', { timeout: e2e.timeouts.popup, predicate: (w) => w !== page }),
              ])
            : page.waitForEvent('popup', { timeout: e2e.timeouts.popup });
          await page.getByRole('button', { name: /Çıktı penceresi/ }).click();
          pop = await popupP;
          await page.waitForFunction(() => window.gommage.engine.output.connected, null, { timeout: e2e.timeouts.popup });
          popupMs = Date.now() - tClick;
        }
        if (settleMs) await page.waitForTimeout(settleMs);
        const s = {
          context, page, popup: pop, errors, url, scene,
          browserVersion, electron, popupMs,
          gpu: () => gpuInfo(page),
          /**
           * Render döngüsü dönüyor mu: engine.stats nesnesi her statsIntervalMs'de YENİ nesneyle değişir. (frameMs değerinin
           * değişmesine bakılmaz: vsync'e kilitli 60 fps'te iki pencere birebir aynı 16.666...'yı verebilir.)
           */
          async loopAlive() {
            const handle = await page.evaluateHandle(() => window.gommage.engine.stats);
            try {
              await page.waitForFunction((old) => window.gommage.engine.stats !== old && window.gommage.engine.stats.fps > 0, handle, { timeout: e2e.waits.frameMsUpdateMs });
            } finally {
              await handle.dispose();
            }
          },
          /** Projektör penceresinin ekran görüntüsü → { img, buf, path } (test-results altına da yazılır) */
          async shot(name) {
            const path = testInfo.outputPath(`${name}.png`);
            const buf = await pop.screenshot({ path });
            await testInfo.attach(name, { path, contentType: 'image/png' });
            return { img: decodePng(buf), buf, path };
          },
        };
        opened.push(s);
        return s;
      },
    };
    /**
     * Motorsuz sayfa (ör. test/e2e/pages/shader-compare.html): Vite dev server'dan açılır, konsol toplanır.
     * @param {string} path '/' ile başlayan yol (+ sorgu)
     * @param {{onRequest?: (r: import('@playwright/test').Request) => void}} [opts] onRequest: ilk gezinmeden ÖNCE bağlanır (F4 lab dış istek sayacı)
     */
    api.openPage = async (path, { onRequest } = {}) => {
      let context, page, errors, electron = null, browserVersion;
      if (isElectron) {
        electron = await launchElectron();
        electrons.push(electron);
        context = electron.app.context();
        errors = collectConsole(context);
        await installSeedAndScene(context, null);
        page = await electron.app.firstWindow();
        const v = await versions(electron.app);
        browserVersion = `Chromium ${v.chrome} (Electron ${v.electron})`;
      } else {
        context = await studioBrowser.newContext({ viewport: e2e.viewport, permissions: ['camera'], baseURL: `http://localhost:${e2e.port}` });
        errors = collectConsole(context);
        await installSeedAndScene(context, null);
        page = await context.newPage();
        browserVersion = studioBrowser.version();
      }
      const s = { context, page, errors, electron, browserVersion };
      opened.push(s);
      if (onRequest) context.on('request', onRequest);
      await page.goto(`http://localhost:${e2e.port}${path}`);
      return s;
    };
    await use(api);
    const all = opened.flatMap((s) => [...s.errors, ...(s.electron?.mainErrors ?? [])]);
    for (const s of opened) if (!s.electron) await s.context.close();
    for (const el of electrons) await el.close();
    expect(all, 'konsolda error/pageerror olmamalı').toEqual([]);
  },
});
