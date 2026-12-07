// F9b-4b görsel maske kaynağı e2e'si (E150-E156, ADR-0027): beden efektinin "Kaynak" satırı, görsel alfasından beden maskesi,
// dönüşüm izleme, silme/geri alma, yüz koruma + karartma + saf siyah, performans, kaydet → aç. Yalnız Chromium (Electron'a dokunmaz).
// Kamera kapalı: ışık yalnız seçili görselin alfa maskesinden gelir. Eşikler e2e.config.js `imageSource`.
import { test, expect } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { openUi, readStable } from './helpers/ui-flows.js';
import { expectPureBlack, round } from './helpers/scene.js';
import { stats, worldEllipse } from './helpers/pixels.js';
import { maxDiffIn } from './helpers/assets.js';
import { whole } from './helpers/pixels.js';
import { recordMetric } from './helpers/metrics.js';
import { IS, addDiskImage, clearScene, addEffect, importDisk, sourceStatus, worldToPx, ringStats } from './helpers/image-source.js';

test.describe.configure({ mode: 'default' });
test.beforeEach(({ studio }) => test.skip(studio.isElectron, 'F9b-4b yalnız Chromium'));
test.setTimeout(120_000);

const EFFECT = 'silhouetteGlow';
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

