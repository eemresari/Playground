// E44 (Electron kısmı, K27): üretim açılışı (3 koşu), displayFrequency, güvenlik bileşimi kare maliyeti 1280×720 ve
// 1920×1080 (vsync kapalı: kare süresi GPU/CPU işine bağlı kalır). Ölçüm, eşik değil: f5-metrics.json'a yazılır.
// Ortak ölçümler (komut gecikmesi, FPS): ../metrics.spec.js.
import { test, expect } from '../helpers/studio.js';
import { launchElectron, shellState } from '../helpers/electron.js';
import { collectConsole } from '../helpers/console.js';
import { sampleFrames, round } from '../helpers/scene.js';
import { recordMetric } from '../helpers/metrics.js';
import { e2e } from '../e2e.config.js';

const E = e2e.electron;

/** Üretim açılışını ölçer: pencere ve studioReady (ana süreç saati, ms) + başlatma → hazır toplam (duvar saati). */
async function measureStartup() {
  const t0 = Date.now();
  const el = await launchElectron({ env: { STUDIO_URL: '' } }); // geçersiz → studio://app
  try {
    const errors = collectConsole(el.app.context());
    let t = {};
    const deadline = Date.now() + E.startup.waitMs;
    while (Date.now() < deadline) {
      t = await shellState(el.app, 'timings');
      if (t.ready !== undefined) break;
      await new Promise((r) => setTimeout(r, E.startup.pollMs));
    }
    expect(t.ready, `studioReady ${E.startup.waitMs} ms içinde gelmedi`).toBeDefined();
    const wallMs = Date.now() - t0;
    const page = await el.app.firstWindow();
    const info = await page.evaluate(() => ({ backend: document.documentElement.dataset.studioBackend, origin: `${location.protocol}//${location.host}` }));
    return { windowMs: t.window, readyMs: t.ready, wallMs, ...info, errors: [...errors, ...el.mainErrors] };
  } finally {
    await el.close();
  }
}

test.describe('E44 Electron ölçümleri', () => {
  test.setTimeout(E.startup.runs * 30_000 + 60_000);

  test('E44 açılış süresi: üretim modu, 3 koşu', async () => {
    const runs = [];
    for (let i = 0; i < E.startup.runs; i++) runs.push(await measureStartup());
    const ready = runs.map((r) => r.readyMs).sort((a, b) => a - b);
    const result = { runs: runs.map((r) => ({ windowMs: r.windowMs, readyMs: r.readyMs, wallMs: r.wallMs })), readyMedianMs: ready[Math.floor(ready.length / 2)] };
    console.log(`[e2e] Electron üretim açılışı: ${JSON.stringify(result)}`);
    recordMetric('electron.startup', result);
    for (const r of runs) {
      expect(r.origin, 'üretim modu protokolü').toBe('studio://app');
      expect(r.backend, 'dataset.studioBackend').toBe('webgpu');
    }
    expect(runs.flatMap((r) => r.errors), 'konsol/ana süreç hatası').toEqual([]);
  });

  test('E44 güvenlik bileşimi kare maliyeti: 1280×720 ve 1920×1080 (vsync kapalı)', async ({ studio }) => {
    test.setTimeout(120_000);
    const s = await studio.open({ projector: true, electron: { switches: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] } });
    const app = s.electron.app;
    const sizes = [
      { w: 1280, h: 720 },
      { w: 1920, h: 1080 },
    ];
    const result = { switches: await shellState(app, 'switches'), displayFrequency: await app.evaluate(({ screen }) => screen.getPrimaryDisplay().displayFrequency) };
    await s.api.addNode(e2e.scenes.fullWhite.operator, e2e.scenes.fullWhite.params);
    for (const sz of sizes) {
      await app.evaluate((_e, [w, h]) => globalThis.studioShell.projectorWindow.setContentSize(w, h), [sz.w, sz.h]);
      await s.page.waitForTimeout(500);
      const actual = await s.projector.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio }));
      const row = { requested: `${sz.w}x${sz.h}`, actual: `${actual.w}x${actual.h}@${actual.dpr}` };
      // 1) yüz yok (bileşim: kopya + sıfır kısma), 2) yüz var (elips kısması)
      await s.api.setFace(null);
      await s.api.frames(10);
      const noFace = await sampleFrames(s);
      await s.api.setFace(e2e.scenes.faceEllipse);
      await s.api.frames(10);
      const face = await sampleFrames(s);
      row.noFace = { fps: round(noFace.fps, 1), frameMs: round(noFace.frameMs, 3) };
      row.face = { fps: round(face.fps, 1), frameMs: round(face.frameMs, 3), dim: await s.api.faceDim() };
      result[`${sz.w}x${sz.h}`] = row;
    }
    console.log(`[e2e] güvenlik bileşimi kare maliyeti: ${JSON.stringify(result)}`);
    recordMetric('electron.compositeCost', result);
    for (const k of ['1280x720', '1920x1080']) expect(result[k].face.fps, `${k}: döngü canlı olmalı`).toBeGreaterThan(5);
  });
});
