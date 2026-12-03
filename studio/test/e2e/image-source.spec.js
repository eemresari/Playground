// F9b-4b görsel maske kaynağı e2e'si (E150-E156, ADR-0027): beden efektinin "Kaynak" satırı, görsel alfasından beden maskesi,
// dönüşüm izleme, silme/geri alma, yüz koruma + karartma + saf siyah, performans, kaydet → aç. Yalnız Chromium (Electron'a dokunmaz).
// Kamera kapalı: ışık yalnız seçili görselin alfa maskesinden gelir. Eşikler e2e.config.js `imageSource`.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { openUi, readStable, uiOf } from './helpers/ui-flows.js';
import { expectPureBlack, round, sampleFrames } from './helpers/scene.js';
import { stats, worldEllipse } from './helpers/pixels.js';
import { maxDiffIn } from './helpers/assets.js';
import { whole } from './helpers/pixels.js';
import { recordMetric } from './helpers/metrics.js';
import { waitAssetState } from './helpers/assets.js';
import { IS, addDiskImage, clearScene, addEffect, importDisk, litCentroidPx, maxFrameGap, openFile, ringStats, saveText, sourceStats, sourceStatus, worldToPx } from './helpers/image-source.js';

test.describe.configure({ mode: 'default' });
test.beforeEach(({ studio }) => test.skip(studio.isElectron, 'F9b-4b yalnız Chromium'));
test.setTimeout(120_000);

const EFFECT = 'silhouetteGlow';
const CAMERA = 'Kamera bedeni';
/** N karenin piksel başına ortalaması (kare gürültüsü ±1-2/255 ölçüldü: tek kare karşılaştırması anlamsız). */
async function averaged(s, n) {
  let acc = null;
  for (let i = 0; i < n; i++) {
    const f = await readStable(s, 'projector', 1);
    acc ??= { w: f.w, h: f.h, sum: new Float64Array(f.data.length) };
    for (let k = 0; k < f.data.length; k++) acc.sum[k] += f.data[k];
  }
  return { w: acc.w, h: acc.h, data: Float64Array.from(acc.sum, (v) => v / n) };
}
const discPx = (img, height = IS.image.height, r = IS.disk.radius) => (r * height * img.h) / 2; // disk yarıçapı (piksel)

/** Çıktıyı okur, halka + uzak bölge ölçer. Disk merkezi (dünya) → piksel. */
async function measure(s, wx, wy, height) {
  const img = await readStable(s, 'projector', 3);
  const c = worldToPx(img, wx, wy);
  return { img, c, ...ringStats(img, c, discPx(img, height)) };
}

test('E150 Inspector "Kaynak": ilk satır select, Kamera bedeni + görseller (shape yok), canlı liste, hint, tek undo', async ({ studio }, testInfo) => {
  const s = await openUi(studio);
  const ui = uiOf(s);
  const fx = await s.api.addNode(EFFECT);
  await ui.select(fx);
  // K168: "ilk satır" = Görünür ($enabled) satırından sonraki ilk parametre satırı
  const params = ui.inspector().locator('[data-param]');
  expect(await params.evaluateAll((e) => e.map((x) => x.getAttribute('data-param')).slice(0, 3)), 'satır sırası').toEqual(['$enabled', 'source', 'opacity']);
  const first = ui.inspector().locator('[data-param="source"]');
  await expect(first, 'source satırı').toHaveAttribute('data-param', 'source');
  await expect(first, 'etiket "Kaynak"').toContainText('Kaynak');
  const select = first.locator('select.st-select');
  await expect(select, 'ilk satır <select class=st-select>').toHaveCount(1);
  const options = () => select.locator('option').allTextContents();
  expect(await options(), 'aday yok: yalnız Kamera bedeni').toEqual([CAMERA]);
  await expect(ui.inspector().locator('.st-hint'), 'aday yokken ipucu').toContainText('Sahnede görsel yok');

  await s.api.addNode('shape'); // shape aday DEĞİL
  const assetId = await importDisk(s);
  const a = await addDiskImage(s, assetId, { x: -0.5 });
  const b = await addDiskImage(s, assetId, { x: 0.5 });
  await s.api.dispatchOk({ type: 'node.rename', id: a, name: 'Disk A' });
  await s.api.dispatchOk({ type: 'node.rename', id: b, name: 'Disk B' });
  await expect.poll(options, { message: 'görsel ekleyince liste canlı (graph sırası, shape yok)' }).toEqual([CAMERA, 'Disk A', 'Disk B']);
  await expect(ui.inspector().locator('.st-hint'), 'aday varken ipucu yok').toHaveCount(0);

  await ui.rename(b, 'Disk C'); // yeniden adlandırma (F2) listede canlı
  await ui.select(fx);
  await expect.poll(options, { message: 'yeniden adlandırma listede canlı' }).toEqual([CAMERA, 'Disk A', 'Disk C']);

  await select.selectOption({ label: 'Disk C' });
  expect((await s.api.state()).nodes[fx].params.source, 'seçim graph\'a yazıldı').toBe(b);
  await s.shot('e150-inspector', 'control');
  await ui.undo();
  expect((await s.api.state()).nodes[fx].params.source, 'tek undo → Kamera bedeni').toBe('');
  expect(Object.keys((await s.api.state()).nodes), 'undo yalnız seçimi geri aldı (görseller yerinde)').toEqual(expect.arrayContaining([a, b]));
  await expect(select).toHaveValue('');

  await s.api.removeNode(a); // silme listede canlı
  await expect.poll(options, { message: 'silme listede canlı' }).toEqual([CAMERA, 'Disk C']);
});

