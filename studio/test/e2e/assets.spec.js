// F6b varlıklı nesneler e2e'si (T15b): E72 Görsel, E73 Görsel Inspector + geri al, E74 Video, E75 Model, E76 kaydet → aç,
// E77 v1 → v2, E78 eksik varlık, E79 ret + bozuk içerik, E80 ağ isteği 0, E82 MP4, E83 yüz koruma + siyah zemin, E84 bırakma
// alanı. DOM üzerinden kullanıcı yolu (Kütüphane, Inspector `setInputFiles`, sentetik bırakma); okuma window.studio.test.
// Eşikler e2e.config.js `assets`; testte sabit sayı yok. Fikstürler scripts/make-asset-fixtures.mjs. chromium + electron.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test, expect } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { config } from '../../src/config.js';
import { cornerPatches, stats, worldEllipse } from './helpers/pixels.js';
import { ADD_CLICK_SRC, centroidShiftPx, faceBodyRatio, framesUntilLit, litCentroid } from './helpers/ui.js';
import { litMeanLinear, openUi, readStable, uiOf } from './helpers/ui-flows.js';
import { round } from './helpers/scene.js';
import { recordMetric } from './helpers/metrics.js';
import { queueOpen, queueSave } from './helpers/electron.js';
import {
  analyzeVideoSeries, assetStats, assetStatus, depotFiles, dropFiles, dropZone, finishProbe, fixtureBytes, fixturePath, glbExtensions, importViaApi,
  importViaInspector, litBounds, maxDiffIn, meanAbsDiff, pickDropInput, pixelAtN, placeholderMetrics, readFixture, sampleVideo, startProbe, videoInfo,
  waitAssetState, watchCsp, watchVideos, worldBox,
} from './helpers/assets.js';

const A = e2e.assets;
const T = A.thresholds;
const U = A.ui;
const V = T.video;
const PH = config.assets.placeholder;
const DQ = A.fixtures.dortRenk;
const proj = (studio) => (studio.isElectron ? 'electron' : 'chromium');
const FULL = { x0: 0, y0: 0, x1: 1, y1: 1 };

/** Nesne dışındaki 4 köşe yamasının maks. kanalı (0 olmalı). */
const cornerMax = (img) => Math.max(...cornerPatches().map((c) => stats(img, c).max));

/** Kütüphane'den ekler, Inspector'ın o düğümü göstermesi için seçili olduğunu doğrular. */
async function addNode(ui, name) {
  const id = await ui.addFromLibrary(name);
  expect(await ui.selectedId(), `${name} eklenince seçili`).toBe(id);
  return id;
}
const sleep = (page, ms) => page.waitForTimeout(ms);
/** `{limit}`/`{name}`/`{kind}` yer tutucularını config iletisinden doldurur (beklenen ileti, testte metin kopyası yok). */
const msg = (key, v = {}) => config.assets.messages[key].replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
const warnings = (page) => {
  const list = [];
  page.on('console', (m) => m.type() === 'warning' && list.push(m.text()));
  return list;
};

// =====================================================================================================================
test.describe('E72 Görsel ekle → yer tutucu → dosya seç → görünür (K21)', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E72 yer tutucu ≤ 2 kare, çerçeve kenarları lit, iç 0; dort-renk.png → çeyrek renkleri ± 8, ≤ 3 kare; köşeler 0', async ({ studio }, testInfo) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    const result = {};
    expect((await s.api.state()).nodes).toEqual({});

    // --- ekle → yer tutucu ≤ 2 kare -------------------------------------------------------------------------------
    await ui.pickLibraryItem(U.names.image);
    const phW = PH.aspect; // height 1 → genişlik = yükseklik × config.placeholder.aspect
    const probeImg = { w: 1920, h: 1080 };
    const r = await framesUntilLit(s, ADD_CLICK_SRC, worldBox(probeImg, 0, 0, phW, 1), { minPixels: 20 });
    result.placeholderFrames = r.frames;
    expect(r.ok, `Görsel ekle → yer tutucu görünmedi (okuma ${r.reads}, kare ${r.frames})`).toBe(true);
    expect(r.frames, `yer tutucu ≤ ${T.placeholderFrames} kare`).toBeLessThanOrEqual(T.placeholderFrames);
    const id = (await s.api.state()).order.at(-1);
    expect((await s.api.state()).nodes[id].type).toBe(U.operators.image);
    expect(await assetStatus(s, id), "src '' → durum null").toBeNull();
    await expect(ui.param('src'), 'Inspector satırı boş').toHaveAttribute(U.stateAttr, 'empty');

    // --- yer tutucu geometrisi ----------------------------------------------------------------------------------------
    const img0 = await readStable(s, 'projector');
    const pm = placeholderMetrics(img0, { w: phW, h: 1, lineWidth: PH.lineWidth });
    result.placeholder = pm;
    for (const side of ['left', 'right', 'top', 'bottom']) expect(pm.edge[side], `yer tutucu ${side} kenarı lit piksel (luma > ${e2e.ui.lit.luma})`).toBeGreaterThanOrEqual(1);
    expect(pm.innerN, 'iç ölçüm bölgesi boş olmamalı').toBeGreaterThan(1000);
    expect(pm.innerMax, `yer tutucu içi (çerçeveden ${T.placeholderInset} px içeri, çapraz hariç) 0`).toBe(0);
    expect(cornerMax(img0), 'yer tutucu: 4 köşe 0').toBe(0);
    await s.shot('e72-yer-tutucu', 'projector');

    // --- dosya seç → görünür ----------------------------------------------------------------------------------------------
    const img = { w: img0.w, h: img0.h };
    const wImg = DQ.width / DQ.height; // en-boy (height 1 → genişlik)
    const quad = worldBox(img, 0, 0, wImg, 1);
    const points = DQ.quadrants.map((q) => ({ xn: quad.x0 + q.at[0] * (quad.x1 - quad.x0), yn: quad.y0 + q.at[1] * (quad.y1 - quad.y0), rgb: q.rgb }));
    await startProbe(s.page, id, { kind: 'colors', points, tol: T.colorTol });
    await importViaInspector(s, 'Dosya', 'dort-renk.png');
    const st = await waitAssetState(s, id, 'ok');
    expect(st.id, 'durum kimliği sha256').toMatch(new RegExp(config.assets.idPattern));
    const pr = await finishProbe(s.page);
    result.import = pr;
    expect(pr.ok, `çeyrek renkleri ± ${T.colorTol} (kare ${JSON.stringify(pr)})`).toBe(true);
    expect(pr.frames, `içe aktarma çözüldükten sonra ≤ ${T.framesAfterImport} kare`).toBeLessThanOrEqual(T.framesAfterImport);
    const done = await readStable(s, 'projector');
    for (const [i, q] of DQ.quadrants.entries()) {
      const px = pixelAtN(done, points[i].xn, points[i].yn);
      for (let c = 0; c < 3; c++) expect(Math.abs(px[c] - q.rgb[c]), `${q.name} çeyrek ${JSON.stringify(px)} ≈ ${JSON.stringify(q.rgb)}`).toBeLessThanOrEqual(T.colorTol);
    }
    expect(cornerMax(done), 'görsel dışında 4 köşe yaması 0').toBe(0);
    const row = ui.param('src');
    await expect(row, 'Inspector satırı ok').toHaveAttribute(U.stateAttr, 'ok');
    expect((await s.api.state()).assets[st.id], 'künye tabloda').toMatchObject({ kind: 'image', name: 'dort-renk.png', mime: 'image/png', bytes: fixtureBytes('dort-renk.png') });
    console.log(`[e2e] E72 ${proj(studio)}: yer tutucu ${r.frames} kare; görsel ok→görünür ${pr.frames} kare, ok ${round(pr.msOk, 0)} ms`);
    recordMetric(`${proj(studio)}.e72`, { placeholderFrames: r.frames, importFrames: pr.frames, okMs: round(pr.msOk, 0), edges: pm.edge });
    await s.shot('e72-dort-renk', 'projector');
    await s.shot('e72-tam-arayuz', 'control');
  });
});

// =====================================================================================================================
/** K24: "Konum X" ArrowRight × N → lit ağırlık merkezi kayması (sanal 1920 px) + tek geçmiş adımı. */
async function positionShift(s, ui, { before, label = 'Konum X' } = {}) {
  const h0 = await ui.history();
  const base = before ?? (await readStable(s, 'projector'));
  await ui.slider(label).press(T.positionKey, T.positionPresses);
  const h1 = await ui.history();
  expect(h1.undo - h0.undo, `${label}: ${T.positionPresses} ok basışı tek geçmiş adımı`).toBe(1);
  const after = await readStable(s, 'projector');
  const shift = centroidShiftPx(base, after);
  expect(Math.abs(shift.dx - T.positionExpectPx), `${label}: merkez kayması ${shift.dx.toFixed(2)} px, beklenen ${T.positionExpectPx} ± ${T.positionTolPx}`).toBeLessThanOrEqual(T.positionTolPx);
  expect(Math.abs(shift.dy), `${label}: dikey kayma yok`).toBeLessThanOrEqual(1);
  return { before: base, after, dx: shift.dx };
}

