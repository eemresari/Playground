// E9-E12 (K10-K13): piksel imzaları, baseline JSON'larına karşı. Güncelleme: npm run test:e2e:update (5 tekrar).
import { test, expect } from './helpers/studio.js';
import { sceneWith } from './helpers/seed.js';
import { geometry, stats, rect, outsideBand, countInBand, luma709 } from './helpers/pixels.js';
import { readBaseline, writeBaseline, isUpdateRun, baselinePath, missingFields } from './helpers/baseline.js';
import { assertRealWebGPU } from './helpers/gpu.js';
import { config } from '../../src/config.js';
import { e2e } from './e2e.config.js';

const T = config.mask.testShape;
const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

/** Bir imza ölçümünü (update'te N kez, normalde 1 kez) çalıştırır. measure(studio) → { values, meta } */
async function runSignature(studio, testInfo, sceneKey, measure) {
  const n = isUpdateRun(testInfo) ? e2e.baselineRepeats : 1;
  const runs = [];
  let meta;
  for (let i = 0; i < n; i++) {
    const s = await studio.open({ scene: sceneWith(e2e.scenes[sceneKey]) });
    const gpu = await s.gpu();
    assertRealWebGPU(gpu);
    meta = {
      browser: s.browserVersion,
      adapter: `${gpu.adapter.vendor}/${gpu.adapter.architecture}`,
      url: `http://localhost:${e2e.port}${s.url}`,
      scene: e2e.scenes[sceneKey],
    };
    runs.push(await measure(s, i));
  }
  return { runs, meta, update: isUpdateRun(testInfo) };
}

test('E9 gommage gövde imzası: gövde yaması RGB (K10)', async ({ studio }, testInfo) => {
  const { runs, meta, update } = await runSignature(studio, testInfo, 'face', async (s, i) => {
    const { img } = await s.shot(`E9-popup-${i}`);
    const tp = e2e.thresholds.torsoPatch;
    return stats(img, rect(0.5, T.torsoY, tp, tp)).mean;
  });
  const avg = [0, 1, 2].map((c) => round(runs.reduce((a, r) => a + r[c], 0) / runs.length));
  console.log(`[E9] gövde RGB=${avg} (tekrar=${runs.length}, ${runs.map((r) => r.map((v) => v.toFixed(1))).join(' ; ')})`);
  if (update) {
    const spread = [0, 1, 2].map((c) => round(Math.max(...runs.map((r) => r[c])) - Math.min(...runs.map((r) => r[c]))));
    const p = writeBaseline('gommage-body', { meta, values: { bodyRgb: avg }, tolerance: { rgb: e2e.tolerances.bodyColor }, repeats: runs.length, spread: { rgb: spread } });
    console.log(`[E9] baseline yazıldı: ${p} yayılım=${spread}`);
    return;
  }
  const b = readBaseline('gommage-body', { adapter: meta.adapter, testInfo });
  for (let c = 0; c < 3; c++) {
    expect(Math.abs(avg[c] - b.degerler.bodyRgb[c]), `kanal ${'RGB'[c]}: ölçülen ${avg[c]} baseline ${b.degerler.bodyRgb[c]}`).toBeLessThanOrEqual(b.tolerans.rgb);
  }
});

test('E10 gommage parçacık imzası: silüet dışı bantta yanan piksel sayısı (K11)', async ({ studio }, testInfo) => {
  const { runs, meta, update } = await runSignature(studio, testInfo, 'particles', async (s, i) => {
    await s.page.waitForTimeout(e2e.thresholds.particleSettleMs);
    const { img } = await s.shot(`E10-popup-${i}`);
    const band = outsideBand(img.w, img.h, e2e.thresholds.particleBand);
    return countInBand(img, band, e2e.thresholds.particleLevel);
  });
  const mean = runs.reduce((a, v) => a + v, 0) / runs.length;
  console.log(`[E10] eşik üstü piksel sayıları=${runs} ortalama=${round(mean, 1)}`);
  for (const v of runs) expect(v, 'parçacık bandında yeterli piksel yok').toBeGreaterThanOrEqual(e2e.thresholds.particleMin);
  if (update) {
    const spread = Math.max(...runs) - Math.min(...runs);
    const half = Math.max(e2e.tolerances.particleSpreadFactor * spread, e2e.tolerances.particleMinRel * mean);
    const p = writeBaseline('gommage-particles', {
      meta, values: { count: round(mean, 1), runs }, tolerance: { count: round(half, 1) }, repeats: runs.length, spread: { count: spread },
    });
    console.log(`[E10] baseline yazıldı: ${p} ±${round(half, 1)}`);
    return;
  }
  const b = readBaseline('gommage-particles', { adapter: meta.adapter, testInfo });
  expect(Math.abs(runs[0] - b.degerler.count), `ölçülen ${runs[0]}, baseline ${b.degerler.count} ±${b.tolerans.count}`).toBeLessThanOrEqual(b.tolerans.count);
});