test('E151 Piksel: kamera kapalı, alfalı disk kaynağı: kenar bandı parlak, uzak bölge (0,0,0); görsel gizliyken de', async ({ studio }) => {
  const s = await openUi(studio);
  const assetId = await importDisk(s);
  const img = await addDiskImage(s, assetId, { x: IS.farDisk.x });
  const fx = await addEffect(s, EFFECT, img, { breath: 0 });
  await s.api.frames(5);
  const noSrc = await addEffect(s, EFFECT, '', { breath: 0 }); // negatif kontrol: kaynaksız (kamera yok) efekt ışık vermez
  await s.api.dispatchOk({ type: 'node.setEnabled', id: fx, enabled: false });
  await s.api.dispatchOk({ type: 'node.setEnabled', id: img, enabled: false });
  await s.api.frames(5);
  expect((await measure(s, IS.farDisk.x, 0)).ring.max, 'kaynak "" (kamera bedeni, beden yok) → ışık yok').toBe(0);
  await s.api.removeNode(noSrc);
  await s.api.dispatchOk({ type: 'node.setEnabled', id: fx, enabled: true });
  await s.api.dispatchOk({ type: 'node.setEnabled', id: img, enabled: true });
  await s.api.frames(5);
  const m = await measure(s, IS.farDisk.x, 0);
  const band = m.ring.max;
  console.log(`[e2e] E151 halka maks ${band}, yanan ${m.ring.above}, uzak maks ${m.away.max}, durum ${await sourceStatus(s, fx)}`);
  recordMetric('chromium.e151', { ringMax: band, ringLit: m.ring.above, awayMax: m.away.max });
  await s.shot('e151-disk-kaynagi', 'projector');
  expect(band, 'halkada parlaklık > eşik').toBeGreaterThan(IS.bandLumaMin);
  expect(m.ring.above, 'halkada yanan piksel sayısı').toBeGreaterThanOrEqual(IS.bandPixelsMin);
  expect(m.away.max, 'diskten uzak bölge (0,0,0)').toBe(0);

  await s.api.dispatchOk({ type: 'node.setEnabled', id: img, enabled: false }); // K167: görsel kapalı da kaynak
  await s.api.frames(5);
  const hidden = await measure(s, IS.farDisk.x, 0);
  expect(hidden.ring.max, 'görsel gizliyken de bant var').toBeGreaterThan(IS.bandLumaMin);
  expect(hidden.ring.above, 'gizliyken halka yanan piksel').toBeGreaterThanOrEqual(IS.bandPixelsMin);
  expect(hidden.away.max, 'gizliyken uzak bölge siyah').toBe(0);
});

