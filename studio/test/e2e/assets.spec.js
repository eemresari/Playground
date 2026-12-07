// F6b varlıklı nesneler e2e'si (T15b): E72 Görsel, E73 Görsel Inspector + geri al, E74 Video, E75 Model, E76 kaydet → aç,
// E77 v1 → v2, E78 eksik varlık, E79 ret + bozuk içerik, E80 ağ isteği 0, E82 MP4, E83 yüz koruma + siyah zemin, E84 bırakma
// alanı. DOM üzerinden kullanıcı yolu (Kütüphane, Inspector `setInputFiles`, sentetik bırakma); okuma window.studio.test.
// Eşikler e2e.config.js `assets`; testte sabit sayı yok. Fikstürler scripts/make-asset-fixtures.mjs. chromium + electron.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { config } from '../../src/config.js';
import { stats, worldEllipse, cornerPatches } from './helpers/pixels.js';
import { ADD_CLICK_SRC, framesUntilLit } from './helpers/ui.js';
import { litMeanLinear, openUi, readStable, uiOf } from './helpers/ui-flows.js';
import { round } from './helpers/scene.js';
import { recordMetric } from './helpers/metrics.js';
import { queueOpen, queueSave } from './helpers/electron.js';
import { assetStats, assetStatus, finishProbe, fixtureBytes, importViaInspector, litBounds, maxDiffIn, pixelAtN, placeholderMetrics, startProbe, waitAssetState, watchVideos, worldBox } from './helpers/assets.js';

const A = e2e.assets;
const T = A.thresholds;
const U = A.ui;
const PH = config.assets.placeholder;
const DQ = A.fixtures.dortRenk;
const proj = (studio) => (studio.isElectron ? 'electron' : 'chromium');

/** Nesne dışındaki 4 köşe yamasının maks. kanalı (0 olmalı). */
const cornerMax = (img) => Math.max(...cornerPatches().map((c) => stats(img, c).max));

/** Kütüphane'den ekler, Inspector'ın o düğümü göstermesi için seçili olduğunu doğrular. */
async function addNode(ui, name) {
  const id = await ui.addFromLibrary(name);
  expect(await ui.selectedId(), `${name} eklenince seçili`).toBe(id);
  return id;
}
const sleep = (page, ms) => page.waitForTimeout(ms);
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