test('E11 Silüet Işığı imzası: gövde kenarı profili (K12)', async ({ studio }, testInfo) => {
  const offs = e2e.thresholds.glowOffsets;
  const th = e2e.thresholds;
  const { runs, meta, update } = await runSignature(studio, testInfo, 'glowStatic', async (s, i) => {
    const { img } = await s.shot(`E11-popup-${i}`);
    const g = geometry(img.w, img.h);
    const y = Math.round(g.torsoRowY);
    return offs.map((o) => {
      const x = Math.round(g.torsoEdgeX(o));
      const r = { x0: x / img.w, x1: (x + 1) / img.w, y0: (y - th.glowRowsHalf) / img.h, y1: (y + th.glowRowsHalf + 1) / img.h };
      const st = stats(img, r);
      return { off: o, rgb: st.mean.map((v) => round(v)), max: st.max };
    });
  });
  const prof = offs.map((o, k) => ({ off: o, rgb: [0, 1, 2].map((c) => round(runs.reduce((a, r) => a + r[k].rgb[c], 0) / runs.length)), max: Math.max(...runs.map((r) => r[k].max)) }));
  console.log(`[E11] profil: ${prof.map((p) => `${p.off}→${p.rgb}`).join(' | ')}`);

  // Yapısal kontroller (baseline'dan bağımsız)
  const L = (k) => luma709(...prof[k].rgb);
  const [a, b, c] = th.glowOutwardIdx;
  expect(L(a), `hâle tekdüze azalmıyor: ${L(a)} > ${L(b)} > ${L(c)}`).toBeGreaterThan(L(b));
  expect(L(b)).toBeGreaterThan(L(c));
  expect(prof[th.glowFarIdx].max, 'uzak ofsette ışık kalmış (maks. kanal)').toBe(0);
  const [R, G, B] = prof[th.glowContourIdx].rgb;
  expect(R > G && G > B, `kontur rengi R>G>B değil: ${R},${G},${B}`).toBe(true);

  if (update) {
    const spread = prof.map((p, k) => [0, 1, 2].map((c) => round(Math.max(...runs.map((r) => r[k].rgb[c])) - Math.min(...runs.map((r) => r[k].rgb[c])))));
    const p = writeBaseline('silhouette-glow', { meta, values: { offsets: offs, rgb: prof.map((q) => q.rgb) }, tolerance: { rgb: e2e.tolerances.color }, repeats: runs.length, spread: { rgb: spread } });
    console.log(`[E11] baseline yazıldı: ${p}`);
    return;
  }
  const base = readBaseline('silhouette-glow', { adapter: meta.adapter, testInfo });
  prof.forEach((p, k) => {
    for (let ch = 0; ch < 3; ch++) {
      expect(Math.abs(p.rgb[ch] - base.degerler.rgb[k][ch]), `ofset ${p.off} kanal ${'RGB'[ch]}: ${p.rgb[ch]} baseline ${base.degerler.rgb[k][ch]}`).toBeLessThanOrEqual(base.tolerans.rgb);
    }
  });
});

test('E12 baseline disiplini: eksik dosya düşürür, üst veri dolu (K13)', async ({}, testInfo) => {
  // Eksik baseline normal koşuda hata verir (sessizce yazmaz)
  expect(() => readBaseline('yok-boyle-bir-baseline')).toThrow(/Baseline yok/);
  expect(baselinePath('yok-boyle-bir-baseline').includes('baselines')).toBe(true);
  if (isUpdateRun(testInfo)) return; // update koşusunda dosyalar henüz bu koşuda yazılıyor
  for (const name of ['gommage-body', 'gommage-particles', 'silhouette-glow']) {
    const doc = readBaseline(name);
    expect(missingFields(doc), `${name}.json eksik alanlar`).toEqual([]);
  }
});
