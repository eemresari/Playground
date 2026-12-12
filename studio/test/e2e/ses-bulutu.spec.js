// Ses Bulutu (sesBulutu, GPU compute parçacık) duman testi. YALNIZ chromium.
// Kanıtlar: WGSL compute derlenir ve çizer (konsol hatası yok, fikstür denetler), sessizde nefes alır, sahte sesle (bas-2hz.wav)
// bulut kareden kareye değişir, köşeler saf siyah, kare hızı kaydedilir.
// İsteğe bağlı görsel: SB_WAV=<wav yolu> verilirse aynı sahneye izFx + bloomFx eklenip müzikle ek ekran görüntüleri alınır (ölçüt yok).
import { readFileSync } from 'node:fs';
import { test, expect } from './helpers/studio.js';
import { litBBox } from './helpers/audio-viz.js';
import { cornerPatches, stats } from './helpers/pixels.js';
import { readStable } from './helpers/ui-flows.js';
import { useFixture } from './helpers/signals.js';
import { recordMetric } from './helpers/metrics.js';

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'yalnız Chromium');
});

const cornerMax = (img) => Math.max(...cornerPatches().map((c) => stats(img, c).max));
const LIT_MIN = 500; // sessizde yanan piksel tabanı (ölçülen ≈ 17 000)
const CHANGE_MIN = 200; // sesle yanan piksel sayısı salınımı tabanı (ölçülen ≈ 1 000+)
const SAMPLES = 8;
const FPS_FRAMES = 180;

test('sesBulutu: sessiz nefes, sesle tepki, siyah köşe, fps', async ({ studio }) => {
  const s = await studio.open({ projector: true });
  await s.api.addNode('sesBulutu');
  await s.api.frames(30);
  const quiet = await readStable(s, 'projector');
  const q = litBBox(quiet);
  await s.shot('ses-bulutu-sessiz', 'projector');
  expect(q.n, 'sessizde çiziliyor').toBeGreaterThan(LIT_MIN);
  expect(cornerMax(quiet), 'köşe saf siyah').toBe(0);

  const run = await useFixture(s);
  expect(run.result.ok, JSON.stringify(run.result)).toBe(true);
  const ns = [];
  for (let i = 0; i < SAMPLES; i++) {
    await s.api.frames(7);
    const { img } = await s.shot(`ses-bulutu-ses-${i}`, 'projector');
    ns.push(litBBox(img).n);
    expect(cornerMax(img), 'sesle köşe saf siyah').toBe(0);
  }
  const t0 = Date.now();
  await s.api.frames(FPS_FRAMES);
  const fps = FPS_FRAMES / ((Date.now() - t0) / 1000);
  console.log(`[e2e] sesBulutu sessiz=${q.n} ses=${JSON.stringify(ns)} fps=${fps.toFixed(1)}`);
  recordMetric('chromium.sesBulutu', { quietLit: q.n, lit: ns, fps: Math.round(fps * 10) / 10 });
  expect(Math.max(...ns) - Math.min(...ns), 'sesle bulut kareden kareye değişir').toBeGreaterThan(CHANGE_MIN);

  if (process.env.SB_WAV) {
    await s.api.addNode('izFx');
    await s.api.addNode('bloomFx');
    const b64 = readFileSync(process.env.SB_WAV).toString('base64');
    const r = await s.page.evaluate(async (b) => {
      const bin = atob(b);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      return window.studio.inputs.audio.useFile(u8.buffer);
    }, b64);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    await s.api.frames(60);
    for (let i = 0; i < 4; i++) {
      await s.api.frames(9);
      await s.shot(`ses-bulutu-muzik-${i}`, 'projector');
    }
  }
});
