// E44 (ortak kısım) · ölçüm (K27, eşik değil: rapora; test-results/f5-metrics.json): komut gecikmesi (graph işlemleri,
// komut → görünür piksel) ve FPS (boş sahne, shape). chromium (headless, vsync yok) + electron (gerçek pencere).
// Yalnız "döngü canlı" sağlık denetimi yapılır; performans eşiği yok.
import { test, expect } from './helpers/studio.js';
import { sampleFrames, round } from './helpers/scene.js';
import { recordMetric } from './helpers/metrics.js';
import { e2e } from './e2e.config.js';
import { sf } from './helpers/surface.js';

test.describe('E44 ölçümler', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E44 FPS: boş sahne ve shape (projektör bağlı)', async ({ studio }) => {
    const proj = studio.isElectron ? 'electron' : 'chromium';
    const s = await studio.open({ projector: true });
    const hz = studio.isElectron ? await s.electron.app.evaluate(({ screen }) => screen.getPrimaryDisplay().displayFrequency) : null;
    const size = await s.projector.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio }));
    await s.api.frames(10);
    const empty = await sampleFrames(s);
    await s.api.addNode(e2e.scenes.shape.operator, e2e.scenes.shape.params);
    await s.api.frames(10);
    const shape = await sampleFrames(s);
    const r = {
      projector: size,
      displayFrequency: hz,
      empty: { fps: round(empty.fps, 1), frameMs: round(empty.frameMs, 3), frames: empty.frames },
      shape: { fps: round(shape.fps, 1), frameMs: round(shape.frameMs, 3), frames: shape.frames },
    };
    console.log(`[e2e] ${proj} FPS: ${JSON.stringify(r)}`);
    recordMetric(`${proj}.fps`, r);
    // Sağlık: döngü canlı (eşik değil; K27 yalnız ölçer)
    expect(empty.frames, 'boş sahnede kare çizilmeli').toBeGreaterThan(10);
    expect(shape.frames, 'shape ile kare çizilmeli').toBeGreaterThan(10);
    // F20a2 K12: 4 yüzey × 3 nesne, 1080p, kare süresi p95 ≤ 16,7 ms (CPU kare süresi: test.surfaces.frameMs; GPU süresi ölçülmez)
    if (!studio.isElectron) {
      await test.step('K12 4 yüzey × 3 nesne 1080p frameMs p95', async () => {
        const P = e2e.surface.perf;
        await s.projector.setViewportSize({ width: P.width, height: P.height });
        for (const id of Object.keys((await s.api.state()).nodes)) await s.api.removeNode(id);
        for (let k = 0; k < P.surfaces; k++) {
          const x0 = 0.04 + (k % 2) * 0.49, y0 = 0.05 + Math.floor(k / 2) * 0.48;
          const sid = await sf(s, 'add', { corners: [x0, y0, x0 + 0.43, y0 + 0.02, x0 + 0.41, y0 + 0.43, x0 + 0.02, y0 + 0.41], aspect: 1 });
          for (let j = 0; j < P.nodesEach; j++) {
            const id = await s.api.addNode('shape', { form: j === 1 ? 'ellipse' : 'rect', x: (j - 1) * 0.5, y: 0, width: 0.4, height: 0.4, color: ['#ff4020', '#20ff60', '#4080ff'][j] });
            await sf(s, 'assign', id, sid);
          }
        }
        await s.api.frames(30);
        const st = await sf(s, 'stats');
        const run = await s.page.evaluate(async (n) => {
          const t = window.studio.test, a = [];
          let last = t.frames;
          const f0 = t.frames, t0 = performance.now();
          while (a.length < n) {
            await new Promise((r) => requestAnimationFrame(r));
            if (t.frames !== last) { last = t.frames; a.push(t.surfaces.frameMs()); }
          }
          return { a, frames: t.frames - f0, ms: performance.now() - t0 };
        }, P.samples);
        const sorted = [...run.a].sort((x, y) => x - y);
        const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
        const mean = run.a.reduce((x, y) => x + y, 0) / run.a.length;
        const img = await s.api.readOutput('projector');
        const r = { size: `${img.width}x${img.height}`, stats: st, samples: run.a.length, meanMs: round(mean, 3), p95Ms: round(p95, 3), maxMs: round(sorted[sorted.length - 1], 3), fps: round((run.frames / run.ms) * 1000, 1) };
        console.log(`[e2e] K12 yüzey performansı: ${JSON.stringify(r)}`);
        recordMetric('chromium.surfacePerf', r);
        await s.shot('yuzey-k12-4x3', 'projector');
        expect(st.active, '4 yüzey etkin').toBe(P.surfaces);
        expect(img.width, 'program 1080p').toBe(P.width);
        expect(p95, `K12 frameMs p95 ≤ ${P.p95Ms} ms`).toBeLessThanOrEqual(P.p95Ms);
      });
    }
  });
});
