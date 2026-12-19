// E129-E136 · F9b-2 Ses görselleştirici (audioViz; docs/phases/F9b2-plan.md K106-K117). YALNIZ chromium (Electron'a dokunulmadı).
// Sahte ses bas-2hz.wav (60 Hz darbe, 2 Hz): vuruş karesi audioFrame().level ile senkronlanır (sabit bekleme yok).
// Risk: dinamik BufferAttribute (needsUpdate) ve setDrawRange WebGPURenderer'da çiziliyor mu → E130 (piksel kareden kareye değişir).
import { test, expect } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { litBBox, nonZeroOutside } from './helpers/audio-viz.js';
import { worldEllipse, cornerPatches, stats } from './helpers/pixels.js';
import { litMeanLinear, readStable } from './helpers/ui-flows.js';
import { round } from './helpers/scene.js';
import { recordMetric } from './helpers/metrics.js';
const cornerMax = (img) => Math.max(...cornerPatches().map((c) => stats(img, c).max));

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', "audioViz e2e yalnız Chromium (Electron'a dokunulmadı)");
});

const A = e2e.audioViz;
const EL = e2e.scenes.faceEllipse;
const open = (studio) => studio.open({ projector: true });
const add = (s, params) => s.api.addNode('audioViz', params);
const lit = (img) => litBBox(img);

test.describe('F9b-2 Ses görselleştirici', () => {
  test('E129+E134 ses görselleştirici: üç biçim siyah zemin; yüz koruma', async ({ studio }) => {
    const s = await open(studio);
    await test.step('E129 üç biçim, ses kapalı: çizilir, köşe yaması 0, siyah zemin, NaN/konsol hatası yok (K106, K108)', async () => {
      const id = await add(s, { form: 'wave' });
      const res = {};
      for (const form of ['wave', 'bars', 'circle']) {
        await s.api.setParam(id, 'form', form);
        await s.api.frames(3);
        const img = await readStable(s, 'projector');
        const bb = lit(img);
        res[form] = { n: bb.n, w: bb.w, h: bb.h, outside: nonZeroOutside(img, bb), corner: cornerMax(img) };
        expect(bb.n, `${form}: sessizde lit piksel (çiziliyor)`).toBeGreaterThan(0);
        expect(res[form].corner, `${form}: köşe yaması`).toBe(0);
        expect(res[form].outside, `${form}: bbox dışı sıfırdan farklı piksel (saf siyah zemin)`).toBe(0);
        expect(await s.page.evaluate(() => window.studio.inputs.audio.status), 'ses kapalı').toBe('off');
        await s.shot(`e129-${form}-sessiz`, 'projector');
      }
      console.log(`[e2e] E129: ${JSON.stringify(res)}`);
      recordMetric('chromium.f9b2.E129', res);
    });
    await test.step('E134 yüz koruma: elips üstünde dalga/bar kısılır, siyah zemin (K114)', async () => {
      await s.api.newProject();
      const F = e2e.thresholds.face;
      const id = await add(s, { form: 'wave', x: 0, y: A.face.y, width: A.face.width, thickness: A.face.thickness });
      await s.api.setFace(EL);
      const res = {};
      for (const form of ['wave', 'bars']) {
        await s.api.setParam(id, 'form', form);
        if (form === 'bars') await s.api.setParam(id, 'gain', 0); // sessizde thickness yüksekliği: elipsi kesen düz bloklar
        const img = await readStable(s, 'projector', 4);
        // Şerit elipsi kısmen kapsar: kapsama farkından arınmak için yalnız lit piksellerin lineer ortalaması (K15 yöntemi)
        const aspect = img.w / img.h;
        const outer = worldEllipse(EL, aspect, F.outsideScale);
        const core = litMeanLinear(img, worldEllipse(EL, aspect, F.coreScale));
        const outside = litMeanLinear(img, { x0: 0, y0: 0, x1: 1, y1: 1, inside: (x, y) => !outer.inside(x, y) });
        const r = { core, outside, ratio: outside.mean > 0 ? core.mean / outside.mean : NaN };
        res[form] = { coreLitPx: core.n, coreMeanLin: round(core.mean, 5), outsideMeanLin: round(outside.mean, 5), ratio: round(r.ratio, 4), dim: await s.api.faceDim(), corner: cornerMax(img) };
        await s.shot(`e134-yuz-${form}`, 'projector');
        expect(outside.n, `${form}: elips dışında lit piksel (pozitif kontrol)`).toBeGreaterThanOrEqual(A.face.outsideLitMin);
        expect(r.ratio, `${form}: yüz çekirdeği / dışarı oranı`).toBeLessThanOrEqual(F.ratioMax);
        expect(res[form].dim, `${form}: uygulanan kısma`).toBeGreaterThan(0);
        expect(res[form].corner, `${form}: köşe`).toBe(0);
      }
      console.log(`[e2e] E134: ${JSON.stringify(res)}`);
      recordMetric('chromium.f9b2.E134', res);
    });
  });

});
