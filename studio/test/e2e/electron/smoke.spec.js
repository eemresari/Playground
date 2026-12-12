// E43 · `npm run studio -- --smoke` (K26): üretim derlemesi, ≤ 30 s içinde 0 ile çıkar, "[studio] hazır <ms>" yazar.
// node electron/run.mjs --smoke (dist/ eskiyse Vite ile derler; globalSetup zaten tazeler). Yalnız Electron projesi.
import { test, expect } from '@playwright/test';
import { test as studioTest, expect as studioExpect } from '../helpers/studio.js';
import { runSmoke } from '../helpers/smoke.js';
import { recordMetric } from '../helpers/metrics.js';
import { e2e } from '../e2e.config.js';

test('E43 --smoke: ≤ 30 s, çıkış 0, "[studio] hazır <ms>"', async () => {
  const r = await runSmoke();
  console.log(`[e2e] --smoke: çıkış ${r.code}, toplam ${r.ms} ms, hazır ${r.readyMs} ms\n${r.out.trim()}`);
  recordMetric('electron.smoke', { exitCode: r.code, wallMs: r.ms, readyMs: r.readyMs });
  expect(r.timedOut, `${e2e.electron.smoke.timeoutMs} ms içinde bitmedi`).toBe(false);
  expect(r.code, `çıkış kodu\n${r.out}`).toBe(0);
  expect(r.readyMs, '"[studio] hazır <ms>" satırı yok').not.toBeNull();
  expect(r.ms, 'toplam süre').toBeLessThanOrEqual(e2e.electron.smoke.timeoutMs);
  expect(r.out, 'çıktıda [studio:error]').not.toContain('[studio:error]');
});

// F14a dilimi: Atkinson fontu Electron'da yüklü (Türkçe glifler) + ses çıkış cihazı seçimi için setSinkId var (ADR-0035 §3).
studioTest('F14a Electron: Atkinson Türkçe glif yüklü, AudioContext.setSinkId var, konsol hatası yok', async ({ studio }) => {
  studioTest.skip(!studio.isElectron, 'yalnız Electron');
  const s = await studio.open();
  const r = await s.page.evaluate(async () => {
    await document.fonts.ready;
    return {
      font: document.fonts.check('13px "Atkinson Hyperlegible Next Variable"', 'ığşİçöü'),
      mono: document.fonts.check('13px "Atkinson Hyperlegible Mono"', '0123'),
      sink: typeof AudioContext.prototype.setSinkId,
    };
  });
  console.log(`[e2e] F14a electron: ${JSON.stringify(r)}`);
  studioExpect(r.font, 'Atkinson Next Türkçe glif').toBe(true);
  studioExpect(r.mono, 'Atkinson Mono').toBe(true);
  studioExpect(r.sink, 'AudioContext.prototype.setSinkId').toBe('function');
  studioExpect(s.errors ?? [], 'konsol hatası').toEqual([]);
});
