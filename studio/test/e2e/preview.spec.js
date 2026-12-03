// F8b1 önizleme e2e (T31): E103 görünümler/tint/kamera tabanı/ayna/projektör eşitliği (K30-K34, K42, K15) ve E109 F8b1 kısmı (K41).
// Yalnız Chromium (faz Electron'a dokunmadı). Okuma window.studio.test.{preview,overlay,vision}; DOM: .vp-views/.vp-view/.vp-mirror.
import { test, expect, waitReady } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { config } from '../../src/config.js';
import { whole, decodePng } from './helpers/pixels.js';
import { readOut, expectPureBlack, sampleFrames, round } from './helpers/scene.js';
import { uiOf } from './helpers/ui-flows.js';
import { pollUntil } from './helpers/vision.js';
import { recordMetric } from './helpers/metrics.js';
import { P, VZ, VIEWS, KEY, openPreview, viewOf, mirrorOf, overlayStats, layersOf, visionTab, viewBtn, pressedViews, blurAll, pollPreview, litCountPrev, px, maxDiffImg } from './helpers/preview.js';

test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'chromium', 'F8b1 e2e yalnız Chromium'); });
test.use({ fakeCamera: 'body' });

const sceneShape = { ...e2e.scenes.shape.params, x: -0.8 }; // merkezden uzak: ayna ayrımı belli
const proj = async (s) => readOut(s, 'projector');
const sim = (s) => s.page.evaluate(() => window.studio.test.vision.setSyntheticBody(true));