test.describe('E73 Görsel Inspector + geri al/yinele (K24, K25)', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E73 Konum X +270 ± 3 px, Yükseklik 1 → 0,5 → lit yükseklik × 0,5 ± %3; içe aktarma tek geri al adımı; kare farkı ≤ 2/255', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    const id = await addNode(ui, U.names.image);
    await importViaInspector(s, 'Dosya', 'beyaz.png');
    const ok = await waitAssetState(s, id, 'ok');
    const imported = await readStable(s, 'projector', 3);
    const hAfterImport = await ui.history();
    expect((await s.api.state()).assets[ok.id], 'künye tabloda').toBeTruthy();
    const b0 = litBounds(imported);
    expect(b0.n, 'beyaz görsel görünür (pozitif kontrol)').toBeGreaterThan(1000);

    // --- Yükseklik 1 → 0,5 -----------------------------------------------------------------------------------------------
    await ui.slider('Yükseklik').type(T.heightTo);
    expect((await s.api.state()).nodes[id].params.height).toBeCloseTo(T.heightTo, 6);
    const small = await readStable(s, 'projector', 3);
    const b1 = litBounds(small);
    const expectH = b0.height * (T.heightTo / T.heightFrom);
    expect(Math.abs(b1.height - expectH), `lit yükseklik ${b0.height} → ${b1.height}, beklenen ${expectH.toFixed(1)} ± %${T.heightTolRatio * 100}`).toBeLessThanOrEqual(expectH * T.heightTolRatio);

    // --- Konum X ArrowRight × 50 -------------------------------------------------------------------------------------------
    const pos = await positionShift(s, ui, { before: small });
    await s.shot('e73-konum-yukseklik', 'projector');

    // --- Inspector değişiklikleri geri al/yinele: kare farkı ≤ 2/255 ----------------------------------------------------------
    await ui.undo();
    const u1 = await readStable(s, 'projector', 3);
    expect(maxDiffIn(u1, small), 'Konum X geri al → önceki kare').toBeLessThanOrEqual(T.undoPixelMax);
    await ui.undo();
    const u2 = await readStable(s, 'projector', 3);
    expect(maxDiffIn(u2, imported), 'Yükseklik geri al → içe aktarma sonrası kare').toBeLessThanOrEqual(T.undoPixelMax);
    expect((await s.api.state()).nodes[id].params.height, 'Yükseklik geri alındı').toBeCloseTo(T.heightFrom, 6);
    await ui.redo();
    await ui.redo();
    const r2 = await readStable(s, 'projector', 3);
    expect(maxDiffIn(r2, pos.after), 'iki yinele → son kare').toBeLessThanOrEqual(T.undoPixelMax);

    // --- içe aktarma TEK geri al adımı (K25) -------------------------------------------------------------------------------
    await ui.undo();
    await ui.undo(); // Konum X, Yükseklik
    const hBefore = await ui.history();
    expect(hBefore.undo, 'içe aktarma geri alınmadan önce geçmiş').toBe(hAfterImport.undo);
    await ui.undo(); // içe aktarma (register + setParam)
    const hAfter = await ui.history();
    expect(hAfter.undo, 'içe aktarma TEK adım: history.undo 1 azalır').toBe(hBefore.undo - 1);
    const st = await s.api.state();
    expect(st.nodes[id].params.src, 'src geri alındı').toBe('');
    expect(Object.keys(st.assets), "state.assets'te girdi yok").toEqual([]);
    const ph = await readStable(s, 'projector', 3);
    const pm = placeholderMetrics(ph, { w: PH.aspect, h: 1, lineWidth: PH.lineWidth });
    expect(Object.values(pm.edge).every((n) => n >= 1), `yer tutucu geri geldi ${JSON.stringify(pm.edge)}`).toBe(true);
    await expect(ui.param('src')).toHaveAttribute(U.stateAttr, 'empty');
    await ui.redo();
    await waitAssetState(s, id, 'ok');
    const rd = await readStable(s, 'projector', 3);
    expect(maxDiffIn(rd, imported), 'yinele → görsel geri, önceki kareyle fark').toBeLessThanOrEqual(T.undoPixelMax);
    expect(Object.keys((await s.api.state()).assets), 'yinele → künye geri').toEqual([ok.id]);

    // --- Kütüphane'den eklemenin geri alınması nesneyi çıktıdan kaldırır ------------------------------------------------------
    await ui.undo();
    await ui.undo();
    expect(Object.keys((await s.api.state()).nodes), 'ekleme geri alındı').toHaveLength(0);
    const gone = await readStable(s, 'projector', 3);
    expect(litBounds(gone).n, 'nesne çıktıdan kalktı').toBe(0);
    console.log(`[e2e] E73 ${proj(studio)}: yükseklik ${b0.height} → ${b1.height} px; konum kayması ${pos.dx.toFixed(2)} px; geçmiş ${hAfterImport.undo} → ${hAfter.undo}`);
    recordMetric(`${proj(studio)}.e73`, { heightPx: [b0.height, b1.height], shiftPx: round(pos.dx, 2) });
  });
});

