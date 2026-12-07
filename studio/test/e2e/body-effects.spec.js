// F8 beden efektleri e2e (T12): E86 boş/maskesiz sıfır ışık, E88-E90 F2 baseline imzaları, E91 yüz koruma (5 efekt), E93 verifyNoise,
// E100 5 efekt duman + trigger/reset, E101 postfx kapsamı. Sentetik gövde (test.vision.setSyntheticBody). chromium + electron.
// Eşikler e2e.config.js `body`; baseline'lar legacy/app/test/baselines'tan OKUNUR (K1).
import { test, expect } from './helpers/studio.js';
import { pollOut, readOut, expectPureBlack, round } from './helpers/scene.js';
import { stats, rect, whole, cornerPatches, linearLuma709 } from './helpers/pixels.js';
import { geometry, noBloom } from './helpers/body.js';
import { recordMetric } from './helpers/metrics.js';
import { assertRealWebGPU } from './helpers/gpu.js';
import { config } from '../../src/config.js';
import { e2e } from './e2e.config.js';

const B = e2e.body;
const T = config.mask.testShape;
const tag = (studio) => (studio.isElectron ? 'electron' : 'chromium');
const synth = (s, shape = true) => s.page.evaluate((x) => window.studio.test.vision.setSyntheticBody(x), shape);
/** Gövde ışığı yanana dek (gövde yaması maks. kanal > litLevel) bekler. */
const lit = (s, which = 'projector', pred) => pollOut(s, pred ?? ((i) => whole(i).max > e2e.thresholds.litLevel), { which, maxFrames: 30 });

/** Bölgede `level` üstü piksellerin ortalama lineer luma'sı ve sayısı (kenar-yalnız efektlerde gövde yaması karanlık kalır). */
function litMean(img, region, level) {
  let n = 0, sum = 0, max = 0;
  const x0 = Math.max(0, Math.floor(region.x0 * img.w)), x1 = Math.min(img.w - 1, Math.ceil(region.x1 * img.w) - 1);
  const y0 = Math.max(0, Math.floor(region.y0 * img.h)), y1 = Math.min(img.h - 1, Math.ceil(region.y1 * img.h) - 1);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = (y * img.w + x) * 4;
      const m = Math.max(img.data[i], img.data[i + 1], img.data[i + 2]);
      if (m > max) max = m;
      if (m <= level) continue;
      n++;
      sum += linearLuma709(img.data[i], img.data[i + 1], img.data[i + 2]);
    }
  }
  return { n, mean: n ? sum / n : 0, max };
}

/**
 * Yüz çekirdeği (lineer luma ortalaması) / gövde kutusundaki yanan piksellerin lineer luma ortalaması. Gövde kutusu torso
 * elipsinin sınır kutusudur; yalnız kenar ışığı veren efektlerde (glow, hologram vb.) gövde yaması karanlık kalacağından
 * referans yanan pikseller alınır. Pozitif kontrol: yanan piksel sayısı ve maks. kanal.
 */
async function faceRatio(s, label) {
  const { img } = await lit(s, 'projector', (i) => litMean(i, torsoBox(i), e2e.thresholds.litLevel).n >= B.litPixelsMin);
  const g = geometry(img.w, img.h);
  const core = stats(img, g.faceEllipse(B.faceCoreScale));
  const ref = litMean(img, torsoBox(img), e2e.thresholds.litLevel);
  const ratio = ref.mean > 0 ? core.linLuma / ref.mean : NaN;
  console.log(`[e2e] ${label}: yüz lin ${core.linLuma.toFixed(4)} referans lin ${ref.mean.toFixed(4)} (${ref.n} piksel, maks ${ref.max}) oran ${ratio.toFixed(4)}`);
  return { img, ratio, core, ref };
}
/** A/B: baş çekirdeği lineer luma, N kare ortalaması. A: elips başta (sentetik yüz); B: aynı boyutta uzak köşede (setFace). */
async function dimAB(s) {
  const mean = async () => {
    let sum = 0;
    for (let i = 0; i < B.abFrames; i++) {
      const img = await readOut(s);
      sum += stats(img, geometry(img.w, img.h).faceEllipse(B.faceCoreScale)).linLuma;
    }
    return sum / B.abFrames;
  };
  const sv = config.safety.vision;
  const rx = 2 * T.headR * sv.scaleX; // dünya birimi (dikey [-1,1])
  await s.page.evaluate(() => window.studio.test.setFace(null));
  await s.api.frames(3);
  const a = await mean();
  await s.page.evaluate((e) => window.studio.test.setFace(e), { cx: B.abFar.cx, cy: B.abFar.cy, rx, ry: rx * sv.aspectY });
  await s.api.frames(3);
  const b = await mean();
  await s.page.evaluate(() => window.studio.test.setFace(null));
  return { a, b, dimming: b > 0 ? 1 - a / b : NaN };
}
const torsoBox = (img) => rect(0.5, T.torsoY, (2 * T.torsoRx) / (img.w / img.h), 2 * T.torsoRy);

