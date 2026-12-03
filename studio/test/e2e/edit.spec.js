// F9b-3a Düzenle görünümü e2e (T69, ADR-0029): E137 açılış/DOM, E138 piksel, E139 seçme, E140 taşıma, E141 minDrag + sinyal kilidi,
// E142 görünüm-yerel kamera, E143 sürükleme performansı, E144 zorunlu kontroller. Yalnız Chromium (faz Electron'a dokunmadı).
// Sürükleme page.mouse ile gerçek işaretçi olayıdır. Sayılar src/config.js ui.edit + e2e.config.js edit.
import { test, expect, waitReady } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { whole, cropContain, cornerPatches, stats } from './helpers/pixels.js';
import { readOut, expectPureBlack, sampleFrames, round } from './helpers/scene.js';
import { uiOf } from './helpers/ui-flows.js';
import { recordMetric } from './helpers/metrics.js';
import { P, KEY, VIEWS, openPreview, viewOf, viewBtn, pressedViews, blurAll, layersOf, pollPreview, litCountPrev, maxDiffImg } from './helpers/preview.js';
import { EC, ET, stageBox, canvasBox, frameBox, editCount, selectionId, nodeParams, toPage, dragBy, installProbe, readProbe } from './helpers/edit.js';

test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'chromium', 'F9b-3a e2e yalnız Chromium'); });

const shape = (s, x, y, extra = {}) => s.api.addNode(e2e.scenes.shape.operator, { ...e2e.scenes.shape.params, x, y, ...extra });
const camBtn = (s) => s.page.locator('.vp-source[data-layer="kamera"]');
const camVisible = async (s) => (await layersOf(s)).find((l) => l.id === 'kamera').visible;
/** Yüz elipsinin (scenes.faceEllipse, faceScale ile küçültülmüş) İÇİNDEKİ piksellerin maks. kanalı; img içerik alanıdır (16:9 kırpılmış). */
const faceMax = (img) => {
  const f = e2e.scenes.faceEllipse, a = img.w / img.h;
  const cx = (f.cx / a + 1) / 2 * img.w, cy = (1 - f.cy) / 2 * img.h;
  const rx = f.rx * ET.faceScale / (2 * a) * img.w, ry = f.ry * ET.faceScale / 2 * img.h;
  let m = 0;
  for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(img.h - 1, Math.ceil(cy + ry)); y++) {
    for (let x = Math.max(0, Math.floor(cx - rx)); x <= Math.min(img.w - 1, Math.ceil(cx + rx)); x++) {
      if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 > 1) continue;
      const i = (y * img.w + x) * 4;
      m = Math.max(m, img.data[i], img.data[i + 1], img.data[i + 2]);
    }
  }
  return m;
};