// =====================================================================================================================
test.describe('E74 Video (K22, K24, K25)', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E74 hareket.webm: görünür ≤ 1500 ms, kareler farklı, döngü, Hız 2 → 2,0 ± 0,2, Hız 0 → donar; Konum X; geri al', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    const id = await addNode(ui, U.names.video);
    const first = await readStable(s, 'projector');
    const aspect = A.fixtures.hareket.width / A.fixtures.hareket.height;
    const box = worldBox(first, 0, 0, aspect, 1);
    await expect(ui.param('speed'), 'Video Hız satırı var').toBeVisible();

    // --- görünür ≤ visibleMs ----------------------------------------------------------------------------------------------
    await startProbe(s.page, id, { kind: 'lit', region: box, level: e2e.ui.lit.luma, ratioMin: V.litRatioMin });
    await importViaInspector(s, 'Dosya', 'hareket.webm');
    await waitAssetState(s, id, 'ok');
    const vis = await finishProbe(s.page);
    expect(vis.ok, `video kutuda lit ≥ %${V.litRatioMin * 100} (${JSON.stringify(vis)})`).toBe(true);
    expect(vis.msPass, `görünür ${round(vis.msPass, 0)} ms ≤ ${V.visibleMs}`).toBeLessThanOrEqual(V.visibleMs);

    // --- hareket: 200 ms arayla iki kare ----------------------------------------------------------------------------------------
    const f1 = await readStable(s, 'projector', 1);
    await sleep(s.page, V.frameGapMs);
    const f2 = await readStable(s, 'projector', 1);
    const motion = meanAbsDiff(f1, f2, box);
    expect(motion, `iki kare ortalama mutlak fark ${round(motion, 2)}/255 ≥ ${V.frameDiffMin}`).toBeGreaterThanOrEqual(V.frameDiffMin);
    expect(cornerMax(f2), 'video dışında 4 köşe 0').toBe(0);
    await s.shot('e74-video', 'projector');

    // --- döngü + kare sayacı --------------------------------------------------------------------------------------------------
    const loopS = await sampleVideo(s.page, id, V.loopWindowMs);
    const loop = analyzeVideoSeries(loopS);
    expect(loop.loops, `${V.loopWindowMs} ms'de currentTime en az bir kez azalır (döngü)`).toBeGreaterThanOrEqual(1);
    expect(loop.frames, 'video kare sayacı artar').toBeGreaterThan(0);
    const info = await videoInfo(s, id);
    expect(info, 'videoInfo').toMatchObject({ loop: true, muted: true, videoWidth: A.fixtures.hareket.width, videoHeight: A.fixtures.hareket.height });
    expect((await assetStats(s)).videos, 'bir video öğesi').toBe(1);

    // --- içe aktarma geri al / yinele ---------------------------------------------------------------------------------------------
    const h0 = await ui.history();
    await ui.undo();
    expect((await ui.history()).undo, 'içe aktarma tek adım').toBe(h0.undo - 1);
    expect(Object.keys((await s.api.state()).assets), 'künye yok').toEqual([]);
    await expect.poll(async () => (await assetStats(s)).videos, { message: 'src boşalınca video öğesi bırakılır' }).toBe(0);
    const phImg = await readStable(s, 'projector', 3);
    const pm = placeholderMetrics(phImg, { w: PH.aspect, h: 1, lineWidth: PH.lineWidth });
    expect(Object.values(pm.edge).every((n) => n >= 1), `yer tutucu geri geldi ${JSON.stringify(pm.edge)}`).toBe(true);
    await ui.redo();
    await waitAssetState(s, id, 'ok');
    await expect.poll(async () => (await assetStats(s)).videos, { message: 'yinele → video geri' }).toBe(1);
    const back = await readStable(s, 'projector', 3);
    expect(litBounds(back, box).ratio, 'yinele → video görünür').toBeGreaterThanOrEqual(V.litRatioMin);

    // --- Hız 2 ------------------------------------------------------------------------------------------------------------------
    await ui.slider('Hız').type(V.speedFast);
    expect((await s.api.state()).nodes[id].params.speed).toBe(V.speedFast);
    await sleep(s.page, 200);
    const fast = analyzeVideoSeries(await sampleVideo(s.page, id, V.speedWindowMs));
    expect(Math.abs(fast.rate - V.speedFast), `Hız 2: ilerleme hızı ${round(fast.rate, 3)} (medya ${round(fast.media, 2)} s / duvar ${round(fast.wall, 2)} s) = ${V.speedFast} ± ${V.speedTol}`).toBeLessThanOrEqual(V.speedTol);
    expect((await videoInfo(s, id)).playbackRate, 'playbackRate 2').toBe(V.speedFast);

    // --- Hız 0 → donar ---------------------------------------------------------------------------------------------------------------
    await ui.slider('Hız').type(0);
    await sleep(s.page, 300);
    const p1 = await readStable(s, 'projector', 2);
    await sleep(s.page, V.pausedWindowMs);
    const p2 = await readStable(s, 'projector', 2);
    expect((await videoInfo(s, id)).paused, 'Hız 0 → paused').toBe(true);
    expect(meanAbsDiff(p1, p2, box), `Hız 0: ${V.pausedWindowMs} ms'de iki kare farkı ≤ ${V.pausedDiffMax}/255`).toBeLessThanOrEqual(V.pausedDiffMax);

    // --- Konum X (donmuş kare üzerinde) + geri al: kare farkı ≤ 2/255 ---------------------------------------------------------------------------
    const pos = await positionShift(s, ui, { before: p2 });
    await ui.undo();
    const u = await readStable(s, 'projector', 3);
    expect(maxDiffIn(u, p2), 'Konum X geri al → donmuş kare ile fark').toBeLessThanOrEqual(V.pausedDiffMax + T.undoPixelMax);
    // Hız 0'dan çıkınca oynatma sürer (geri al)
    await ui.undo();
    await expect.poll(async () => (await videoInfo(s, id)).paused, { message: 'Hız geri alınınca oynatma sürer' }).toBe(false);
    console.log(`[e2e] E74 ${proj(studio)}: görünür ${round(vis.msPass, 0)} ms; hareket ${round(motion, 2)}/255; döngü ${loop.loops}; hız2 ${round(fast.rate, 3)}; konum kayması ${pos.dx.toFixed(2)} px`);
    recordMetric(`${proj(studio)}.e74`, { visibleMs: round(vis.msPass, 0), motion: round(motion, 2), loops: loop.loops, speed2Rate: round(fast.rate, 3), shiftPx: round(pos.dx, 2) });
  });
});

// =====================================================================================================================
const MODEL_FIXTURES = [
  ['kutu.glb', null],
  ['kutu-draco.glb', 'KHR_draco_mesh_compression'],
  ['kutu-meshopt.glb', 'EXT_meshopt_compression'],
];

test.describe('E75 3D model (K23, K24, K25)', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E75 kutu.glb / Draco / Meshopt: ok ≤ 3 s, kutuda lit ≥ %30, luma ≥ 0,05; sıkıştırma gerçek', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    const K = A.fixtures.kutu;
    const out = {};
    for (const [name, ext] of MODEL_FIXTURES) {
      const exts = glbExtensions(name);
      if (ext) expect(exts, `${name} gerçekten sıkıştırılmış (extensionsUsed)`).toContain(ext);
      else expect(exts.some((e) => /draco|meshopt/i.test(e)), `${name} düz GLB`).toBe(false);
      const id = await addNode(ui, U.names.model);
      const t0 = Date.now();
      await importViaInspector(s, 'Dosya', name);
      await waitAssetState(s, id, 'ok', { timeout: T.model.okMs });
      const okMs = Date.now() - t0;
      const img = await readStable(s, 'projector', 3);
      const box = worldBox(img, 0, 0, K.size[0] / K.size[1], 1); // size 1 → sınırlayıcı kutu yüksekliği 1 dünya birimi
      const m = litBounds(img, box);
      out[name] = { okMs, ratio: round(m.ratio, 3), meanLuma: round(m.meanLuma, 3) };
      expect(okMs, `${name}: ok ${okMs} ms ≤ ${T.model.okMs}`).toBeLessThanOrEqual(T.model.okMs);
      expect(m.ratio, `${name}: kutuda lit oranı`).toBeGreaterThanOrEqual(T.model.litRatioMin);
      expect(m.meanLuma, `${name}: ortalama luma (0..1)`).toBeGreaterThanOrEqual(T.model.meanLumaMin);
      expect(cornerMax(img), `${name}: köşeler 0`).toBe(0);
      await s.shot(`e75-${name.replace(/\.glb$/, '')}`, 'projector');
      await s.api.removeNode(id);
    }
    console.log(`[e2e] E75 ${proj(studio)}: ${JSON.stringify(out)}`);
    recordMetric(`${proj(studio)}.e75`, out);
  });

  test('E75 Konum X +270 ± 3 px, Dönüş Y +90° → kutu içi fark ≥ 4/255; içe aktarma tek adım; geri al ≤ 2/255', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    const K = A.fixtures.kutu;
    const id = await addNode(ui, U.names.model);
    await importViaInspector(s, 'Dosya', 'kutu.glb');
    await waitAssetState(s, id, 'ok', { timeout: T.model.okMs });
    const base = await readStable(s, 'projector', 3);
    const box = worldBox(base, 0, 0, K.size[0] / K.size[1], 1);
    const hImp = await ui.history();

    // --- Dönüş Y +90° ---------------------------------------------------------------------------------------------------------
    await ui.slider('Dönüş Y').type(T.modelRotateYDeg);
    expect((await s.api.state()).nodes[id].params.rotY).toBe(T.modelRotateYDeg);
    const rot = await readStable(s, 'projector', 3);
    const diff = meanAbsDiff(base, rot, box);
    expect(diff, `Dönüş Y ${T.modelRotateYDeg}°: kutu içi ortalama fark ${round(diff, 2)}/255 ≥ ${T.modelRotateDiffMin}`).toBeGreaterThanOrEqual(T.modelRotateDiffMin);
    await s.shot('e75-donus-y', 'projector');
    await ui.undo();
    const unrot = await readStable(s, 'projector', 3);
    expect(maxDiffIn(unrot, base), 'Dönüş Y geri al → önceki kare').toBeLessThanOrEqual(T.undoPixelMax);

    // --- Konum X ---------------------------------------------------------------------------------------------------------------
    const pos = await positionShift(s, ui, { before: unrot });
    await ui.undo();
    expect(maxDiffIn(await readStable(s, 'projector', 3), base), 'Konum X geri al → önceki kare').toBeLessThanOrEqual(T.undoPixelMax);

    // --- içe aktarma tek geri al adımı + yinele ----------------------------------------------------------------------------------------
    await ui.undo();
    expect((await ui.history()).undo, 'içe aktarma TEK adım').toBe(hImp.undo - 1);
    expect(Object.keys((await s.api.state()).assets), 'künye yok').toEqual([]);
    await expect.poll(async () => (await assetStats(s)).gltf, { message: 'src boşalınca gltf bırakılır' }).toBe(0);
    const phImg = await readStable(s, 'projector', 3);
    const pm = placeholderMetrics(phImg, { w: 1, h: 1, lineWidth: PH.lineWidth });
    expect(Object.values(pm.edge).every((n) => n >= 1), `yer tutucu geri geldi ${JSON.stringify(pm.edge)}`).toBe(true);
    await ui.redo();
    await waitAssetState(s, id, 'ok', { timeout: T.model.okMs });
    expect(maxDiffIn(await readStable(s, 'projector', 3), base), 'yinele → model geri').toBeLessThanOrEqual(T.undoPixelMax);
    console.log(`[e2e] E75 ${proj(studio)}: dönüş farkı ${round(diff, 2)}/255; konum kayması ${pos.dx.toFixed(2)} px`);
    recordMetric(`${proj(studio)}.e75b`, { rotDiff: round(diff, 2), shiftPx: round(pos.dx, 2) });
  });
});

