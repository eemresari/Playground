// E45-E53, E55 · F7 sinyal çekirdeği (docs/phases/F7-plan.md K1-K18). Hepsi window.studio üzerinden, DOM seçicisiz.
// chromium + electron (dev modu: Vite 5299). Üretim modu (studio://) E47p ve mikrofon E54 electron/signals.spec.js'te.
// Headless Chromium rAF ~30 Hz, Electron 120 Hz: örnekleyiciler sayfa içinde, çizilen her karede bir örnek, DFT gerçek
// zamanla (düzensiz örnek) hesaplanır; tepe sayımı yalnız plato çift sayımına karşı korunur. Sayılar e2e.config.js signals.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect, waitReady } from './helpers/studio.js';
import { dominantFrequency, findPeaks, swing } from './helpers/series.js';
import { audioToShape, recordFrames, useFixture } from './helpers/signals.js';
import { expectPureBlack, readOut, round } from './helpers/scene.js';
import { queueOpen, queueSave } from './helpers/electron.js';
import { uiOf } from './helpers/ui-flows.js';
import { recordMetric } from './helpers/metrics.js';
import { stats, worldRect, worldEllipse, outsideEllipse, cropContain, cornerPatches } from './helpers/pixels.js';
import { config } from '../../src/config.js';
import { e2e } from './e2e.config.js';