test.describe('E137 açılış Düzenle', () => {
  test('E137 açılışta Düzenle; başlık, aria-pressed, 5 tuşu, 1-4 geri dönüş; kamera kapalı; çerçeve/ızgara DOM, oran 16/9; yalnız Düzenle\'de .vp-edit; canvas = stage - 2×pad', async ({ studio }) => {
    const s = await openPreview(studio);
    expect(await viewOf(s), 'açılış görünümü').toBe('edit');
    expect(P.defaultView).toBe('edit');
    await expect(s.page.locator('.vp h2, .vp-title, .vp').getByText('Önizleme · Düzenle').first()).toBeVisible();
    expect(await pressedViews(s)).toEqual(['edit']);
    expect(await camVisible(s), 'Düzenle: kamera varsayılan kapalı').toBe(false);
    await expect(camBtn(s)).toHaveAttribute('aria-pressed', 'false');
    expect(EC.cameraDefault).toBe(false);
    // DOM: çerçeve + ızgara
    expect(await editCount(s)).toBe(1);
    await expect(s.page.locator('.vp-stage[data-view="edit"] > .vp-edit')).toHaveCount(1);
    for (const sel of ['.vp-edit-frame', '.vp-edit-grid', '.vp-edit-grid-minor', '.vp-edit-grid-major']) await expect(s.page.locator(`.vp-edit ${sel}, .vp-edit${sel}`).first(), sel).toBeAttached();
    for (const cls of ['minor', 'major']) expect((await s.page.locator(`.vp-edit-grid-${cls}`).getAttribute('d')) ?? '', `ızgara ${cls} yolu`).toMatch(/^M/);
    const f = await frameBox(s);
    expect(Math.abs(f.w / f.h - 16 / 9), `çerçeve oranı ${f.w}/${f.h}`).toBeLessThanOrEqual(ET.aspectTol);
    // canvas = stage - 2×pad
    const st = await stageBox(s);
    const cv = await canvasBox(s);
    expect(Math.abs(cv.w - (st.w - 2 * EC.padPx)), `canvas genişlik ${cv.w} vs stage ${st.w} - ${2 * EC.padPx}`).toBeLessThanOrEqual(ET.canvasPadTolPx);
    expect(Math.abs(cv.h - (st.h - 2 * EC.padPx)), `canvas yükseklik ${cv.h} vs stage ${st.h} - ${2 * EC.padPx}`).toBeLessThanOrEqual(ET.canvasPadTolPx);
    await s.shot('e137-duzenle-acilis', 'control').catch(() => {});
    // tuşlar: 1-4 geri dönüş (.vp-edit söküldü), 5 geri getirir
    await blurAll(s);
    for (const v of VIEWS.filter((x) => x !== 'edit')) {
      await s.page.keyboard.press(KEY(v));
      await expect.poll(() => viewOf(s), { message: `tuş ${KEY(v)}` }).toBe(v);
      expect(await pressedViews(s)).toEqual([v]);
      expect(await editCount(s), `${v}: .vp-edit olmamalı`).toBe(0);
      const st2 = await stageBox(s), cv2 = await canvasBox(s);
      expect(Math.abs(cv2.w - st2.w), `${v}: canvas stage'i doldurur`).toBeLessThanOrEqual(ET.canvasPadTolPx);
      await s.page.keyboard.press(KEY('edit'));
      await expect.poll(() => viewOf(s), { message: 'tuş 5' }).toBe('edit');
      expect(await pressedViews(s)).toEqual(['edit']);
      expect(await editCount(s)).toBe(1);
    }
    expect(KEY('edit')).toBe('5');
  });
});

