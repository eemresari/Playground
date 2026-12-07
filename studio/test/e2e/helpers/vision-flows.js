// F8 vision akışları (T12): Chromium (vision.spec.js) ve Electron (electron/vision.spec.js) ortak senaryo gövdeleri.
// `visionFlows(test, expect, { electron })` → { ad: async ({ studio }, testInfo) => void }. Hepsi window.studio üzerinden.
import { pollUntil, sampleSignal, fakeCameraElectronArgs } from './vision.js';
import { pollOut, round } from './scene.js';
import { stats as pstats, rect, ellipse, whole, cornerPatches } from './pixels.js';
import { geometry } from './body.js';
import { recordMetric } from './metrics.js';
import { config } from '../../../src/config.js';
import { e2e } from '../e2e.config.js';

const V = e2e.vision;
const B = e2e.body;
const T = config.mask.testShape;
const LIT = e2e.thresholds.litLevel;

export function visionFlows(test, expect) {
  /** Sahte kameralı açılış. Chromium: dosya başına `test.use({ fakeCamera })`; Electron: kabuk anahtarları. */
  const open = (studio, cam, o = {}) =>
    studio.open({ projector: true, ...o, electron: { ...(o.electron ?? {}), switches: studio.isElectron && cam ? fakeCameraElectronArgs(cam) : [] } });
  const tag = (studio) => (studio.isElectron ? 'electron' : 'chromium');
  const startCamera = (s) => s.page.evaluate(() => window.studio.inputs.camera.start());
  const out = (s, id) => s.page.evaluate((i) => window.studio.test.outputs(i), id);
  const fps = (s, ms) =>
    s.page.evaluate(
      (ms) =>
        new Promise((res) => {
          const f0 = window.studio.test.frames;
          const t0 = performance.now();
          setTimeout(() => res(((window.studio.test.frames - f0) * 1000) / (performance.now() - t0)), ms);
        }),
      ms,
    );
  /** rAF aralıkları (ms) p95: ana iş parçacığı yükünün dolaylı göstergesi (vision.update + mask/dist güncellemesi kare süresini uzatır). */
  const frameP95 = (s, ms) =>
    s.page.evaluate(
      (ms) =>
        new Promise((res) => {
          const d = [];
          let last = performance.now();
          const t0 = last;
          const tick = (t) => {
            d.push(t - last);
            last = t;
            if (t - t0 < ms) requestAnimationFrame(tick);
            else { d.sort((a, b) => a - b); res(d[Math.min(d.length - 1, Math.ceil(d.length * 0.95) - 1)]); }
          };
          requestAnimationFrame(tick);
        }),
      ms,
    );
  const lit = (s, pred) => pollOut(s, pred ?? ((i) => whole(i).max > LIT), { maxFrames: 40 });

  return {
    async handSignal({ studio }, testInfo) {
      const s = await open(studio, 'hand');
      const hand = await s.api.addNode('hand');
      const shape = await s.api.addNode('shape', e2e.scenes.shape.params);
      await s.api.dispatchOk({ type: 'connection.add', from: { node: hand, output: 'x' }, to: { node: shape, param: 'x' } });
      expect(await out(s, hand), 'kamera yokken el sinyali yok (taban)').toBeNull();
      await startCamera(s);
      const p = await pollUntil(s.page, (id) => window.studio.test.outputs(id)?.present === 1, hand);
      console.log(`[e2e] E94 ${tag(studio)} present=1 ${p.ms} ms (vision ${await s.page.evaluate(() => window.studio.inputs.vision.status)})`);
      expect(p.value, `hand.present 1 olmadı (${V.waits.presentMs} ms); outputs ${JSON.stringify(await out(s, hand))}, vision ${JSON.stringify(await s.page.evaluate(() => window.studio.inputs.vision.stats()))}`).toBeTruthy();
      await s.page.waitForTimeout(500); // 1€ filtresi yerleşsin
      const sig = await sampleSignal(s.page, (id) => { const o = window.studio.test.outputs(id); return o ? { x: o.x, y: o.y, present: o.present } : null; }, hand);
      console.log(`[e2e] E94 x ${JSON.stringify({ mean: round(sig.x.mean, 3), sigma: round(sig.x.sigma, 4) })} y ${JSON.stringify({ mean: round(sig.y.mean, 3), sigma: round(sig.y.sigma, 4) })} n=${sig.x.n}`);
      recordMetric(`${tag(studio)}.E94`, { presentMs: p.ms, xMean: round(sig.x.mean, 4), xSigma: round(sig.x.sigma, 5), yMean: round(sig.y.mean, 4), ySigma: round(sig.y.sigma, 5) });
      testInfo.annotations.push({ type: 'olcum', description: `present ${p.ms} ms, σx ${round(sig.x.sigma, 4)} σy ${round(sig.y.sigma, 4)}` });
      for (const k of ['x', 'y']) {
        expect(sig[k].min, `${k} min`).toBeGreaterThanOrEqual(0);
        expect(sig[k].max, `${k} max`).toBeLessThanOrEqual(1);
        expect(sig[k].sigma, `${k} σ (sabit görüntü)`).toBeLessThanOrEqual(V.thresholds.handSigmaMax);
      }
      expect(sig.present.min, 'present sürekli 1').toBe(1);
      // bağlı değer: shape.x = -3 + 6·hand.x (varsayılan aralık [-3,3], doğrusal)
      const chk = await s.page.evaluate(({ hand, shape }) => {
        const t = window.studio.test;
        const diffs = [];
        for (let i = 0; i < 1; i++) { const x = t.resolved(shape).x; const hx = t.outputs(hand).x; diffs.push({ x, hx }); }
        return diffs[0];
      }, { hand, shape });
      expect(Math.abs(chk.x - (-3 + 6 * chk.hx)), `shape.x ${chk.x} ↔ hand.x ${chk.hx}`).toBeLessThanOrEqual(B.handShapeTol * 6);
    },

    async faceRealPath({ studio }) {
      const s = await open(studio, 'body');
      await s.api.addNode(B.scenes.gommageBody.operator, B.scenes.gommageBody.params);
      await startCamera(s);
      const f = await pollUntil(s.page, () => window.studio.test.vision.faceEllipse(), null);
      expect(f.value, `faceEllipse ${V.waits.presentMs} ms içinde bulunamadı; vision ${JSON.stringify(await s.page.evaluate(() => window.studio.inputs.vision.stats()))}`).toBeTruthy();
      const el = f.value;
      console.log(`[e2e] E92 elips ${f.ms} ms: ${JSON.stringify({ cx: round(el.cx, 3), cy: round(el.cy, 3), rx: round(el.rx, 3), ry: round(el.ry, 3) })}`);
      const R = V.bodyFixture.faceRegion;
      expect(el.cx, 'elips merkezi x yüz bölgesinde').toBeGreaterThanOrEqual(R.x0);
      expect(el.cx).toBeLessThanOrEqual(R.x1);
      expect(el.cy, 'elips merkezi y yüz bölgesinde').toBeGreaterThanOrEqual(R.y0);
      expect(el.cy).toBeLessThanOrEqual(R.y1);
      await s.page.waitForTimeout(1_500);
      const ref = V.bodyFixture.torsoRef;
      const { img } = await lit(s, (i) => pstats(i, rect(ref.cx, ref.cy, ref.w, ref.h)).max > LIT);
      const aspect = img.w / img.h;
      const core = pstats(img, ellipse(el.cx, el.cy, (el.rx * B.faceCoreScale) / aspect, el.ry * B.faceCoreScale));
      const torso = pstats(img, rect(ref.cx, ref.cy, ref.w, ref.h));
      const ratio = core.linLuma / torso.linLuma;
      console.log(`[e2e] E92 yüz lin ${core.linLuma.toFixed(4)} gövde lin ${torso.linLuma.toFixed(4)} oran ${ratio.toFixed(4)} gövde luma ${torso.luma.toFixed(1)}`);
      recordMetric(`${tag(studio)}.E92`, { ellipseMs: f.ms, ratio: round(ratio, 4), faceLin: round(core.linLuma, 4), torsoLin: round(torso.linLuma, 4) });
      await s.shot('E92-yuz-gercek-hat', 'projector');
      for (const c of cornerPatches()) expect(pstats(img, c).max, `gerçek maske: ${c.name} köşe (K15)`).toBe(0);
      expect(torso.max, 'gövde referansı yanıyor (test boş geçmesin)').toBeGreaterThan(LIT);
      expect(ratio, 'yüz bölgesi / gövde ışık oranı').toBeLessThanOrEqual(V.thresholds.faceLitMax);
    },

    async failSafe({ studio }) {
      const s = await open(studio, 'body');
      await s.api.addNode(B.scenes.gommageBody.operator, B.scenes.gommageBody.params);
      await startCamera(s);
      const ref = V.bodyFixture.torsoRef;
      const patch = rect(ref.cx, ref.cy, ref.w, ref.h);
      const on = await lit(s, (i) => pstats(i, patch).max > LIT);
      expect(on.ok, 'gerçek maske: gövde yanmıyor').toBe(true);
      const rate = await fps(s, 500); // kare hızı (Chromium 60, Electron 120): kare sınırı buna göre
      const t0 = Date.now();
      await s.page.evaluate(() => window.studio.inputs.camera.stop());
      const off = await pollOut(s, (i) => whole(i).max === 0, { maxFrames: 20 });
      const ms = Date.now() - t0;
      const sv = config.safety.vision;
      console.log(`[e2e] E97 kamera durdu → ışık 0: ${off.frames} kare, ${ms} ms (staleMs ${sv.staleMs})`);
      recordMetric(`${tag(studio)}.E97`, { toZeroFrames: off.frames, ms });
      expect(off.ok, 'kamera durunca beden ışığı 0 olmadı').toBe(true);
      expect(off.frames, `≤ staleMs + 2 kare (kare sayacı; ${round(rate, 0)} Hz)`).toBeLessThanOrEqual(Math.ceil((sv.staleMs / 1000) * rate) + 2);
      // yüz yok + gövde var (sentetik): holdMs sonra yedek elips; yüz bölgesinde oran ≤ 0,30
      await s.page.evaluate(() => window.studio.test.vision.setSyntheticBody({ face: false }));
      await s.page.waitForTimeout(sv.holdMs + 800);
      const { img } = await lit(s, (i) => pstats(i, rect(0.5, T.torsoY, B.torsoPatch, B.torsoPatch)).max > LIT);
      const g = geometry(img.w, img.h);
      const core = pstats(img, ellipse(0.5, T.headY, (0.5 * T.headR) / g.aspect, 0.5 * T.headR));
      const torso = pstats(img, rect(0.5, T.torsoY, B.torsoPatch, B.torsoPatch));
      const ratio = core.linLuma / torso.linLuma;
      console.log(`[e2e] E97 yedek elips: baş çekirdeği lin ${core.linLuma.toFixed(4)} gövde lin ${torso.linLuma.toFixed(4)} oran ${ratio.toFixed(4)}`);
      recordMetric(`${tag(studio)}.E97.fallback`, { ratio: round(ratio, 4) });
      expect(torso.max, 'gövde yanıyor').toBeGreaterThan(LIT);
      expect(ratio, 'yedek elips: yüz bölgesi oranı').toBeLessThanOrEqual(B.faceRatioFallbackMax);
    },

  };
}