const S = e2e.signals;
const F = e2e.thresholds.face;
const EL = e2e.scenes.faceEllipse;
const who = (studio) => (studio.isElectron ? 'electron' : 'chromium');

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
    // F17 K10: kazanç sahnede (ADR-0040): aynı bas sinyali, gain 1 vs 0,5 (fikstür basında kırpma payı için) → çözülmüş oran ≈ 2
    await test.step('K10 kazanç: gain 1 / gain 0,5 çözülmüş oranı ≈ 2 (bas > 0,1 karelerinde)', async () => {
      const audioId = Object.values((await s.api.state()).nodes).find((n) => n.type === 'audio').id;
      const a = await s.api.addNode('shape', e2e.scenes.shape.params);
      const b = await s.api.addNode('shape', e2e.scenes.shape.params);
      const map = (gain) => ({ range: [0, 1], smooth: 0, curve: 'linear', gain });
      await s.api.dispatchOk({ type: 'connection.add', from: { node: audioId, output: 'bass' }, to: { node: a, param: 'opacity' }, map: map(1) });
      await s.api.dispatchOk({ type: 'connection.add', from: { node: audioId, output: 'bass' }, to: { node: b, param: 'opacity' }, map: map(0.5) });
      const ratio = await recordFrames(
        s,
        `(st) => { const x = st.test.resolved(${JSON.stringify(a)})?.opacity, y = st.test.resolved(${JSON.stringify(b)})?.opacity; return x > 0.1 && y > 0 ? x / y : null; }`,
        { ms: 3000 },
      );
      const vals = ratio.values.filter((v) => v !== null && Number.isFinite(v));
      const med = vals.slice().sort((p, q) => p - q)[Math.floor(vals.length / 2)];
      console.log(`[e2e] K10 oran medyan ${med?.toFixed(3)} (n ${vals.length}/${ratio.values.length})`);
      recordMetric(`${who(studio)}.f17.K10`, { ratioMedian: round(med ?? 0, 3), samples: vals.length });
      expect(vals.length, 'bas > 0,1 örneği var').toBeGreaterThan(5);
      expect(Math.abs(med - 2), `gain oranı ${med}`).toBeLessThanOrEqual(0.05);
      await s.api.removeNode(a);
      await s.api.removeNode(b);
    });
    // F15c K4: renk ← ses (ADR-0037): bas sinyali t, OKLab lerp(#ff0000, #0000ff); sessizde kırmızı, tepede mavi (piksel + çözülmüş)
    await test.step('K4 renk ← ses bas: sessiz ≈ #ff0000, tepe ≈ #0000ff, kanal farkı ≥ 200', async () => {
      await s.api.removeNode(shape);
      const cs = await s.api.addNode('shape', e2e.scenes.shape.params);
      const audioId = Object.values((await s.api.state()).nodes).find((n) => n.type === 'audio').id;
      await s.api.dispatchOk({ type: 'connection.add', from: { node: audioId, output: 'bass' }, to: { node: cs, param: 'color' }, map: { colors: ['#ff0000', '#0000ff'] } });
      const conn = Object.values((await s.api.state()).connections).find((c) => c.to.param === 'color');
      expect(conn.map.colors, 'renk eşlemesi').toEqual(['#ff0000', '#0000ff']);
      const hexOf = async () => s.page.evaluate((id) => window.studio.test.resolved(id)?.color ?? null, cs);
      const ser = await recordFrames(s, `(st) => parseInt(st.test.resolved(${JSON.stringify(cs)})?.color.slice(5, 7), 16)`, { ms: 3000 });
      console.log(`[e2e] K4 mavi serisi min ${Math.min(...ser.values)} maks ${Math.max(...ser.values)} n ${ser.values.length}`);
      const reads = [];
      const t0 = Date.now();
      while (Date.now() - t0 < 4000) {
        const hex = await hexOf();
        const img = await readOut(s, 'preview');
        const st = stats(img, worldRect({ cx: 0, cy: 0, w: 0.1, h: 0.1 }, img.w / img.h));
        reads.push({ hex, px: st.mean.map((v) => Math.round(v)) });
      }
      const byB = [...reads].sort((a, b) => b.px[2] - a.px[2]);
      const byR = [...reads].sort((a, b) => b.px[0] - a.px[0]);
      const peak = byB[0], quiet = byR[0];
      const diff = Math.abs(peak.px[2] - quiet.px[2]);
      console.log(`[e2e] K4 ${who(studio)}: ${reads.length} okuma; sessiz px ${quiet.px} resolved ${quiet.hex}; tepe px ${peak.px} resolved ${peak.hex}; mavi farkı ${diff}/255`);
      recordMetric(`${who(studio)}.f15c.K4`, { reads: reads.length, quiet: quiet.px, peak: peak.px, blueDiff: diff });
      const near = (px, want) => px.every((v, i) => Math.abs(v - want[i]) <= 3);
      expect(near(quiet.px, [255, 0, 0]), `sessiz piksel ${quiet.px} ≈ #ff0000`).toBe(true);
      // Fikstürde bas çıkışı 1,0'a ulaşmaz (tepe ≈ 0,85-0,9; ölçüm: çözülmüş mavi maks ≈ 218): tepe tam #0000ff değil, mavi baskın
      expect(peak.px[2], `tepe pikseli mavi baskın ${peak.px}`).toBeGreaterThanOrEqual(200);
      expect(peak.px[0], `tepe pikseli kırmızı düşük ${peak.px}`).toBeLessThanOrEqual(90);
      expect(Math.max(...ser.values), 'çözülmüş mavi tepesi').toBeGreaterThanOrEqual(200);
      expect(Math.min(...ser.values), 'çözülmüş mavi dibi').toBe(0);
      expect(diff, 'tepe-dip mavi kanal farkı').toBeGreaterThanOrEqual(200);
    });
    // F18a K13: sahte lirik (ADR-0041): lirik düğümü + satir → opacity bağı; satır geçişlerinde tepe, durdurunca taban
    if (!studio.isElectron) await test.step('K13 lirik → opaklık: satır geçişlerinde ≥ 0,9 tepe, ≤ 0,2 dip (≥ 3 geçiş), lineIndex artar, stop → taban, updateMs bütçede', async () => {
      const L = e2e.lyrics;
      const lrc = readFileSync(L.lrc, 'utf8');
      const meta = JSON.parse(readFileSync(L.json, 'utf8'));
      const ui = uiOf(s);
      await s.api.removeNode(Object.values((await s.api.state()).nodes).find((n) => n.type === 'audio').id);
      const target = await s.api.addNode('shape', { ...e2e.scenes.shape.params, opacity: L.base });
      await s.api.addNode('lirik');
      await ui.select(target);
      const cid = await ui.bind('Opaklık', { output: 'Satır' });
      expect(cid, 'lirik bağı kuruldu').toBeTruthy();
      expect((await s.api.state()).connections[cid].from.output).toBe('satir');
      await s.page.evaluate(({ track, lrc }) => window.studio.test.lyrics.play({ track, lrc, startAtMs: 0 }), { track: meta.track, lrc });
      const r = await recordFrames(
        s,
        `(st) => { const f = st.test.lyrics.frame(); const o = st.test.resolved(${JSON.stringify(target)})?.opacity; return typeof o === 'number' ? ((f ? f.lineIndex : -1) + 1) * 10 + o : null; }`,
        { ms: L.windowMs },
      );
      // kodlama: (lineIndex + 1) * 10 + opaklık (opaklık 0..1)
      const idx = r.values.map((v) => Math.floor(v / 10) - 1);
      const vals = r.values.map((v) => v - Math.floor(v / 10) * 10);
      let crossings = 0, armed = true;
      for (const v of vals) {
        if (armed && v >= L.peakMin) { crossings++; armed = false; }
        else if (!armed && v <= L.dipMax) armed = true;
      }
      const fps = (r.frames / r.ms) * 1000;
      const st = await s.page.evaluate(() => window.studio.test.signalStats());
      const status = await s.page.evaluate(() => window.studio.test.lyrics.status);
      console.log(`[e2e] K13 chromium: ${crossings} tepe, maks ${Math.max(...vals).toFixed(3)}, lineIndex ${Math.min(...idx)}..${Math.max(...idx)}, durum ${status}, ${fps.toFixed(1)} fps, updateMs ${st.updateMs}, bütçe ${st.budgetMs}`);
      recordMetric('chromium.f18.K13', { peaks: crossings, max: round(Math.max(...vals), 3), lineMax: Math.max(...idx), fps: round(fps, 1), updateMs: round(st.updateMs, 3) });
      await s.shot('k13-lirik', 'control');
      expect(crossings, `satır geçişi tepe sayısı (maks ${Math.max(...vals)})`).toBeGreaterThanOrEqual(L.minTransitions);
      expect(Math.max(...idx), 'lineIndex arttı').toBeGreaterThanOrEqual(L.minTransitions);
      expect(st.updateMs, 'updateMs ≤ budgetMs').toBeLessThanOrEqual(st.budgetMs);
      await s.page.evaluate(() => window.studio.test.lyrics.stop());
      await s.api.frames(30);
      await expect.poll(() => s.page.evaluate((id) => window.studio.test.resolved(id)?.opacity, target), { timeout: 5000, message: 'stop → taban' }).toBeCloseTo(L.base, 2);
    });
    // F14a ses cihazı menüsü dilimi (yalnız Chromium; sahte cihaz bayrakları)
    if (!studio.isElectron) {
      const KEY = 'playground.audio.devices';
      const page = s.page;
      const btn = () => page.locator('header.app-bar .app-audio');
      const stored = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY);
      await expect(btn()).toContainText('Ses:');
      // mikrofon açık (sahte cihaz): menüden giriş seçimi yeniden başlatır
      await page.evaluate(() => window.studio.inputs.audio.useMic());
      await expect.poll(() => s.api.get('inputs.audio.status'), { timeout: 5_000 }).toBe('running');
      await btn().click();
      const menu = page.locator('[data-panel="ses-cihazi"]');
      await expect(menu).toBeVisible();
      await expect(menu.getByRole('listbox')).toHaveCount(2); // Giriş + Çıkış
      await s.shot?.('f14a-ses-menusu', 'control').catch(() => {});
      const opts = menu.locator('[data-section="input"] [role="option"]');
      const n = await opts.count();
      expect(n, 'Varsayılan + en az bir sahte cihaz').toBeGreaterThanOrEqual(2);
      const pick = opts.nth(1);
      const pickId = await pick.getAttribute('data-id');
      const pickLabel = (await pick.innerText()).trim();
      await pick.click();
      await expect(menu).toBeHidden();
      await expect.poll(() => s.api.get('inputs.audio.status'), { timeout: 5_000, message: 'seçimden sonra running' }).toBe('running');
      await expect.poll(async () => (await stored())?.inputId, { timeout: 5_000 }).toBe(pickId);
      expect((await stored()).version).toBe(1);
      // Esc kapatır
      await btn().click();
      await expect(menu).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      // yenileme sonrası kalır
      await page.reload();
      await waitReady(page);
      expect((await stored())?.inputId, 'yenilemede kayıt kalır').toBe(pickId);
      // olmayan kimlik → varsayılan + uyarı, kayıt silinmez
      const warns = [];
      page.on('console', (m) => { if (m.type() === 'warning') warns.push(m.text()); });
      await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ version: 1, inputId: 'yok-olmayan-cihaz', outputId: '' })), KEY);
      await page.reload();
      await waitReady(page);
      await expect.poll(() => warns.filter((w) => w.includes('Kayıtlı ses cihazı bulunamadı, varsayılan kullanılıyor')).length, { timeout: 5_000, message: `uyarı: ${JSON.stringify(warns)}` }).toBe(1);
      await page.evaluate(() => window.studio.inputs.audio.useMic());
      await expect.poll(() => s.api.get('inputs.audio.status'), { timeout: 5_000 }).toBe('running');
      expect(warns.filter((w) => w.includes('Kayıtlı ses cihazı bulunamadı')).length, 'uyarı bir kez').toBe(1);
      await expect(btn(), 'ses açıkken düşen kimlik → Varsayılan').toHaveText('Ses: Varsayılan');
      expect((await stored())?.inputId, 'kayıt silinmedi').toBe('yok-olmayan-cihaz');
      console.log(`[e2e] E45 ses menüsü ses menüsü: seçilen "${pickLabel}" (${n} giriş seçeneği)`);

    }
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

  test('E53 yüz koruma: ses → opaklık bağlı tam ekran beyaz, yüz/gövde ≤ 0,20; sinyal düğümlü sahne siyah', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    // 1) yalnız sinyal düğümleri (lfo + audio, çalışan ses): projektör ve önizleme tüm pikseller 0
    const lfoId = await s.api.addNode('lfo');
    await s.api.addNode('audio');
    expect((await useFixture(s)).result.ok).toBe(true);
    await s.api.frames(4);
    // F14b2: şerit kapalıyken (34 px) sinyal değerleri güncellenmeye devam eder (LFO çubuğu data-value değişir)
    if (!studio.isElectron) {
      const toggle = s.page.locator('button.signal-strip-toggle');
      if ((await toggle.getAttribute('aria-expanded')) === 'true') await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      const bar = s.page.locator(`.signal-chip[data-node-id="${lfoId}"] [role="meter"]`).first();
      const seen = new Set();
      for (let i = 0; i < 12; i++) { seen.add(await bar.getAttribute('data-value')); await s.page.waitForTimeout(120); }
      expect(seen.size, `şerit kapalıyken LFO değeri güncellenir (${[...seen].slice(0, 4)})`).toBeGreaterThan(2);
      await toggle.click();
    }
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

});

