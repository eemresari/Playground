// F8 vision akışları (T12): Chromium (vision.spec.js) ve Electron (electron/vision.spec.js) ortak senaryo gövdeleri.
// `visionFlows(test, expect, { electron })` → { ad: async ({ studio }, testInfo) => void }. Hepsi window.studio üzerinden.
import { readFileSync } from 'node:fs';
import { pollUntil, sampleSignal, fakeCameraElectronArgs } from './vision.js';
import { readOut, pollOut, round } from './scene.js';
import { stats as pstats, rect, ellipse, whole, cornerPatches } from './pixels.js';
import { geometry } from './body.js';
import { recordMetric } from './metrics.js';
import { assertRealWebGPU } from './gpu.js';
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
    async cameraPipeline({ studio }) {
      const s = await open(studio, 'hand');
      assertRealWebGPU(await s.gpu());
      expect(await s.page.evaluate(() => window.studio.inputs.camera.status), 'açılışta kamera kapalı (K19)').toBe('off');
      await startCamera(s);
      const r = await pollUntil(s.page, () => window.studio.inputs.camera.status === 'running', null, { timeoutMs: 8_000 });
      expect(r.value, `kamera running olmadı (status ${await s.page.evaluate(() => window.studio.inputs.camera.status)}, hata ${await s.page.evaluate(() => window.studio.inputs.camera.error)})`).toBeTruthy();
      await s.api.addNode('hand');
      const first = await pollUntil(s.page, () => window.studio.inputs.vision.stats().processed > 0, null, { timeoutMs: 15_000 }); // soğuk başlangıç: model + wasm yükleme
      expect(first.value, 'vision ilk sonucu 15 s içinde vermedi').toBeTruthy();
      await s.page.waitForTimeout(500);
      const a = await s.page.evaluate(() => ({ ...window.studio.inputs.vision.stats(), status: window.studio.inputs.vision.status }));
      await s.page.waitForTimeout(1_000);
      const b = await s.page.evaluate(() => window.studio.inputs.vision.stats());
      console.log(`[e2e] E87 ${tag(studio)} vision ${a.status} sent ${a.sent}→${b.sent} processed ${a.processed}→${b.processed} dropped ${b.dropped} hata ${b.error}`);
      recordMetric(`${tag(studio)}.E87`, { startMs: r.ms, firstResultMs: first.ms, sent: b.sent, processed: b.processed, dropped: b.dropped });
      expect(a.status, 'vision durumu').not.toBe('error');
      expect(b.processed, 'işlenen kare sayacı artmalı').toBeGreaterThan(a.processed);
      expect(await s.page.evaluate(() => window.studio.test.vision.frameAge()), 'son kare yaşı (ms)').toBeLessThan(1_000);
      expect(b.error ?? null, 'vision hatası').toBeNull();
      expect(first.ms, 'ilk sonuç süresi (kamera running → ilk işlenen kare)').toBeLessThan(15_000);
    },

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

    async poseSignal({ studio }, testInfo) {
      const s = await open(studio, 'body');
      const pose = await s.api.addNode('pose');
      await startCamera(s);
      const p = await pollUntil(s.page, (id) => window.studio.test.outputs(id)?.present === 1, pose);
      expect(p.value, `pose.present 1 olmadı; ${JSON.stringify(await out(s, pose))} ${JSON.stringify(await s.page.evaluate(() => window.studio.inputs.vision.stats()))}`).toBeTruthy();
      await s.page.waitForTimeout(500);
      const sig = await sampleSignal(s.page, (id) => { const o = window.studio.test.outputs(id); return o ? { x: o.x, y: o.y, spread: o.spread } : null; }, pose, { durationMs: 1_000 });
      console.log(`[e2e] E95 pose present ${p.ms} ms x ${round(sig.x.mean, 3)} y ${round(sig.y.mean, 3)} spread ${round(sig.spread.mean, 3)}`);
      recordMetric(`${tag(studio)}.E95`, { presentMs: p.ms, x: round(sig.x.mean, 4), y: round(sig.y.mean, 4), spread: round(sig.spread.mean, 4) });
      testInfo.annotations.push({ type: 'olcum', description: `present ${p.ms} ms spread ${round(sig.spread.mean, 3)}` });
      for (const k of ['x', 'y']) { expect(sig[k].min).toBeGreaterThanOrEqual(0); expect(sig[k].max).toBeLessThanOrEqual(1); }
      expect(sig.spread.mean, 'kol açıklığı').toBeGreaterThan(V.thresholds.poseSpreadMin);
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

    async calibration({ studio }) {
      const s = await open(studio, 'body');
      await s.api.addNode(B.scenes.gommageBody.operator, B.scenes.gommageBody.params);
      await s.page.evaluate(() => window.studio.test.vision.setSyntheticBody(true));
      const cam = config.calibration.defaultPoints;
      const k = 0.5, ox = 0.25, oy = 0.25;
      const proj = cam.map(([u, v]) => [u * k + ox, v * k + oy]);
      // Ölçüm (T28 tanısı): eşik 120 gövde dışı hale rampasına (~100-135) denk geliyordu, x0 +2 px kayıyordu (kod H'si doğru).
      // Gövdenin sert kenarı için eşik calibEdgeLevel (180); torso orta satırı ve orta sütun üzerinde alt-piksel geçiş.
      const lvl = B.calibEdgeLevel;
      const val = (img, x, y) => { const i = (y * img.w + x) * 4; return Math.max(img.data[i], img.data[i + 1], img.data[i + 2]); };
      // 1B profil [v0..vn-1] için ilk ve son eşik geçişi (piksel merkezi = i+0,5; doğrusal ara değer). Uçta yanıyorsa sınır.
      const crossings = (get, n) => {
        let first = null, last = null;
        for (let i = 0; i < n; i++) if (get(i) > lvl) { first = i; break; }
        for (let i = n - 1; i >= 0; i--) if (get(i) > lvl) { last = i; break; }
        if (first === null) return null;
        const lo = first === 0 ? 0 : first + 0.5 - (get(first) - lvl) / (get(first) - get(first - 1));
        const hi = last === n - 1 ? n : last + 0.5 + (get(last) - lvl) / (get(last) - get(last + 1));
        return [lo, hi];
      };
      const bboxOf = (img, row, col) => {
        const [x0, x1] = crossings((x) => val(img, x, row), img.w);
        const [y0, y1] = crossings((y) => val(img, col, y), img.h);
        return { x0, x1, y0, y1 };
      };
      const rowB = Math.round(T.torsoY * 720), colB = 640;
      const rowA = Math.round((T.torsoY * k + oy) * 720), colA = Math.round((0.5 * k + ox) * 1280);
      const round1 = (o) => Object.fromEntries(Object.entries(o).map(([a, b]) => [a, round(b, 1)]));
      // gövde belirme animasyonu bitene dek bekle (ölçüm kararlı: art arda iki ölçüm 0,5 px içinde)
      const settle = async (row, col) => {
        let prev = null, cur = null;
        for (let n = 0; n < 25; n++) {
          await s.api.frames(8);
          cur = bboxOf(await readOut(s), row, col);
          if (prev && ['x0', 'x1', 'y0', 'y1'].every((a) => Math.abs(cur[a] - prev[a]) <= 0.5)) return cur;
          prev = cur;
        }
        throw new Error(`E96: gövde ölçümü kararlı değil ${JSON.stringify(cur)}`);
      };
      await lit(s);
      const before = await settle(rowB, colB);
      expect(before.x1, 'kalibrasyonsuz gövde görünür').toBeGreaterThan(0);
      const mb0 = await s.page.evaluate(() => window.studio.test.vision.maskStats().bbox);
      console.log(`[e2e] E96 kalibrasyonsuz bbox ${JSON.stringify(before)} maske bbox (px) x ${round(mb0.x0 * 1280)}..${round(mb0.x1 * 1280)} y ${round(mb0.y0 * 720)}..${round(mb0.y1 * 720)}`);
      const r = await s.page.evaluate(({ proj, cam }) => window.studio.calibration.setPoints(proj, cam, { w: 1280, h: 720 }), { proj, cam });
      expect(r.ok, JSON.stringify(r)).toBe(true);
      const after = await settle(rowA, colA);
      const img = await readOut(s);
      // beklenen: kalibrasyonsuz ölçümün (aynı satır/sütun/eşik) H ile eşlenmişi: proje = uv·k + o
      const exp = { x0: (before.x0 / img.w * k + ox) * img.w, x1: (before.x1 / img.w * k + ox) * img.w, y0: (before.y0 / img.h * k + oy) * img.h, y1: (before.y1 / img.h * k + oy) * img.h };
      console.log(`[e2e] E96 önce ${JSON.stringify(round1(before))} sonra ${JSON.stringify(round1(after))} beklenen ${JSON.stringify(Object.fromEntries(Object.entries(exp).map(([a, b]) => [a, round(b, 1)])))}`);
      recordMetric(`${tag(studio)}.E96`, { after, expected: exp });
      await s.shot('E96-kalibre', 'projector');
      // gövde kenarında efekt hâlesi/yumuşaklık: kenar ±2 px (dış hale yok: gommage bodyLight 1 + density 0), x aralığı ve dikey
      for (const key of ['x0', 'x1', 'y0', 'y1']) expect(Math.abs(after[key] - exp[key]), `${key}: ölçülen ${after[key]} beklenen ${round(exp[key], 1)}`).toBeLessThanOrEqual(B.calibPx);
      // kalıcılık: kaydet → sayfayı yeniden yükle → durum yüklenmiş, gövde aynı yerde
      expect((await s.page.evaluate(() => window.studio.calibration.save())).ok).toBe(true);
      const kurulum = await s.page.evaluate((key) => localStorage.getItem(key), config.setup.settingsKey);
      if (!studio.isElectron) expect(kurulum, 'kurulum ayarı yazıldı').toBeTruthy();
      const saved = await s.api.state();
      const projectText = JSON.stringify(saved);
      expect(projectText, 'proje durumunda kalibrasyon yok').not.toMatch(/calibration|kalibrasyon|homography/i);
      await s.page.reload();
      await s.page.waitForFunction(() => document.documentElement.dataset.studioReady === '1');
      const st = await s.page.evaluate(() => window.studio.calibration.status);
      console.log(`[e2e] E96 yeniden açılış durumu: ${JSON.stringify(st).slice(0, 200)}`);
      expect(st.state ?? st, 'yeniden açılışta kalibrasyon yüklü').not.toBe('none');
    },

    async budget({ studio }, testInfo) {
      const s = await open(studio, 'body');
      assertRealWebGPU(await s.gpu());
      await s.api.addNode('silhouetteGlow');
      const poseId = await s.api.addNode('pose');
      await s.api.addNode('hand');
      await s.page.evaluate(() => window.studio.test.vision.setSyntheticBody(true));
      await s.api.frames(30);
      const off = await fps(s, e2e.vision.budget.sampleMs);
      const intOff = await frameP95(s, 2_000);
      // vision açık: gerçek kamera (sentetik kapalı → gerçek maske, aynı render yükü)
      await s.page.evaluate(() => window.studio.test.vision.setSyntheticBody(null));
      await startCamera(s);
      const p = await pollUntil(s.page, (id) => window.studio.test.outputs(id)?.present === 1, poseId);
      expect(p.value, 'pose present (vision çalışıyor)').toBeTruthy();
      await s.page.waitForTimeout(e2e.vision.budget.warmupMs);
      await s.page.evaluate(() => window.studio.inputs.vision.stats());
      const on = await fps(s, e2e.vision.budget.sampleMs);
      const intOn = await frameP95(s, 2_000);
      const st = await s.page.evaluate(() => window.studio.inputs.vision.stats());
      const ratio = on / off;
      const M = e2e.vision.budget;
      console.log(`[e2e] E99 ${tag(studio)} FPS kapalı ${round(off, 1)} açık ${round(on, 1)} oran ${round(ratio, 3)}; seg p50 ${round(st.segMs.p50, 2)} p95 ${round(st.segMs.p95, 2)}; poz p50 ${round(st.poseMs.p50, 2)} p95 ${round(st.poseMs.p95, 2)}; el p50 ${round(st.handMs.p50, 2)} p95 ${round(st.handMs.p95, 2)}; kopya p95 ${round(st.copyMs.p95, 2)}; rtt p50 ${round(st.rttMs.p50, 1)} p95 ${round(st.rttMs.p95, 1)}; delegates ${JSON.stringify(st.delegates)}`);
      recordMetric(`${tag(studio)}.E99`, { fpsOff: round(off, 2), fpsOn: round(on, 2), ratio: round(ratio, 3), seg: st.segMs, pose: st.poseMs, hand: st.handMs, copy: st.copyMs, rtt: st.rttMs, delegates: st.delegates, dropped: st.dropped });
      testInfo.annotations.push({ type: 'olcum', description: `FPS ${round(off, 1)} → ${round(on, 1)} (oran ${round(ratio, 3)}), seg p50 ${round(st.segMs.p50, 1)} ms` });
      // K17 (ADR-0024: vision worker'da): sert ölçüt render FPS oranı + ana iş parçacığı maliyeti. Worker ms'leri yalnız bilgi (metrics).
      // Ana iş parçacığı vision maliyeti için uygulamada ölçüm kancası yok (main.js'e eklenmedi): dolaylı gösterge = rAF aralığı p95 farkı (açık − kapalı).
      const mainDelta = intOn - intOff;
      console.log(`[e2e] E99 ana iş parçacığı vekil: rAF aralığı p95 kapalı ${round(intOff, 2)} açık ${round(intOn, 2)} fark ${round(mainDelta, 2)} ms (sınır ${B.mainVisionP95MaxMs})`);
      recordMetric(`${tag(studio)}.E99.main`, { frameP95Off: round(intOff, 2), frameP95On: round(intOn, 2), delta: round(mainDelta, 2) });
      expect(s.external, 'dış ağ isteği (K18)').toEqual([]);
      expect(ratio, 'render FPS oranı (vision açık / kapalı)').toBeGreaterThanOrEqual(M.fpsRatioMin);
      expect(mainDelta, 'ana iş parçacığı vision maliyeti vekili (rAF aralığı p95 farkı, ms)').toBeLessThanOrEqual(B.mainVisionP95MaxMs);
    },

    async permissionDenied({ studio }) {
      const s = await studio.open({
        projector: true,
        prepare: (ctx) =>
          ctx.addInitScript(() => {
            const d = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
            if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = d;
          }),
      });
      await s.api.addNode('silhouetteGlow');
      await s.api.addNode('hand');
      await startCamera(s);
      await pollUntil(s.page, () => window.studio.inputs.camera.status === 'denied', null, { timeoutMs: 5_000 });
      expect(await s.page.evaluate(() => window.studio.inputs.camera.status), 'kamera durumu').toBe('denied');
      const f0 = await s.page.evaluate(() => window.studio.test.frames);
      await s.page.waitForTimeout(500);
      expect(await s.page.evaluate(() => window.studio.test.frames), 'kare sayacı artıyor').toBeGreaterThan(f0);
      const img = await readOut(s);
      expect(whole(img).max, 'izin reddinde beden ışığı 0').toBe(0);
      const hs = await s.page.evaluate(() => window.studio.test.outputs ? Object.keys(window.studio.test.outputs.length ? {} : {}) : []);
      void hs;
    },

    async projectRoundTrip({ studio }) {
      const s = await open(studio, 'hand', { settleMs: 0 });
      const a = await s.api.addNode('gommage');
      const h = await s.api.addNode('hand');
      const sh = await s.api.addNode('shape', e2e.scenes.shape.params);
      await s.api.dispatchOk({ type: 'connection.add', from: { node: h, output: 'x' }, to: { node: sh, param: 'x' } });
      expect(a && h).toBeTruthy();
      const before = await s.api.state();
      await s.page.waitForTimeout(config.autosave.delayMs + e2e.waits.autosavePad);
      await s.page.reload();
      await s.page.waitForFunction(() => document.documentElement.dataset.studioReady === '1');
      expect(await s.api.state(), 'yeniden açılan durum eşit').toEqual(before);
      expect(await s.page.evaluate(() => window.studio.inputs.camera.status), 'kamera kendiliğinden başlamaz').toBe('off');
      expect(await out(s, h), 'bağlı parametre tabanda (hand sinyali yok)').toBeNull();
      const txt = JSON.stringify(before);
      expect(txt).not.toMatch(/deviceId|calibration/);
    },

    async projectFile({ studio }) {
      const { mkdtempSync, mkdirSync, existsSync, rmSync } = await import('node:fs');
      const { tmpdir } = await import('node:os');
      const { join } = await import('node:path');
      const { queueSave, queueOpen } = await import('./electron.js');
      const dir = mkdtempSync(join(tmpdir(), 'studio-e2e-vision-'));
      try {
        const s = await open(studio, 'hand');
        const h = await s.api.addNode('hand');
        await s.api.addNode('silhouetteGlow');
        const sh = await s.api.addNode('shape', e2e.scenes.shape.params);
        await s.api.dispatchOk({ type: 'connection.add', from: { node: h, output: 'x' }, to: { node: sh, param: 'x' } });
        const saved = await s.api.state();
        const f1 = join(dir, 'beden.studyo');
        const f2 = join(dir, 'beden2.studyo');
        mkdirSync(dir, { recursive: true });
        await queueSave(s.electron.app, f1);
        expect((await s.api.saveProject()).ok).toBe(true);
        expect(existsSync(f1)).toBe(true);
        const text1 = readFileSync(f1, 'utf8');
        expect(text1, 'dosyada kamera/kalibrasyon yok').not.toMatch(/deviceId|calibration|kalibrasyon/);
        expect((await s.api.newProject()).ok).toBe(true);
        await queueOpen(s.electron.app, f1);
        expect((await s.api.openProject()).ok).toBe(true);
        expect(await s.api.state(), 'açılan durum eşit').toEqual(saved);
        await queueSave(s.electron.app, f2);
        expect((await s.api.saveProjectAs()).ok).toBe(true);
        expect(readFileSync(f2, 'utf8').replace(/"name":"[^"]*"/, ''), 'kanonik bayt (ad hariç) aynı').toBe(text1.replace(/"name":"[^"]*"/, ''));
        expect(await s.page.evaluate(() => window.studio.inputs.camera.status), 'kamera kendiliğinden başlamaz').toBe('off');
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}