test('E152 görselin x/y/rotation izlenir (±3 px); Kamera bedeni → bant kaybolur; aynı görsele iki efekt tek derleme', async ({ studio }) => {
  const s = await openUi(studio);
  const ui = uiOf(s);
  // Merkezden kaymış disk: dönme merkezi değiştirir. Disk görselde (0.75, 0.5): görsel merkezinden +0.25*H sağda.
  const assetId = await importDisk(s, { cx: 0.75, cy: 0.5, r: 0.15, name: 'kaymis.png' });
  const img = await addDiskImage(s, assetId);
  const fx = await addEffect(s, EFFECT, img, { breath: 0 });
  await s.api.dispatchOk({ type: 'node.setEnabled', id: img, enabled: false }); // görselin kendisi çizilmesin: yalnız efekt ışığı ölçülür
  const H = IS.image.height;
  const off = 0.25 * H;
  const centroid = async () => {
    const image = await readStable(s, 'projector', 3);
    return { image, ...litCentroidPx(image) };
  };

  const base = await centroid();
  const c0 = worldToPx(base.image, off, 0);
  expect(Math.hypot(base.x - c0.x, base.y - c0.y), `başlangıç ağırlık merkezi disk merkezinde (${base.x.toFixed(1)},${base.y.toFixed(1)} vs ${c0.x.toFixed(1)},${c0.y.toFixed(1)})`).toBeLessThanOrEqual(IS.trackTolPx);

  // x/y: API
  await s.api.setParam(img, 'x', -0.4);
  await s.api.setParam(img, 'y', 0.3);
  await s.api.frames(4);
  const moved = await centroid();
  const c1 = worldToPx(moved.image, -0.4 + off, 0.3);
  expect(Math.abs(moved.x - c1.x), `x izleme ${moved.x.toFixed(1)} vs ${c1.x.toFixed(1)}`).toBeLessThanOrEqual(IS.trackTolPx);
  expect(Math.abs(moved.y - c1.y), `y izleme ${moved.y.toFixed(1)} vs ${c1.y.toFixed(1)}`).toBeLessThanOrEqual(IS.trackTolPx);

  // x: Inspector kaydırıcısı
  await ui.select(img);
  const slider = ui.inspector().getByRole('slider', { name: 'Konum X', exact: true });
  await slider.focus();
  for (let i = 0; i < IS.sliderSteps; i++) await slider.press('ArrowRight');
  await s.api.frames(4);
  const xMin = (await s.api.state()).nodes[img].params.x;
  expect(xMin, 'kaydırıcı x\'i değiştirdi').toBeGreaterThan(-0.4);
  const homed = await centroid();
  const c2 = worldToPx(homed.image, xMin + off, 0.3);
  expect(Math.abs(homed.x - c2.x), `Inspector x=${xMin} izleme ${homed.x.toFixed(1)} vs ${c2.x.toFixed(1)}`).toBeLessThanOrEqual(IS.trackTolPx);

  // rotation: 90° (işaret kuralından bağımsız: ±90°); merkez (x,y) etrafında dönen disk
  await s.api.setParam(img, 'x', 0);
  await s.api.setParam(img, 'y', 0);
  await s.api.setParam(img, 'rotation', 90);
  await s.api.frames(4);
  const rot = await centroid();
  const centerPx = worldToPx(rot.image, 0, 0);
  const dist = (off * rot.image.h) / 2;
  expect(Math.abs(rot.x - centerPx.x), `90° sonrası x merkezde (${rot.x.toFixed(1)})`).toBeLessThanOrEqual(IS.trackTolPx);
  expect(Math.abs(Math.abs(rot.y - centerPx.y) - dist), `90° sonrası |dy| = ${dist.toFixed(1)} (ölçülen ${(rot.y - centerPx.y).toFixed(1)})`).toBeLessThanOrEqual(IS.trackTolPx);

  // aynı görsele ikinci efekt: tek derleme
  await s.api.setParam(img, 'rotation', 0);
  const fx2 = await addEffect(s, 'neonGlitch', img);
  await s.api.frames(8);
  const st = await sourceStats(s);
  console.log(`[e2e] E152 sources ${JSON.stringify(st)}`);
  expect(st.builds, 'aynı görsele iki efekt: tek derleme').toBe(1);

  // Kamera bedeni'ne dön: bant kaybolur
  await s.api.setParam(fx, 'source', '');
  await s.api.setParam(fx2, 'source', '');
  await s.api.frames(6);
  const lost = await readStable(s, 'projector', 3);
  expect(whole(lost).above ?? 0, 'Kamera bedeni (beden yok): görsel bandı kalmadı').toBeLessThanOrEqual(IS.lostPixelsMax);
  expect(await sourceStatus(s, fx), 'durum camera').not.toBe('ready');
});

