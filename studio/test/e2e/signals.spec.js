// E45-E53, E55 · F7 sinyal çekirdeği (docs/phases/F7-plan.md K1-K18). Hepsi window.studio üzerinden, DOM seçicisiz.
// chromium + electron (dev modu: Vite 5299). Üretim modu (studio://) E47p ve mikrofon E54 electron/signals.spec.js'te.
// Headless Chromium rAF ~30 Hz, Electron 120 Hz: örnekleyiciler sayfa içinde, çizilen her karede bir örnek, DFT gerçek
// zamanla (düzensiz örnek) hesaplanır; tepe sayımı yalnız plato çift sayımına karşı korunur. Sayılar e2e.config.js signals.
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from './helpers/studio.js';
import { dominantFrequency, findPeaks, swing } from './helpers/series.js';
import { audioToShape, framesUntil, recordCenterLuma, recordFrames, useFixture } from './helpers/signals.js';
import { expectPureBlack, readOut, round, summarize } from './helpers/scene.js';
import { queueOpen, queueSave } from './helpers/electron.js';
import { recordMetric } from './helpers/metrics.js';
import { stats, worldEllipse, outsideEllipse, cropContain, cornerPatches } from './helpers/pixels.js';
import { config } from '../../src/config.js';
import { e2e } from './e2e.config.js';

const S = e2e.signals;
const F = e2e.thresholds.face;
const EL = e2e.scenes.faceEllipse;
const who = (studio) => (studio.isElectron ? 'electron' : 'chromium');

/** Sayfa içi: store durumundan düğüm tabanı (donmuş state). */
const baseOf = (s, id, key) => s.api.state().then((st) => st.nodes[id].params[key]);

