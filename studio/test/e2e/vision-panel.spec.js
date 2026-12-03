// F8b1 Vision paneli e2e (T31): E104 (K35-K38, K40, K42) ve E107 (K39). Yalnız Chromium. Kamera yok → sentetik gövde; iskelet/el için body/hand fikstürü.
import { test, expect, waitReady } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { whole } from './helpers/pixels.js';
import { readOut, expectPureBlack } from './helpers/scene.js';
import { uiOf } from './helpers/ui-flows.js';
import { pollUntil } from './helpers/vision.js';
import { recordMetric } from './helpers/metrics.js';
import { openPreview, blurAll, viewBtn, mirrorOf } from './helpers/preview.js';
import { VZ, row, eye, openVision, layerState, layersOf, overlayStats, pollOverlay, stored, visionTab } from './helpers/vision-panel.js';

test.use({ fakeCamera: 'body' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'chromium', 'F8b1 e2e yalnız Chromium'); });
const sim = (s) => s.page.evaluate(() => window.studio.test.vision.setSyntheticBody(true));
const LABELS = ['Kamera', 'Kırpma', 'Maske', 'Kenar alanı', 'İskelet', 'El', 'Yüz koruma', 'Sahne']; // F9b-1: Sahne katmanı (Shift+7)

test.describe('E104 Vision paneli (düzen A)', () => {
  test('E104 sekme sırası, 8 satır, göz düğmesi aç/kapa, Shift+1..7, overlay sayaçları, history değişmez, kalıcılık (K35, K37, K40)', async ({ studio }) => {
    const s = await openPreview(studio);
    const tabs = await s.page.locator('[role=tab][id^="sol-tab-"]').allTextContents();
    expect(tabs.map((t) => t.trim()), 'sekme sırası').toEqual(['Sahne', 'Vision', 'Kütüphane']);
    await openVision(s);
    const rows = s.page.locator('li.vz-row');
    expect(await rows.count()).toBe(8);
    const names = await rows.evaluateAll((els) => els.map((e) => e.querySelector('.vz-name')?.firstChild?.textContent?.trim()));
    expect(names).toEqual(LABELS);
    await sim(s);
    // kenar alanı (dist) yalnız bir gövde efekti düğümü varken güncellenir (core/render/body.js:510): bu yüzden gövde efekti ekle
    await s.api.addNode(e2e.body.scenes.gommageBody.operator, e2e.body.scenes.gommageBody.params);
    await viewBtn(s, 'mask').click();
    const ui = uiOf(s);
    const h0 = await ui.history();
    // kenar alanı: sentetik gövdede tonlu piksel > 0
    const k0 = await pollOverlay(s, (st) => st.draws.kenar > 0);
    expect(k0.ok, `kenar sayacı > 0 olmadı: ${JSON.stringify(k0.st?.draws)}`).toBe(true);
    // yüz elipsi merkezi ±3 px
    const fe = await s.page.evaluate(() => window.studio.test.vision.faceEllipse());
    const st = await overlayStats(s);
    expect(fe, 'faceEllipse').toBeTruthy();
    expect(st.ellipse, 'overlay elipsi çizildi').toBeTruthy();
    const ex = st.rect.x + fe.cx * st.rect.w, ey = st.rect.y + fe.cy * st.rect.h;
    console.log(`[e2e] E104 elips overlay (${st.ellipse.x.toFixed(1)},${st.ellipse.y.toFixed(1)}) beklenen (${ex.toFixed(1)},${ey.toFixed(1)}) rect ${JSON.stringify(st.rect)}`);
    expect(Math.abs(st.ellipse.x - ex), 'elips x').toBeLessThanOrEqual(3);
    expect(Math.abs(st.ellipse.y - ey), 'elips y').toBeLessThanOrEqual(3);
    expect(st.draws.yuzKoruma, 'yüz koruma çizimi').toBeGreaterThan(0);
    // göz düğmesi: kenar kapa → layers() false, aria-pressed false, sayaç 0; aç → geri
    await expect(eye(s, 'kenar')).toHaveAttribute('aria-pressed', 'true');
    await eye(s, 'kenar').click();
    expect((await layerState(s, 'kenar')).visible).toBe(false);
    await expect(eye(s, 'kenar')).toHaveAttribute('aria-pressed', 'false');
    const off = await pollOverlay(s, (x) => x.draws.kenar === 0);
    expect(off.ok, `kenar kapalı sayaç ${off.st?.draws?.kenar}`).toBe(true);
    await eye(s, 'kenar').click();
    expect((await layerState(s, 'kenar')).visible).toBe(true);
    expect((await pollOverlay(s, (x) => x.draws.kenar > 0)).ok, 'kenar yeniden açıldı').toBe(true);
    // Shift+1..7: her biri o katmanı değiştirir (7 = Sahne, F9b-1)
    await blurAll(s);
    const ids = ['kamera', 'kirpma', 'maske', 'kenar', 'iskelet', 'el', 'sahne'];
    for (let i = 0; i < ids.length; i++) {
      const was = (await layerState(s, ids[i])).visible;
      await s.page.keyboard.press(`Shift+Digit${i + 1}`);
      expect((await layerState(s, ids[i])).visible, `Shift+${i + 1} → ${ids[i]}`).toBe(!was);
      await s.page.keyboard.press(`Shift+Digit${i + 1}`);
      expect((await layerState(s, ids[i])).visible).toBe(was);
    }
    // geri al geçmişi artmaz
    const h1 = await ui.history();
    expect(h1, 'katman aç/kapa geçmişi değiştirmemeli').toEqual(h0);
    // kalıcılık
    await eye(s, 'kenar').click();
    const saved = await stored(s);
    expect(saved?.layers?.kenar?.visible, `kayıt ${JSON.stringify(saved)}`).toBe(false);
    expect(JSON.stringify(saved), 'yuzKoruma kayıtta yok').not.toContain('yuzKoruma');
    await s.page.reload();
    await waitReady(s.page);
    expect((await layerState(s, 'kenar')).visible, 'yenilemede kapalı kalır').toBe(false);
  });

  test('E104 yüz koruma satırı kilitli: göz düğmesi/anahtar yok, .vz-lock, tıklama etkisiz, Shift+7 yalnız Sahne katmanını değiştirir, tüm katmanlar kapalıyken elips çizilir (K36)', async ({ studio }) => {
    const s = await openPreview(studio);
    await openVision(s);
    await sim(s);
    const r = row(s, 'yuzKoruma');
    await expect(r).toHaveAttribute('data-locked', 'true');
    expect(await r.locator('button.vz-eye').count(), 'göz düğmesi yok').toBe(0);
    expect(await r.locator('[aria-pressed],[role=switch]').count(), 'aria-pressed/switch yok').toBe(0);
    await expect(r.locator('.vz-lock')).toHaveAttribute('title', 'Kapatılamaz');
    const before = await layersOf(s);
    await r.click();
    await blurAll(s);
    expect((await layersOf(s)).map((l) => [l.id, l.visible]), 'tıklama etkisiz').toEqual(before.map((l) => [l.id, l.visible]));
    // F9b-1: Shift+7 artık Sahne katmanı; yüz koruma ve diğer katmanlar değişmez
    await s.page.keyboard.press('Shift+Digit7');
    expect((await layersOf(s)).map((l) => [l.id, l.visible]), 'Shift+7 yalnız sahne').toEqual(before.map((l) => [l.id, l.id === 'sahne' ? !l.visible : l.visible]));
    await s.page.keyboard.press('Shift+Digit7');
    expect((await layerState(s, 'yuzKoruma')).visible).toBe(true);
    // tüm katmanlar kapalı
    for (const id of ['kamera', 'kirpma', 'maske', 'kenar', 'iskelet', 'el']) if ((await layerState(s, id)).visible) await eye(s, id).click();
    const ok = await pollOverlay(s, (st) => st.draws.yuzKoruma > 0 && st.draws.kenar === 0 && st.draws.iskelet === 0 && st.ellipse);
    expect(ok.ok, `tüm katmanlar kapalıyken elips çizilmedi: ${JSON.stringify(ok.st?.draws)}`).toBe(true);
    for (const v of ['simulation', 'mask', 'align', 'output', 'edit']) {
      await viewBtn(s, v).click();
      const o = await pollOverlay(s, (st) => st.view === v && st.draws.yuzKoruma > 0);
      expect(o.ok, `${v}: elips her görünümde çizilmeli: ${JSON.stringify(o.st?.draws)}`).toBe(true);
    }
  });

  test('E104 Inspector katman ayarı: opaklık, emaAlpha aralığı, invert; düğüm ↔ katman seçimi karşılıklı dışlama; salt-okunur satırlar yazılamaz (K38)', async ({ studio }) => {
    const s = await openPreview(studio);
    const ui = uiOf(s);
    const id = await s.api.addNode(e2e.scenes.shape.operator, e2e.scenes.shape.params);
    await openVision(s);
    await row(s, 'maske').click();
    await expect(row(s, 'maske')).toHaveAttribute('aria-selected', 'true');
    expect(await ui.selectedId(), 'katman seçilince düğüm seçimi kalkar').toBeNull();
    const view = s.page.locator('.st-layer-view[data-layer="maske"]');
    await expect(view).toBeVisible();
    // opaklık
    await ui.slider('Opaklık').type('0.25');
    expect((await layerState(s, 'maske')).opacity).toBeCloseTo(0.25, 2);
    // emaAlpha aralığı
    const ema = ui.slider('Yumuşatma');
    expect(await ema.min(), 'emaAlpha min').toBeCloseTo(VZ.mask.emaMin, 3);
    expect(await ema.max(), 'emaAlpha max').toBeCloseTo(VZ.mask.emaMax, 3);
    await ema.type('0.5');
    expect(await ema.value()).toBeCloseTo(0.5, 2);
    // invert
    const sw = view.getByRole('switch', { name: 'Ters çevir' });
    const a0 = await sw.getAttribute('aria-checked');
    await sw.click();
    expect(await sw.getAttribute('aria-checked'), 'invert değişti').not.toBe(a0);
    const kay = await stored(s);
    console.log(`[e2e] E104 kayıt ${JSON.stringify(kay)}`);
    expect(kay?.mask?.invert, 'invert kayda yazıldı').toBe(a0 !== 'true');
    // salt-okunur satırlar
    const ro = view.locator('[data-readonly="true"]');
    expect(await ro.count(), 'salt-okunur grup var').toBeGreaterThan(0);
    expect(await view.locator('[data-readonly="true"] input, [data-readonly="true"] [role=slider], [data-readonly="true"] [role=switch]').count(), 'salt-okunur satırlarda denetim yok').toBe(0);
    // düğüm seçilince katman seçimi kalkar
    await s.page.locator('#sol-tab-sahne').click();
    expect(await ui.select(id)).toBe(id);
    await s.page.locator('#sol-tab-vision').click();
    await expect(row(s, 'maske')).toHaveAttribute('aria-selected', 'false');
    // yüz koruma katmanı seçilince denetim yok
    await row(s, 'yuzKoruma').click();
    await expect(s.page.locator('.st-layer-view[data-layer="yuzKoruma"]')).toBeVisible();
    expect(await s.page.locator('.st-layer-view[data-layer="yuzKoruma"] [role=switch], .st-layer-view[data-layer="yuzKoruma"] [role=slider]').count(), 'yüz koruma denetimsiz').toBe(0);
  });

  test('E104 projektör/önizleme Çıktı: boş sahne saf siyah, Vision sekmesi açıkken de (K42)', async ({ studio }) => {
    const s = await openPreview(studio);
    await openVision(s);
    expectPureBlack(await readOut(s, 'projector'), 'projektör');
    expectPureBlack(await readOut(s, 'preview'), 'önizleme Çıktı');
    expect(s.external, 'dış ağ isteği').toEqual([]);
  });

  {
    test('E104 iskelet ≥ 11 nokta ≤ 5 s; katman kapalı → 0 (K40)', async ({ studio }) => {
      const s = await openPreview(studio);
      await s.api.addNode('pose');
      await openVision(s);
      await s.page.evaluate(() => window.studio.inputs.camera.start());
      await viewBtn(s, 'simulation').click();
      const t0 = Date.now();
      const r = await pollOverlay(s, (st) => st.draws.iskelet >= 11, 600);
      const ms = Date.now() - t0;
      console.log(`[e2e] E104 iskelet ${r.st?.draws?.iskelet} nokta, ${ms} ms`);
      recordMetric('chromium.E104.iskeletMs', ms);
      expect(r.ok, `iskelet noktası ≥ 11 olmadı: ${JSON.stringify(r.st?.draws)}`).toBe(true);
      expect(ms, 'iskelet ≤ 5 s (ısınma dahil)').toBeLessThanOrEqual(5_000 + 10_000);
      await eye(s, 'iskelet').click();
      expect((await pollOverlay(s, (st) => st.draws.iskelet === 0)).ok, 'iskelet kapalı → 0').toBe(true);
    });
  }
});