test.describe('E103 önizleme görünümleri', () => {
  test('E103 açılış Düzenle (varsayılan); 1-5 tuşları ve düğmeler görünümü değiştirir; role=group, tam biri pressed; düzenlenebilir alanda tuş etkisiz (K30)', async ({ studio }) => {
    const s = await openPreview(studio);
    expect(await viewOf(s), 'açılış görünümü').toBe(P.defaultView);
    expect(P.defaultView).toBe('edit');
    const grp = s.page.locator('.vp-views');
    await expect(grp).toHaveAttribute('role', 'group');
    await expect(grp).toHaveAttribute('aria-label', 'Önizleme görünümü');
    expect(await pressedViews(s), 'açılışta tam biri pressed').toEqual([P.defaultView]);
    await blurAll(s);
    for (const v of VIEWS) {
      await s.page.keyboard.press(KEY(v));
      await expect.poll(() => viewOf(s), { message: `tuş ${KEY(v)}` }).toBe(v);
      expect(await pressedViews(s)).toEqual([v]);
    }
    for (const v of VIEWS) {
      await viewBtn(s, v).click();
      expect(await viewOf(s), `düğme ${v}`).toBe(v);
      expect(await pressedViews(s)).toEqual([v]);
    }
    // metin alanı odakta: tuş etkisiz (Kütüphane arama kutusu)
    await viewBtn(s, 'output').click();
    await s.page.locator('#sol-tab-kutuphane').click();
    const box = s.page.getByRole('searchbox', { name: 'Kütüphanede ara' });
    await box.focus();
    await s.page.keyboard.press(KEY('mask'));
    expect(await viewOf(s), 'arama kutusunda 2 tuşu görünümü değiştirmemeli').toBe('output');
    expect(await box.inputValue()).toBe(KEY('mask'));
    await s.page.locator('#sol-tab-sahne').click();
    // diyalog açıkken tuş etkisiz
    await blurAll(s);
    await s.page.locator('.app-settings').click();
    expect(await s.page.locator('dialog.vz-dialog').evaluate((d) => d.open)).toBe(true);
    await s.page.keyboard.press(KEY('mask'));
    expect(await viewOf(s), 'Ayarlar açıkken 2 etkisiz').toBe('output');
    await s.page.keyboard.press('Escape');
    expect(await s.page.locator('dialog.vz-dialog').evaluate((d) => d.open), 'Esc kapattı').toBe(false);
    await blurAll(s);
    await s.page.keyboard.press(KEY('mask'));
    await expect.poll(() => viewOf(s), { message: 'Esc sonrası 2 yine çalışır' }).toBe('mask');
  });

  test('E103 K15/K32: boş sahne Çıktı önizlemesi tüm pikseller 0; maske yokken Maske görünümü de 0', async ({ studio }) => {
    const s = await openPreview(studio);
    for (let i = 0; i < 3; i++) expectPureBlack(await readOut(s, 'preview'), `önizleme Çıktı (okuma ${i + 1})`);
    expectPureBlack(await proj(s), 'projektör');
    await viewBtn(s, 'mask').click();
    await s.api.frames(3);
    expectPureBlack(await readOut(s, 'preview'), 'Maske görünümü, maske yok');
  });

  test('E103 K32: Maske görünümü sentetik gövde: gövde pikseli = tint×alpha ±6, köşe ≤ 2; maske opaklığı 0 → tümü 0', async ({ studio }, testInfo) => {
    const s = await openPreview(studio);
    await sim(s);
    await viewBtn(s, 'mask').click();
    const T = P.maskTint;
    const want = T.rgb.map((c) => c * T.alpha);
    const r = await pollPreview(s, (i) => litCountPrev(i) > 500);
    expect(r.ok, 'Maske görünümünde gövde pikselleri belirmedi').toBe(true);
    const img = r.img;
    // gövde merkezi: sıfırdan farklı piksellerin ağırlık merkezi (gövde gövde ağırlıklı) + en sık renk
    let sx = 0, sy = 0, n = 0; const freq = new Map();
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) { const c = px(img, x, y); if (Math.max(...c) > 0) { sx += x; sy += y; n++; const k = c.join(','); freq.set(k, (freq.get(k) ?? 0) + 1); } }
    const cx = sx / n, cy = sy / n;
    const center = px(img, cx, cy);
    const mode = [...freq.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
    console.log(`[e2e] E103 maske tint ${img.w}x${img.h}: beklenen ${want} merkez(${Math.round(cx)},${Math.round(cy)}) ${center} en sık ${mode}`);
    recordMetric('chromium.E103.maskTint', { want, center, mode });
    for (let k = 0; k < 3; k++) {
      expect(Math.abs(center[k] - want[k]), `gövde merkez piksel kanal ${k}: ${center} ≠ ${want} ±6`).toBeLessThanOrEqual(6);
      expect(Math.abs(mode[k] - want[k]), `en sık renk kanal ${k}: ${mode} ≠ ${want} ±6`).toBeLessThanOrEqual(6);
    }
    for (const [x, y] of [[2, 2], [img.w - 3, 2], [2, img.h - 3], [img.w - 3, img.h - 3]]) expect(Math.max(...px(img, x, y)), `köşe (${x},${y})`).toBeLessThanOrEqual(2);
    await s.shot('onizleme-maske', 'preview').catch(() => {});
    // maske opaklığı 0 (Inspector) → tümü 0
    await visionTab(s).click();
    await s.page.locator('li.vz-row[data-layer="maske"]').click();
    await uiOf(s).slider('Opaklık').type('0');
    const z = await pollPreview(s, (i) => whole(i).max === 0);
    expect(z.ok, `maske opaklığı 0: önizleme tümü 0 olmadı (maks ${whole(z.img).max})`).toBe(true);
  });

  test('E103 K33: sahte kamera Maske/Simülasyon\'da kamera katmanı > 0, Çıktı\'da 0; kamera kapalıyken Simülasyon = Çıktı ±1; kamera opaklığı 0 → katkı 0', async ({ studio }) => {
    const s = await openPreview(studio);
    await viewBtn(s, 'output').click(); // açılış Düzenle: canvas padPx kadar küçük, Çıktı ile boyut eşit değil
    // kamera kapalı: Simülasyon önizlemesi = Çıktı önizlemesi (shape sahnesi)
    await s.api.addNode(e2e.scenes.shape.operator, sceneShape);
    await s.api.frames(3);
    const out0 = (await pollPreview(s, (i) => litCountPrev(i) > 0)).img;
    await viewBtn(s, 'simulation').click();
    await s.api.frames(3);
    const sim0 = await readOut(s, 'preview');
    expect(maxDiffImg(out0, sim0), 'kamera kapalı: Simülasyon = Çıktı (±1)').toBeLessThanOrEqual(1);
    // kamera aç
    await s.page.evaluate(() => window.studio.inputs.camera.start());
    const run = await pollUntil(s.page, () => window.studio.inputs.camera.status === 'running', null, { timeoutMs: 8_000 });
    expect(run.value, 'sahte kamera running olmadı').toBeTruthy();
    await viewBtn(s, 'output').click();
    await s.page.evaluate(() => window.studio.test.vision.setSyntheticBody(null));
    const base = (await pollPreview(s, (i) => litCountPrev(i) > 0)).img;
    const nOut = litCountPrev(base);
    // Çıktı: kamera katmanı yok → sahne dışı piksel 0 (boş köşe)
    expect(Math.max(...px(base, 2, 2)), 'Çıktı görünümünde kamera yok (köşe 0)').toBe(0);
    await viewBtn(s, 'simulation').click();
    const simR = await pollPreview(s, (i) => litCountPrev(i) > nOut * 1.5);
    expect(simR.ok, `Simülasyon: kamera katmanı pikseli > Çıktı (${litCountPrev(simR.img)} vs ${nOut})`).toBe(true);
    await viewBtn(s, 'mask').click();
    const mk = await pollPreview(s, (i) => litCountPrev(i) > 0);
    expect(mk.ok, 'Maske görünümü kamera tabanı > 0').toBe(true);
    // kamera opaklığı 0 (Shift+1 ile gizle): Simülasyon'da kamera katkısı 0 → Çıktı'ya eşit
    await viewBtn(s, 'simulation').click();
    await blurAll(s);
    await s.page.keyboard.press('Shift+Digit1');
    expect((await layersOf(s)).find((l) => l.id === 'kamera').visible, 'Shift+1 kamerayı kapatmalı').toBe(false);
    const off = await pollPreview(s, (i) => litCountPrev(i) <= nOut * 1.05);
    expect(off.ok, `kamera kapalı Simülasyon piksel sayısı ${litCountPrev(off.img)} ≤ Çıktı ${nOut}`).toBe(true);
    await s.shot('onizleme-simulasyon-kamera', 'preview').catch(() => {});
  });

  test('E103 K31/K34: projektör 4 görünümde ve ayna açık/kapalıyken piksel eşit (±0), faceDim aynı; M/düğme ayna değiştirir, kalıcı; Çıktı aynalanmaz', async ({ studio }) => {
    const s = await openPreview(studio);
    await s.api.addNode(e2e.scenes.shape.operator, sceneShape);
    await s.api.setFace(e2e.scenes.faceEllipse);
    await s.api.frames(4);
    const ref = await proj(s);
    const dim0 = await s.api.faceDim();
    expect(dim0, 'yüz kısması uygulanmalı (pozitif kontrol)').toBeGreaterThan(0);
    expect(whole(ref).max, 'projektör sahnesi yanmalı').toBeGreaterThan(0);
    const m0 = await mirrorOf(s);
    expect(m0, 'varsayılan ayna').toBe(P.mirrorDefault);
    const outPrev = [];
    for (const mir of [m0, !m0]) {
      if ((await mirrorOf(s)) !== mir) { await blurAll(s); await s.page.keyboard.press(KEY('mirror')); }
      expect(await mirrorOf(s), 'M ayna değiştirir').toBe(mir);
      await expect(s.page.locator('.vp-mirror')).toHaveAttribute('aria-pressed', String(mir));
      for (const v of VIEWS) {
        await viewBtn(s, v).click();
        await s.api.frames(3);
        const img = await proj(s);
        expect(maxDiffImg(ref, img), `projektör farkı (görünüm ${v}, ayna ${mir})`).toBe(0);
        expect(await s.api.faceDim(), `faceDim (${v}, ayna ${mir})`).toBe(dim0);
        if (v === 'output') outPrev.push(await readOut(s, 'preview'));
      }
    }
    expect(maxDiffImg(outPrev[0], outPrev[1]), 'Çıktı önizlemesi aynadan etkilenmez').toBeLessThanOrEqual(1);
    // düğme de değiştirir; kalıcı (yenileme)
    const before = await mirrorOf(s);
    await s.page.locator('.vp-mirror').click();
    expect(await mirrorOf(s), 'ayna düğmesi').toBe(!before);
    await s.page.reload();
    await waitReady(s.page);
    expect(await mirrorOf(s), 'ayna ayarı yenilemede kalıcı').toBe(!before);
  });

  test('E103 K42: görünüm gezintisinde dış ağ isteği 0 (konsol hatası fikstürde)', async ({ studio }) => {
    const s = await openPreview(studio);
    for (const v of VIEWS) { await viewBtn(s, v).click(); await s.api.frames(2); }
    expect(s.external, 'dış ağ isteği').toEqual([]);
  });
});