test.describe('E138 piksel', () => {
  test('E138 boş sahne + kamera kapalı önizleme tüm (0,0,0); sahne dolu > 0; projektör Düzenle ≡ Çıktı; yüz elipsi içi Düzenle = Çıktı ±2', async ({ studio }) => {
    const s = await openPreview(studio);
    expect(await camVisible(s)).toBe(false);
    for (let i = 0; i < 3; i++) expectPureBlack(await readOut(s, 'preview'), `Düzenle önizleme boş sahne (okuma ${i + 1})`);
    expectPureBlack(await readOut(s, 'projector'), 'projektör boş');
    // sahne dolu
    await shape(s, 0, 0.3);
    await s.api.frames(4);
    const lit = await pollPreview(s, (i) => litCountPrev(i) > 0);
    expect(lit.ok, 'Düzenle önizlemede sahne pikseli > 0').toBe(true);
    // projektör baytı: Düzenle ≡ Çıktı
    await s.api.setFace(e2e.scenes.faceEllipse);
    await s.api.frames(4);
    const dim = await s.api.faceDim();
    expect(dim, 'yüz kısması uygulanmalı').toBeGreaterThan(0);
    const projEdit = await readOut(s, 'projector');
    const prevEdit = (await pollPreview(s, (i) => litCountPrev(i) > 0)).img;
    await viewBtn(s, 'output').click();
    await s.api.frames(4);
    const projOut = await readOut(s, 'projector');
    const prevOut = await readOut(s, 'preview');
    expect(whole(projOut).max, 'projektör sahnesi yanmalı').toBeGreaterThan(0);
    expect(maxDiffImg(projEdit, projOut), 'projektör baytı Düzenle ≡ Çıktı').toBe(0);
    // yüz elipsi içi önizleme (içerik alanı kırpılır: contain letterbox)
    const A = 16 / 9;
    const ce = cropContain(prevEdit, A), co = cropContain(prevOut, A);
    const inE = faceMax(ce), inO = faceMax(co);
    const outE = whole(ce).max;
    expect(inE, 'pozitif kontrol: elips içi şekil dimmed yanıyor (> 0) ve elips dışından karanlık').toBeGreaterThan(0);
    expect(inE, 'yüz koruma: elips içi < elips dışı maks').toBeLessThan(outE);
    console.log(`[e2e] E138 yüz elipsi içi maks: Düzenle ${inE} Çıktı ${inO} (önizleme ${prevEdit.w}x${prevEdit.h} / ${prevOut.w}x${prevOut.h}); faceDim ${dim}`);
    recordMetric('chromium.E138.face', { inEdit: inE, inOut: inO, dim });
    expect(Math.abs(inE - inO), `elips içi Düzenle ${inE} vs Çıktı ${inO}`).toBeLessThanOrEqual(ET.faceTol);
    expect(outE, 'pozitif kontrol: elips dışı sahne yanıyor').toBeGreaterThan(0);
    await viewBtn(s, 'edit').click();
    await s.api.frames(3);
    await s.shot('e138-duzenle-sahne', 'preview').catch(() => {});
  });
});

test.describe('E139 seçme', () => {
  test('E139 tıkla → seçili (Outliner + Inspector), boşa tıkla → null, gommage ve devre dışı nesne seçilmez, üst üste binmede üstteki', async ({ studio }) => {
    const s = await openPreview(studio);
    const ui = uiOf(s);
    const A = await shape(s, ET.shapeA.x, ET.shapeA.y);
    const B = await shape(s, 0.8, -0.3);
    await s.api.frames(3);
    expect(await selectionId(s)).toBeNull();
    const pA = await toPage(s, ET.shapeA.x, ET.shapeA.y);
    await s.page.mouse.click(pA.x, pA.y);
    await expect.poll(() => selectionId(s), { message: 'A seçilmeli' }).toBe(A);
    expect(await ui.selectedId(), 'Outliner satırı').toBe(A);
    expect(await ui.slider('Konum X').value(), 'Inspector A').toBeCloseTo(ET.shapeA.x, 1);
    await expect(s.page.locator('.vp-edit-sel'), 'seçim poligonu').toHaveCount(1);
    const pB = await toPage(s, 0.8, -0.3);
    await s.page.mouse.click(pB.x, pB.y);
    await expect.poll(() => selectionId(s)).toBe(B);
    expect(await ui.selectedId()).toBe(B);
    expect(await ui.slider('Konum X').value(), 'Inspector B').toBeCloseTo(0.8, 1);
    // boşa tıkla → null
    const far = await toPage(s, ET.far.x, ET.far.y);
    await s.page.mouse.click(far.x, far.y);
    await expect.poll(() => selectionId(s), { message: 'boşa tıklama seçimi kaldırmalı' }).toBeNull();
    expect(await ui.selectedId()).toBeNull();
    await expect(s.page.locator('.vp-edit-sel')).toHaveCount(0);
    // devre dışı nesne seçilmez
    await s.page.mouse.click(pA.x, pA.y);
    await expect.poll(() => selectionId(s)).toBe(A);
    await s.api.dispatchOk({ type: 'node.setEnabled', id: A, enabled: false });
    await s.page.mouse.click(far.x, far.y); // önce temizle
    await s.page.mouse.click(pA.x, pA.y);
    expect(await selectionId(s), 'devre dışı nesne seçilmez').toBeNull();
    await s.api.dispatchOk({ type: 'node.setEnabled', id: A, enabled: true });
    // gommage (gövde efekti, manifest.edit yok): merkezde tıklama seçmez
    const G = await s.api.addNode(e2e.body.scenes.gommageBody.operator, e2e.body.scenes.gommageBody.params);
    await s.api.frames(3);
    const c0 = await toPage(s, 0, -0.8);
    await s.page.mouse.click(c0.x, c0.y);
    expect(await selectionId(s), 'gommage seçilmez').toBeNull();
    expect(await selectionId(s)).not.toBe(G);
    // üst üste binme: sonra eklenen (üstteki) kazanır
    const O1 = await shape(s, ET.overlap.a.x, ET.overlap.a.y);
    const O2 = await shape(s, ET.overlap.b.x, ET.overlap.b.y);
    await s.api.frames(3);
    const pO = await toPage(s, (ET.overlap.a.x + ET.overlap.b.x) / 2, 0);
    await s.page.mouse.click(pO.x, pO.y);
    await expect.poll(() => selectionId(s), { message: 'üst üste binmede üstteki' }).toBe(O2);
    expect(await selectionId(s)).not.toBe(O1);
    await s.shot('e139-secim', 'control').catch(() => {});
  });
});