test.describe('F7 sinyal çekirdeği', () => {
  test('E45 ses → opaklık: 2,00 ± 0,10 Hz, 10 ± 1 tepe, tepe-dip ≥ 0,5 (çözülmüş değer)', async ({ studio }) => {
    const s = await studio.open();
    const { shape } = await audioToShape(s, { param: 'opacity', output: 'bass' });
    const run = await useFixture(s);
    expect(run.result.ok, `useFile: ${JSON.stringify(run.result)}`).toBe(true);
    expect(run.status).toBe('running');
    expect(await s.api.get('inputs.audio.source')).toBe('file');

    const r = await recordFrames(s, `(st) => st.test.resolved(${JSON.stringify(shape)})?.opacity`, { ms: S.windowMs, warmupMs: S.warmupMs });
    const dom = dominantFrequency(r.times, r.values);
    const peaks = findPeaks(r.times, r.values);
    const sw = swing(r.values);
    const fps = (r.frames / r.ms) * 1000;
    console.log(`[e2e] E45 ${who(studio)}: baskın ${dom.hz.toFixed(2)} Hz, tepe ${peaks.length}, tepe-dip ${sw.toFixed(3)}, örnek ${r.values.length} (${fps.toFixed(1)} fps), useFile ${run.ms.toFixed(0)} ms`);
    recordMetric(`${who(studio)}.f7.E45`, { dominantHz: round(dom.hz, 3), peaks: peaks.length, swing: round(sw, 3), samples: r.values.length, fps: round(fps, 1), useFileMs: round(run.ms, 0) });
    await s.shot('e45-ses-opaklik', 'control');

    expect(Math.abs(dom.hz - S.opacity.hz), `baskın frekans ${dom.hz} Hz`).toBeLessThanOrEqual(S.opacity.hzTol);
    expect(Math.abs(peaks.length - S.opacity.peaks), `tepe sayısı ${peaks.length}`).toBeLessThanOrEqual(S.opacity.peaksTol);
    expect(sw, 'tepe-dip').toBeGreaterThanOrEqual(S.opacity.swingMin);
    expect(await s.api.get('inputs.audio.error'), 'ses hatası yok').toBeNull();
  });

  test('E46 piksel: önizleme merkez luma 2,0 ± 0,15 Hz, ≥ 8 örnek/s', async ({ studio }) => {
    const s = await studio.open();
    await audioToShape(s, { param: 'opacity', output: 'bass' });
    expect((await useFixture(s)).result.ok).toBe(true);
    const r = await recordCenterLuma(s, { ms: S.windowMs, warmupMs: S.warmupMs, which: 'preview' });
    const perSec = r.values.length / (S.windowMs / 1000);
    const dom = dominantFrequency(r.times, r.values);
    const sw = swing(r.values);
    console.log(`[e2e] E46 ${who(studio)}: baskın ${dom.hz.toFixed(2)} Hz, örnek/s ${perSec.toFixed(1)}, luma tepe-dip ${sw.toFixed(1)}`);
    recordMetric(`${who(studio)}.f7.E46`, { dominantHz: round(dom.hz, 3), samplesPerSec: round(perSec, 1), lumaSwing: round(sw, 1) });
    await s.shot('e46-onizleme', 'preview');
    expect(perSec, 'örnek/s').toBeGreaterThanOrEqual(S.pixel.minSamplesPerSec);
    expect(sw, 'merkez luma değişimi (/255)').toBeGreaterThanOrEqual(S.pixel.swingMin);
    expect(Math.abs(dom.hz - S.pixel.hz), `baskın frekans ${dom.hz} Hz`).toBeLessThanOrEqual(S.pixel.hzTol);
  });

  test('E47 BPM 120 ± 2 (≤ 8 s) ve beat 5 s\'de 10 ± 1 tepe (dev modu)', async ({ studio }) => {
    const s = await studio.open();
    const { audio, shape } = await audioToShape(s, { param: 'opacity', output: 'beat' });
    const run = await useFixture(s);
    expect(run.result.ok, JSON.stringify(run.result)).toBe(true);
    const t0 = Date.now();
    const got = await s.page.evaluate(
      async ({ waitMs, pollMs, target, tol }) => {
        const a = window.studio.inputs.audio;
        const t0 = performance.now();
        while (performance.now() - t0 < waitMs) {
          if (Math.abs(a.bpm - target) <= tol) return { bpm: a.bpm, ms: performance.now() - t0, bpmStatus: a.bpmStatus };
          await new Promise((r) => setTimeout(r, pollMs));
        }
        return { bpm: a.bpm, ms: performance.now() - t0, bpmStatus: a.bpmStatus, timeout: true };
      },
      { waitMs: S.bpm.waitMs, pollMs: S.bpm.pollMs, target: S.bpm.target, tol: S.bpm.tol },
    );
    expect(got.bpmStatus, 'BPM analizörü (worklet) hazır olmalı').toBe('ready');
    expect(Math.abs(got.bpm - S.bpm.target), `bpm ${got.bpm} (${Date.now() - t0} ms sonra)`).toBeLessThanOrEqual(S.bpm.tol);
    // bpm çıkışı (sinyal) da aynı değeri verir
    const out = await s.page.evaluate((id) => window.studio.test.outputs(id)?.bpm, audio);
    expect(Math.abs(out - S.bpm.target), `audio.bpm çıkışı ${out}`).toBeLessThanOrEqual(S.bpm.tol);

    const r = await recordFrames(s, `(st) => st.test.outputs(${JSON.stringify(audio)})?.beat`, { ms: S.windowMs });
    const peaks = findPeaks(r.times, r.values);
    const sw = swing(r.values);
    console.log(`[e2e] E47 ${who(studio)}: bpm ${got.bpm.toFixed(2)} (${got.ms.toFixed(0)} ms), beat tepe ${peaks.length}, tepe-dip ${sw.toFixed(2)}, shape ${shape}`);
    recordMetric(`${who(studio)}.f7.E47`, { bpm: round(got.bpm, 2), bpmMs: round(got.ms, 0), beatPeaks: peaks.length, beatSwing: round(sw, 2) });
    expect(Math.abs(peaks.length - S.bpm.beatPeaks), `beat tepe ${peaks.length}`).toBeLessThanOrEqual(S.bpm.beatTol);
    expect(sw, 'beat tepe-dip').toBeGreaterThanOrEqual(S.opacity.swingMin);
  });

  test('E48 LFO → shape.x: 2,00 ± 0,10 Hz (çözülmüş değer)', async ({ studio }) => {
    const s = await studio.open();
    const shape = await s.api.addNode('shape', e2e.scenes.shape.params);
    const lfo = await s.api.addNode('lfo');
    await s.api.setParam(lfo, 'rate', S.lfo.rate);
    await s.api.dispatchOk({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: shape, param: 'x' } });
    const r = await recordFrames(s, `(st) => st.test.resolved(${JSON.stringify(shape)})?.x`, { ms: S.windowMs, warmupMs: 500 });
    const dom = dominantFrequency(r.times, r.values);
    const range = [Math.min(...r.values), Math.max(...r.values)];
    console.log(`[e2e] E48 ${who(studio)}: baskın ${dom.hz.toFixed(2)} Hz, x aralığı [${range[0].toFixed(2)}, ${range[1].toFixed(2)}], örnek ${r.values.length}`);
    recordMetric(`${who(studio)}.f7.E48`, { dominantHz: round(dom.hz, 3), samples: r.values.length });
    expect(Math.abs(dom.hz - S.lfo.hz), `baskın frekans ${dom.hz} Hz`).toBeLessThanOrEqual(S.lfo.hzTol);
    expect(range[1] - range[0], 'x salınımı (aralık [-3,3] → ~6)').toBeGreaterThan(4);
    expect(await baseOf(s, shape, 'x'), 'taban değer store\'da değişmedi').toBe(0);
  });

  test('E49 store dokunulmaz: 120 kare sonra state referansı, geçmiş, otomatik kayıt aynı', async ({ studio }) => {
    const s = await studio.open();
    const shape = await s.api.addNode('shape', e2e.scenes.shape.params);
    const lfo = await s.api.addNode('lfo');
    const audio = await s.api.addNode('audio');
    await s.api.dispatchOk({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: shape, param: 'x' } });
    await s.api.dispatchOk({ type: 'connection.add', from: { node: audio, output: 'bass' }, to: { node: shape, param: 'opacity' } });
    expect((await useFixture(s)).result.ok).toBe(true);
    // otomatik kayıt boşalsın, sonra sayaç/izleyici kur
    await s.page.waitForTimeout(config.autosave.delayMs + e2e.waits.autosavePad);
    const autosaveFile = s.electron ? join(s.electron.userData, 'projeler', config.autosave.fileName) : null;
    const mtime = () => (autosaveFile ? `${statSync(autosaveFile).size}:${statSync(autosaveFile).mtimeMs}` : null);
    const fileBefore = mtime();
    await s.page.evaluate((key) => {
      window.__e2e = { ref: window.studio.store.state, history: JSON.stringify(window.studio.store.history), writes: 0 };
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k === key) window.__e2e.writes++;
        return orig.call(this, k, v);
      };
    }, config.autosave.storageKey);
    const f = await s.page.evaluate(
      (n) =>
        new Promise((res) => {
          const f0 = window.studio.test.frames;
          const tick = () => (window.studio.test.frames - f0 >= n ? res(window.studio.test.frames - f0) : requestAnimationFrame(tick));
          tick();
        }),
      S.frames,
    );
    await s.page.waitForTimeout(config.autosave.delayMs + e2e.waits.autosavePad);
    const after = await s.page.evaluate(() => ({
      same: window.studio.store.state === window.__e2e.ref,
      history: JSON.stringify(window.studio.store.history) === window.__e2e.history,
      writes: window.__e2e.writes,
    }));
    expect(f, 'koşulan kare').toBeGreaterThanOrEqual(S.frames);
    expect(after.same, 'store.state referansı aynı').toBe(true);
    expect(after.history, 'history (undo/redo boyutu) aynı').toBe(true);
    expect(after.writes, 'tarayıcı otomatik kayıt yazımı (localStorage.setItem)').toBe(0);
    if (autosaveFile) expect(mtime(), 'Electron otomatik kayıt dosyası değişmedi').toBe(fileBefore);
    recordMetric(`${who(studio)}.f7.E49`, { frames: f, writes: after.writes });
  });

  test('E50 taban + undo/redo + kurallar (≤ 1 kare)', async ({ studio }) => {
    const s = await studio.open();
    const shape = await s.api.addNode('shape', { ...e2e.scenes.shape.params, x: 0.2 });
    const lfo = await s.api.addNode('lfo');
    const sid = JSON.stringify(shape);
    const lid = JSON.stringify(lfo);
    const conn = await s.api.dispatchOk({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: shape, param: 'x' } });
    await s.api.frames(3);
    const T = `st.test`;
    const resolvedX = `${T}.resolved(${sid}).x`;
    const sigX = `-3 + 6 * ${T}.outputs(${lid}).value`; // varsayılan aralık [-3, 3], doğrusal, yumuşatma 0

    // K9: sinyal canlıyken tabanı değiştir → store tabanı değişir, çözülmüş değer sinyalden
    await s.api.setParam(shape, 'x', 1.5);
    expect(await baseOf(s, shape, 'x'), 'store tabanı').toBe(1.5);
    const live = await s.page.evaluate(
      async ({ sid, lid }) => {
        const t = window.studio.test;
        const diffs = [];
        let off = 0;
        for (let i = 0; i < 6; i++) {
          await new Promise((r) => requestAnimationFrame(r));
          const x = t.resolved(sid).x;
          const v = t.outputs(lid).value;
          diffs.push(Math.abs(x - (-3 + 6 * v)));
          if (Math.abs(x - 1.5) > 1e-6) off++;
        }
        return { maxDiff: Math.max(...diffs), off };
      },
      { sid: shape, lid: lfo },
    );
    expect(live.maxDiff, 'çözülmüş x = -3 + 6·lfo (sinyalden)').toBeLessThan(1e-4);
    expect(live.off, 'çözülmüş değer tabana (1,5) değil sinyale bağlı').toBeGreaterThanOrEqual(4);

    // connection.remove → ≤ 1 karede yeni taban
    let r = await framesUntil(s, `(st) => st.store.dispatch({ type: 'connection.remove', id: ${JSON.stringify(conn)} })`, `(st) => ${resolvedX} === 1.5`);
    expect(r.ok && r.frames <= 1, `remove sonrası taban: ok=${r.ok}, kare=${r.frames}`).toBe(true);
    // geri al → yeniden bağlı (≤ 1 kare)
    r = await framesUntil(s, `(st) => st.store.undo()`, `(st) => Math.abs(${resolvedX} - (${sigX})) < 1e-4 && ${resolvedX} !== 1.5`);
    expect(r.ok && r.frames <= 1, `remove geri alınca bağlama: ok=${r.ok}, kare=${r.frames}`).toBe(true);
    expect(Object.keys((await s.api.state()).connections)).toEqual([conn]);
    // yinele → taban
    r = await framesUntil(s, `(st) => st.store.redo()`, `(st) => ${resolvedX} === 1.5`);
    expect(r.ok && r.frames <= 1, `redo(remove) taban: ok=${r.ok}, kare=${r.frames}`).toBe(true);
    await s.api.storeUndo();

    // K10: setMap → ≤ 1 karede aralık [0,1]; geri al → [-3,3]
    r = await framesUntil(s, `(st) => st.store.dispatch({ type: 'connection.setMap', id: ${JSON.stringify(conn)}, map: { range: [0, 1] } })`, `(st) => { const x = ${resolvedX}; return x >= 0 && x <= 1 && Math.abs(x - ${T}.outputs(${lid}).value) < 1e-4; }`);
    expect(r.ok && r.frames <= 1, `setMap [0,1]: ok=${r.ok}, kare=${r.frames}`).toBe(true);
    r = await framesUntil(s, `(st) => st.store.undo()`, `(st) => Math.abs(${resolvedX} - (${sigX})) < 1e-4`);
    expect(r.ok && r.frames <= 1, `setMap geri al: ok=${r.ok}, kare=${r.frames}`).toBe(true);

    // K10: connection.add geri alınınca taban (shape.y ← lfo)
    const baseY = await baseOf(s, shape, 'y');
    r = await framesUntil(s, `(st) => st.store.dispatch({ type: 'connection.add', from: { node: ${lid}, output: 'value' }, to: { node: ${sid}, param: 'y' } })`, `(st) => ${T}.resolved(${sid}).y !== ${baseY}`);
    expect(r.ok && r.frames <= 1, `add → bağlama: ok=${r.ok}, kare=${r.frames}`).toBe(true);
    r = await framesUntil(s, `(st) => st.store.undo()`, `(st) => ${T}.resolved(${sid}).y === ${baseY}`);
    expect(r.ok && r.frames <= 1, `add geri al → taban: ok=${r.ok}, kare=${r.frames}`).toBe(true);
    r = await framesUntil(s, `(st) => st.store.redo()`, `(st) => ${T}.resolved(${sid}).y !== ${baseY}`);
    expect(r.ok && r.frames <= 1, `add yinele → bağlama: ok=${r.ok}, kare=${r.frames}`).toBe(true);
    recordMetric(`${who(studio)}.f7.E50`, { ok: true });

    // K14: kurallar window.studio üzerinden reddedilir, state referansı değişmez
    const lfo2 = await s.api.addNode('lfo');
    await s.api.dispatchOk({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: lfo2, param: 'rate' } });
    const snap = await s.page.evaluate(() => ({ ref: (window.__ref = window.studio.store.state) && true, json: JSON.stringify(window.studio.store.state), hist: JSON.stringify(window.studio.store.history) }));
    const results = await s.page.evaluate(
      ({ shape, lfo, lfo2 }) => {
        const d = (c) => window.studio.store.dispatch(c);
        return {
          dup: d({ type: 'connection.add', from: { node: lfo2, output: 'value' }, to: { node: shape, param: 'x' } }),
          cycle: d({ type: 'connection.add', from: { node: lfo2, output: 'value' }, to: { node: lfo, param: 'rate' } }),
          unbindable: d({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: shape, param: 'form' } }),
          same: window.studio.store.state === window.__ref,
          json: JSON.stringify(window.studio.store.state),
          hist: JSON.stringify(window.studio.store.history),
        };
      },
      { shape, lfo, lfo2 },
    );
    expect(results.dup.ok, 'çift bağlama reddedilmeli').toBe(false);
    expect(results.cycle.ok, 'döngü reddedilmeli').toBe(false);
    expect(results.unbindable.ok, 'bağlanamaz parametre (shape.form) reddedilmeli').toBe(false);
    expect(results.same, 'state referansı').toBe(true);
    expect(results.json).toBe(snap.json);
    expect(results.hist).toBe(snap.hist);
  });

  test('E51 kaydet → aç: bağlantılar derin eşit, bağlama çalışır, ses kendiliğinden başlamaz', async ({ studio }) => {
    const dir = mkdtempSync(join(tmpdir(), 'studio-e2e-sig-'));
    try {
      const s = await studio.open();
      const shape = await s.api.addNode('shape', e2e.scenes.shape.params);
      const lfo = await s.api.addNode('lfo');
      const audio = await s.api.addNode('audio');
      await s.api.setParam(lfo, 'rate', 2);
      await s.api.dispatchOk({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: shape, param: 'x' }, map: { smooth: 0.3, curve: 'ease-in', invert: true } });
      await s.api.dispatchOk({ type: 'connection.add', from: { node: audio, output: 'bass' }, to: { node: shape, param: 'opacity' } });
      const before = await s.api.state();
      expect(Object.keys(before.connections)).toHaveLength(2);
      // ses açıkken kaydedilir; kayıt/açma sonrası kendiliğinden başlamamalı (yeni sayfa yok: durumu stop ile kapat)
      expect((await useFixture(s)).result.ok).toBe(true);
      await s.page.evaluate(() => window.studio.inputs.audio.stop());

      const file = join(dir, 'sinyal.studyo');
      const file2 = join(dir, 'sinyal-2.studyo');
      const saveTo = async (path) => {
        if (studio.isElectron) {
          await queueSave(s.electron.app, path);
          const r = await s.api.saveProjectAs();
          expect(r.ok, JSON.stringify(r)).toBe(true);
        } else {
          const [dl] = await Promise.all([s.page.waitForEvent('download'), s.api.saveProjectAs()]);
          await dl.saveAs(path);
        }
        return readFileSync(path, 'utf8');
      };
      const text1 = await saveTo(file);
      await s.api.newProject();
      expect(Object.keys((await s.api.state()).connections), 'yeni proje boş').toHaveLength(0);
      if (studio.isElectron) {
        await queueOpen(s.electron.app, file);
        const o = await s.api.openProject();
        expect(o.ok, JSON.stringify(o)).toBe(true);
      } else {
        const fcP = s.page.waitForEvent('filechooser');
        const openP = s.api.openProject(); // input.click() dosya seçiciyi açar; seçim bitince söz çözülür
        await (await fcP).setFiles(file);
        expect((await openP).ok).toBe(true);
      }
      await expect.poll(async () => Object.keys((await s.api.state()).connections).length, { timeout: 5000 }).toBe(2);
      const after = await s.api.state();
      expect(after.connections, 'bağlantılar derin eşit').toEqual(before.connections);
      expect(await s.page.evaluate(() => window.studio.inputs.audio.status), 'ses kendiliğinden başlamaz').toBe('off');
      const text2 = await saveTo(file2);
      expect(text2, 'kanonik bayt aynı (kaydet → aç → kaydet)').toBe(text1);
      // açılınca bağlama çalışır: LFO'lu parametre değişir
      const r = await recordFrames(s, `(st) => st.test.resolved(${JSON.stringify(shape)})?.x`, { ms: 1500, warmupMs: 300 });
      expect(swing(r.values), 'açılan projede LFO → x değişmeli').toBeGreaterThan(0.5);
      // ses bağlantısı kaynak olmadan taban değerde kalır
      const op = await s.page.evaluate((id) => window.studio.test.resolved(id).opacity, shape);
      expect(op, 'ses kaynağı yok → opaklık tabanda').toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  });

  test('E52 izin reddi: denied, tek warn, kare sayacı artar; kaynaksız ve devre dışı → taban', async ({ studio }) => {
    const s = await studio.open();
    const { shape, audio } = await audioToShape(s, { param: 'opacity', output: 'level', shapeParams: { ...e2e.scenes.shape.params, opacity: 0.4 } });
    const sid = JSON.stringify(shape);
    // kaynaksız: tam taban
    const idle = await recordFrames(s, `(st) => st.test.resolved(${sid})?.opacity`, { ms: 700 });
    expect(idle.values.length).toBeGreaterThan(5);
    expect(new Set(idle.values), 'kaynak seçilmemiş ses → opaklık tam taban').toEqual(new Set([0.4]));
    expect(await s.page.evaluate((a) => window.studio.test.outputs(a), audio), 'ses düğümü çıkışı null').toBeNull();

    // getUserMedia reddi (addInitScript yerine çalışma anında yama: createAudioInput nesneyi başvuruyla tutar, çağrıda okur)
    const warns = [];
    s.page.on('console', (m) => {
      if (m.type() === 'warning' && m.text().includes('[studio]')) warns.push(m.text());
    });
    await s.page.evaluate(() => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
    });
    const f0 = await s.page.evaluate(() => window.studio.test.frames);
    const res = await s.page.evaluate(() => window.studio.inputs.audio.useMic());
    expect(res.status, JSON.stringify(res)).toBe('denied');
    expect(await s.page.evaluate(() => window.studio.inputs.audio.status)).toBe('denied');
    expect((await s.page.evaluate(() => window.studio.inputs.audio.error))?.name).toBe('NotAllowedError');
    await s.page.waitForTimeout(S.deniedFramesMs);
    const f1 = await s.page.evaluate(() => window.studio.test.frames);
    expect(f1 - f0, 'reddedildikten sonra kare sayacı artmaya devam eder').toBeGreaterThan(5);
    expect(await s.page.evaluate((id) => window.studio.test.resolved(id).opacity, shape), 'izin reddi → taban').toBe(0.4);
    expect(warns, `tek uyarı: ${JSON.stringify(warns)}`).toHaveLength(1);
    expect(await s.page.evaluate(() => document.documentElement.dataset.studioError ?? null), 'uygulama hata bildirmedi').toBeNull();

    // dosya ile ses gelir; düğüm devre dışı → taban; geri açınca sinyal
    expect((await useFixture(s)).result.ok).toBe(true);
    await s.api.frames(3);
    const live = await recordFrames(s, `(st) => st.test.resolved(${sid})?.opacity`, { ms: 1500 });
    expect(swing(live.values), 'ses açıkken opaklık sinyalden gelir').toBeGreaterThan(0.01);
    await s.api.dispatchOk({ type: 'node.setEnabled', id: audio, enabled: false });
    const off = await framesUntil(s, '(st) => 0', `(st) => st.test.resolved(${sid}).opacity === 0.4`);
    expect(off.ok && off.frames <= 2, `ses düğümü devre dışı → taban (kare ${off.frames})`).toBe(true);
    await s.api.dispatchOk({ type: 'node.setEnabled', id: audio, enabled: true });
    const on = await recordFrames(s, `(st) => st.test.resolved(${sid})?.opacity`, { ms: 1500 });
    expect(swing(on.values), 'yeniden açılınca sinyal geri gelir').toBeGreaterThan(0.01);
    recordMetric(`${who(studio)}.f7.E52`, { deniedFrames: f1 - f0 });
  });

  test('E53 yüz koruma: ses → opaklık bağlı tam ekran beyaz, yüz/gövde ≤ 0,20; sinyal düğümlü sahne siyah', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    // 1) yalnız sinyal düğümleri (lfo + audio, çalışan ses): projektör ve önizleme tüm pikseller 0
    await s.api.addNode('lfo');
    await s.api.addNode('audio');
    expect((await useFixture(s)).result.ok).toBe(true);
    await s.api.frames(4);
    expectPureBlack(await readOut(s, 'projector'), 'yalnız sinyal düğümleri: projektör');
    expectPureBlack(await readOut(s, 'preview'), 'yalnız sinyal düğümleri: önizleme');

    // 2) küçük şekil + ses: dört köşe 0
    const { shape } = await audioToShape(s, { param: 'opacity', output: 'bass', map: { range: S.face.opacityRange, smooth: 0, curve: 'linear' } });
    await s.api.frames(3);
    for (let i = 0; i < 3; i++) {
      const img = await readOut(s, 'projector');
      for (const c of cornerPatches()) expect(stats(img, c).max, `köşe ${c.name}`).toBe(0);
      await s.page.waitForTimeout(S.face.sampleGapMs);
    }

    // 3) tam ekran beyaz + yüz elipsi: opaklık sese bağlı, tüm örneklerde yüz/gövde oranı ≤ 0,20
    await s.api.setParam(shape, 'width', e2e.scenes.fullWhite.params.width);
    await s.api.setParam(shape, 'height', e2e.scenes.fullWhite.params.height);
    await s.api.setFace(EL);
    await s.api.frames(3);
    const ratios = [];
    const opac = [];
    for (let i = 0; i < S.face.samples; i++) {
      const img = await readOut(s, 'projector');
      const aspect = img.w / img.h;
      const core = stats(img, worldEllipse(EL, aspect, F.coreScale));
      const outside = outsideEllipse(img, worldEllipse(EL, aspect, 1), F.outsideScale);
      // Opaklık ~0 iken dışarıda ışık yok (oran 0/0 anlamsız, zaten güvenli): yalnız çekirdek ≤ dışarı sınanır.
      if (outside.luma >= S.face.minOutsideLuma) ratios.push(core.linLuma / outside.linLuma);
      else expect(core.luma, 'ışık yokken çekirdek dışarıdan parlak olamaz').toBeLessThanOrEqual(outside.luma);
      opac.push(await s.page.evaluate((id) => window.studio.test.resolved(id).opacity, shape));
      if (i === 0) await s.shot('e53-yuz-projektor', 'projector');
      await s.page.waitForTimeout(S.face.sampleGapMs);
    }
    // Önizleme: ışık olan (opaklık > 0) bir kare yakalanana dek oku
    const pimg = await readOut(s, 'projector');
    let mp = null;
    let pcore = NaN;
    let pout = NaN;
    for (let i = 0; i < 60; i++) {
      const pv = await readOut(s, 'preview');
      mp = cropContain(pv, pimg.w / pimg.h);
      pout = outsideEllipse(mp, worldEllipse(EL, mp.w / mp.h, 1), F.outsideScale);
      if (pout.luma >= S.face.minOutsideLuma) break;
    }
    pcore = stats(mp, worldEllipse(EL, mp.w / mp.h, F.coreScale)).linLuma;
    pout = pout.linLuma;
    expect(ratios.length, 'oranın ölçülebildiği (dışarıda ışık olan) örnek sayısı').toBeGreaterThanOrEqual(S.face.minLitSamples);
    const worst = Math.max(...ratios);
    console.log(`[e2e] E53 ${who(studio)}: yüz oranı en kötü ${worst.toFixed(4)} (${ratios.length} örnek), opaklık [${Math.min(...opac).toFixed(2)}, ${Math.max(...opac).toFixed(2)}], önizleme ${(pcore / pout).toFixed(4)}`);
    recordMetric(`${who(studio)}.f7.E53`, { worstRatio: round(worst, 4), opacityMin: round(Math.min(...opac), 3), opacityMax: round(Math.max(...opac), 3), previewRatio: round(pcore / pout, 4) });
    await s.shot('e53-yuz-onizleme', 'preview');
    expect(swing(opac), 'opaklık gerçekten sese göre değişti').toBeGreaterThanOrEqual(S.face.opacitySwingMin);
    expect(worst, 'tüm örneklerde yüz/gövde oranı').toBeLessThanOrEqual(F.ratioMax);
    expect(pcore / pout, 'önizleme oranı').toBeLessThanOrEqual(F.ratioMax);
    expect(await s.api.faceDim(), 'uygulanan kısma').toBeGreaterThanOrEqual(config.safety.face.dimMin);
  });

  test('E55 bütçe: sinyal güncellemesi p95, ses açıkken kare sayısı ≥ %90, dış ağ isteği 0', async ({ studio }) => {
    const s = await studio.open();
    const { audio } = await audioToShape(s, { param: 'opacity', output: 'bass' });
    const lfo = await s.api.addNode('lfo');
    await s.api.dispatchOk({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: audio, param: 'gain' } });
    const countFrames = (ms) =>
      s.page.evaluate(async (ms) => {
        const f0 = window.studio.test.frames;
        const t0 = performance.now();
        await new Promise((r) => setTimeout(r, ms));
        return { frames: window.studio.test.frames - f0, ms: performance.now() - t0 };
      }, ms);
    const off = await countFrames(S.budget.sampleMs);
    expect((await useFixture(s)).result.ok).toBe(true);
    await s.api.frames(5);
    const upd = await recordFrames(s, '(st) => st.test.signalStats().updateMs', { ms: S.budget.sampleMs });
    const on = await countFrames(S.budget.sampleMs);
    const fpsOff = (off.frames / off.ms) * 1000;
    const fpsOn = (on.frames / on.ms) * 1000;
    const sum = summarize(upd.values);
    const stats0 = await s.page.evaluate(() => window.studio.test.signalStats());
    console.log(`[e2e] E55 ${who(studio)}: fps ses kapalı ${fpsOff.toFixed(1)} / açık ${fpsOn.toFixed(1)} (oran ${(fpsOn / fpsOff).toFixed(3)}); köprü updateMs p50 ${sum.p50} p95 ${sum.p95} max ${sum.max}; orderBuilds ${stats0.orderBuilds}; sıra ${stats0.signalOrder.length}`);
    recordMetric(`${who(studio)}.f7.E55`, { fpsOff: round(fpsOff, 1), fpsOn: round(fpsOn, 1), ratio: round(fpsOn / fpsOff, 3), updateMs: sum, orderBuilds: stats0.orderBuilds });
    expect(fpsOn / fpsOff, 'ses açıkken / kapalıyken kare sayısı').toBeGreaterThanOrEqual(S.budget.frameRatioMin);
    expect(sum.p95, `bridge.update p95 (bütçe ${stats0.budgetMs} ms)`).toBeLessThanOrEqual(stats0.budgetMs);
    expect(stats0.orderBuilds, 'sinyal sırası yalnız graph değişince kurulur').toBeLessThanOrEqual(8);
    expect(s.external, `dış ağ isteği: ${JSON.stringify(s.external)}`).toEqual([]);
  });
});