// =====================================================================================================================
// Dosya yardımcıları (E76-E78): Chromium'da indirme + dosya seçici, Electron'da taklit diyalog kuyruğu.
async function saveTo(studio, s, path) {
  if (studio.isElectron) {
    await queueSave(s.electron.app, path);
    expect((await s.api.saveProjectAs()).ok, 'Kaydet').toBe(true);
  } else {
    const [dl] = await Promise.all([s.page.waitForEvent('download'), s.api.saveProjectAs()]);
    await dl.saveAs(path);
  }
  return readFileSync(path, 'utf8');
}
async function openFrom(studio, s, path) {
  if (studio.isElectron) {
    await queueOpen(s.electron.app, path);
    return s.api.openProject();
  }
  const fc = s.page.waitForEvent('filechooser');
  const open = s.api.openProject();
  await (await fc).setFiles(path);
  return open;
}
const tmpDir = (tag) => mkdtempSync(join(tmpdir(), `studio-e2e-${tag}-`));
const rmTmp = (dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
const zeroStats = { textures: 0, videos: 0, gltf: 0, refs: 0 };
const countStats = (s) => assetStats(s).then(({ textures, videos, gltf, refs }) => ({ textures, videos, gltf, refs }));

test.describe('E76 kaydet → aç başvuru eşitliği + kaynak sayaçları (K26, K39)', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E76 Görsel + Video + Model + Şekil kaydet → Yeni → Aç: kanonik bayt eşit, üç künye eşit, yeniden içe aktarmadan ok, görsel ≤ 2/255', async ({ studio }) => {
    const dir = tmpDir('assets');
    try {
      const s = await openUi(studio, { prepare: watchVideos });
      const ui = uiOf(s);
      const L = { image: { cx: -1.0, cy: 0, w: 1.2, h: 0.6 }, video: { cx: 0.25, cy: 0, w: (16 / 9) * 0.5, h: 0.5 }, model: { cx: 1.2, cy: 0, w: (A.fixtures.kutu.size[0] / A.fixtures.kutu.size[1]) * 0.6, h: 0.6 } };
      const ids = {};
      ids.image = await addNode(ui, U.names.image);
      await importViaInspector(s, 'Dosya', 'dort-renk.png');
      await waitAssetState(s, ids.image, 'ok');
      await s.api.setParam(ids.image, 'x', L.image.cx);
      await s.api.setParam(ids.image, 'height', L.image.h);
      ids.video = await addNode(ui, U.names.video);
      await importViaInspector(s, 'Dosya', 'hareket.webm');
      await waitAssetState(s, ids.video, 'ok');
      await s.api.setParam(ids.video, 'x', L.video.cx);
      await s.api.setParam(ids.video, 'height', L.video.h);
      ids.model = await addNode(ui, U.names.model);
      await importViaInspector(s, 'Dosya', 'kutu-draco.glb');
      await waitAssetState(s, ids.model, 'ok', { timeout: T.model.okMs });
      await s.api.setParam(ids.model, 'x', L.model.cx);
      await s.api.setParam(ids.model, 'size', L.model.h);
      ids.shape = await s.api.addNode('shape', { x: 0, y: 0.75, width: 0.2, height: 0.2 });
      const before = await s.api.state();
      expect(Object.keys(before.assets), 'üç künye').toHaveLength(3);
      const imgBefore = await readStable(s, 'projector', 3);
      const imgRegion = worldBox(imgBefore, L.image.cx, L.image.cy, L.image.w, L.image.h, 0.9);
      expect(litBounds(imgBefore, imgRegion).ratio, 'görsel görünür (pozitif kontrol)').toBeGreaterThan(0.5);
      const statsBefore = await countStats(s);
      expect(statsBefore, 'kaynak sayaçları: 1 doku, 1 video, 1 gltf, 3 başvuru').toEqual({ textures: 1, videos: 1, gltf: 1, refs: 3 });
      await s.shot('e76-once', 'projector');

      // --- kaydet ---------------------------------------------------------------------------------------------------------------
      const file1 = join(dir, 'varlikli.studyo');
      const file2 = join(dir, 'varlikli-2.studyo');
      const text1 = await saveTo(studio, s, file1);
      const doc = JSON.parse(text1);
      expect(doc.version, 'v2 dosya').toBe(config.project.version);
      expect(doc.assets.map((a) => a.id), 'assets kimliğe göre sıralı').toEqual(doc.assets.map((a) => a.id).sort());
      expect(doc.assets.map((a) => Object.keys(a)), 'alan sırası id, kind, name, mime, bytes').toEqual(doc.assets.map(() => ['id', 'kind', 'name', 'mime', 'bytes']));
      expect(doc.assets.map((a) => a.name).sort(), 'künye adları').toEqual(['dort-renk.png', 'hareket.webm', 'kutu-draco.glb']);

      // --- Yeni → sayaçlar 0 ----------------------------------------------------------------------------------------------------------
      expect((await s.api.newProject()).ok, 'Yeni (kaydedilmiş proje: onay sorulmaz)').toBe(true);
      expect(Object.keys((await s.api.state()).nodes)).toHaveLength(0);
      await expect.poll(() => countStats(s), { message: 'Yeni sonrası textures/videos/gltf/refs 0' }).toEqual(zeroStats);
      const stopped = await s.page.evaluate(() => (window.__videos ?? []).every((v) => v.paused || !v.isConnected || v.readyState === 0 || !v.src));
      expect(stopped, 'Yeni sonrası video öğeleri durdu / bırakıldı').toBe(true);

      // --- Aç -------------------------------------------------------------------------------------------------------------------------
      const opened = await openFrom(studio, s, file1);
      expect(opened, 'Aç').toMatchObject({ ok: true, warnings: 0, missingAssets: 0 });
      const after = await s.api.state();
      expect(after.nodes, 'düğümler derin eşit').toEqual(before.nodes);
      expect(after.assets, 'künyeler derin eşit').toEqual(before.assets);
      expect(Object.keys(after.assets), 'künye anahtar sırası kimliğe göre').toEqual(Object.keys(after.assets).sort());
      for (const k of ['image', 'video', 'model']) await waitAssetState(s, ids[k], 'ok', { timeout: T.model.okMs });
      const imgAfter = await readStable(s, 'projector', 3);
      expect(maxDiffIn(imgAfter, imgBefore, imgRegion), 'görsel pikselleri kayıt öncesiyle ≤ 2/255').toBeLessThanOrEqual(T.undoPixelMax);
      await expect.poll(() => countStats(s), { message: 'Aç sonrası sayaçlar' }).toEqual(statsBefore);
      expect(await saveTo(studio, s, file2), 'kaydet → yeni → aç → kaydet: kanonik bayt aynı').toBe(text1);
      await s.shot('e76-sonra', 'projector');
      recordMetric(`${proj(studio)}.e76`, { stats: statsBefore, bytes: text1.length });
    } finally {
      rmTmp(dir);
    }
  });

  test('E76 kaynak sayaçları: aynı görsel iki düğümde tek doku (refs 2); silinince / src boşalınca 0; hızlı src A → B', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    const a = await importViaApi(s, 'dort-renk.png', 'image');
    const b = await importViaApi(s, 'beyaz.png', 'image');
    expect(a.ok && b.ok, `API içe aktarma: ${JSON.stringify([a.error, b.error])}`).toBe(true);
    for (const m of [a.asset, b.asset]) await s.api.dispatchOk({ type: 'asset.register', id: m.id, kind: m.kind, name: m.name, mime: m.mime, bytes: m.bytes });
    expect(a.asset.id, 'farklı içerik, farklı kimlik').not.toBe(b.asset.id);
    const n1 = await s.api.addNode('image', { src: a.asset.id });
    const n2 = await s.api.addNode('image', { src: a.asset.id, x: 0.5 });
    await waitAssetState(s, n1, 'ok');
    await waitAssetState(s, n2, 'ok');
    expect(await countStats(s), 'aynı görsel iki düğümde: tek doku, iki başvuru').toMatchObject({ textures: 1, refs: 2 });

    await s.api.setParam(n2, 'src', '');
    await expect.poll(() => countStats(s), { message: "src '' → başvuru bırakılır" }).toMatchObject({ textures: 1, refs: 1 });
    await s.api.removeNode(n1);
    await expect.poll(() => countStats(s), { message: 'düğüm silinince doku bırakılır' }).toEqual(zeroStats);

    // hızlı src A → B: geç çözülen A uygulanmaz ve bırakılır
    await s.page.evaluate(([id, A_, B_]) => {
      const st = window.studio.store;
      st.dispatch({ type: 'node.setParam', id, key: 'src', value: A_ });
      st.dispatch({ type: 'node.setParam', id, key: 'src', value: B_ });
    }, [n2, a.asset.id, b.asset.id]);
    const stt = await waitAssetState(s, n2, 'ok');
    expect(stt.id, 'son istek (B) uygulandı').toBe(b.asset.id);
    await expect.poll(() => countStats(s), { message: 'A bırakıldı, yalnız B tutulur' }).toEqual({ textures: 1, videos: 0, gltf: 0, refs: 1 });
    await sleep(s.page, 300);
    expect(await countStats(s), 'geç gelen A sızmadı').toMatchObject({ textures: 1, refs: 1 });
    const img = await readStable(s, 'projector', 3);
    const px = pixelAtN(img, 0.5 + 0.5 / (img.w / img.h), 0.5);
    expect(litBounds(img).n, 'B (beyaz) görünür').toBeGreaterThan(1000);
    void px;
    await s.api.removeNode(n2);
    await expect.poll(() => countStats(s)).toEqual(zeroStats);
    void ui;
  });
});