test.describe('E109 F8b1 UI maliyeti (K41)', () => {
  test('E109 Vision açık + 4 katman + Maske + sentetik gövde: ui p95, kare oranı, overlay drawMs p95', async ({ studio }, testInfo) => {
    const B = e2e.ui.budget;
    const s = await openPreview(studio);
    await sim(s);
    await s.api.addNode(e2e.body.scenes.gommageBody.operator, e2e.body.scenes.gommageBody.params); // dist/kenar alanı için gövde efekti
    await visionTab(s).click();
    for (const l of await layersOf(s)) if (!l.locked && ['kamera', 'kirpma', 'maske', 'kenar'].includes(l.id) && !l.visible) await s.page.locator(`li.vz-row[data-layer="${l.id}"] .vz-eye`).click();
    const vis = (await layersOf(s)).filter((l) => l.visible && !l.locked).map((l) => l.id);
    for (const id of ['kamera', 'kirpma', 'maske', 'kenar']) expect(vis, `katman ${id} açık`).toContain(id);
    await s.api.frames(30);
    const outFps = await sampleFrames(s, B.sampleMs);
    await viewBtn(s, 'mask').click();
    await s.api.frames(30);
    const maskFps = await sampleFrames(s, B.sampleMs);
    const ui = await s.page.evaluate(() => window.studio.test.ui.stats());
    const ov = await overlayStats(s);
    const ratio = maskFps.frames / outFps.frames;
    console.log(`[e2e] E109/F8b1 FPS Çıktı ${outFps.fps.toFixed(1)} Maske ${maskFps.fps.toFixed(1)} oran ${ratio.toFixed(3)}; ui p95 ${ui.p95Ms.toFixed(3)} ms; overlay drawMs p95 ${ov.drawMs.p95} (n ${ov.drawMs.n}); katmanlar ${vis}`);
    recordMetric('chromium.E109.f8b1', { fpsOutput: round(outFps.fps, 1), fpsMask: round(maskFps.fps, 1), ratio: round(ratio, 3), uiP95Ms: round(ui.p95Ms, 3), overlayDrawP95Ms: round(ov.drawMs.p95, 3), overlayN: ov.drawMs.n });
    await s.shot('e109-maske-vision', 'control').catch(() => {});
    expect(ov.drawMs.n, 'overlay çizim örneği').toBeGreaterThan(10);
    expect(ov.draws.kenar, 'kenar alanı gerçekten çiziliyor (maliyet ölçümü anlamlı)').toBeGreaterThan(0);
    expect(ui.p95Ms, `ui p95 ${ui.p95Ms}`).toBeLessThanOrEqual(B.uiP95Ms);
    expect(ratio, `kare oranı ${ratio}`).toBeGreaterThanOrEqual(B.frameRatioMin);
    expect(ov.drawMs.p95, `overlay çizim p95 ${ov.drawMs.p95} ms`).toBeLessThanOrEqual(VZ.overlay.drawBudgetMs);
  });
});

