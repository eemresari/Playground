// E1, E2, E2b, E3 (F2-plan §3.2): konsol, WebGPU backend, satır yönü, FPS.
import { test, expect } from './helpers/studio.js';
import { assertRealWebGPU } from './helpers/gpu.js';
import { geometry, halfToFloat } from './helpers/pixels.js';
import { config } from '../../src/config.js';
import { e2e } from './e2e.config.js';
import { sceneWith } from './helpers/seed.js';
import { recordMetric } from './helpers/f3.js';

test('E1 varsayılan sahne açılır, popup açılır, konsol temiz (K4)', async ({ studio }) => {
  // Uygulamanın kendi varsayılan sahnesi (sahne kaydı yok), ?testmask=1; open() ready + settleMs bekler
  const s = await studio.open({});
  await s.page.waitForTimeout(e2e.waits.settleMs);
  expect(s.errors, 'console.error / pageerror').toEqual([]);
  expect(await s.page.evaluate(() => window.gommage.engine.output.connected)).toBe(true);
  await s.shot('E1-popup');
});

test('E2 gerçek WebGPU backend (K3)', async ({ studio }, testInfo) => {
  const s = await studio.open({ popup: false, settleMs: 0 });
  const info = await s.gpu();
  testInfo.annotations.push({ type: 'adapter', description: JSON.stringify(info) });
  console.log(`[E2] adapter=${JSON.stringify(info.adapter)} backend=${info.backend} tarayıcı=${s.browserVersion}`);
  assertRealWebGPU(info);
});

test('E2b satır yönü: PNG ve readRenderTargetPixelsAsync yedeğinde baş üstte', async ({ studio }) => {
  const s = await studio.open({ scene: sceneWith(e2e.scenes.glowStatic) });
  const { img } = await s.shot('E2b-popup');
  const g = geometry(img.w, img.h);
  const headTop = config.mask.testShape.headY - config.mask.testShape.headR;
  const lo = (headTop - e2e.thresholds.orientationSlack) * img.h;
  const hi = (headTop + e2e.thresholds.orientationSlack) * img.h;
  const col = Math.round(img.w * g.head.cx);

  // 1) PNG: orta sütunda ilk yanan satır
  let first = -1;
  for (let y = 0; y < img.h; y++) {
    const i = (y * img.w + col) * 4;
    if (Math.max(img.data[i], img.data[i + 1], img.data[i + 2]) > e2e.thresholds.litLevel) { first = y; break; }
  }
  expect(first, 'PNG: orta sütunda yanan piksel yok').toBeGreaterThanOrEqual(0);
  expect(first, `PNG ilk yanan satır ${first} beklenen [${lo.toFixed(0)}, ${hi.toFixed(0)}]`).toBeGreaterThanOrEqual(lo);
  expect(first).toBeLessThanOrEqual(hi);

  // 2) yedek: engine.rt (HalfFloat, lineer) → Uint16Array; satır 0 = üst olmalı
  const rt = await s.page.evaluate(async () => {
    const e = window.gommage.engine, t = e.rt;
    const d = await e.renderer.readRenderTargetPixelsAsync(t, 0, 0, t.width, t.height);
    return { w: t.width, h: t.height, type: t.texture.type, data: Array.from(d) };
  });
  expect(rt.data.length).toBe(rt.w * rt.h * 4);
  const c = Math.round(rt.w * g.head.cx);
  let firstRt = -1;
  for (let y = 0; y < rt.h; y++) {
    const i = (y * rt.w + c) * 4;
    const m = Math.max(halfToFloat(rt.data[i]), halfToFloat(rt.data[i + 1]), halfToFloat(rt.data[i + 2]));
    if (m > e2e.thresholds.litFloatLevel) { firstRt = y; break; }
  }
  const loRt = (headTop - e2e.thresholds.orientationSlack) * rt.h, hiRt = (headTop + e2e.thresholds.orientationSlack) * rt.h;
  expect(firstRt, `rt ilk yanan satır ${firstRt} beklenen [${loRt.toFixed(0)}, ${hiRt.toFixed(0)}]`).toBeGreaterThanOrEqual(loRt);
  expect(firstRt).toBeLessThanOrEqual(hiRt);
  console.log(`[E2b] PNG ilk satır=${first}/${img.h}, rt ilk satır=${firstRt}/${rt.h} (rt ${rt.w}x${rt.h}, type ${rt.type})`);
});

test('E3 döngü çalışıyor: fps > 0, frameMs güncelleniyor (K5)', async ({ studio }, testInfo) => {
  const s = await studio.open({});
  const a = await s.page.evaluate(() => window.gommage.engine.stats);
  expect(a.fps).toBeGreaterThan(0);
  // stats nesnesi frameMsUpdateMs içinde yenilenmeli (değer karşılaştırması değil: vsync'te frameMs birebir aynı çıkabilir)
  await s.loopAlive();
  // FPS örneklemesi (rapora, eşik yok: headless temsil etmez)
  const samples = [];
  const t0 = Date.now();
  while (Date.now() - t0 < e2e.waits.fpsSampleMs) {
    samples.push(await s.page.evaluate(() => { const st = window.gommage.engine.stats; return [st.fps, st.frameMs]; }));
    await s.page.waitForTimeout(e2e.waits.fpsPollMs);
  }
  const avg = (i) => samples.reduce((x, v) => x + v[i], 0) / samples.length;
  const msg = `fps=${avg(0).toFixed(1)} frameMs=${avg(1).toFixed(2)} (${samples.length} örnek, ${e2e.waits.fpsSampleMs} ms)`;
  testInfo.annotations.push({ type: 'fps', description: msg });
  console.log(`[E3] ${msg}`);
  recordMetric(testInfo.project.name, 'E3_fps5s', { fps: +avg(0).toFixed(2), frameMs: +avg(1).toFixed(3), samples: samples.length });
  expect(avg(0)).toBeGreaterThan(0);
});