test.describe('E140 taşıma', () => {
  test('E140 sürükle: x,y = başlangıç + Δpx/ölçek ±0,01; Inspector aynı; tek undo/redo; iki sürükleme = iki adım', async ({ studio }) => {
    const s = await openPreview(studio);
    const ui = uiOf(s);
    const id = await shape(s, ET.shapeA.x, ET.shapeA.y);
    await s.api.frames(3);
    const { dxPx, dyPx, moves, second } = ET.drag;
    const p0 = await toPage(s, ET.shapeA.x, ET.shapeA.y);
    await dragBy(s, p0, dxPx, dyPx, moves);
    await s.api.frames(2);
    const x1 = ET.shapeA.x + dxPx / p0.k, y1 = ET.shapeA.y - dyPx / p0.k;
    let pr = await nodeParams(s, id);
    console.log(`[e2e] E140 ölçek ${p0.k.toFixed(2)} px/birim; beklenen (${x1.toFixed(3)},${y1.toFixed(3)}) gerçek (${pr.x.toFixed(3)},${pr.y.toFixed(3)})`);
    recordMetric('chromium.E140.drag', { scale: round(p0.k, 2), want: [round(x1, 3), round(y1, 3)], got: [round(pr.x, 3), round(pr.y, 3)] });
    expect(Math.abs(pr.x - x1), `x ${pr.x} ≠ ${x1}`).toBeLessThanOrEqual(ET.worldTol);
    expect(Math.abs(pr.y - y1), `y ${pr.y} ≠ ${y1}`).toBeLessThanOrEqual(ET.worldTol);
    expect(await selectionId(s), 'sürüklenen nesne seçilir').toBe(id);
    // Inspector aynı (≤ 1 kare sonra)
    expect(Math.abs((await ui.slider('Konum X').value()) - pr.x), 'Inspector Konum X').toBeLessThanOrEqual(ET.worldTol);
    expect(Math.abs((await ui.slider('Konum Y').value()) - pr.y), 'Inspector Konum Y').toBeLessThanOrEqual(ET.worldTol);
    // ikinci sürükleme (yeni ölçek aynı); iki adım
    const p1 = await toPage(s, pr.x, pr.y);
    await dragBy(s, p1, second.dxPx, second.dyPx, moves);
    await s.api.frames(2);
    const pr2 = await nodeParams(s, id);
    expect(Math.abs(pr2.x - (pr.x + second.dxPx / p1.k))).toBeLessThanOrEqual(ET.worldTol);
    expect(Math.abs(pr2.y - (pr.y - second.dyPx / p1.k))).toBeLessThanOrEqual(ET.worldTol);
    // undo → birinci sürüklemenin sonu; undo → başlangıç; redo → tekrar
    await s.api.storeUndo();
    let u = await nodeParams(s, id);
    expect([u.x, u.y], 'tek undo ikinci sürüklemeyi geri alır').toEqual([pr.x, pr.y]);
    await s.api.storeUndo();
    u = await nodeParams(s, id);
    expect([u.x, u.y], 'ikinci undo birinciyi geri alır (başlangıç)').toEqual([ET.shapeA.x, ET.shapeA.y]);
    await s.api.storeRedo();
    u = await nodeParams(s, id);
    expect([u.x, u.y], 'redo birinci sürüklemeyi geri getirir').toEqual([pr.x, pr.y]);
    await s.api.storeRedo();
    u = await nodeParams(s, id);
    expect([u.x, u.y], 'redo ikinciyi geri getirir').toEqual([pr2.x, pr2.y]);
    await s.shot('e140-tasima', 'control').catch(() => {});
  });
});

