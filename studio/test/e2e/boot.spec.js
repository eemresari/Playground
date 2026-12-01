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

  test('E36 test kancaları yalnız ?test=1 ile var', async ({ studio }) => {
    const s = await studio.open({ query: '' });
    expect(await s.api.hasTestHooks(), 'sorgusuz açılışta window.studio.test olmamalı').toBe(false);
    expect(await s.page.evaluate(() => typeof window.studio.store.dispatch)).toBe('function');
    const s2 = await studio.open({ query: e2e.testQuery });
    expect(await s2.api.hasTestHooks(), '?test=1 ile kancalar açık').toBe(true);
  });

  test('E36 üretim modu (studio://app) hazır olur', async ({ studio }) => {
    test.skip(!studio.isElectron, 'yalnız Electron');
    const s = await studio.open({ electron: { mode: 'production' }, query: '' });
    expect(s.page.url().startsWith('studio://app')).toBe(true);
    expect(await s.page.evaluate(() => document.documentElement.dataset.studioBackend)).toBe('webgpu');
    expect(s.external).toEqual([]);
    expect(await s.api.hasTestHooks(), 'üretim derlemesinde test kancası olmamalı').toBe(false);
  });
});
