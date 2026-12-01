// E43 · `npm run studio -- --smoke` (K26): üretim derlemesi, ≤ 30 s içinde 0 ile çıkar, "[studio] hazır <ms>" yazar.
// node electron/run.mjs --smoke (dist/ eskiyse Vite ile derler; globalSetup zaten tazeler). Yalnız Electron projesi.
import { test, expect } from '@playwright/test';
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
