// F8 beden efektleri e2e (T12): E86 boş/maskesiz sıfır ışık, E88-E90 F2 baseline imzaları, E91 yüz koruma (5 efekt), E93 verifyNoise,
// E100 5 efekt duman + trigger/reset, E101 postfx kapsamı. Sentetik gövde (test.vision.setSyntheticBody). chromium + electron.
// Eşikler e2e.config.js `body`; baseline'lar legacy/app/test/baselines'tan OKUNUR (K1).
import { test, expect } from './helpers/studio.js';
import { pollOut, readOut, expectPureBlack, round } from './helpers/scene.js';
import { pollUntil } from './helpers/vision.js';
import { stats, rect, whole, cornerPatches, linearLuma709 } from './helpers/pixels.js';
import { geometry, outsideBand, countInBand, readLegacyBaseline, noBloom } from './helpers/body.js';
import { recordMetric } from './helpers/metrics.js';
import { assertRealWebGPU } from './helpers/gpu.js';
import { config } from '../../src/config.js';
import { e2e } from './e2e.config.js';

const B = e2e.body;
const T = config.mask.testShape;
// K1 baseline'ları Chromium'da alındı ve bloom'suz sahne ister: bloom'u kapatan config.js yönlendirmesi (context.route) Electron'da uygulanmıyor.
const KSKIP = 'K1 baseline imzaları yalnız Chromium (Electron bağlamında config.js yönlendirmesi yok; bloom kapatılamıyor)';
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

  test('E88 gommage gövde imzası: gövde yaması RGB, F2 baseline ±3 (K1)', async ({ studio }, testInfo) => {
    test.skip(studio.isElectron, KSKIP);
    const s = await studio.open({ projector: true, prepare: noBloom });
    await s.api.addNode(B.scenes.gommageBody.operator, B.scenes.gommageBody.params);
    await synth(s);
    const { img } = await lit(s);
    await s.api.frames(5);
    const shot = await s.shot('E88-gommage-govde', 'projector');
    const mean = stats(shot.img, rect(0.5, T.torsoY, B.torsoPatch, B.torsoPatch)).mean.map((v) => round(v));
    const base = readLegacyBaseline('gommage-body');
    const tol = Math.max(base.tolerans.rgb, B.tol.bodyRgb);
    console.log(`[e2e] E88 gövde RGB ${mean} baseline ${base.degerler.bodyRgb} ±${tol}`);
    recordMetric(`${tag(studio)}.E88`, { rgb: mean, baseline: base.degerler.bodyRgb });
    testInfo.annotations.push({ type: 'baseline-sapma', description: `rgb ${mean.map((v, c) => round(v - base.degerler.bodyRgb[c]))}` });
    for (let c = 0; c < 3; c++) expect(Math.abs(mean[c] - base.degerler.bodyRgb[c]), `kanal ${'RGB'[c]}: ${mean[c]} baseline ${base.degerler.bodyRgb[c]}`).toBeLessThanOrEqual(tol);
    expect(img.w).toBeGreaterThan(0);
  });

  test('E89 gommage parçacık imzası: silüet dışı bant piksel sayısı (K1)', async ({ studio }, testInfo) => {
    test.skip(studio.isElectron, KSKIP);
    const s = await studio.open({ projector: true, prepare: noBloom });
    await s.api.addNode(B.scenes.gommageParticles.operator, B.scenes.gommageParticles.params);
    await synth(s);
    await s.page.waitForTimeout(B.particleSettleMs);
    const { img } = await s.shot('E89-gommage-parcacik', 'projector');
    const n = countInBand(img, outsideBand(img.w, img.h, B.particleBand), B.particleLevel);
    const base = readLegacyBaseline('gommage-particles');
    console.log(`[e2e] E89 parçacık bandı piksel ${n} baseline ${base.degerler.count} ±${base.tolerans.count}`);
    recordMetric(`${tag(studio)}.E89`, { count: n, baseline: base.degerler.count });
    testInfo.annotations.push({ type: 'baseline-sapma', description: `count ${n} vs ${base.degerler.count}` });
    expect(n, 'parçacık bandında yeterli piksel').toBeGreaterThanOrEqual(B.particleMin);
    expect(Math.abs(n - base.degerler.count)).toBeLessThanOrEqual(base.tolerans.count);
  });

  test('E90 silhouetteGlow imzası: 6 ofsette RGB, F2 baseline ±2 (K1)', async ({ studio }, testInfo) => {
    test.skip(studio.isElectron, KSKIP);
    const s = await studio.open({ projector: true, prepare: noBloom });
    await s.api.addNode(B.scenes.glow.operator, B.scenes.glow.params);
    await synth(s);
    await lit(s);
    await s.api.frames(5);
    const { img } = await s.shot('E90-glow', 'projector');
    const g = geometry(img.w, img.h);
    const y = Math.round(g.torsoRowY);
    const prof = B.glowOffsets.map((o) => {
      const x = Math.round(g.torsoEdgeX(o));
      const r = { x0: x / img.w, x1: (x + 1) / img.w, y0: (y - B.glowRowsHalf) / img.h, y1: (y + B.glowRowsHalf + 1) / img.h };
      const st = stats(img, r);
      return { off: o, rgb: st.mean.map((v) => round(v)), max: st.max };
    });
    const base = readLegacyBaseline('silhouette-glow');
    const tol = Math.max(base.tolerans.rgb, B.tol.glowRgb);
    console.log(`[e2e] E90 profil ${prof.map((p) => `${p.off}→${p.rgb}`).join(' | ')}`);
    let worst = 0;
    prof.forEach((p, k) => p.rgb.forEach((v, c) => { worst = Math.max(worst, Math.abs(v - base.degerler.rgb[k][c])); }));
    recordMetric(`${tag(studio)}.E90`, { profile: prof.map((p) => p.rgb), worst });
    testInfo.annotations.push({ type: 'baseline-sapma', description: `en büyük ${round(worst)} (tol ${tol})` });
    prof.forEach((p, k) => {
      for (let c = 0; c < 3; c++) expect(Math.abs(p.rgb[c] - base.degerler.rgb[k][c]), `ofset ${p.off} ${'RGB'[c]}: ${p.rgb[c]} baseline ${base.degerler.rgb[k][c]}`).toBeLessThanOrEqual(tol);
    });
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

  test('E93 gommage verifyNoise: CPU/GPU gürültü ≤ 3e-4, iki parametre seti (K6)', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    const id = await s.api.addNode('gommage');
    await synth(s);
    await s.api.frames(5);
    for (const [i, set] of B.noiseParamSets.entries()) {
      for (const [k, v] of Object.entries(set)) await s.api.setParam(id, k, v);
      await s.api.frames(3);
      const r = await s.page.evaluate((nid) => window.studio.test.operators.verify(nid), id);
      console.log(`[e2e] E93 set ${i} verifyNoise: ${JSON.stringify(r)}`);
      recordMetric(`${tag(studio)}.E93.set${i}`, { result: r });
      expect(r, 'verifyNoise sonucu (null: düğüm hazır değil/doğrulama yok)').not.toBeNull();
      const err = typeof r === 'number' ? r : (r.maxErr ?? r.max ?? r.maxError ?? r.err);
      expect(Number.isFinite(err), `hata sayısı çözülemedi: ${JSON.stringify(r)}`).toBe(true);
      expect.soft(err, `verifyNoise set ${i} ${JSON.stringify(set)}`).toBeLessThanOrEqual(B.verifyNoiseMax);
    }
  });

  test('E100 5 efekt duman: görünür, trigger/reset, kaldırınca dispose, geçersiz kimlik (K23, K24)', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    await synth(s);
    for (const id of B.effects) {
      const n = await s.api.addNode(id);
      const r = await lit(s);
      expect(r.ok, `${id}: gövde bölgesinde ışık yok`).toBe(true);
      await s.shot(`E100-${id}`, 'projector');
      await s.api.removeNode(n);
      await s.api.frames(3);
      const out = await readOut(s);
      expect(stats(out, rect(0.5, T.torsoY, B.torsoPatch, B.torsoPatch)).max, `${id}: kaldırılınca ışık sürüyor`).toBe(0);
    }
    expect(await s.page.evaluate(() => window.studio.commands.trigger('yok-boyle-bir-dugum')), 'geçersiz kimlik trigger').toBeFalsy();
    expect(await s.page.evaluate(() => window.studio.commands.reset('yok-boyle-bir-dugum')), 'geçersiz kimlik reset').toBeFalsy();
    // K23: trigger → evre değişir, reset → başa döner
    const g = await s.api.addNode('gommage', B.scenes.gommageBody.params);
    await s.api.frames(5);
    const ph = (id) => s.page.evaluate((i) => window.studio.test.phase(i), id);
    const p0 = await ph(g);
    expect(await s.page.evaluate((i) => window.studio.commands.trigger(i), g), 'trigger kabul').toBe(true);
    const p1 = (await pollUntil(s.page, (a) => window.studio.test.phase(a.id) !== a.p0, { id: g, p0 }, { timeoutMs: 3_000 })).value;
    console.log(`[e2e] E100 evre: ${JSON.stringify(p0)} → trigger → ${JSON.stringify(await ph(g))}`);
    expect(p1, 'trigger sonrası evre değişmedi').toBeTruthy();
    expect(await s.page.evaluate((i) => window.studio.commands.reset(i), g), 'reset kabul').toBe(true);
    await s.api.frames(3);
    expect(await ph(g), 'reset başa döndürür').toBe(p0);
  });

  test('E99b 5 efekt tek tek: Chromium FPS ≥ 30 (K17)', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    await synth(s);
    for (const id of B.effects) {
      const n = await s.api.addNode(id);
      await s.api.frames(30);
      const f = await s.page.evaluate((ms) => new Promise((res) => { const f0 = window.studio.test.frames; const t0 = performance.now(); setTimeout(() => res(((window.studio.test.frames - f0) * 1000) / (performance.now() - t0)), ms); }), B.fpsSampleMs);
      console.log(`[e2e] E99b ${id}: ${round(f, 1)} FPS`);
      recordMetric(`${tag(studio)}.E99b.${id}`, { fps: round(f, 1) });
      expect.soft(f, `${id} FPS`).toBeGreaterThanOrEqual(B.effectFpsMin);
      await s.api.removeNode(n);
    }
  });

  test('E101 postfx kapsamı: beden yokken şekil çıktısı aynı; beden + bloom köşe 0 (K14)', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    const sh = e2e.scenes.shape;
    await s.api.addNode(sh.operator, sh.params);
    const a = await pollOut(s, (i) => whole(i).max > 200);
    expect(a.ok).toBe(true);
    const frames0 = await s.page.evaluate(() => window.studio.test.postfxFrames ?? null);
    await s.api.frames(3);
    const b = await readOut(s);
    // beden yok → postfx devrede değil: yumuşak hale yok, köşe 0 ve iki okuma aynı
    for (const c of cornerPatches()) expect(stats(b, c).max).toBe(0);
    let diff = 0;
    for (let i = 0; i < a.img.data.length; i++) diff = Math.max(diff, Math.abs(a.img.data[i] - b.data[i]));
    expect(diff, 'beden operatörü yokken çıktı kareden kareye sabit').toBeLessThanOrEqual(1);
    void frames0;
    // beden + bloom (varsayılan açık): köşeler 0; hale sınırı
    await synth(s);
    await s.api.addNode('silhouetteGlow');
    const m = await lit(s);
    await s.api.frames(5);
    const img = await readOut(s);
    for (const c of cornerPatches()) expect(stats(img, c).max, `${c.name} köşe (blackFloor)`).toBe(0);
    await s.shot('E101-beden-bloom', 'projector');
    expect(m.ok).toBe(true);
  });
});
