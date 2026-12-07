// E36 · açılış (K19): konsol hatası 0, pageerror 0, dış ağ isteği 0, studioBackend === 'webgpu', studioReady.
// chromium + electron (Electron'da dev ve üretim modu).
import { test, expect } from './helpers/studio.js';
import { assertRealWebGPU } from './helpers/gpu.js';
import { e2e } from './e2e.config.js';

test.describe('E36 açılış', () => {
  test('E36 hazır, backend webgpu, konsol ve ağ temiz', async ({ studio }) => {
    const s = await studio.open();
    const d = await s.page.evaluate(() => ({ ...document.documentElement.dataset }));
    expect(d.studioReady).toBe('1');
    expect(d.studioBackend).toBe('webgpu');
    expect(d.studioError ?? '').toBe('');
    assertRealWebGPU(await s.gpu());
    expect(await s.api.platform()).toBe(studio.isElectron ? 'electron' : 'browser');
    await s.page.waitForTimeout(e2e.waits.settleMs);
    expect(s.external, 'dış ağ isteği').toEqual([]);
    await s.page.screenshot({ path: test.info().outputPath('boot.png') });
  });

});
