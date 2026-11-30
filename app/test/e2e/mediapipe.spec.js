// E13 (K6, K7): testmask'siz, sahte kamera: kamera 640×360, MediaPipe modeli yüklenir, segmentasyon akar. İki projede.
// ?testmask=1 segmentasyonu hiç çalıştırmaz; burada gerçek MediaPipe yolu (kamera → model → segFps) ölçülür.
import { test, expect } from './helpers/studio.js';
import { report } from './helpers/f3.js';
import { e2e } from './e2e.config.js';

test('E13 sahte kamera + MediaPipe: kamera, model, segFps/segMs (K6, K7)', async ({ studio }, testInfo) => {
  const th = e2e.thresholds.mediapipe;
  const s = await studio.open({ query: '', popup: false, settleMs: 0 });

  // K6: kamera çözünürlüğü th.cameraMs içinde
  await expect
    .poll(() => s.page.evaluate(() => window.gommage.engine.stats?.camera ?? ''), { timeout: th.cameraMs, message: `stats.camera ${th.cameraResolution} içermeli (${th.cameraMs} ms)` })
    .toContain(th.cameraResolution);

  // K7: model yüklendi, segmentasyon akıyor (th.modelMs içinde)
  await expect
    .poll(
      () => s.page.evaluate(() => { const st = window.gommage.engine.stats; return st.model !== '…' && st.segFps > 0 && st.segMs > 0; }),
      { timeout: th.modelMs, message: `model yüklenmeli, segFps > 0 ve segMs > 0 olmalı (${th.modelMs} ms)` },
    )
    .toBe(true);

  // Değerler: sampleMs boyunca stats örnekleri (500 ms'de bir yeni nesne) → medyan
  const rows = [];
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < th.sampleMs) {
    const st = await s.page.evaluate(() => { const x = window.gommage.engine.stats; return { id: x.fps + '|' + x.segFps, fps: x.fps, segFps: x.segFps, segMs: x.segMs, model: x.model, delegate: x.delegate, camera: x.camera, mask: x.mask, face: x.face, faceMs: x.faceMs }; });
    if (st.id !== last) { rows.push(st); last = st.id; }
    await s.page.waitForTimeout(e2e.waits.fpsPollMs / 2);
  }
  const med = (k) => { const v = rows.map((r) => r[k]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
  const last1 = rows[rows.length - 1];
  const out = { camera: last1.camera, model: last1.model, delegate: last1.delegate, face: last1.face, segFps: +med('segFps').toFixed(2), segMs: +med('segMs').toFixed(2), faceMs: +med('faceMs').toFixed(2), fps: +med('fps').toFixed(1), samples: rows.length };
  report(testInfo, 'E13_mediapipe', out);
  expect(out.segFps, 'segFps (medyan)').toBeGreaterThan(0);
  expect(out.segMs, 'segMs (medyan)').toBeGreaterThan(0);
  await s.loopAlive();
});