// F9b-1 (T53b): Sahne kaynağı (K81-K86)
const srcBtn = (s) => s.page.locator('.vp-source[data-layer="sahne"]');
const camBtn = (s) => s.page.locator('.vp-source[data-layer="kamera"]');
const layerVis = async (s, id) => (await layersOf(s)).find((l) => l.id === id)?.visible;
const ellipseBox = (img) => { const f = e2e.scenes.faceEllipse; const cx = (f.cx + 1) / 2 * img.w, cy = (1 - f.cy) / 2 * img.h; const rx = f.rx / 2 * img.w * 0.8, ry = f.ry / 2 * img.h * 0.8; return { x0: Math.max(0, Math.floor(cx - rx)), x1: Math.min(img.w - 1, Math.ceil(cx + rx)), y0: Math.max(0, Math.floor(cy - ry)), y1: Math.min(img.h - 1, Math.ceil(cy + ry)) }; };
const regionDiff = (a, b, r) => { let m = 0; for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) { const pa = px(a, x, y), pb = px(b, x, y); for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(pa[k] - pb[k])); } return m; };
const regionMax = (a, r) => { let m = 0; for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) m = Math.max(m, ...px(a, x, y)); return m; };

test.describe('E122/E123 Sahne kaynağı (F9b-1)', () => {
  test('E122 K81-K84: kamera kapalı Maske/Hizalama\'da sahne görünür (>0), Sahne düğmesi kapanınca tümü 0; yüz koruma önizleme = Çıktı ±2', async ({ studio }) => {
    const s = await openPreview(studio);
    await s.api.addNode(e2e.scenes.shape.operator, { ...e2e.scenes.shape.params, x: 0, y: 0.3 });
    await s.api.frames(4);
    await viewBtn(s, 'simulation').click(); // kaynak düğmeleri Çıktı'da etkisiz
    if (await layerVis(s, 'kamera')) { await camBtn(s).click(); }
    expect(await layerVis(s, 'kamera')).toBe(false);
    const out = (await pollPreview(s, (i) => litCountPrev(i) > 0)).img;
    expect(litCountPrev(out), 'Çıktı sahne pozitif kontrol').toBeGreaterThan(0);
    for (const v of ['mask', 'align']) {
      await viewBtn(s, v).click();
      if (!(await layerVis(s, 'sahne'))) await srcBtn(s).click();
      const on = await pollPreview(s, (i) => litCountPrev(i) > 0);
      expect(on.ok, `${v}: Sahne açık, kamera kapalı: sıfırdan farklı piksel olmalı`).toBe(true);
      await s.shot(`e122-${v}-sahne-acik`, 'preview').catch(() => {});
      await srcBtn(s).click();
      expect(await layerVis(s, 'sahne')).toBe(false);
      const off = await pollPreview(s, (i) => litCountPrev(i) === 0);
      expect(off.ok, `${v}: Sahne kapalı: tüm pikseller 0 olmalı (yanan ${litCountPrev(off.img)})`).toBe(true);
      await srcBtn(s).click();
      expect(await layerVis(s, 'sahne')).toBe(true);
    }
    // yüz koruma: elips aktif, Maske + Sahne açık: elips içi = Çıktı ±2
    await s.api.setFace(e2e.scenes.faceEllipse);
    await s.api.frames(4);
    expect(await s.api.faceDim(), 'yüz kısması uygulanmalı').toBeGreaterThan(0);
    await viewBtn(s, 'output').click();
    await s.api.frames(3);
    const o = await readOut(s, 'preview');
    await viewBtn(s, 'mask').click();
    await s.api.frames(3);
    const m = await readOut(s, 'preview');
    const box = ellipseBox(o);
    const d = regionDiff(o, m, box);
    console.log(`[e2e] E122 yüz elipsi bölge ${JSON.stringify(box)} Çıktı maks ${regionMax(o, box)} Maske maks ${regionMax(m, box)} fark ${d}`);
    recordMetric('chromium.E122.faceDiff', { diff: d, outMax: regionMax(o, box), maskMax: regionMax(m, box) });
    expect(d, 'yüz elipsi içi Maske+Sahne = Çıktı ±2').toBeLessThanOrEqual(2);
  });

  test('E123 K83/K85/K86: düğme aria-pressed = katman, tıklama değiştirir, Çıktı\'da disabled, ≥28 px, Shift+7, kalıcı, Simülasyon+Sahne = Çıktı', async ({ studio }) => {
    const s = await openPreview(studio);
    await s.api.addNode(e2e.scenes.shape.operator, sceneShape);
    await s.api.frames(4);
    const btns = s.page.locator('.vp-source');
    expect(await btns.count(), 'Kamera ve Sahne düğmeleri').toBeGreaterThanOrEqual(2);
    await viewBtn(s, 'simulation').click();
    for (const id of ['kamera', 'sahne']) {
      const b = s.page.locator(`.vp-source[data-layer="${id}"]`);
      await expect(b, `${id} varsayılan açık`).toHaveAttribute('aria-pressed', 'true');
      expect(await layerVis(s, id)).toBe(true);
      const h = (await b.boundingBox()).height;
      expect(h, `${id} yükseklik ${h}`).toBeGreaterThanOrEqual(28);
      await b.click();
      await expect(b).toHaveAttribute('aria-pressed', 'false');
      expect(await layerVis(s, id)).toBe(false);
      await b.click();
      await expect(b).toHaveAttribute('aria-pressed', 'true');
      expect(await layerVis(s, id)).toBe(true);
    }
    // Shift+7 değiştirir; metin alanında etkisiz
    await blurAll(s);
    await s.page.keyboard.press('Shift+Digit7');
    expect(await layerVis(s, 'sahne'), 'Shift+7 kapatmalı').toBe(false);
    await expect(srcBtn(s)).toHaveAttribute('aria-pressed', 'false');
    await s.page.keyboard.press('Shift+Digit7');
    expect(await layerVis(s, 'sahne'), 'Shift+7 geri açmalı').toBe(true);
    await s.page.locator('#sol-tab-kutuphane').click();
    const box = s.page.getByRole('searchbox', { name: 'Kütüphanede ara' });
    await box.focus();
    await s.page.keyboard.press('Shift+Digit7');
    expect(await layerVis(s, 'sahne'), 'arama kutusunda Shift+7 etkisiz').toBe(true);
    await s.page.locator('#sol-tab-sahne').click();
    // Simülasyon + kamera kapalı + sahne açık = Çıktı ±2
    await camBtn(s).click();
    expect(await layerVis(s, 'kamera')).toBe(false);
    await viewBtn(s, 'output').click();
    await s.api.frames(3);
    const out = (await pollPreview(s, (i) => litCountPrev(i) > 0)).img;
    await viewBtn(s, 'simulation').click();
    await s.api.frames(3);
    const simImg = await readOut(s, 'preview');
    expect(maxDiffImg(out, simImg), 'Simülasyon+Kamera kapalı+Sahne açık = Çıktı ±2').toBeLessThanOrEqual(2);
    await camBtn(s).click();
    // Çıktı görünümü: aria-disabled, tıklama etkisiz
    await viewBtn(s, 'output').click();
    for (const id of ['kamera', 'sahne']) {
      const b = s.page.locator(`.vp-source[data-layer="${id}"]`);
      await expect(b).toHaveAttribute('aria-disabled', 'true');
      const before = await layerVis(s, id);
      await b.click({ force: true });
      expect(await layerVis(s, id), `Çıktı'da ${id} tıklaması etkisiz`).toBe(before);
    }
    // kalıcılık: Sahne kapalı, yeniden yükleme
    await viewBtn(s, 'simulation').click();
    await srcBtn(s).click();
    expect(await layerVis(s, 'sahne')).toBe(false);
    await s.page.reload();
    await waitReady(s.page);
    expect(await layerVis(s, 'sahne'), 'sahne kapalı ayarı yenilemede kalıcı').toBe(false);
    await expect(srcBtn(s)).toHaveAttribute('aria-pressed', 'false');
  });
});

// Regresyon (2026-12-02): `.vp-stage canvas` siyah zemini 2B overlay canvas'ına da uyup WebGPU önizlemesini ekranda örtüyordu.
// readOutput canvas'ın kendi piksellerini okur, bunu göremez: burada ekranda BİRLEŞMİŞ görüntü (sayfa ekran görüntüsü) ölçülür.
test.describe('Önizleme ekranda görünür (overlay örtmez)', () => {
  test('sahnedeki şekil .vp-stage ekran görüntüsünde yanar; overlay canvas saydam', async ({ studio }) => {
    const s = await openPreview(studio);
    await s.api.addNode(e2e.scenes.shape.operator, e2e.scenes.shape.params);
    await s.api.frames(4);
    const bg = await s.page.locator('.vp-stage canvas.vp-overlay').evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(bg, 'overlay canvas arka planı saydam olmalı').toBe('rgba(0, 0, 0, 0)');
    const img = decodePng(await s.page.locator('.vp-stage canvas:not(.vp-overlay)').screenshot());
    expect(litCountPrev(img), 'ekranda birleşmiş önizlemede şekil pikseli').toBeGreaterThan(0);
  });
});
