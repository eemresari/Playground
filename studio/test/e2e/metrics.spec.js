// E44 (ortak kısım) · ölçüm (K27, eşik değil: rapora; test-results/f5-metrics.json): komut gecikmesi (graph işlemleri,
// komut → görünür piksel) ve FPS (boş sahne, shape). chromium (headless, vsync yok) + electron (gerçek pencere).
// Yalnız "döngü canlı" sağlık denetimi yapılır; performans eşiği yok.
import { test, expect } from './helpers/studio.js';
import { sampleFrames, round } from './helpers/scene.js';
import { recordMetric } from './helpers/metrics.js';
import { e2e } from './e2e.config.js';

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
  });
});