test.describe('E141 minDrag ve sinyal kilidi', () => {
  test('E141 minDrag altı hareket undo adımı üretmez; x sinyale bağlı → x değişmez, y taşınır', async ({ studio }) => {
    const s = await openPreview(studio);
    const id = await shape(s, ET.shapeA.x, ET.shapeA.y);
    await s.api.frames(3);
    const p0 = await toPage(s, ET.shapeA.x, ET.shapeA.y);
    expect(ET.drag.belowMinPx).toBeLessThan(EC.minDragPx);
    await dragBy(s, p0, ET.drag.belowMinPx, 0, 2);
    await s.api.frames(2);
    const pr = await nodeParams(s, id);
    expect([pr.x, pr.y], 'minDrag altı: konum değişmez').toEqual([ET.shapeA.x, ET.shapeA.y]);
    expect(await selectionId(s), 'tıklama seçer').toBe(id);
    await s.api.storeUndo(); // son geri alınabilir adım düğüm eklemeydi (taşıma adımı yok)
    expect(Object.keys((await s.api.state()).nodes), 'undo düğüm eklemeyi geri alır → taşıma adımı üretilmedi').toEqual([]);
    await s.api.storeRedo();
    // sinyal kilidi: x ← lfo
    const lfo = await s.api.addNode('lfo');
    await s.api.setParam(lfo, 'rate', ET.lfoRate);
    await s.api.dispatchOk({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: id, param: 'x' } });
    await s.api.frames(3);
    const before = await nodeParams(s, id);
    // kutu/isabet canlı (çözülmüş) konumda: tutma noktası sinyalin o anki x'i (F9b-3a, canlı konum)
    const live = await s.page.evaluate((nid) => window.studio.test.resolved(nid), id);
    const q0 = await toPage(s, live.x, live.y);
    await dragBy(s, q0, ET.drag.dxPx, ET.drag.dyPx, ET.drag.moves);
    await s.api.frames(2);
    const after = await nodeParams(s, id);
    expect(after.x, 'x sinyale bağlı: değişmez').toBe(before.x);
    expect(Math.abs(after.y - (before.y - ET.drag.dyPx / q0.k)), `y taşınmalı (${before.y} → ${after.y})`).toBeLessThanOrEqual(ET.worldTol);
    // y de bağlı → tam kilit: data-edit-lock, taşıma yok
    const lfo2 = await s.api.addNode('lfo');
    await s.api.dispatchOk({ type: 'connection.add', from: { node: lfo2, output: 'value' }, to: { node: id, param: 'y' } });
    for (const l of [lfo, lfo2]) await s.api.setParam(l, 'rate', ET.lfoRate / 20); // kutu canlı konumda: imleç altından kaçmasın
    await s.api.frames(3);
    const b2 = await nodeParams(s, id);
    const live2 = await s.page.evaluate((nid) => window.studio.test.resolved(nid), id);
    const q1 = await toPage(s, live2.x ?? b2.x, live2.y ?? b2.y);
    await s.page.mouse.move(q1.x - 20, q1.y - 20);
    await s.page.mouse.move(q1.x, q1.y);
    await expect(s.page.locator('.vp-edit'), 'tam kilitli nesne üstünde data-edit-lock').toHaveAttribute('data-edit-lock', 'true');
    await dragBy(s, q1, ET.drag.dxPx, ET.drag.dyPx, ET.drag.moves);
    await s.api.frames(2);
    const a2 = await nodeParams(s, id);
    expect([a2.x, a2.y], 'her iki eksen bağlı: konum değişmez').toEqual([b2.x, b2.y]);
    // boşta: kilit/hover bayrağı kalkar
    const far = await toPage(s, ET.far.x, ET.far.y);
    await s.page.mouse.move(far.x, far.y);
    await expect(s.page.locator('.vp-edit')).not.toHaveAttribute('data-edit-lock', 'true');
    await s.shot('e141-kilit', 'control').catch(() => {});
  });
});

