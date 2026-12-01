// E14, E15, E16 (K12, K13): HTML Kaynak (WebGL iframe → WebGPU texture) beden üzerinde ışık. İki projede.
import { test, expect } from './helpers/studio.js';
import { sceneWith } from './helpers/seed.js';
import { assertRealWebGPU } from './helpers/gpu.js';
import { faceRatioOf, expectCornersBlack, torsoPatchAt, report } from './helpers/f3.js';
import { e2e } from './e2e.config.js';

/** Kaynak iframe çizmeye başladı mı (host sürümünde studioFrames her studioRender'da artar). */
const sourceRunning = () => {
  const f = document.querySelector('iframe[title="HTML Kaynak"]');
  return (f?.contentWindow?.studioFrames ?? 0) > 0;
};

async function openHtml(studio, sceneKey) {
  const s = await studio.open({ scene: sceneWith(e2e.scenes[sceneKey]) });
  assertRealWebGPU(await s.gpu());
  await s.page.waitForFunction(sourceRunning, null, { timeout: e2e.timeouts.ready });
  await s.loopAlive();
  return s;
}

test('E14 HTML Kaynak split: sol yama kırmızı, sağ yama mavi (K12a)', async ({ studio }) => {
  const s = await openHtml(studio, 'htmlSplit');
  const { img } = await s.shot('E14-popup');
  const h = e2e.thresholds.html;
  const left = torsoPatchAt(img, -h.patchOffset, h.patch).mean;
  const right = torsoPatchAt(img, +h.patchOffset, h.patch).mean;
  const f = (m) => m.map((v) => v.toFixed(1)).join(',');
  console.log(`[E14] sol yama RGB=${f(left)} | sağ yama RGB=${f(right)}`);
  expect(left[0], `sol yama R ${left[0].toFixed(1)} ≥ ${h.high}`).toBeGreaterThanOrEqual(h.high);
  expect(left[1], `sol yama G ${left[1].toFixed(1)} ≤ ${h.low}`).toBeLessThanOrEqual(h.low);
  expect(left[2], `sol yama B ${left[2].toFixed(1)} ≤ ${h.low}`).toBeLessThanOrEqual(h.low);
  expect(right[2], `sağ yama B ${right[2].toFixed(1)} ≥ ${h.high}`).toBeGreaterThanOrEqual(h.high);
  expect(right[0], `sağ yama R ${right[0].toFixed(1)} ≤ ${h.low}`).toBeLessThanOrEqual(h.low);
  expect(right[1], `sağ yama G ${right[1].toFixed(1)} ≤ ${h.low}`).toBeLessThanOrEqual(h.low);
});

test('E15 HTML Kaynak white: bloom açık köşeler 0, postfx kapalı yüz/gövde oranı (K12b, K12c)', async ({ studio }, testInfo) => {
  // (b) bloom açık: 4 köşe maks. kanal 0 (+ pozitif kontrol: gövde yanıyor)
  const a = await openHtml(studio, 'htmlWhiteBloom');
  const { img: bloom } = await a.shot('E15-bloom-popup');
  const bodyBloom = torsoPatchAt(bloom);
  expect(bodyBloom.luma, `bloom sahnesi gövde luma ${bodyBloom.luma.toFixed(1)}: ışık çizilmemiş, siyah sonuç anlamsız`).toBeGreaterThanOrEqual(e2e.thresholds.torsoLumaMin);
  expectCornersBlack(bloom, 'E15-bloom');

  // (c) postfx kapalı: yüz çekirdeği / gövde (lineer luma)
  const b = await openHtml(studio, 'htmlWhite');
  const { img } = await b.shot('E15-popup');
  const { ratio, core, torso } = faceRatioOf(img);
  console.log(`[E15] yüz luma=${core.luma.toFixed(2)} gövde luma=${torso.luma.toFixed(2)} lineer oran=${ratio.toFixed(4)}`);
  report(testInfo, 'E15_faceRatio', +ratio.toFixed(4));
  expect(torso.luma, 'gövde yaması luma').toBeGreaterThanOrEqual(e2e.thresholds.torsoLumaMin);
  expect(ratio, 'yüz/gövde lineer luma oranı').toBeLessThanOrEqual(e2e.thresholds.faceRatioMax);
});

test('E16 HTML Kaynak kopyalama maliyeti: 960×540 ve 1920×1080, 300 kare (K13, ölçüm)', async ({ studio }, testInfo) => {
  test.setTimeout(e2e.timeouts.measure);
  const s = await openHtml(studio, 'htmlMeasure');
  const res = await s.page.evaluate(() => window.gommage.layer('htmlSource').measureAll());
  const info = await s.gpu();
  const row = (r) => ({
    frames: r.frames, backend: r.backend, gpuTimestamp: r.gpuTimestamp, copyApi: r.copyApi,
    copyMs: { p50: +r.on.copyMs.p50.toFixed(3), p95: +r.on.copyMs.p95.toFixed(3), n: r.on.copyMs.n },
    updateMs: { off_p50: +r.off.updateMs.p50.toFixed(3), on_p50: +r.on.updateMs.p50.toFixed(3), on_p95: +r.on.updateMs.p95.toFixed(3) },
    gpuMs: r.gpuTimestamp ? { off_mean: +r.off.gpuMs.mean.toFixed(3), on_mean: +r.on.gpuMs.mean.toFixed(3), delta: +r.delta.gpuMsMean.toFixed(3), n: r.on.gpuMs.n } : null,
    frameMs: { off_mean: +r.off.frameMs.mean.toFixed(3), on_mean: +r.on.frameMs.mean.toFixed(3), delta: +r.delta.frameMsMean.toFixed(3), deltaPct: +r.delta.frameMsPct.toFixed(2), off_p95: +r.off.frameMs.p95.toFixed(3), on_p95: +r.on.frameMs.p95.toFixed(3) },
    sourceFps: +r.sourceFps.toFixed(1),
  });
  const out = { adapter: `${info.adapter.vendor}/${info.adapter.architecture}`, '960x540': row(res['540p']), '1920x1080': row(res['1080p']) };
  report(testInfo, 'E16_htmlSource', out);
  // Test düşürmez (K13: ölçüm); yalnız ölçümün gerçekten yapıldığını doğrular
  for (const k of ['540p', '1080p']) {
    expect(res[k].on.copyMs.n, `${k}: kopya örneği yok (copyExternalImageToTexture sarmalayıcısı çalışmadı)`).toBeGreaterThan(0);
    expect(res[k].on.frameMs.n, `${k}: kare ölçülmedi`).toBeGreaterThan(0);
  }
  const p50 = res['1080p'].on.copyMs.p50, pct = res['1080p'].delta.frameMsPct;
  testInfo.annotations.push({ type: 'K13-öneri', description: `1080p kopya p50 ${p50.toFixed(2)} ms (hedef ≤ 2), frameMs farkı %${pct.toFixed(1)} (hedef ≤ %10)` });
});
