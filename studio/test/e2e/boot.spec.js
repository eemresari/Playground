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
    // Proje adı alanı: klavyeyle yazılan rakamlar türü değiştirmez (1-4 tür kısayolu), ad yeni projeye geçer
    await g.page.getByTestId('giris-ad').pressSequentially('Konser 12');
    await expect(g.page.getByTestId('giris-tur-ses'), 'ad yazarken tür değişmez').toHaveAttribute('aria-pressed', 'true');
    await g.page.getByTestId('giris-baslat').click();
    await expect(dlg, 'başlatınca kapanır').toBeHidden();
    const st = await g.api.state();
    const ops = Object.values(st.nodes).map((n) => n.type);
    expect(st.meta.tur, 'meta.tur').toBe('ses');
    expect(st.meta.name, 'giriş ekranında verilen ad').toBe('Konser 12');
    expect(ops, 'ses şablonu').toEqual(expect.arrayContaining(['audio', 'audioViz']));
    expect(ops.filter((o) => ['silhouetteGlow', 'hand', 'izFx'].includes(o)), 'kamera gerektiren düğüm yok').toEqual([]);
    await g.page.locator('.vp-view[data-view="output"]').click();
    await g.api.frames(3);
    const out = await readOut(g, 'projector');
    expect(out.w, 'çıktı okundu').toBeGreaterThan(0);
    for (const c of cornerPatches()) expect(stats(out, c).max, `${c.name} köşe yaması saf siyah`).toBe(0);
    await g.shot('giris-ses', 'control');
    // F16b K6: "Kaldığın yerden devam" ve ⌘↵ kalktı; açık proje satırı current, tıklayınca giriş kapanır, durum aynı; Esc kapatır
    await g.api.call('commands.showStart');
    await expect(dlg).toBeVisible();
    await expect(g.page.getByTestId('giris-devam'), 'K6: giris-devam yok').toHaveCount(0);
    await g.page.keyboard.press('ControlOrMeta+Enter');
    await expect(dlg, 'K6: ⌘/Ctrl+Enter girişi kapatmaz').toBeVisible();
    await g.page.keyboard.press('Escape');
    await expect(dlg, 'K6: Esc kapatır').toBeHidden();
    await g.api.addNode('shape', { ...e2e.scenes.shape.params });
    const nNodes = Object.keys((await g.api.state()).nodes).length;
    await g.page.getByTestId('projects-button').click();
    await expect(dlg, 'K6: üst çubuktaki Projeler düğmesi girişi açar').toBeVisible();
    await expect(g.page.getByTestId('giris-ad'), 'ad alanı her açılışta boş').toHaveValue('');
    const cur = g.page.getByTestId('giris-son-0');
    await expect(cur, 'K6: açık proje satırı').toHaveAttribute('data-current', 'true');
    await cur.click();
    await expect(dlg, 'K6: açık satıra tıklayınca giriş kapanır').toBeHidden();
    expect(Object.keys((await g.api.state()).nodes).length, 'K6: nesne sayısı aynı').toBe(nNodes);
    await g.api.call('commands.showStart');
    await expect(dlg).toBeVisible();
    // F16b K7: düzen 1280×720 / 900 / 480
    const fit2 = await dlg.evaluate((e) => ({ sh: e.scrollHeight, ch: e.clientHeight, sw: e.scrollWidth, cw: e.clientWidth }));
    expect(fit2.sh, `K7: 1280×720 dikey taşmaz (${JSON.stringify(fit2)})`).toBeLessThanOrEqual(fit2.ch);
    expect(fit2.sw, 'K7: 1280×720 yatay taşmaz').toBeLessThanOrEqual(fit2.cw);
    const gd = g.page.locator('.gr-dialog');
    for (const [w, h] of [[900, 720], [480, 800]]) {
      await g.page.setViewportSize({ width: w, height: h });
      const pr = await g.page.getByTestId('giris-projeler').boundingBox();
      const yn = await g.page.getByTestId('giris-yeni').boundingBox();
      if (w === 900) expect(pr.y, `K7: 900 px'te projeler yeni'nin üstünde (${pr.y} < ${yn.y})`).toBeLessThan(yn.y);
      const f = await gd.evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth }));
      expect(f.sw, `K7: ${w} px yatay taşma yok (${JSON.stringify(f)})`).toBeLessThanOrEqual(f.cw);
    }
    await g.page.setViewportSize({ width: 1280, height: 720 });
    await g.page.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    // F16b T11: üst çubukta proje adına tık → düzenle, Enter yeniden adlandırır, Esc vazgeçer
    const pn = g.page.getByTestId('project-name');
    await pn.click();
    const inp = g.page.getByTestId('project-name-input');
    await expect(inp, 'T11: tık input açar').toBeVisible();
    await inp.fill('Yeni Ad E2E');
    await inp.press('Enter');
    await expect(g.page.getByTestId('project-name'), 'T11: Enter adı uygular').toContainText('Yeni Ad E2E');
    await g.page.getByTestId('project-name').click();
    await g.page.getByTestId('project-name-input').fill('Vazgec');
    await g.page.getByTestId('project-name-input').press('Escape');
    await expect(g.page.getByTestId('project-name'), 'T11: Esc vazgeçer').toContainText('Yeni Ad E2E');
  });

});