test.describe('E142 görünüm-yerel kamera', () => {
  test('E142 Maske/Hizalama kamerası eski değerinde; Düzenle kamera düğmesi yalnız Düzenle\'yi etkiler; kayıt yeniden yüklemede korunur', async ({ studio }) => {
    const s = await openPreview(studio);
    await viewBtn(s, 'mask').click();
    const mask0 = await camVisible(s);
    await viewBtn(s, 'align').click();
    const align0 = await camVisible(s); // Maske/Hizalama/Simülasyon tek `layers.kamera` paylaşır; Düzenle ayrı (`editCamera`)
    expect(mask0 && align0, 'Maske/Hizalama kamera varsayılan açık (pozitif kontrol: Düzenle ayrı)').toBe(true);
    await viewBtn(s, 'edit').click();
    expect(await camVisible(s)).toBe(false);
    await camBtn(s).click();
    expect(await camVisible(s), 'Düzenle kamera açıldı').toBe(true);
    await expect(camBtn(s)).toHaveAttribute('aria-pressed', 'true');
    for (const [v, was] of [['mask', mask0], ['align', align0], ['simulation', true]]) {
      await viewBtn(s, v).click();
      expect(await camVisible(s), `${v}: kamera Düzenle'den etkilenmedi`).toBe(was);
    }
    // Maske'de kapat → Düzenle etkilenmez
    await viewBtn(s, 'mask').click();
    await camBtn(s).click();
    expect(await camVisible(s)).toBe(false);
    await viewBtn(s, 'edit').click();
    expect(await camVisible(s), 'Maske kamera kapatması Düzenle\'yi etkilemez').toBe(true);
    // kalıcılık
    await s.page.reload();
    await waitReady(s.page);
    expect(await viewOf(s), 'yeniden yüklemede açılış Düzenle').toBe('edit');
    expect(await camVisible(s), 'Düzenle kamera ayarı yeniden yüklemede korunur').toBe(true);
    await viewBtn(s, 'mask').click();
    expect(await camVisible(s), 'Maske kamera ayarı korunur (kapalı)').toBe(false);
    await viewBtn(s, 'align').click();
    expect(await camVisible(s), 'Hizalama kamerası Maske ile ortak katman ayarı: korunur (kapalı)').toBe(false);
  });
});

