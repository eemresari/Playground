// E17, E18 (K14, K15): Shadertoy çevirisi (Grid Glow, CC0). İki projede.
import { test, expect } from './helpers/studio.js';
import { sceneWith } from './helpers/seed.js';
import { assertRealWebGPU } from './helpers/gpu.js';
import { faceRatioOf, expectCornersBlack, torsoPatchAt, report, sampleFps } from './helpers/f3.js';
import { compare } from '../../src/effects/gridGlow/config.js';
import { e2e } from './e2e.config.js';

test('E17 Shadertoy çevirisi: GLSL ↔ TSL ham piksel farkı (K14)', async ({ studio }, testInfo) => {
  const s = await studio.openPage('/test/e2e/pages/shader-compare.html');
  const result = await s.page.evaluate(() => window.shaderCompare.ready);
  expect(result.error, `karşılaştırma sayfası hata verdi: ${result.error}`).toBeUndefined();
  expect(result.backend, 'karşılaştırma WebGPU backend olmalı (sessiz WebGL düşüşü olmamalı)').toBe('webgpu');
  const adapter = await s.page.evaluate(async () => { const a = await navigator.gpu?.requestAdapter(); return { arch: a?.info?.architecture ?? '', fallback: a?.info?.isFallbackAdapter ?? a?.isFallbackAdapter ?? null }; });
  expect(adapter.arch, 'yazılımsal adaptör (SwiftShader)').not.toBe('swiftshader');
  expect(adapter.fallback).not.toBe(true);
  await testInfo.attach('shader-compare', { body: await s.page.screenshot(), contentType: 'image/png' });

  const th = compare.thresholds;
  expect(result.times.length, 'iTime örnek sayısı').toBe(compare.times.length);
  const rows = [];
  for (const t of result.times) {
    rows.push({ iTime: t.iTime, meanPerChannel: t.meanPerChannel.map((v) => +v.toFixed(3)), mean: +t.mean.toFixed(3), p99: t.p99, max: t.max, refMean: +t.refMean.toFixed(1) });
    // pozitif kontrol: referans (GLSL) görüntüsü boş değil
    expect(t.refMean, `iTime=${t.iTime}: GLSL çıktısı ortalaması ${t.refMean.toFixed(2)} (boş görüntü, karşılaştırma anlamsız)`).toBeGreaterThanOrEqual(e2e.thresholds.shadertoy.refMeanMin);
    for (const [c, v] of t.meanPerChannel.entries()) expect(v, `iTime=${t.iTime} kanal ${'RGB'[c]} ort. mutlak fark`).toBeLessThanOrEqual(th.meanMax);
    expect(t.p99, `iTime=${t.iTime} piksel başına maks. kanal farkının %99'u`).toBeLessThanOrEqual(th.p99Max);
    expect(t.max, `iTime=${t.iTime} en büyük kanal farkı (x=${t.maxAt.x}, y=${t.maxAt.y})`).toBeLessThanOrEqual(th.maxMax);
  }
  const worst = { mean: Math.max(...rows.map((r) => r.mean)), meanChannelMax: Math.max(...rows.flatMap((r) => r.meanPerChannel)), p99: Math.max(...rows.map((r) => r.p99)), max: Math.max(...rows.map((r) => r.max)) };
  report(testInfo, 'E17_shadertoyDiff', { size: result.size, thresholds: th, worst, times: rows });
});

test('E18 Grid Glow efekti: köşeler 0, yüz oranı, gövde ışığı (K15)', async ({ studio }, testInfo) => {
  const s = await studio.open({ scene: sceneWith(e2e.scenes.gridGlow) });
  assertRealWebGPU(await s.gpu());
  await s.loopAlive();
  const { img } = await s.shot('E18-popup');
  const body = torsoPatchAt(img);
  console.log(`[E18] gövde luma=${body.luma.toFixed(1)} rgb=${body.mean.map((v) => v.toFixed(1))}`);
  expect(body.luma, `gövde yaması luma ${body.luma.toFixed(1)}: ışık çizilmemiş, siyah sonuç anlamsız`).toBeGreaterThanOrEqual(e2e.thresholds.shadertoy.torsoLumaMin);
  expectCornersBlack(img, 'E18');
  const { ratio, core } = faceRatioOf(img);
  console.log(`[E18] yüz luma=${core.luma.toFixed(2)} lineer oran=${ratio.toFixed(4)}`);
  expect(ratio, 'yüz/gövde lineer luma oranı (bloom açık)').toBeLessThanOrEqual(e2e.thresholds.shadertoy.faceRatioMax);
  const f = await sampleFps(s.page);
  report(testInfo, 'E18_gridGlow', { faceRatio: +ratio.toFixed(4), torsoLuma: +body.luma.toFixed(1), fps: +f.fps.toFixed(1), frameMs: +f.frameMs.toFixed(3) });
});