test.describe('F8 beden efektleri', () => {
  test('E86 maske yokken beden efekti ve boş sahne: tüm pikseller 0 (K13, K15)', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    assertRealWebGPU(await s.gpu());
    await readOut(s);
    expectPureBlack((await pollOut(s, () => true)).img, 'boş sahne, kamera kapalı');
    for (const id of B.effects) {
      const n = await s.api.addNode(id);
      await s.api.frames(3);
      expectPureBlack(await readOut(s), `${id}: maske yok`);
      await s.api.removeNode(n);
    }
  });

  for (const bloom of [false, true]) {
    test(`E91 yüz koruma, 5 efekt, bloom ${bloom ? 'açık' : 'kapalı'}: yüz/gövde lineer ≤ ${bloom ? B.faceRatioBloomMax : B.faceRatioMax} (K2, K15)`, async ({ studio }) => {
      const s = await studio.open({ projector: true, prepare: bloom ? undefined : noBloom });
      const max = bloom ? B.faceRatioBloomMax : B.faceRatioMax;
      await synth(s);
      for (const id of B.effects) {
        const params = id === 'gommage' ? B.scenes.gommageBody.params : id === 'silhouetteGlow' ? B.scenes.glow.params : undefined;
        const n = await s.api.addNode(id, params);
        const m = await faceRatio(s, `E91 ${id} bloom=${bloom}`);
        recordMetric(`${tag(studio)}.E91.${id}.${bloom ? 'bloom' : 'plain'}`, { ratio: round(m.ratio, 4), refLin: round(m.ref.mean, 4), litPx: m.ref.n });
        await s.shot(`E91-${id}-${bloom ? 'bloom' : 'duz'}`, 'projector');
        expect(m.ref.max, `${id}: gövde kutusunda ışık yok (test boş geçmesin)`).toBeGreaterThanOrEqual(B.torsoLumaMin);
        expect(m.ref.n, `${id}: yanan piksel sayısı`).toBeGreaterThanOrEqual(B.litPixelsMin);
        if (B.abEffects.includes(id)) {
          // K2 ölçüt değişikliği (kullanıcı kararı): hologram/cyberScan desenli ve animasyonlu; baş bölgesi gövde ortalamasından
          // doğal olarak farklı (legacy'de de aynı: cyberScan 0,01–0,40 salınır), yüz/gövde oranı kısmayı ölçmez. Bu ikisi için
          // A/B: aynı baş çekirdeği, elips başta (A) ve aynı boyutta uzak köşede (B); N kare ortalaması; kısma = 1 − A/B ≥ %85
          // (tolerans ≥ 0,80). Yüz koruma kapatılmaz: yalnız mevcut test yüz kaynağı (setFace) elipsi taşır.
          const ab = await dimAB(s);
          console.log(`[e2e] E91 ${id} bloom=${bloom} A/B: A ${ab.a.toFixed(4)} B ${ab.b.toFixed(4)} kısma ${(ab.dimming * 100).toFixed(1)}%`);
          recordMetric(`${tag(studio)}.E91.${id}.${bloom ? 'bloom' : 'plain'}.ab`, { a: round(ab.a, 4), b: round(ab.b, 4), dimming: round(ab.dimming, 4) });
          expect.soft(ab.b, `${id}: B'de baş çekirdeği ışıklı olmalı (pozitif kontrol)`).toBeGreaterThan(0);
          expect.soft(ab.dimming, `${id}: yüz bölgesi kısma oranı (bloom ${bloom})`).toBeGreaterThanOrEqual(B.dimMin);
        } else {
          expect.soft(m.ratio, `${id}: yüz/gövde oranı (bloom ${bloom})`).toBeLessThanOrEqual(max);
        }
        if (bloom) for (const c of cornerPatches()) expect(stats(m.img, c).max, `${id}: ${c.name} köşe`).toBe(0);
        await s.api.removeNode(n);
      }
    });
  }

});
