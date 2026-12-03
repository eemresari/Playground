// E129-E136 · F9b-2 Ses görselleştirici (audioViz; docs/phases/F9b2-plan.md K106-K117). YALNIZ chromium (Electron'a dokunulmadı).
// Sahte ses bas-2hz.wav (60 Hz darbe, 2 Hz): vuruş karesi audioFrame().level ile senkronlanır (sabit bekleme yok).
// Risk: dinamik BufferAttribute (needsUpdate) ve setDrawRange WebGPURenderer'da çiziliyor mu → E130 (piksel kareden kareye değişir).
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { useFixture } from './helpers/signals.js';
import { beatImage, bestBeat, litBBox, nonZeroOutside } from './helpers/audio-viz.js';
import { cornerPatches, stats, worldEllipse, worldRect } from './helpers/pixels.js';
import { centroidShiftPx, litCentroid, litInRegion, maxDiff, pixelAt, worldToVirtualPx } from './helpers/ui.js';
import { litMeanLinear, openUi, readStable, uiOf } from './helpers/ui-flows.js';
import { linearLuma709 } from './helpers/pixels.js';
import { readOut, round, sampleFrames } from './helpers/scene.js';
import { recordMetric } from './helpers/metrics.js';

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', "audioViz e2e yalnız Chromium (Electron'a dokunulmadı)");
});

const A = e2e.audioViz;
const EL = e2e.scenes.faceEllipse;
const D = e2e.ui.position.virtual; // sanal 1920 x 1080
const cornerMax = (img) => Math.max(...cornerPatches().map((c) => stats(img, c).max));
const open = (studio) => studio.open({ projector: true });
const add = (s, params) => s.api.addNode('audioViz', params);
const lit = (img) => litBBox(img);
/** Normalize bölge: dalga/bar şeridi (dünya birimi; dönüşsüz). */
const stripRegion = (img, { x = 0, y = 0, width, h }) => worldRect({ cx: x, cy: y, w: width, h }, img.w / img.h);
const toVirtual = (px, img) => (px / img.w) * D.w;

