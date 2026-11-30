// Studio fixture: uygulamayı açar (kontrol sayfası + projektör popup'ı), konsolu toplar, ekran görüntüsü alır.
// Sayfa fabrikası burada soyutlanmıştır: F3'te Electron'a takılırken yalnız open() değişir.
// Her test sonunda konsol hatası (error + pageerror) varsa test düşer (zorunlu kontrol).
import { test as base, expect } from '@playwright/test';
import { e2e } from '../e2e.config.js';
import { installSeedAndScene } from './seed.js';
import { collectConsole } from './console.js';
import { gpuInfo } from './gpu.js';
import { decodePng } from './pixels.js';

export { expect };

export const test = base.extend({
  studio: async ({ browser }, use, testInfo) => {
    const opened = [];
    const api = {
      /**
       * @param {{scene?:object, query?:string, popup?:boolean, settleMs?:number}} [opts]
       * scene: sceneWith(...) çıktısı (yoksa uygulama varsayılanı); query: '?' sonrası (varsayılan testmask=1)
       */
      async open({ scene, query = 'testmask=1', popup = true, settleMs = e2e.waits.settleMs } = {}) {
        const context = await browser.newContext({ viewport: e2e.viewport, permissions: ['camera'], baseURL: `http://localhost:${e2e.port}` });
        const errors = collectConsole(context);
        await installSeedAndScene(context, scene);
        const page = await context.newPage();
        const url = `/?${query}`;
        await page.goto(url);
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
        if (popup) {
          const popupP = page.waitForEvent('popup', { timeout: e2e.timeouts.popup });
          await page.getByRole('button', { name: /Çıktı penceresi/ }).click();
          pop = await popupP;
          await page.waitForFunction(() => window.gommage.engine.output.connected, null, { timeout: e2e.timeouts.popup });
        }
        if (settleMs) await page.waitForTimeout(settleMs);
        const s = {
          context, page, popup: pop, errors, url, scene,
          browserVersion: browser.version(),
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
    await use(api);
    const all = opened.flatMap((s) => s.errors);
    for (const s of opened) await s.context.close();
    expect(all, 'konsolda error/pageerror olmamalı').toEqual([]);
  },
});