test('E153 kaynak görsel silinince source "", tek undo geri getirir; eksik dosya: missing + ışık 0', async ({ studio }) => {
  const s = await openUi(studio);
  const ui = uiOf(s);
  const assetId = await importDisk(s);
  const img = await addDiskImage(s, assetId);
  const fx = await addEffect(s, EFFECT, img, { breath: 0 });
  await s.api.frames(5);
  expect((await measure(s, 0, 0)).ring.max, 'başlangıçta bant var').toBeGreaterThan(IS.bandLumaMin);

  await ui.select(fx);
  await ui.select(img);
  await ui.removeSelected(); // Outliner'dan Delete
  await expect.poll(async () => (await s.api.state()).nodes[img], { message: 'görsel silindi' }).toBeUndefined();
  expect((await s.api.state()).nodes[fx].params.source, 'başvuru aynı adımda ""').toBe('');
  await ui.select(fx);
  await expect(ui.inspector().locator('[data-param="source"] select'), 'Inspector Kamera bedeni').toHaveValue('');
  await s.api.frames(5);
  expect(whole(await readStable(s, 'projector', 3)).above ?? 0, 'silinince bant yok').toBeLessThanOrEqual(IS.lostPixelsMax);

  await ui.undo();
  const st = (await s.api.state()).nodes;
  expect(st[img], 'tek undo görseli geri getirir').toBeDefined();
  expect(st[fx].params.source, 'tek undo başvuruyu geri getirir').toBe(img);
  await waitAssetState(s, img, 'ok', { timeout: IS.okMs });
  await s.api.frames(5);
  expect((await measure(s, 0, 0)).ring.max, 'undo sonrası bant döner').toBeGreaterThan(IS.bandLumaMin);

  // eksik dosya: künye var, içerik yok
  const ghost = '83af05aa0d4775e3b75f732433cd8f145204cc9ae4763357129a7c2e483a7677';
  await s.api.dispatchOk({ type: 'asset.register', id: ghost, kind: 'image', name: 'kumsal.png', mime: 'image/png', bytes: 424 });
  const miss = await s.api.addNode('image', { src: ghost, height: IS.image.height });
  await waitAssetState(s, miss, 'missing', { timeout: IS.okMs });
  await s.api.setParam(fx, 'source', miss);
  await s.api.removeNode(img); // diskin ışığı karışmasın
  await s.api.dispatchOk({ type: 'node.setEnabled', id: miss, enabled: false }); // yer tutucu çizgisi de gizli; kaynak yine geçerli (K167)
  await s.api.frames(8);
  await expect.poll(() => sourceStatus(s, fx), { message: 'köprü durumu missing' }).toBe('missing');
  await ui.select(fx);
  await expect(ui.inspector().locator('[data-param="source"]'), 'satır data-status=missing').toHaveAttribute('data-status', 'missing');
  await expect(ui.inspector().locator('[data-param="source"]')).toContainText('Görsel dosyası bulunamadı');
  const img2 = await readStable(s, 'projector', 3);
  await s.shot('e153-eksik', 'projector');
  expect(whole(img2).max, 'eksik kaynakta efekt ışığı 0 (çıktı saf siyah)').toBe(0);
});

