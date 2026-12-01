// E36a · altyapı: T7'den (window.studio) bağımsız. Sayfa açılır, gerçek GPU adaptörü, konsol temiz, dış ağ isteği yok.
// Her iki projede (chromium + electron). Uygulama senaryoları boot.spec.js'te (T7 sonrası).
import { test, expect } from './helpers/studio.js';
import { assertRealWebGPU } from './helpers/gpu.js';
import { controlPrefs, studioHostKeys } from './helpers/electron.js';
import { e2e } from './e2e.config.js';

test('E36a altyapı: sayfa açılır, gerçek WebGPU adaptörü, konsol ve ağ temiz', async ({ studio }) => {
  const s = await studio.open({ ready: false });
  const info = await s.gpu();
  console.log(`[e2e] ${s.browserVersion}; adaptör: ${JSON.stringify(info.adapter)}`);
  assertRealWebGPU(info, { requireBackend: false }); // backend dataset'i T7'den sonra (boot.spec.js)
  expect(s.external, 'dış ağ isteği (yalnız localhost / studio://)').toEqual([]);
  if (studio.isElectron) {
    expect(await controlPrefs(s.electron.app)).toEqual(e2e.electron.security.prefs);
    expect(await studioHostKeys(s.page), 'preload studioHost açılmadı').not.toEqual([]);
    expect(s.electron.mainErrors).toEqual([]);
  }
});