// =====================================================================================================================
test.describe('E84b yarış: yükleme sürerken geri al/yinele (K39, konsol hatası 0)', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E84b yarış: bırak → geri al → yinele → hemen geri al: konsolda error yok, kaynak sayaçları 0', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    await ui.openLibrary();
    await dropFiles(s, ['dort-renk.png', 'hareket.webm', 'kutu-draco.glb']);
    await expect.poll(async () => Object.keys((await s.api.state()).nodes).length).toBe(3);
    await ui.undo();
    await ui.redo(); // yükleme başlar (URL çözülüyor / yükleniyor) ...
    await ui.undo(); // ... hemen bırakılır: URL, yükleme bitmeden bırakılmamalı / bırakılmış URL ile yükleme başlamamalı
    await s.page.waitForTimeout(1500);
    expect(Object.keys((await s.api.state()).nodes), 'üç düğüm de gitti').toHaveLength(0);
    await expect.poll(() => countStats(s), { message: 'sayaçlar 0' }).toEqual(zeroStats);
    expect(s.errors, 'konsolda error yok (ERR_FILE_NOT_FOUND: bırakılmış blob URL ile yükleme)').toEqual([]);
  });
});

// =====================================================================================================================
test.describe('E77 v1 → v2 (K27)', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E77 eski-v1.studyo açılır: uyarı 0, düğümler ve bağlantı aynı, kayıt "version": 2 + "assets": []; sürüm 3 reddedilir', async ({ studio }) => {
    const dir = tmpDir('v1');
    try {
      const s = await openUi(studio);
      const warns = warnings(s.page);
      const fixture = JSON.parse(readFileSync(fixturePath('eski-v1.studyo'), 'utf8'));
      expect(fixture.version, 'fikstür F6a biçimi (v1)').toBe(1);
      const r = await openFrom(studio, s, fixturePath('eski-v1.studyo'));
      expect(r, 'Aç').toMatchObject({ ok: true, warnings: 0 });
      expect(warns.filter((w) => w.includes('[studio]')), 'uyarı 0').toEqual([]);
      const st = await s.api.state();
      expect(Object.keys(st.nodes).sort(), 'düğüm kimlikleri').toEqual(fixture.nodes.map((n) => n.id).sort());
      for (const n of fixture.nodes) expect(st.nodes[n.id], `düğüm ${n.id}`).toMatchObject({ type: n.type, name: n.name, enabled: n.enabled, params: n.params });
      expect(Object.values(st.connections).map((c) => ({ from: c.from, to: c.to })), 'bağlantı aynı').toEqual(fixture.connections.map((c) => ({ from: c.from, to: c.to })));
      expect(st.assets, 'assets boş').toEqual({});
      expect((await s.api.state()).nodes[fixture.nodes[0].id].type).toBeTruthy();
      expect(litCentroid(await readStable(s, 'projector')).n, 'eski proje çiziliyor (pozitif kontrol)').toBeGreaterThan(0);
      const text = await saveTo(studio, s, join(dir, 'yeni.studyo'));
      expect(text, 'kaydedilen metinde "version": 2').toContain('"version": 2');
      expect(text, 'kaydedilen metinde "assets": []').toContain('"assets": []');

      // sürüm 3 ret: durum değişmez
      const v3 = join(dir, 'v3.studyo');
      writeFileSync(v3, JSON.stringify({ ...fixture, version: 3 }));
      const before = await s.api.state();
      const r3 = await openFrom(studio, s, v3);
      expect(r3.ok, 'sürüm 3 açılmaz').toBe(false);
      expect(r3.error?.message ?? '', 'Türkçe ileti').toMatch(/daha yeni bir sürümle kaydedilmiş/);
      expect(await s.api.state(), 'durum değişmedi').toEqual(before);
      // Beklenen hata bildirimi (E41 emsali): konsol error + ana süreç [studio:error]; doğrula, sonra temizle
      expect(s.errors.some((e) => e.includes('Proje açılamadı')), `konsolda hata iletisi: ${JSON.stringify(s.errors)}`).toBe(true);
      s.errors.splice(0);
      s.electron?.mainErrors.splice(0);
    } finally {
      rmTmp(dir);
    }
  });
});

// =====================================================================================================================
test.describe('E78 eksik varlık (K28)', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E78 eksik-varlik.studyo: tek uyarı, yer tutucu, Outliner + Inspector, aynı dosya içe aktarılınca çözülür, geçmiş değişmez, künye korunur', async ({ studio }, testInfo) => {
    const dir = tmpDir('eksik');
    try {
      const s = await openUi(studio);
      const warns = warnings(s.page);
      const fixture = JSON.parse(readFileSync(fixturePath('eksik-varlik.studyo'), 'utf8'));
      const node = fixture.nodes[0];
      const meta = fixture.assets[0];
      const r = await openFrom(studio, s, fixturePath('eksik-varlik.studyo'));
      expect(r, 'proje yüklendi').toMatchObject({ ok: true, missingAssets: 1 });
      const expected = U.notifyMissing(A.fixtures.eksikAd, '424 B');
      const got = warns.filter((w) => w.includes('Eksik varlık'));
      expect(got, "notify('warn') tam bir kez").toHaveLength(1);
      expect(got[0], 'uyarı metni').toContain(expected.replace('424 B', `${meta.bytes} B`));
      const id = node.id;

      // --- durum + yer tutucu ------------------------------------------------------------------------------------------------------------------
      const st = await waitAssetState(s, id, 'missing');
      expect(st.id).toBe(meta.id);
      const img0 = await readStable(s, 'projector', 3);
      const pm = placeholderMetrics(img0, { w: PH.aspect, h: 1, lineWidth: PH.lineWidth });
      for (const side of ['left', 'right', 'top', 'bottom']) expect(pm.edge[side], `yer tutucu ${side} kenarı`).toBeGreaterThanOrEqual(1);
      expect(pm.innerMax, 'yer tutucu içi 0').toBe(0);
      expect(cornerMax(img0), 'köşeler 0').toBe(0);

      // --- Outliner + Inspector ----------------------------------------------------------------------------------------------------------------------
      await ui_select(s, id);
      const row = uiOf(s).row(id);
      await expect(row, 'Outliner satırı missing').toHaveAttribute(U.stateAttr, 'missing');
      await expect(row.locator(U.outlinerWarn), 'Outliner uyarı ışığı').toHaveCount(1);
      const asset = uiOf(s).param('src');
      await expect(asset, 'Inspector satırı missing').toHaveAttribute(U.stateAttr, 'missing');
      await expect(asset.getByRole(U.statusRole), 'Inspector "Eksik: kumsal.png"').toHaveText(U.missingText(A.fixtures.eksikAd));
      await expect(asset.getByRole('button', { name: U.chooseLabel('Dosya') }), '"Dosya seç…" düğmesi').toBeVisible();
      await s.shot('e78-eksik', 'control');
      mkdirSync(join(e2e.appRoot, 'test-results', 'f6b'), { recursive: true });
      copyFileSync(testInfo.outputPath('e78-eksik.png'), join(e2e.appRoot, 'test-results', 'f6b', `${proj(studio)}-inspector-eksik-varlik-1440x900.png`));

      // --- aynı içerikli dosya içe aktarılınca çözülür ------------------------------------------------------------------------------------------------
      const h0 = await uiOf(s).history();
      const quad = worldBox(img0, 0, 0, DQ.width / DQ.height, 1);
      const points = DQ.quadrants.map((q) => ({ xn: quad.x0 + q.at[0] * (quad.x1 - quad.x0), yn: quad.y0 + q.at[1] * (quad.y1 - quad.y0), rgb: q.rgb }));
      await startProbe(s.page, id, { kind: 'colors', points, tol: T.colorTol });
      await importViaInspector(s, 'Dosya', 'dort-renk.png');
      const ok = await waitAssetState(s, id, 'ok');
      expect(ok.id, 'aynı içerik → aynı kimlik').toBe(meta.id);
      const pr = await finishProbe(s.page);
      expect(pr.ok, `çeyrek renkleri (${JSON.stringify(pr)})`).toBe(true);
      expect(pr.frames, `çözüldükten sonra ≤ ${T.framesAfterImport} kare`).toBeLessThanOrEqual(T.framesAfterImport);
      expect(await uiOf(s).history(), "history değişmez (register boş işlem, değer aynı)").toEqual(h0);
      await expect(asset).toHaveAttribute(U.stateAttr, 'ok');
      await expect(row, 'Outliner uyarısı kalktı').not.toHaveAttribute(U.stateAttr, 'missing');
      const saved = JSON.parse(await saveTo(studio, s, join(dir, 'eksik.studyo')));
      expect(saved.assets, 'kaydedilen dosyada künye korunur').toEqual(fixture.assets);
      console.log(`[e2e] E78 ${proj(studio)}: uyarı ${got.length}; çözüldükten sonra ${pr.frames} kare; uyarı metni "${got[0]}"`);
      recordMetric(`${proj(studio)}.e78`, { warn: got[0], resolveFrames: pr.frames });
    } finally {
      rmTmp(dir);
    }
  });
});
async function ui_select(s, id) {
  await uiOf(s).openScene();
  await uiOf(s).select(id);
}