test.describe('E143 sürükleme performansı', () => {
  test('E143 200 pointermove sırasında FPS ≥ 55; kare başına ≤ 1 setParams', async ({ studio }) => {
    const s = await openPreview(studio);
    const id = await shape(s, ET.shapeA.x, ET.shapeA.y);
    await s.api.frames(30);
    const idle = await sampleFrames(s, ET.perf.idleSampleMs);
    await installProbe(s);
    const p0 = await toPage(s, ET.shapeA.x, ET.shapeA.y);
    const m = s.page.mouse;
    await m.move(p0.x, p0.y);
    await m.down();
    const f0 = await s.page.evaluate(() => ({ f: window.studio.test.frames, t: performance.now() }));
    const N = ET.perf.moves;
    for (let i = 1; i <= N; i++) await m.move(p0.x + (ET.drag.dxPx * i) / N, p0.y + (ET.drag.dyPx * Math.sin((i / N) * Math.PI)));
    const f1 = await s.page.evaluate(() => ({ f: window.studio.test.frames, t: performance.now() }));
    const probe = await readProbe(s);
    await m.up();
    const fps = ((f1.f - f0.f) / (f1.t - f0.t)) * 1000;
    const ms = f1.t - f0.t;
    console.log(`[e2e] E143 boşta FPS ${idle.fps.toFixed(1)}; sürükleme ${N} move ${ms.toFixed(0)} ms: FPS ${fps.toFixed(1)}, setParams ${probe.total} (kare başına en çok ${probe.maxPerFrame}, rAF ${probe.rafFrames})`);
    recordMetric('chromium.E143.drag', { idleFps: round(idle.fps, 1), dragFps: round(fps, 1), dragMs: round(ms, 0), moves: N, setParams: probe.total, maxPerFrame: probe.maxPerFrame });
    expect(ms, 'sürükleme örneği anlamlı süre').toBeGreaterThan(100);
    expect(probe.total, 'pozitif kontrol: sürükleme setParams üretti').toBeGreaterThan(0);
    expect(probe.maxPerFrame, 'kare başına setParams').toBeLessThanOrEqual(ET.perf.setParamsPerFrameMax);
    expect(fps, `sürükleme FPS ${fps}`).toBeGreaterThanOrEqual(ET.perf.fpsMin);
    expect(idle.fps, `boşta Düzenle FPS ${idle.fps}`).toBeGreaterThanOrEqual(ET.perf.fpsMin);
    // tek undo adımı
    await s.api.storeUndo();
    const u = await nodeParams(s, id);
    expect([u.x, u.y], '200 hareket tek geri al adımı').toEqual([ET.shapeA.x, ET.shapeA.y]);
  });
});

test.describe('E144 zorunlu kontroller', () => {
  test('E144 konsol hatası yok; Düzenle + seçim + sürükleme sonrası saf siyah zemin (önizleme ve projektör)', async ({ studio }) => {
    const s = await openPreview(studio);
    expectPureBlack(await readOut(s, 'preview'), 'önizleme boş');
    expectPureBlack(await readOut(s, 'projector'), 'projektör boş');
    const id = await shape(s, ET.shapeA.x, ET.shapeA.y);
    await s.api.frames(3);
    const p0 = await toPage(s, ET.shapeA.x, ET.shapeA.y);
    await dragBy(s, p0, ET.drag.dxPx, ET.drag.dyPx, ET.drag.moves);
    await s.api.frames(3);
    expect(await selectionId(s)).toBe(id);
    const proj = await readOut(s, 'projector');
    expect(whole(proj).max, 'pozitif kontrol: şekil yanıyor').toBeGreaterThan(0);
    for (const c of cornerPatches()) expect(stats(proj, c).max, `projektör ${c.name} köşe`).toBe(0);
    const prev = await readOut(s, 'preview');
    for (const c of cornerPatches()) expect(stats(prev, c).max, `önizleme ${c.name} köşe (çerçeve/ızgara canvas'a girmez)`).toBe(0);
    // seçimi kaldır, düğümü sil → yine saf siyah
    await s.api.removeNode(id);
    await s.api.frames(3);
    expectPureBlack(await readOut(s, 'preview'), 'silindikten sonra önizleme');
    expectPureBlack(await readOut(s, 'projector'), 'silindikten sonra projektör');
    expect(s.errors, 'konsol hatası/pageerror').toEqual([]);
    expect(s.external, 'dış ağ isteği').toEqual([]);
  });
});
