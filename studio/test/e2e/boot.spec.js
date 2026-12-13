// E36 · açılış (K19): konsol hatası 0, pageerror 0, dış ağ isteği 0, studioBackend === 'webgpu', studioReady.
// chromium + electron (Electron'da dev ve üretim modu).
import { test, expect } from './helpers/studio.js';
import { assertRealWebGPU } from './helpers/gpu.js';
import { e2e } from './e2e.config.js';
import { readOut } from './helpers/scene.js';
import { cornerPatches, stats } from './helpers/pixels.js';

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

    // F12d giriş ekranı (ADR-0034; yalnız Chromium): `giris=1` ile açılır → Ses türü + Başlat → audio + audioViz, kamera düğümü yok,
    // meta.tur 'ses'; Elle (hand) işaretlenince karma etiketi; zemin saf siyah, konsol temiz (fixture sonunda denetlenir).
    if (studio.isElectron) return;
    const g = await studio.open({ query: `${e2e.testQuery}&giris=1`, projector: true });
    const dlg = g.page.getByTestId('giris');
    await expect(dlg, 'giriş ekranı açık').toBeVisible();
    // F15a K8: Projeler bölümü boşken de görünür (boş durum metni, tarayıcı); 1280×720'de giriş kutusu taşmaz
    await expect(g.page.getByTestId('giris-projeler'), 'K8: Projeler bölümü görünür').toBeVisible();
    await expect(g.page.getByTestId('giris-bos'), 'K8: boş durum metni').toBeVisible();
    expect(((await g.page.getByTestId('giris-bos').textContent()) ?? '').trim().length, 'K8: boş metin dolu').toBeGreaterThan(5);
    await expect(g.page.getByTestId('giris-son-0'), 'K8: liste boş').toHaveCount(0);
    const fit = await dlg.evaluate((e) => ({ sh: e.scrollHeight, ch: e.clientHeight, sw: e.scrollWidth, cw: e.clientWidth }));
    expect(fit.sh, `K8: giriş kutusu dikey taşmaz (${JSON.stringify(fit)})`).toBeLessThanOrEqual(fit.ch);
    expect(fit.sw, 'K8: yatay taşmaz').toBeLessThanOrEqual(fit.cw);
    await g.page.getByTestId('giris-oge-hand').click();
    await expect(g.page.getByTestId('giris-karma'), 'hand işareti → karma etiketi').toBeVisible();
    await g.page.getByTestId('giris-tur-ses').click();
    await g.page.getByTestId('giris-baslat').click();
    await expect(dlg, 'başlatınca kapanır').toBeHidden();
    const st = await g.api.state();
    const ops = Object.values(st.nodes).map((n) => n.type);
    expect(st.meta.tur, 'meta.tur').toBe('ses');
    expect(ops, 'ses şablonu').toEqual(expect.arrayContaining(['audio', 'audioViz']));
    expect(ops.filter((o) => ['silhouetteGlow', 'hand', 'izFx'].includes(o)), 'kamera gerektiren düğüm yok').toEqual([]);
    await g.page.locator('.vp-view[data-view="output"]').click();
    await g.api.frames(3);
    const out = await readOut(g, 'projector');
    expect(out.w, 'çıktı okundu').toBeGreaterThan(0);
    for (const c of cornerPatches()) expect(stats(out, c).max, `${c.name} köşe yaması saf siyah`).toBe(0);
    await g.shot('giris-ses', 'control');
  });

});