// =====================================================================================================================
// E79 ret ve bozuk içerik (K29, K30)
/** Reddedilmesi beklenen girdiler: { file, accept, code, message } — ileti config'ten (testte metin kopyası yok). */
function rejectCases() {
  const lim = (kind) => config.assets.maxBytes[kind];
  const fmtLim = (kind) => msg('too-large', { kind: config.assets.kindLabels[kind], limit: `${lim(kind) / 1_000_000} MB` });
  return [
    { file: 'sahte-svg.png', accept: 'image', code: 'unsupported', message: msg('unsupported.image') },
    { file: 'sahte.gif', accept: 'image', code: 'unsupported', message: msg('unsupported.image') },
    { file: 'avif.mp4', accept: 'video', code: 'unsupported', message: msg('unsupported.video') },
    { file: 'kutu.gltf', accept: 'model', code: 'unsupported', message: msg('gltf-separate') },
    { file: 'v1.glb', accept: 'model', code: 'unsupported', message: msg('unsupported.model') },
    { file: 'genis.png', accept: 'image', code: 'dimension', message: msg('dimension', { limit: String(config.assets.image.maxDimension) }) },
    { file: { name: 'dev.png', mimeType: 'image/png', size: T.oversizeImageBytes, head: Buffer.from('89504e470d0a1a0a', 'hex') }, accept: 'image', code: 'too-large', message: fmtLim('image') },
    { file: 'kutu-draco.glb', accept: 'image', code: 'unsupported', message: msg('unsupported.image') }, // yanlış tür: Görsel satırına GLB
  ];
}

test.describe('E79 ret ve bozuk içerik (K29, K30)', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E79 ret: sahte/yanlış/büyük dosyalar türe özgü Türkçe iletiyle reddedilir; store, geçmiş ve (Electron) depo değişmez', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    const id = await addNode(ui, U.names.image);
    const state0 = await s.api.state();
    const h0 = await ui.history();
    const results = [];
    for (const c of rejectCases()) {
      const name = typeof c.file === 'string' ? c.file : c.file.name;
      const r = await importViaApi(s, c.file, c.accept);
      results.push({ name, ...r.error });
      expect(r.ok, `${name}: reddedilmeli`).toBe(false);
      expect(r.error.code, `${name}: ret kodu`).toBe(c.code);
      expect(r.error.message, `${name}: Türkçe, türe özgü ileti (config.assets.messages)`).toContain(c.message);
      if (name === 'kutu.gltf') expect(r.error.message, 'kutu.gltf → "GLB olarak dışa aktarın"').toContain(U.gltfMessage);
    }
    expect(await s.api.state(), 'store durumu değişmedi').toEqual(state0);
    expect(await ui.history(), 'geçmiş değişmedi').toEqual(h0);

    // Kullanıcı yolu (Inspector): sahte dosya seçilince uyarı verilir, düğüm ve geçmiş değişmez
    const warns = warnings(s.page);
    await importViaInspector(s, 'Dosya', 'sahte.gif');
    await expect.poll(() => warns.filter((w) => w.includes('sahte.gif')).length, { message: 'Inspector yolunda ret uyarısı' }).toBeGreaterThan(0);
    expect(warns.find((w) => w.includes('sahte.gif')), 'ileti türe özgü').toContain(msg('unsupported.image'));
    expect(await assetStatus(s, id), 'düğüm boş kaldı').toBeNull();
    expect(await ui.history(), 'Inspector retinde geçmiş değişmedi').toEqual(h0);
    expect(await s.api.state(), 'Inspector retinde store değişmedi').toEqual(state0);
    if (studio.isElectron) {
      const d = depotFiles(s.electron.userData);
      expect(d.names, 'Electron: depoya dosya eklenmedi').toEqual([]);
      expect(d.temp, 'Electron: .gecici/ boş').toEqual([]);
    }
    console.log(`[e2e] E79 ${proj(studio)} ret: ${results.map((r) => `${r.name}→${r.code}`).join(', ')}`);
    recordMetric(`${proj(studio)}.e79reject`, results);
  });

  test('E79 bozuk içerik: bozuk.png/mp4/glb + dis-uri.glb içe aktarılır, durum error, yer tutucu, Outliner error, Şekil pikselleri değişmez, dış istek 0', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    const shape = await s.api.addNode('shape', { x: -1.3, y: 0.7, width: 0.2, height: 0.2 });
    const shapeRegion = worldBox({ w: 1920, h: 1080 }, -1.3, 0.7, 0.2, 0.2, 1.4);
    const shapeBase = await readStable(s, 'projector', 3);
    expect(litBounds(shapeBase, shapeRegion).n, 'Şekil görünür (pozitif kontrol)').toBeGreaterThan(500);
    const cases = [
      ['image', 'bozuk.png', PH.aspect], ['video', 'bozuk.mp4', PH.aspect], ['model', 'bozuk.glb', 1], ['model', 'dis-uri.glb', 1],
    ];
    const out = {};
    for (const [kind, file, aspect] of cases) {
      const ext0 = s.external.length;
      const id = await addNode(ui, U.names[kind]);
      await importViaInspector(s, 'Dosya', file);
      const st = await waitAssetState(s, id, 'error', { timeout: config.assets.video.startTimeoutMs + 6_000 });
      expect(st.code, `${file}: hata kodu`).toBe('decode');
      expect(st.message, `${file}: Türkçe ileti`).toBeTruthy();
      await ui.openScene();
      await expect(ui.row(id), `${file}: Outliner satırı error`).toHaveAttribute(U.stateAttr, 'error');
      await expect(ui.row(id).locator(U.outlinerWarn), `${file}: Outliner uyarı ışığı`).toHaveCount(1);
      await expect(ui.param('src'), `${file}: Inspector satırı error`).toHaveAttribute(U.stateAttr, 'error');
      const img = await readStable(s, 'projector', 3);
      const pm = placeholderMetrics(img, { w: aspect, h: 1, lineWidth: PH.lineWidth });
      for (const side of ['left', 'right', 'top', 'bottom']) expect(pm.edge[side], `${file}: yer tutucu ${side} kenarı`).toBeGreaterThanOrEqual(1);
      expect(pm.innerMax, `${file}: yer tutucu içi 0`).toBe(0);
      expect(maxDiffIn(img, shapeBase, shapeRegion), `${file}: sahnedeki Şekil pikselleri değişmedi`).toBeLessThanOrEqual(T.undoPixelMax);
      expect(s.external.slice(ext0), `${file}: dış ağ isteği 0`).toEqual([]);
      out[file] = { code: st.code };
      await s.api.removeNode(id);
    }
    expect(await countStats(s), 'bozuk dosyalar kaynak sızdırmadı').toEqual(zeroStats);
    void shape;
    console.log(`[e2e] E79 ${proj(studio)} bozuk: ${JSON.stringify(out)}`);
  });
});