test('E154 zorunlu: yüz koruma (elips içi), B karartma, konsol temiz, boş sahne saf siyah', async ({ studio }) => {
  const s = await openUi(studio);
  const face = e2e.scenes.faceEllipse;
  const assetId = await importDisk(s, { r: 0.4 }); // disk yarıçapı 0.4*H = 0.2 dünya birimi; merkez elips içinde kaydırılır: kenar ışığı elips sınırını keser
  const img = await addDiskImage(s, assetId, { x: 0.2, y: face.cy });
  await addEffect(s, EFFECT, img, { breath: 0 });
  await s.api.dispatchOk({ type: 'node.setEnabled', id: img, enabled: false }); // yalnız efekt ışığı
  await s.api.frames(6);
  const FC = e2e.thresholds.face;
  const regions = (im) => {
    const a = im.w / im.h;
    const outer = worldEllipse(face, a, FC.outsideScale);
    return { core: worldEllipse(face, a, FC.coreScale), outside: { x0: 0, y0: 0, x1: 1, y1: 1, inside: (x, y) => !outer.inside(x, y) } };
  };
  const meanLin = (im, reg) => { const st = stats(im, reg); return st; };
  // A: yüz yok (efekt ışığı serbest)
  await s.api.setFace(null);
  await s.api.frames(4);
  const A = await averaged(s, IS.avgFrames);
  // B: yüz elipsi açık
  await s.api.setFace(face);
  await s.api.frames(6);
  const B = await averaged(s, IS.avgFrames);
  const ra = regions(A), rb = regions(B);
  const coreA = meanLin(A, ra.core), coreB = meanLin(B, rb.core);
  const ratio = coreA.linLuma > 0 ? coreB.linLuma / coreA.linLuma : NaN;
  const outsideDiff = maxDiffIn(A, B, { x0: 0, y0: 0, x1: 1, y1: 1 }); // elips dışı (ve içi) tüm fark; aşağıda yalnız dış bölge
  let outMax = 0;
  for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
    if (!rb.outside.inside((x + 0.5) / A.w, (y + 0.5) / A.h)) continue;
    const k = (y * A.w + x) * 4;
    for (let c = 0; c < 3; c++) outMax = Math.max(outMax, Math.abs(A.data[k + c] - B.data[k + c]));
  }
  console.log(`[e2e] E154 çekirdek lin A ${round(coreA.linLuma, 5)} B ${round(coreB.linLuma, 5)} oran ${round(ratio, 4)}; çekirdek maks A ${coreA.max} B ${coreB.max}; dış fark maks ${round(outMax, 2)}; dim ${await s.api.faceDim()}`);
  recordMetric('chromium.e154', { ratio: round(ratio, 4), coreMaxA: coreA.max, coreMaxB: coreB.max, outsideDiff: round(outMax, 2), faceDim: await s.api.faceDim() });
  await s.shot('e154-yuz', 'projector');
  void outsideDiff;
  expect(coreA.nonZero, 'yüz yokken çekirdekte efekt ışığı var (pozitif kontrol)').toBeGreaterThan(IS.bandPixelsMin);
  expect(ratio, `yüz çekirdeği ışığı / yüzsüz ≤ ${IS.face.ratioMax}`).toBeLessThanOrEqual(IS.face.ratioMax);
  expect(outMax, `elips dışı yüzsüz ile ±${IS.face.tol}/255`).toBeLessThanOrEqual(IS.face.tol);
  expect(await s.api.faceDim(), 'kısma uygulanıyor').toBeGreaterThan(0);

  // B karartma
  await s.page.locator('body').click({ position: { x: 5, y: 5 } });
  await s.page.keyboard.press('b');
  await s.api.frames(4);
  expect(whole(await readStable(s, 'projector', 3)).max, 'B → karartma: saf siyah').toBe(0);
  await s.page.keyboard.press('b');
  await s.api.frames(4);
  expect(whole(await readStable(s, 'projector', 3)).max, 'B tekrar → ışık döndü').toBeGreaterThan(e2e.thresholds.litLevel);

  // boş sahne
  await s.api.setFace(null);
  await clearScene(s);
  expect(Object.keys((await s.api.state()).nodes), 'sahne boş').toHaveLength(0);
  await s.api.frames(5);
  expectPureBlack(await readStable(s, 'projector', 3), 'boş sahne projektör');
});

