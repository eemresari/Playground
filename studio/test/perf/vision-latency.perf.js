// F21 ölçüm koşucusu (L2): kamera hattı gecikmesi ve hızı. S0 = boş sahne + kamera, S1 = neonGlitch (needs body).
// Çıktı: test/perf/results/<F21_LABEL>.json + konsola tek satırlık tablo. Süreler/senaryolar e2e.config.js `perf`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test, expect } from '../e2e/helpers/studio.js';
import { e2e } from '../e2e/e2e.config.js';

const P = e2e.perf;
const label = process.env.F21_LABEL || P.defaultLabel;
const outFile = resolve(e2e.appRoot, P.outDir, `${label}.json`);
const results = {};

test.use({ fakeCamera: 'body' });
test.describe.configure({ mode: 'serial' });

const snap = (page) =>
  page.evaluate(() => ({
    t: performance.now(),
    frames: window.studio.test.frames,
    stats: window.studio.inputs.vision.stats(),
    mask: window.studio.test.vision.maskStats(),
  }));

for (const sc of P.scenarios) {
  test(`${sc.id} ${sc.label}`, async ({ studio }) => {
    const logs = [];
    const s = await studio.open({ projector: true });
    s.page.on('console', (m) => {
      if (m.text().includes('[vision] model maskesi')) logs.push(m.text());
    });
    if (sc.operator) await s.api.addNode(sc.operator);
    await s.page.evaluate(() => window.studio.inputs.camera.start());
    const t0 = Date.now();
    while (!((await s.page.evaluate(() => window.studio.inputs.vision.stats()?.processed ?? 0)) > 0)) {
      if (Date.now() - t0 > P.readyMs) throw new Error('vision ilk sonucu vermedi');
      await s.page.waitForTimeout(e2e.vision.waits.pollMs);
    }
    await s.page.waitForTimeout(P.warmupMs);

    const a = await snap(s.page);
    await s.page.waitForTimeout(P.measureMs);
    const b = await snap(s.page);

    const st = b.stats;
    const sec = (b.t - a.t) / 1000;
    const sent = st.sent - a.stats.sent;
    const dropped = st.dropped - a.stats.dropped;
    const f = (x) => (x && typeof x === 'object' && x.p50 != null ? `${x.p50.toFixed(1)}/${x.p95.toFixed(1)}` : '-');
    const r = {
      scenario: sc.id,
      operator: sc.operator,
      windowS: +sec.toFixed(2),
      camHz: st.camHz,
      visionHz: st.visionHz,
      camLagMs: st.camLagMs,
      glassToApplyMs: st.glassToApplyMs,
      glassToMaskMs: st.glassToMaskMs,
      maskApplyMs: st.maskApplyMs,
      rttMs: st.rttMs,
      segMs: st.segMs,
      copyMs: st.copyMs,
      sent,
      processed: st.processed - a.stats.processed,
      dropped,
      droppedRatio: sent > 0 ? +(dropped / sent).toFixed(3) : null,
      renderFps: +((b.frames - a.frames) / sec).toFixed(1),
      maskSizeVersionDelta: (b.mask?.sizeVersion ?? 0) - (a.mask?.sizeVersion ?? 0),
      maskW: b.mask?.width ?? b.mask?.w ?? null,
      maskH: b.mask?.height ?? b.mask?.h ?? null,
      maskRaw: b.mask,
      delegates: st.delegates,
      modelMaskLog: logs[0] ?? null,
    };
    results[sc.id] = r;
    console.log(
      `[perf ${label}] ${sc.id} cam ${r.camHz?.toFixed(1)}Hz lag ${f(r.camLagMs)} vis ${r.visionHz?.toFixed(1)}Hz g2apply ${f(r.glassToApplyMs)} g2mask ${f(r.glassToMaskMs)} ` +
        `maskApply ${f(r.maskApplyMs)} rtt ${f(r.rttMs)} seg ${f(r.segMs)} drop ${r.droppedRatio} fps ${r.renderFps} sizeVer+${r.maskSizeVersionDelta} model: ${r.modelMaskLog ?? '-'}`,
    );
    mkdirSync(resolve(e2e.appRoot, P.outDir), { recursive: true });
    writeFileSync(outFile, JSON.stringify({ label, date: new Date().toISOString(), scenarios: results }, null, 2));
    expect(st.processed, 'vision sonuç üretmedi').toBeGreaterThan(0);
  });
}