// =====================================================================================================================
// E80 ağ isteği 0 (iki proje; K31) — Electron üretim kipi CSP testi test/e2e/electron/assets.spec.js'te
test.describe('E80 çevrimdışı (K31)', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E80 K21-K28 akışları: dış origin isteği 0; Draco çözücüsü yerel decoders/draco/; dist/decoders/draco/ var', async ({ studio }) => {
    const s = await openUi(studio);
    const seen = [];
    s.context.on('request', (r) => seen.push(r.url()));
    const ui = uiOf(s);
    const dir = tmpDir('offline');
    try {
      for (const [name, file] of [[U.names.image, 'dort-renk.png'], [U.names.video, 'hareket.webm'], [U.names.model, 'kutu-draco.glb'], [U.names.model, 'kutu-meshopt.glb']]) {
        const id = await addNode(ui, name);
        await importViaInspector(s, 'Dosya', file);
        await waitAssetState(s, id, 'ok', { timeout: T.model.okMs });
        await readStable(s, 'projector', 3);
      }
      const saved = join(dir, 'a.studyo');
      await saveTo(studio, s, saved);
      await s.api.newProject();
      expect((await openFrom(studio, s, saved)).ok, 'Aç').toBe(true);
      await s.api.frames(5);
      await s.api.newProject();
      expect((await openFrom(studio, s, fixturePath('eski-v1.studyo'))).ok, 'v1 aç').toBe(true);
      expect((await openFrom(studio, s, fixturePath('eksik-varlik.studyo'))).ok, 'eksik aç').toBe(true);
      await s.api.frames(5);
      expect(s.external, 'dış origin isteği 0 (izinli: studio:, varlik:, localhost, blob:, data:)').toHaveLength(0);
      const draco = seen.filter((u) => /decoders\/draco\//.test(u));
      console.log(`[e2e] E80 ${proj(studio)}: toplam istek ${seen.length}, dış ${s.external.length}, Draco çözücü istekleri ${JSON.stringify(draco.map((u) => u.split('/').pop()))}`);
      expect(draco.every((u) => /^https?:\/\/(localhost|127\.0\.0\.1)/.test(u) || u.startsWith('studio:')), 'Draco çözücüsü yerelden').toBe(true);
      for (const f of ['draco_decoder.wasm', 'draco_wasm_wrapper.js']) {
        expect(existsSync(resolve(e2e.appRoot, 'dist', config.assets.decoders.dracoDir, f)), `dist/${config.assets.decoders.dracoDir}/${f} derlemede var`).toBe(true);
      }
    } finally {
      rmTmp(dir);
    }
  });
});

// =====================================================================================================================
// E82 H.264 MP4 (K35; T10b: Playwright Chromium 159'da da oynuyor → iki projede)
const mp4Types = 'video/mp4; codecs="avc1.42E01E, mp4a.40.2"';

test.describe('E82 H.264 MP4 (K35)', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E82 hareket.mp4: oynar, döngü, hareket; 1,0 s\'ye arama ≤ 500 ms (canPlayType boşsa → error + yer tutucu)', async ({ studio }) => {
    const s = await openUi(studio, { prepare: watchVideos });
    const ui = uiOf(s);
    const can = await s.page.evaluate((t) => document.createElement('video').canPlayType(t), mp4Types);
    const id = await addNode(ui, U.names.video);
    const first = await readStable(s, 'projector');
    const box = worldBox(first, 0, 0, A.fixtures.hareket.width / A.fixtures.hareket.height, 1);
    await importViaInspector(s, 'Dosya', 'hareket.mp4');
    if (!can) {
      const st = await waitAssetState(s, id, 'error', { timeout: config.assets.video.startTimeoutMs + 6_000 });
      expect(st.code, 'canPlayType boş → decode').toBe('decode');
      const pm = placeholderMetrics(await readStable(s, 'projector', 3), { w: PH.aspect, h: 1, lineWidth: PH.lineWidth });
      expect(Object.values(pm.edge).every((n) => n >= 1), 'yer tutucu çizildi').toBe(true);
      console.log(`[e2e] E82 ${proj(studio)}: canPlayType "${can}" → error + yer tutucu (beklenen, Chromium H.264'sız)`);
      test.info().annotations.push({ type: 'e82', description: 'canPlayType boş: yalnız hata yolu doğrulandı' });
      return;
    }
    await waitAssetState(s, id, 'ok', { timeout: config.assets.video.startTimeoutMs + 2_000 });
    await expect.poll(async () => litBounds(await readStable(s, 'projector', 2), box).ratio, { message: 'MP4 kutuda görünür', timeout: V.visibleMs + 2_000 }).toBeGreaterThanOrEqual(V.litRatioMin);
    const f1 = await readStable(s, 'projector', 1);
    await sleep(s.page, V.frameGapMs);
    const f2 = await readStable(s, 'projector', 1);
    const motion = meanAbsDiff(f1, f2, box);
    expect(motion, `iki kare ortalama mutlak fark ${round(motion, 2)}/255 ≥ ${V.frameDiffMin}`).toBeGreaterThanOrEqual(V.frameDiffMin);
    const series = analyzeVideoSeries(await sampleVideo(s.page, id, V.loopWindowMs));
    expect(series.loops, `${V.loopWindowMs} ms'de currentTime en az bir kez azalır (döngü)`).toBeGreaterThanOrEqual(1);
    expect(series.frames, 'kare sayacı artar').toBeGreaterThan(0);
    // arama: önce uzak bir konuma (0,2 s) git, sonra currentTime = 1,0 → seeked süresi (aynı konuma aramak ölçümü boşa düşürürdü)
    const seek = await s.page.evaluate(
      async ([to, limit]) => {
        const v = [...window.__videos].reverse().find((x) => x.src);
        const seekTo = (t) => {
          const t0 = performance.now();
          return new Promise((res) => {
            const timer = setTimeout(() => res(-1), limit * 4);
            v.addEventListener('seeked', () => { clearTimeout(timer); res(performance.now() - t0); }, { once: true });
            v.currentTime = t;
          });
        };
        v.pause();
        if ((await seekTo(0.2)) < 0) return { ms: -1 };
        const ms = await seekTo(to);
        const at = v.currentTime;
        v.play().catch(() => {});
        return { ms, at };
      },
      [V.seekTo, V.seekMs],
    );
    expect(Math.abs(seek.at - V.seekTo), `arama sonrası currentTime ${seek.at} ≈ ${V.seekTo}`).toBeLessThan(0.1);
    expect(seek.ms, 'seeked olayı geldi').toBeGreaterThanOrEqual(0);
    expect(seek.ms, `seeked ${round(seek.ms, 1)} ms ≤ ${V.seekMs}`).toBeLessThanOrEqual(V.seekMs);
    console.log(`[e2e] E82 ${proj(studio)}: canPlayType "${can}"; hareket ${round(motion, 2)}/255; döngü ${series.loops}; seeked ${round(seek.ms, 1)} ms`);
    recordMetric(`${proj(studio)}.e82`, { canPlayType: can, motion: round(motion, 2), loops: series.loops, seekedMs: round(seek.ms, 1) });
  });
});