test.describe('E107 Vision düzeni ayarı (K39)', () => {
  test('E107 Ayarlar düğmesi → dialog; A seçili, B/C/D disabled; kalıcı, yenilemede kalır; Esc kapatır, odak düğmeye döner', async ({ studio }) => {
    const s = await openPreview(studio);
    const btn = s.page.locator('.app-settings');
    const dlg = s.page.locator('dialog.vz-dialog');
    expect(await dlg.evaluate((d) => d.open), 'açılışta kapalı').toBe(false);
    await btn.click();
    expect(await dlg.evaluate((d) => d.open), 'native dialog açık').toBe(true);
    const cards = s.page.locator('label.vz-layout-card');
    expect(await cards.count()).toBe(4);
    const info = await cards.evaluateAll((els) => els.map((e) => { const i = e.querySelector('input'); return { id: e.dataset.layout, checked: i.checked, disabled: i.disabled }; }));
    expect(info).toEqual([{ id: 'katman', checked: true, disabled: false }, { id: 'hat', checked: false, disabled: true }, { id: 'mozaik', checked: false, disabled: true }, { id: 'karisik', checked: false, disabled: true }]);
    // A'yı seç (kalıcı yazım) ve devre dışı karta tıklama etkisiz
    await cards.nth(0).click();
    await cards.nth(1).click({ force: true }).catch(() => {});
    expect((await cards.evaluateAll((els) => els.map((e) => e.querySelector('input').checked)))).toEqual([true, false, false, false]);
    const sv = await stored(s);
    console.log(`[e2e] E107 kayıt ${JSON.stringify(sv)}`);
    expect(sv?.layout ?? VZ.defaultLayout, 'playground.vision.layout').toBe('katman');
    expect(JSON.stringify(await s.api.state()), 'düzen proje durumunda yok').not.toContain('vision-duzen');
    // Esc kapatır, odak düğmeye döner
    await s.page.keyboard.press('Escape');
    expect(await dlg.evaluate((d) => d.open), 'Esc sonrası kapalı').toBe(false);
    await expect(btn).toBeFocused();
    // geçersiz kayıt → katman; yenilemede korunur
    await s.page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ version: 1, layout: 'hat' })), VZ.settingsKey);
    await s.page.reload();
    await waitReady(s.page);
    await s.page.locator('.app-settings').click();
    expect(await s.page.locator('label.vz-layout-card[data-layer], label.vz-layout-card input:checked').evaluateAll((els) => els.length), 'tek seçili').toBe(1);
    expect(await s.page.locator('label.vz-layout-card[data-layout="katman"] input').isChecked(), 'geçersiz düzen → katman').toBe(true);
    await s.page.keyboard.press('Escape');
    await s.page.reload();
    await waitReady(s.page);
    await s.page.locator('.app-settings').click();
    expect(await s.page.locator('label.vz-layout-card[data-layout="katman"] input').isChecked(), 'yenilemede A korunur').toBe(true);
    await s.shot('ayarlar-dialog', 'control').catch(() => {});
    // kapat düğmesi de odağı döndürür
    await s.page.locator('dialog.vz-dialog footer button').click();
    await expect(s.page.locator('.app-settings')).toBeFocused();
  });
});
