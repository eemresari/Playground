// E44 (ortak kısım) · ölçüm (K27, eşik değil: rapora; test-results/f5-metrics.json): komut gecikmesi (graph işlemleri,
// komut → görünür piksel) ve FPS (boş sahne, shape). chromium (headless, vsync yok) + electron (gerçek pencere).
// Yalnız "döngü canlı" sağlık denetimi yapılır; performans eşiği yok.
import { test, expect } from './helpers/studio.js';
import { commandLatency, pixelLatency, sampleFrames, summarize, round } from './helpers/scene.js';
import { recordMetric } from './helpers/metrics.js';
import { e2e } from './e2e.config.js';

test.describe('E44 ölçümler', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E44 komut gecikmesi: graph işlemleri ve komut → piksel', async ({ studio }) => {
    const proj = studio.isElectron ? 'electron' : 'chromium';
    const s = await studio.open({ projector: true });
    const id = await s.api.addNode(e2e.scenes.shape.operator, e2e.scenes.shape.params);
    await s.api.frames(3);
    // Önce komut → piksel (shape merkezde, x=0); sonra graph işlemleri (x parametresini kaydırır)
    const px = await pixelLatency(s, id);
    const lat = await commandLatency(s);
    const result = {
      setParamMs: summarize(lat.setParam),
      undoMs: summarize(lat.undo),
      redoMs: summarize(lat.redo),
      addMs: summarize(lat.add),
      commandToPixelMs: summarize(px.map((p) => p.ms)),
      commandToPixelFrames: { max: Math.max(...px.map((p) => p.frames)), mean: round(px.reduce((a, p) => a + p.frames, 0) / px.length, 2) },
    };
    console.log(`[e2e] ${proj} komut gecikmesi: ${JSON.stringify(result)}`);
    recordMetric(`${proj}.commandLatency`, result);
    expect(result.setParamMs.n).toBe(200);
    expect(px.every((p) => p.frames > 0 && p.frames < 12), `komut → piksel: her geçiş 12 kare içinde görünmeli (kareler: ${px.map((p) => p.frames).join(',')})`).toBe(true);
  });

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