// =====================================================================================================================
// E83 yüz koruma + siyah zemin (K36)
test.describe('E83 yüz koruma + siyah zemin varlıklarla (K36)', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E83 beyaz Görsel, parlak Video, Model yüz elipsini örter: yüz/gövde ≤ 0,20; silinince projektör + önizleme 0; yer tutucu taşmaz', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    const face = e2e.scenes.faceEllipse;
    await s.api.setFace(face);
    const ratios = {};
    const cases = [
      ['image', 'beyaz.png', { height: 2 }],
      ['video', 'hareket.webm', { height: 2, speed: 0 }], // donmuş kare: parlak (kırmızı zemin + beyaz çubuk), kare başına değişmez
      ['model', 'kutu.glb', { size: 2 }],
    ];
    for (const [kind, file, params] of cases) {
      const id = await addNode(ui, U.names[kind]);
      await importViaInspector(s, 'Dosya', file);
      await waitAssetState(s, id, 'ok', { timeout: T.model.okMs });
      for (const [k, v] of Object.entries(params)) await s.api.setParam(id, k, v);
      await sleep(s.page, 300);
      for (const which of ['projector', 'preview']) {
        const img = await readStable(s, which, 3);
        // E68 emsali: yalnız lit pikseller üzerinden lineer ortalama (varlık kutusu kareyi doldurmaz: kapsama farkından arınır)
        const aspect = img.w / img.h;
        const F = e2e.thresholds.face;
        const core = litMeanLinear(img, worldEllipse(face, aspect, F.coreScale));
        const outer = worldEllipse(face, aspect, F.outsideScale);
        const outside = litMeanLinear(img, { x0: 0, y0: 0, x1: 1, y1: 1, inside: (x, y) => !outer.inside(x, y) });
        const ratio = outside.mean > 0 ? core.mean / outside.mean : NaN;
        ratios[`${kind}.${which}`] = round(ratio, 4);
        expect(outside.n, `${kind} ${which}: dışarıda lit piksel var (pozitif kontrol, ${outside.n})`).toBeGreaterThan(1000);
        expect(core.n, `${kind} ${which}: yüz çekirdeğinde de lit piksel var (kısma ölçülebilir)`).toBeGreaterThan(0);
        expect(ratio, `${kind} ${which}: yüz/gövde oranı ${round(ratio, 4)} ≤ ${F.ratioMax}`).toBeLessThanOrEqual(F.ratioMax);
      }
      if (kind === 'image') await s.shot('e83-yuz-gorsel', 'projector');
      await s.api.removeNode(id);
    }

    // --- siyah zemin: varlıklı düğümler silinince tüm pikseller 0 ----------------------------------------------------------------------------
    await s.api.setFace(null);
    for (const which of ['projector', 'preview']) {
      const img = await readStable(s, which, 3);
      expect(whole0(img), `varlıklar silindi → ${which} saf siyah`).toEqual({ max: 0, nonZero: 0 });
    }
    // --- yer tutucu kutu dışına taşmaz -------------------------------------------------------------------------------------------------------
    const dims = [['image', PH.aspect], ['video', PH.aspect], ['model', 1]];
    for (const [kind, aspect] of dims) {
      const id = await addNode(ui, U.names[kind]);
      const img = await readStable(s, 'projector', 3);
      const b = litBounds(img);
      const pxPerUnit = img.h / 2;
      const w = aspect * pxPerUnit, h = pxPerUnit;
      expect(b.n, `${kind} yer tutucu çizildi`).toBeGreaterThan(100);
      expect(b.width, `${kind} yer tutucu genişliği ${b.width} px ≤ kutu ${round(w, 1)}`).toBeLessThanOrEqual(w + 1);
      expect(b.height, `${kind} yer tutucu yüksekliği ${b.height} px ≤ kutu ${round(h, 1)}`).toBeLessThanOrEqual(h + 1);
      expect(cornerMax(img), `${kind} yer tutucu: 4 köşe 0`).toBe(0);
      await s.api.removeNode(id);
    }
    const end = await readStable(s, 'projector', 3);
    expect(whole0(end), 'son: saf siyah').toEqual({ max: 0, nonZero: 0 });
    console.log(`[e2e] E83 ${proj(studio)}: yüz/gövde ${JSON.stringify(ratios)}`);
    recordMetric(`${proj(studio)}.e83`, ratios);
  });
});
function whole0(img) {
  let max = 0, nonZero = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    const m = Math.max(img.data[i], img.data[i + 1], img.data[i + 2]);
    if (m > max) max = m;
    if (m > 0) nonZero++;
  }
  return { max, nonZero };
}

// =====================================================================================================================
// E84 bırakma alanı (K37)
test.describe('E84 bırakma alanı (K37)', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E84 PNG + WebM + GLB: sırayla Görsel, Video, 3D model; sonuncusu seçili; ≤ 3 s ok; tek geri al hepsini kaldırır; GIF atlanır', async ({ studio }, testInfo) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    await ui.openLibrary();
    const zone = dropZone(s);
    await expect(zone, 'bırakma alanı görünür').toBeVisible();
    await expect(zone.getByText(U.dropTitle), 'başlık').toBeVisible();
    await expect(zone.getByRole('button', { name: U.chooseText }), '"Dosya seç…" düğmesi').toBeVisible();
    await s.shot('e84-kutuphane-birakma', 'control');
    mkdirSync(join(e2e.appRoot, 'test-results', 'f6b'), { recursive: true });
    copyFileSync(testInfo.outputPath('e84-kutuphane-birakma.png'), join(e2e.appRoot, 'test-results', 'f6b', `${proj(studio)}-kutuphane-birakma-1440x900.png`));

    // dragenter → .drop-zone--over
    await s.page.evaluate(`window.__assetFiles = window.__assetFiles || null`);
    const dt = await s.page.evaluateHandle(() => {
      const t = new DataTransfer();
      t.items.add(new File([new Uint8Array(4)], 'x.png', { type: 'image/png' })); // 'Files' türü: alan yalnız dosya sürüklemesini işler
      return t;
    });
    await zone.dispatchEvent('dragenter', { dataTransfer: dt });
    await expect(zone, 'sürüklerken --over').toHaveClass(new RegExp(U.dropOverClass));
    await zone.dispatchEvent('dragleave', { dataTransfer: dt });
    await dt.dispose();

    const warns = warnings(s.page);
    const h0 = await ui.history();
    const t0 = Date.now();
    await dropFiles(s, ['dort-renk.png', 'hareket.webm', 'kutu-draco.glb']);
    await expect.poll(async () => Object.keys((await s.api.state()).nodes).length, { message: 'üç düğüm eklendi', timeout: T.drop.visibleMs }).toBe(3);
    const st = await s.api.state();
    const order = Object.keys(st.nodes);
    expect(order.map((i) => st.nodes[i].type), 'sırayla Görsel, Video, 3D model').toEqual([U.operators.image, U.operators.video, U.operators.model]);
    expect(await ui.selectedId(), 'sonuncusu seçili').toBe(order[2]);
    for (const id of order) await waitAssetState(s, id, 'ok', { timeout: T.drop.visibleMs });
    const okMs = Date.now() - t0;
    expect(okMs, `üçü ≤ ${T.drop.visibleMs} ms'de ok (${okMs} ms)`).toBeLessThanOrEqual(T.drop.visibleMs + 500);
    expect(Object.keys(st.assets), 'üç tablo girdisi').toHaveLength(3);
    const h1 = await ui.history();
    expect(h1.undo - h0.undo, 'bırakma TEK geçmiş adımı').toBe(1);
    await ui.undo();
    const stU = await s.api.state();
    expect(Object.keys(stU.nodes), 'tek geri al: üç düğüm gitti').toHaveLength(0);
    expect(Object.keys(stU.assets), 'tek geri al: üç tablo girdisi gitti').toHaveLength(0);
    await ui.redo();
    expect(Object.keys((await s.api.state()).nodes), 'yinele: üç düğüm geri').toHaveLength(3);
    for (const id of Object.keys((await s.api.state()).nodes)) await waitAssetState(s, id, 'ok'); // yükleme sürerken geri alma yarışı: ayrı senaryo (E84 yarış)
    await ui.undo();

    // --- desteklenmeyen dosya (GIF) atlanır, diğerleri eklenir ------------------------------------------------------------------------------------
    await ui.openLibrary(); // eklemeden sonra Sahne sekmesine dönülür (ui.library.returnToScene)
    await dropFiles(s, ['sahte.gif', 'beyaz.png']);
    await expect.poll(async () => Object.keys((await s.api.state()).nodes).length, { message: 'GIF atlandı, PNG eklendi' }).toBe(1);
    expect((await s.api.state()).nodes[Object.keys((await s.api.state()).nodes)[0]].type).toBe(U.operators.image);
    expect(warns.filter((w) => w.includes('sahte.gif')), 'GIF için ileti').not.toHaveLength(0);
    await ui.undo();

    // --- maxDropFiles üstü kırpılır + ileti --------------------------------------------------------------------------------------------------------------
    const over = T.drop.maxDropFiles + 2;
    await ui.openLibrary();
    await dropFiles(s, Array.from({ length: over }, () => 'beyaz.png'));
    await expect.poll(async () => Object.keys((await s.api.state()).nodes).length, { message: `${over} dosya → ${T.drop.maxDropFiles} düğüm` }).toBe(T.drop.maxDropFiles);
    await sleep(s.page, 300);
    expect(Object.keys((await s.api.state()).nodes), 'fazlası eklenmedi').toHaveLength(T.drop.maxDropFiles);
    expect(warns.some((w) => w.includes(`En çok ${T.drop.maxDropFiles} dosya`)), `kırpma iletisi: ${JSON.stringify(warns.slice(-3))}`).toBe(true);
    // Dosya seç… (bırakma alanındaki gizli girdi) aynı akışı çalıştırır
    await s.api.dispatchOk({ type: 'node.remove', id: Object.keys((await s.api.state()).nodes)[0] });
    const n = Object.keys((await s.api.state()).nodes).length;
    await ui.openLibrary();
    await pickDropInput(s, ['kare.jpg']);
    await expect.poll(async () => Object.keys((await s.api.state()).nodes).length, { message: 'Dosya seç… ile Görsel eklendi' }).toBe(n + 1);
    for (const id of Object.keys((await s.api.state()).nodes)) await waitAssetState(s, id, 'ok'); // yükler bitmeden kapanış blob URL'lerini düşürür
    console.log(`[e2e] E84 ${proj(studio)}: üç dosya ${okMs} ms'de ok; geçmiş +${h1.undo - h0.undo}`);
    recordMetric(`${proj(studio)}.e84`, { okMs });
  });
});