test.describe('F9b-2 Ses görselleştirici', () => {
  test('E129 üç biçim, ses kapalı: çizilir, köşe yaması 0, siyah zemin, NaN/konsol hatası yok (K106, K108)', async ({ studio }) => {
    const s = await open(studio);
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

  test('E130 dalga + sahte ses: vuruşta bbox yüksekliği ≥ 3x, kareler arası maxDiff > 32 (K108, K109)', async ({ studio }) => {
    const s = await open(studio);
    await add(s, { form: 'wave' });
    await s.api.frames(3);
    const silent = await readStable(s, 'projector');
    const sb = lit(silent);
    expect((await useFixture(s)).result.ok).toBe(true);
    const beat = await bestBeat(s, (img) => lit(img).h);
    const bb = lit(beat.img);
    const next = await readOut(s, 'projector'); // bir sonraki çizilen kare
    const md = Math.max(maxDiff(beat.img, next), maxDiff(silent, beat.img));
    const md2 = maxDiff(beat.img, next);
    const ratio = bb.h / sb.h;
    const stat = { silentH: sb.h, beatH: bb.h, ratio: round(ratio, 2), maxDiffConsecutive: md2, maxDiffSilentBeat: maxDiff(silent, beat.img), levelBefore: round(beat.before, 2), levelAfter: round(beat.after, 2), tries: beat.tries };
    console.log(`[e2e] E130: ${JSON.stringify(stat)}`);
    recordMetric('chromium.f9b2.E130', stat);
    await s.shot('e130-dalga-vurus', 'projector');
    expect(ratio, `vuruş bbox yüksekliği / sessiz (${bb.h}/${sb.h})`).toBeGreaterThanOrEqual(A.wave.heightRatioMin);
    expect(md, `piksel kareden kareye değişir (maxDiff ${md2}; sessiz↔vuruş ${stat.maxDiffSilentBeat})`).toBeGreaterThan(A.wave.maxDiffMin);
    expect(md2, 'ardışık iki kare arası maxDiff (dinamik BufferAttribute her karede yükleniyor)').toBeGreaterThan(A.wave.maxDiffMin);
    expect(cornerMax(beat.img), 'köşe yaması').toBe(0);
    expect(nonZeroOutside(beat.img, bb), 'bbox dışı siyah').toBe(0);
  });

  test('E131 bar + sahte ses: sol/sağ lit ≥ 3x, stop() sonrası ≥ %70 düşüş (K110)', async ({ studio }) => {
    const s = await open(studio);
    const P = e2e.audioViz;
    const id = await add(s, { form: 'bars' });
    const d = (await s.api.state()).nodes[id].params;
    expect((await useFixture(s)).result.ok).toBe(true);
    const half = (img) => {
      const R = stripRegion(img, { x: d.x, y: d.y, width: d.width, h: 2 });
      const mid = (R.x0 + R.x1) / 2;
      return { left: litInRegion(img, { ...R, x1: mid }).lit, right: litInRegion(img, { ...R, x0: mid }).lit, total: litInRegion(img, R).lit };
    };
    const beat = await bestBeat(s, (img) => half(img).total);
    const h = half(beat.img);
    const ratio = h.left / Math.max(1, h.right);
    await s.shot('e131-bar-vurus', 'projector');
    // kaynak durdur: barlar thickness'e iner (yumuşatma bırakma)
    await s.page.evaluate(() => window.studio.inputs.audio.stop());
    let after = null;
    for (let i = 0; i < P.bars.stopPolls; i++) {
      after = half(await readOut(s, 'projector'));
      if (after.total <= h.total * (1 - P.bars.stopDropMin)) break;
    }
    const drop = 1 - after.total / h.total;
    const stat = { left: h.left, right: h.right, ratio: round(ratio, 2), beatTotal: h.total, stoppedTotal: after.total, drop: round(drop, 3), level: round(beat.before, 2) };
    console.log(`[e2e] E131: ${JSON.stringify(stat)}`);
    recordMetric('chromium.f9b2.E131', stat);
    await s.shot('e131-bar-durdu', 'projector');
    expect(h.total, 'vuruşta bar çiziliyor').toBeGreaterThan(0);
    expect(ratio, `sol/sağ lit oranı (${h.left}/${h.right})`).toBeGreaterThanOrEqual(P.bars.leftRightRatioMin);
    expect(drop, `stop() sonrası lit düşüşü (${h.total} → ${after.total})`).toBeGreaterThanOrEqual(P.bars.stopDropMin);
    expect(cornerMax(beat.img), 'köşe yaması').toBe(0);
  });

  test('E132 daire + sahte ses: merkez ±2 px, yarıçap sapması ≥ 2x, halka dışı lit yok (K111)', async ({ studio }) => {
    const s = await open(studio);
    const cfg = { form: 'circle', x: 0.3, y: -0.1, width: 0.8 }; // halka vuruşta da kadrajda kalır: width/2 + height + thickness < 0,9
    const id = await add(s, cfg);
    const d = (await s.api.state()).nodes[id].params;
    await s.api.frames(3);
    const centerPx = (img) => ({ cx: ((cfg.x / (img.w / img.h) + 1) / 2) * img.w, cy: ((1 - cfg.y) / 2) * img.h });
    const radial = (img) => {
      const c = centerPx(img);
      const scale = img.h / 2; // 1 dünya birimi = h/2 piksel
      let n = 0, sum = 0, sum2 = 0, maxR = 0;
      for (let y = 0; y < img.h; y++) {
        for (let x = 0; x < img.w; x++) {
          const i = (y * img.w + x) * 4;
          if (Math.max(img.data[i], img.data[i + 1], img.data[i + 2]) <= A.litLevel) continue;
          const r = Math.hypot(x + 0.5 - c.cx, y + 0.5 - c.cy) / scale;
          n++; sum += r; sum2 += r * r; if (r > maxR) maxR = r;
        }
      }
      const mean = sum / n;
      return { n, mean, std: Math.sqrt(Math.max(0, sum2 / n - mean * mean)), maxR };
    };
    const silent = await readStable(s, 'projector');
    const sb = lit(silent);
    const sr = radial(silent);
    expect((await useFixture(s)).result.ok).toBe(true);
    const beat = await bestBeat(s, (img) => radial(img).std);
    const bb = lit(beat.img);
    const br = radial(beat.img);
    const c = centerPx(beat.img);
    const tolPx = (px) => toVirtual(px, beat.img);
    const stat = {
      silentCenterErr: { dx: round(toVirtual(sb.cx - c.cx, silent), 2), dy: round(toVirtual(sb.cy - c.cy, silent), 2) },
      beatCenterErr: { dx: round(tolPx(bb.cx - c.cx), 2), dy: round(tolPx(bb.cy - c.cy), 2) },
      stdSilent: round(sr.std, 4), stdBeat: round(br.std, 4), ratio: round(br.std / sr.std, 2), maxR: round(br.maxR, 3), limit: round(d.width / 2 + d.height + d.thickness, 3),
    };
    console.log(`[e2e] E132: ${JSON.stringify(stat)}`);
    recordMetric('chromium.f9b2.E132', stat);
    await s.shot('e132-daire-vurus', 'projector');
    expect(Math.abs(stat.silentCenterErr.dx), 'sessiz merkez X').toBeLessThanOrEqual(A.circle.centerTolPx);
    expect(Math.abs(stat.silentCenterErr.dy), 'sessiz merkez Y').toBeLessThanOrEqual(A.circle.centerTolPx);
    expect(Math.abs(stat.beatCenterErr.dx), 'vuruş merkez X (bbox merkezi; ayna simetrisi)').toBeLessThanOrEqual(A.circle.centerTolPx);
    // Vuruşta bbox merkezi Y'de kayar (deformasyon yalnız bir yöne: plan K111 varsayımı); halka çapa noktasında kalır:
    // sessiz bbox her kenarda ±tol ile vuruş bbox'ının içindedir ve alt kenar (deformasyonsuz yön) aynıdır.
    expect(bb.x0, 'vuruş bbox sessiz bbox\'ı kapsar (sol)').toBeLessThanOrEqual(sb.x0 + 1);
    expect(bb.x1, 'sağ').toBeGreaterThanOrEqual(sb.x1 - 1);
    expect(bb.y0, 'üst').toBeLessThanOrEqual(sb.y0 + 1);
    expect(bb.y1, 'alt').toBeGreaterThanOrEqual(sb.y1 - 1);
    expect(br.std / sr.std, `yarıçap sapması vuruş/sessiz (${br.std.toFixed(4)}/${sr.std.toFixed(4)})`).toBeGreaterThanOrEqual(A.circle.deviationRatioMin);
    expect(br.maxR, 'halka dışında (yarıçap + height + thickness) lit yok').toBeLessThanOrEqual(d.width / 2 + d.height + d.thickness);
    expect(cornerMax(beat.img), 'köşe yaması').toBe(0);
  });

  test('E133 parametreler çıktıya yansır: konum, rotasyon, kalınlık, renk, genişlik, opaklık (K112, K113)', async ({ studio }) => {
    const s = await open(studio);
    const P = A.params;
    const id = await add(s, { form: 'wave', width: P.base.width, thickness: P.base.thickness }); // ses kapalı: düz şerit, deterministik
    const read = async () => readStable(s, 'projector', 3);
    const base = await read();
    const bb0 = lit(base);
    expect(bb0.n, 'taban çiziliyor').toBeGreaterThan(0);
    const res = { base: { w: bb0.w, h: bb0.h, n: bb0.n } };

    // konum +0,3 (x ve y)
    const expectPx = worldToVirtualPx(P.shift);
    await s.api.setParam(id, 'x', P.shift);
    const sx = centroidShiftPx(base, await read());
    await s.api.setParam(id, 'x', 0);
    await s.api.setParam(id, 'y', P.shift);
    const sy = centroidShiftPx(base, await read());
    await s.api.setParam(id, 'y', 0);
    res.shift = { dx: round(sx.dx, 2), dyOfX: round(sx.dy, 2), dy: round(sy.dy, 2), expectPx: round(expectPx, 2) };
    expect(Math.abs(sx.dx - expectPx), `x +0,3 → dx ${sx.dx.toFixed(2)} (beklenen ${expectPx.toFixed(2)})`).toBeLessThanOrEqual(P.shiftTolPx);
    expect(Math.abs(sy.dy + (P.shift / 2) * D.h), `y +0,3 → dy ${sy.dy.toFixed(2)} (y yukarı: beklenen ${(-(P.shift / 2) * D.h).toFixed(2)})`).toBeLessThanOrEqual(P.shiftTolPx);

    // rotasyon 90: bbox en/boy yer değiştirir
    await s.api.setParam(id, 'rotation', P.rotationDeg);
    const rot = lit(await read());
    await s.api.setParam(id, 'rotation', 0);
    res.rotation = { w: rot.w, h: rot.h };
    expect(Math.abs(rot.w - bb0.h) / bb0.h, `rot 90: yeni en ${rot.w} ≈ eski boy ${bb0.h}`).toBeLessThanOrEqual(P.rotationTol);
    expect(Math.abs(rot.h - bb0.w) / bb0.w, `rot 90: yeni boy ${rot.h} ≈ eski en ${bb0.w}`).toBeLessThanOrEqual(P.rotationTol);

    // kalınlık 2x
    await s.api.setParam(id, 'thickness', P.base.thickness * P.thicknessFactor);
    const th = lit(await read());
    await s.api.setParam(id, 'thickness', P.base.thickness);
    res.thickness = { n: th.n, ratio: round(th.n / bb0.n, 2) };
    expect(th.n / bb0.n, `thickness 2x lit piksel ${th.n}/${bb0.n}`).toBeGreaterThanOrEqual(P.thicknessLitMin);

    // renk
    await s.api.setParam(id, 'color', P.red.hex);
    const red = await read();
    let rMax = 0, gbMax = 0;
    for (let i = 0; i < red.data.length; i += 4) {
      rMax = Math.max(rMax, red.data[i]);
      gbMax = Math.max(gbMax, red.data[i + 1], red.data[i + 2]);
    }
    const c0 = litCentroid(red);
    const px = pixelAt(red, c0.cx / red.w, c0.cy / red.h);
    res.color = { rMax, gbMax, center: px };
    expect(px[0], `merkez R (${px})`).toBeGreaterThan(P.red.rMin);
    expect(gbMax, 'G/B hiçbir pikselde').toBeLessThan(P.red.gbMax);
    await s.api.setParam(id, 'color', '#ffffff');

    // genişlik 2x
    await s.api.setParam(id, 'width', P.base.width * P.widthFactor);
    const wd = lit(await read());
    await s.api.setParam(id, 'width', P.base.width);
    res.width = { w: wd.w, ratio: round(wd.w / bb0.w, 3) };
    expect(Math.abs(wd.w / bb0.w - P.widthFactor) / P.widthFactor, `width 2x bbox en ${wd.w}/${bb0.w}`).toBeLessThanOrEqual(P.widthTol);

    // opaklık 0,5: ışık (lineer) ≈ yarı. Şerit merkez pikseli.
    const full = await read();
    await s.api.setParam(id, 'opacity', P.opacity);
    const half = await read();
    const cF = litCentroid(full);
    const at = (img) => pixelAt(img, cF.cx / img.w, cF.cy / img.h);
    const lin = (p) => linearLuma709(p[0], p[1], p[2]);
    const pf = at(full), ph = at(half);
    const linRatio = lin(ph) / lin(pf);
    const srgbRatio = ph[0] / pf[0];
    res.opacity = { full: pf, half: ph, linRatio: round(linRatio, 3), srgbRatio: round(srgbRatio, 3) };
    console.log(`[e2e] E133: ${JSON.stringify(res)}`);
    recordMetric('chromium.f9b2.E133', res);
    await s.shot('e133-parametreler', 'projector');
    expect(Math.abs(linRatio - P.opacity), `opaklık 0,5: lineer ışık oranı ${linRatio.toFixed(3)} (sRGB kodu oranı ${srgbRatio.toFixed(3)})`).toBeLessThanOrEqual(P.opacityTol);
    expect((await s.api.state()).nodes[id].params.opacity).toBe(P.opacity);
  });

  test('E134 yüz koruma: elips üstünde dalga/bar kısılır, siyah zemin (K114)', async ({ studio }) => {
    const s = await open(studio);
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

  test('E135 Kütüphane → ekle, Inspector Kaynak seçici, audio.bass → thickness, kaydet/aç, undo (K100, K101, K115, K116)', async ({ studio }) => {
    const dir = mkdtempSync(join(tmpdir(), 'studio-e2e-viz-'));
    try {
      const s = await studio.open({ viewport: e2e.ui.layout.viewport, projector: true });
      const ui = uiOf(s);
      // K101: Kütüphane'den ekle; K100: Inspector'da Kaynak seçici
      const id = await ui.addFromLibrary(A.name);
      expect((await s.api.state()).nodes[id].type, 'düğüm audioViz').toBe('audioViz');
      await ui.openScene();
      await ui.select(id);
      await expect(s.page.locator('.st-audio-source'), 'Inspector: Ses Kaynak seçicisi').toHaveCount(1);
      await s.api.setParam(id, 'form', 'bars');
      await s.api.setParam(id, 'gain', 0);
      await s.api.setParam(id, 'thickness', A.bind.thickness);

      // K115: audio.bass → thickness
      const audio = await s.api.addNode('audio');
      await s.api.dispatchOk({ type: 'connection.add', from: { node: audio, output: 'bass' }, to: { node: id, param: 'thickness' }, map: { range: A.bind.range, smooth: 0, curve: 'linear' } });
      await s.api.frames(3);
      const baseLit = lit(await readStable(s, 'projector')).n; // ses kapalı: taban
      expect((await useFixture(s)).result.ok).toBe(true);
      const beat = await bestBeat(s, (img) => lit(img).n);
      const beatLit = lit(beat.img).n;
      await s.page.evaluate(() => window.studio.inputs.audio.stop());
      await s.api.frames(4);
      const backLit = lit(await readStable(s, 'projector')).n;
      const bind = { baseLit, beatLit, factor: round(beatLit / baseLit, 2), backLit, level: round(beat.before, 2) };
      console.log(`[e2e] E135 bağlama: ${JSON.stringify(bind)}`);
      await s.shot('e135-baglama-vurus', 'projector');
      expect(baseLit, 'taban çiziliyor').toBeGreaterThan(0);
      expect(beatLit / baseLit, 'vuruşta kalınlık (lit) ≥ 1,3x').toBeGreaterThanOrEqual(A.bind.litFactorMin);
      expect(Math.abs(backLit / baseLit - 1), 'sinyal kalkınca tabana döner').toBeLessThanOrEqual(A.bind.returnTol);

      // K116: kaydet → aç
      await s.api.setParam(id, 'form', 'circle');
      await s.api.setParam(id, 'bars', 48);
      const before = (await s.api.state()).nodes[id];
      const file = join(dir, 'viz.studyo');
      const [dl] = await Promise.all([s.page.waitForEvent('download'), s.api.saveProjectAs()]);
      await dl.saveAs(file);
      const text = readFileSync(file, 'utf8');
      const saved = JSON.parse(text);
      const nodeKeys = JSON.stringify(Object.values(saved.nodes ?? saved.graph?.nodes ?? {}).flatMap((n) => Object.keys(n.params ?? {})));
      expect(text.length, 'proje dosyası küçük (ses dizisi yok)').toBeLessThan(20_000);
      for (const bad of ['wave', 'spectrum', 'raw']) expect(nodeKeys, `serialize içinde "${bad}" anahtarı yok`).not.toContain(`"${bad}"`);
      await s.api.newProject();
      expect(Object.keys((await s.api.state()).nodes)).toHaveLength(0);
      const fcP = s.page.waitForEvent('filechooser');
      const openP = s.api.openProject();
      await (await fcP).setFiles(file);
      expect((await openP).ok).toBe(true);
      await expect.poll(async () => Object.keys((await s.api.state()).nodes).length, { timeout: 5000 }).toBe(2);
      const after = (await s.api.state()).nodes[id];
      expect(after.type).toBe('audioViz');
      expect(after.params, 'audioViz parametreleri geri geldi').toEqual(before.params);
      expect(await s.page.evaluate(() => window.studio.inputs.audio.status), 'ses kendiliğinden başlamaz').toBe('off');

      // K116: undo ile ekleme/silme tek adım
      const id2 = await s.api.addNode('audioViz');
      expect(await s.api.canUndo()).toBe(true);
      await s.api.storeUndo();
      expect(Object.keys((await s.api.state()).nodes), 'ekleme tek geri alma').not.toContain(id2);
      await s.api.storeRedo();
      expect(Object.keys((await s.api.state()).nodes), 'yinele geri getirir').toContain(id2);
      await s.api.removeNode(id2);
      await s.api.storeUndo();
      expect(Object.keys((await s.api.state()).nodes), 'silme tek geri alma').toContain(id2);
      recordMetric('chromium.f9b2.E135', bind);
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  });

  test('E136 performans: 3 örnek (dalga, bar, daire) + ses çalarken önizleme ≥ 55 FPS (K117)', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    for (const form of ['wave', 'bars', 'circle']) await add(s, { form, y: form === 'wave' ? 0.5 : form === 'bars' ? 0 : -0.1, ...(form === 'circle' ? { width: 0.8 } : {}) });
    expect((await useFixture(s)).result.ok).toBe(true);
    await s.api.frames(30);
    const r = await sampleFrames(s, A.perf.sampleMs);
    const bbs = lit(await readOut(s, 'projector'));
    const stat = { fps: round(r.fps, 1), frameMs: round(r.frameMs, 3), frames: r.frames, lit: bbs.n };
    console.log(`[e2e] E136: ${JSON.stringify(stat)}`);
    recordMetric('chromium.f9b2.E136', stat);
    await s.shot('e136-uc-ornek', 'preview');
    expect(bbs.n, 'üç örnek çiziliyor').toBeGreaterThan(0);
    expect(r.frames, 'örneklenen kare').toBeGreaterThanOrEqual(A.perf.minFrames);
    expect(r.fps, `FPS ${r.fps.toFixed(1)}`).toBeGreaterThanOrEqual(A.perf.fpsMin);
  });
});