test('E155 performans: 4096 görsel + 1 efekt; 3 görsel × 3 efekt', async ({ studio }) => {
  const P = IS.perf;
  const s = await openUi(studio);
  const big = await importDisk(s, { size: P.big, name: 'dev-disk.png' });
  const img = await addDiskImage(s, big);
  const fx = await addEffect(s, EFFECT);
  await s.api.frames(10);
  const idle = await sampleFrames(s, P.sampleMs);
  const gap = await maxFrameGap(s, { type: 'node.setParam', id: fx, key: 'source', value: img }, 2000);
  await s.api.frames(10);
  const one = await sampleFrames(s, P.sampleMs);
  const st = await sourceStats(s);
  const lastBuildMs = st?.lastBuildMs;
  console.log(`[e2e] E155 4096: FPS önce ${round(idle.fps, 1)} sonra ${round(one.fps, 1)} (kare ${round(one.frameMs, 2)} ms); kaynak derleme en büyük kare aralığı ${round(gap, 1)} ms; lastBuildMs ${lastBuildMs ?? 'kanca yok'}`);
  recordMetric('chromium.e155.big', { fpsIdle: round(idle.fps, 1), fps: round(one.fps, 1), frameMs: round(one.frameMs, 2), maxFrameGapMs: round(gap, 1), lastBuildMs: lastBuildMs ?? null });
  expect((await measure(s, 0, 0)).ring.max, '4096 görsel kaynağı çalışıyor (pozitif kontrol)').toBeGreaterThan(IS.bandLumaMin);
  expect(one.fps, `4096 + 1 efekt FPS ≥ ${P.fpsMin}`).toBeGreaterThanOrEqual(P.fpsMin);
  expect(lastBuildMs, `lastBuildMs ≤ ${P.lastBuildMsMax}`).toBeLessThanOrEqual(P.lastBuildMsMax);

  // 3 görsel × 3 efekt
  await clearScene(s);
  const imgs = [];
  for (let i = 0; i < P.imagesMany; i++) {
    const a = await importDisk(s, { cx: 0.3 + 0.2 * i, cy: 0.5, r: 0.12 + 0.02 * i, name: `d${i}.png` });
    imgs.push(await addDiskImage(s, a, { x: -0.8 + 0.8 * i }));
  }
  const ops = ['silhouetteGlow', 'neonGlitch', 'hologram'];
  for (let i = 0; i < P.effectsMany; i++) await addEffect(s, ops[i % ops.length], imgs[i % imgs.length]);
  await s.api.frames(15);
  const many = await sampleFrames(s, P.sampleMs);
  console.log(`[e2e] E155 3x3: FPS ${round(many.fps, 1)} (kare ${round(many.frameMs, 2)} ms)`);
  recordMetric('chromium.e155.many', { fps: round(many.fps, 1), frameMs: round(many.frameMs, 2) });
  await s.shot('e155-3x3', 'projector');
  expect(many.fps, `3 görsel × 3 efekt FPS ≥ ${P.fpsMin}`).toBeGreaterThanOrEqual(P.fpsMin);
});

test('E156 kaydet → yeniden aç: aynı kaynak + bant ±1/255; görselsiz açılışta "" + tek uyarı', async ({ studio }) => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-e2e-imgsrc-'));
  try {
    const s = await openUi(studio);
    const assetId = await importDisk(s);
    const img = await addDiskImage(s, assetId);
    const fx = await addEffect(s, EFFECT, img, { breath: 0 }); // nefes 0: sabit ışık (zamana bağlı değil)
    await s.api.frames(6);
    const before = await measure(s, 0, 0);
    const avgBefore = await averaged(s, IS.avgFrames);
    expect(before.ring.max, 'bant var (pozitif kontrol)').toBeGreaterThan(IS.bandLumaMin);
    const text = await saveText(s);
    const file = join(dir, 'kaynak.studyo');
    writeFileSync(file, text);

    expect((await s.api.newProject()).ok).toBe(true);
    const opened = await openFile(s, file);
    expect(opened, 'Aç').toMatchObject({ ok: true, warnings: 0 });
    expect((await s.api.state()).nodes[fx].params.source, 'aynı kaynak seçili').toBe(img);
    await waitAssetState(s, img, 'ok', { timeout: IS.okMs });
    await s.api.frames(6);
    const avgAfter = await averaged(s, IS.avgFrames);
    const diff = maxDiffIn(avgAfter, avgBefore);
    console.log(`[e2e] E156 bant farkı (${IS.avgFrames} kare ortalaması) ${round(diff, 2)}/255`);
    recordMetric('chromium.e156', { bandDiff: round(diff, 2), avgFrames: IS.avgFrames });
    expect(diff, 'bant kayıt öncesiyle ±1/255').toBeLessThanOrEqual(IS.persistTol);

    // görselsiz açılış: görsel düğümü dosyadan çıkarılır, efekt başvurusu asılı kalır
    const doc = JSON.parse(text);
    doc.nodes = doc.nodes.filter((n) => n.id !== img);
    doc.assets = [];
    expect(doc.nodes.find((n) => n.id === fx).params.source, 'dosyada başvuru var').toBe(img);
    const bad = join(dir, 'gorselsiz.studyo');
    writeFileSync(bad, JSON.stringify(doc, null, 2));
    expect((await s.api.newProject()).ok).toBe(true);
    const o2 = await openFile(s, bad);
    expect(o2, 'görselsiz Aç: tek uyarı').toMatchObject({ ok: true, warnings: 1 });
    expect((await s.api.state()).nodes[fx].params.source, 'başvuru "" (Kamera bedeni)').toBe('');
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});
