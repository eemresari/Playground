// F10a1 çıktı efekti e2e'si (T95; K180-K199): E157 regresyon, E158 kütüphane/Sahne bölümü/sıralama, E159 piksel, E160 siyah zemin,
// E161 yüz koruma + B + önizleme=projektör, E162 sinyale bağlı Bloom, E163 FPS + çift işlem, E164 kaydet → aç.
// Teşhis: window.studio.test.fxFrames / fxStats() (testHooks.js). Sayılar e2e.config.js `fx`. Yalnız Chromium.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { readOut, pollOut, expectPureBlack, sampleFrames, maxDiff, round } from './helpers/scene.js';
import { stats, whole, worldEllipse } from './helpers/pixels.js';
import { openUi, readStable, uiOf } from './helpers/ui-flows.js';
import { recordMetric } from './helpers/metrics.js';
import { config } from '../../src/config.js';
import {
  addFx, addSmallBright, cellMeans, channelSeparationPx, fxFrames, fxOrder, fxStats, identical, lightSum, maxFarFrom,
} from './helpers/fx.js';

const F = e2e.fx;
const EL = e2e.scenes.faceEllipse;
const FW = e2e.scenes.fullWhite;
const FACE = e2e.thresholds.face;
const settle = (s) => s.api.frames(F.settleFrames);

test.describe('F10a1 çıktı efektleri', () => {
  test('E157 fx yokken fxFrames 0, stats null; fx eklenip kaldırılınca çıktı bayt bayt eski (K184)', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    await addSmallBright(s);
    await pollOut(s, (i) => whole(i).max > 200);
    await settle(s);
    const base = await readOut(s);
    expect(await fxFrames(s), 'fx yokken fxFrames').toBe(0);
    expect(await fxStats(s), 'fx yokken stats null (zincir hiç kurulmadı)').toBeNull();
    // beden efekti + postfx de fx'i tetiklemez
    await s.page.evaluate(() => window.studio.test.vision.setSyntheticBody(true));
    const g = await s.api.addNode('silhouetteGlow', { breath: 0 });
    await s.api.frames(8);
    expect(await fxFrames(s), 'beden+postfx, fx yok: fxFrames').toBe(0);
    await s.api.removeNode(g);
    await s.page.evaluate(() => window.studio.test.vision.setSyntheticBody(null));
    await settle(s);
    // fx ekle → kaldır: çıktı eskiye döner
    const b = await addFx(s, 'bloomFx', F.bloomStrong);
    await settle(s);
    expect(await fxFrames(s), 'bloom eklenince fxFrames artar').toBeGreaterThan(0);
    await s.api.removeNode(b);
    await settle(s);
    const f0 = await fxFrames(s);
    const after = await readOut(s);
    await s.api.frames(4);
    expect(await fxFrames(s), 'fx kalkınca fxFrames artmaz').toBe(f0);
    expect(maxDiff(base, after), 'fx kaldırılınca çıktı eskiyle aynı').toBe(0);
  });

  test('E158 Kütüphane → ekle → Sahne bölümü; sürükleyerek sıralama; tek geri al (K183, K194, K195)', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    const page = s.page;
    const group = page.locator(`.outliner-section[role=group][aria-label="${F.names.fxGroup}"]`);
    await ui.openScene();
    await expect(group, 'fx yokken bölüm gizli').toBeHidden();
    await ui.openLibrary();
    const cards = page.locator('.library-item[data-kind="fx"]');
    expect(await cards.count(), 'Kütüphane fx kart sayısı').toBe(F.ops.length);
    expect(await page.locator('[data-group="fx"]').count(), 'fx grubu').toBe(1);
    const ids = [];
    for (const op of ['bloomFx', 'rgbKaydirFx', 'filmGrenFx']) {
      await ui.openLibrary(); // ekleme sonrası panel Sahne sekmesine döner
      const n = Object.keys((await s.api.state()).nodes).length;
      await page.locator(`.library-item[data-operator="${op}"]`).first().dblclick();
      await page.waitForFunction((c) => Object.keys(window.studio.store.state.nodes).length > c, n);
    }
    const order = await fxOrder(s);
    ids.push(...order);
    expect(order, '3 fx eklendi').toHaveLength(3);
    await ui.openScene();
    await expect(group, 'fx varken bölüm görünür').toBeVisible();
    const rowIds = () => group.locator('.outliner-row[data-node-id]').evaluateAll((els) => els.map((e) => e.getAttribute('data-node-id')));
    expect(await rowIds(), 'bölüm sırası = uygulanma sırası').toEqual(order);
    expect(await page.locator(`[aria-label="${F.names.objects}"] [data-node-id]`).count(), 'nesne listesine fx karışmaz').toBe(0);
    // sürükle: sonuncuyu ilkinin üstüne
    const before = await s.api.state();
    const rowOf = (id) => group.locator(`.outliner-row[data-node-id="${id}"]`);
    const a = await rowOf(order[2]).boundingBox();
    const b = await rowOf(order[0]).boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.2, { steps: 10 });
    await page.mouse.up();
    await expect.poll(rowIds, { timeout: 3000 }).toEqual([order[2], order[0], order[1]]);
    expect(await fxOrder(s), 'state sırası').toEqual([order[2], order[0], order[1]]);
    await s.api.storeUndo();
    expect(await fxOrder(s), 'tek geri al sırayı eski haline getirir').toEqual(order);
    expect(await rowIds()).toEqual(order);
    void before; void ids;
  });

  test('E159 Bloom eklenen ışık; enabled:false ve mix=0 bayt aynı; sıra A→B ≠ B→A (K183, K197)', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    await addSmallBright(s);
    await pollOut(s, (i) => whole(i).max > 200);
    await settle(s);
    const base = await readOut(s);
    const bloom = await addFx(s, 'bloomFx', F.bloomStrong);
    await settle(s);
    const lit = await readOut(s);
    const ratio = lightSum(lit) / lightSum(base);
    console.log(`[e2e] E159 Bloom eklenen ışık oranı ${round(ratio, 3)}`);
    recordMetric('chromium.fx.bloomLightRatio', round(ratio, 3));
    expect(ratio, 'Bloom açıkken toplam ışık kapalıya göre artar').toBeGreaterThanOrEqual(F.addedLightMin);
    await s.shot('fx-bloom', 'projector');
    await s.api.dispatchOk({ type: 'node.setEnabled', id: bloom, enabled: false });
    await settle(s);
    expect(identical(base, await readOut(s)), 'enabled:false çıktı bayt aynı').toBe(true);
    await s.api.dispatchOk({ type: 'node.setEnabled', id: bloom, enabled: true });
    await s.api.setParam(bloom, 'mix', 0);
    await settle(s);
    expect(identical(base, await readOut(s)), 'mix=0 çıktı bayt aynı').toBe(true);
    await s.api.setParam(bloom, 'mix', 1);
    // Bloom çevrilmeyle değişmeli olduğundan (öteleme-değişmez) sıra farkı yalnız eşik (parlaklık) doğrusalsızlığından doğar:
    // eşik 0,5 → kanalları ayrılmış girdide kırmızı/mavi tek başına eşiğin altında kalır
    await s.api.setParam(bloom, 'threshold', F.orderThreshold);
    // sıra: Bloom → RGB kaydır, sonra tersi
    const rgb = await addFx(s, 'rgbKaydirFx', { amount: 0.05, angle: 0 });
    await settle(s);
    const ab = await readOut(s);
    const sep = channelSeparationPx(ab);
    expect(Math.abs(sep), 'RGB kaydır kanal ayrışması (px)').toBeGreaterThanOrEqual(F.rgbSeparationPx);
    expect(await fxOrder(s)).toEqual([bloom, rgb]);
    await s.api.dispatchOk({ type: 'node.move', id: bloom, index: (await s.api.state()).order.indexOf(rgb) });
    expect(await fxOrder(s), 'node.move sırayı değiştirir').toEqual([rgb, bloom]);
    await settle(s);
    const ba = await readOut(s);
    const d = maxDiff(ab, ba);
    console.log(`[e2e] E159 sıra farkı maks. ${d}/255, RGB ayrışma ${round(sep, 2)} px`);
    recordMetric('chromium.fx.orderDiff', d);
    expect(d, 'A→B ile B→A farklı').toBeGreaterThan(F.orderDiffMin);
  });

  test('E160 siyah zemin: boş sahne + 4 fx uç parametre her piksel (0,0,0); halo köşeleri (K188, K189)', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    for (const op of F.ops) await addFx(s, op, F.extreme[op]);
    await s.api.frames(F.iz.frames);
    const st = await fxStats(s);
    expect(st?.active, 'pozitif kontrol: 4 fx etkin').toBe(F.ops.length);
    expect(await fxFrames(s), 'pozitif kontrol: fx çizildi').toBeGreaterThan(0);
    for (const which of ['projector', 'preview']) {
      for (let i = 0; i < 4; i++) expectPureBlack(await readOut(s, which), `boş sahne + 4 fx (${which}, okuma ${i})`);
    }
    await s.shot('fx-siyah-bos', 'projector');
    // halo: küçük parlak nesne + Bloom + İz uç ayarı
    for (const id of await fxOrder(s)) {
      const t = (await s.api.state()).nodes[id].type;
      if (t !== 'bloomFx' && t !== 'izFx') await s.api.dispatchOk({ type: 'node.setEnabled', id, enabled: false });
    }
    await addSmallBright(s);
    await s.api.frames(F.iz.frames);
    const img = await readOut(s);
    expect(whole(img).max, 'pozitif kontrol: nesne yanıyor').toBeGreaterThan(200);
    const far = maxFarFrom(img, { halfW: F.smallBright.width / 2, halfH: F.smallBright.height / 2 }, config.fx.haloCheckDistance);
    console.log(`[e2e] E160 halo: uzak bölge ${far.n} piksel, maks. ${far.max}`);
    expect(far.n, 'uzak bölge boş değil').toBeGreaterThan(0);
    expect(far.max, `nesneden ≥ ${config.fx.haloCheckDistance} uzak bölge (0,0,0)`).toBe(0);
    for (const c of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const w = 16;
      const r = stats(img, { x0: c[0] ? 1 - w / img.w : 0, y0: c[1] ? 1 - w / img.h : 0, x1: c[0] ? 1 : w / img.w, y1: c[1] ? 1 : w / img.h });
      expect(r.max, `köşe ${c}`).toBe(0);
    }
    await s.shot('fx-halo', 'projector');
  });

  test('E161 yüz elipsi ±2/255, B karartma, önizleme = projektör (K190, K191)', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    await s.api.addNode(FW.operator, FW.params);
    await pollOut(s, (i) => whole(i).max === 255);
    // önizleme-projektör farkının fx'siz tabanı: tam beyaz sahnede iki canvas arasında fx'ten bağımsız ~3,3/255 fark var
    // (teşhis 2026-12-04: fx yok / varsayılan Bloom / güçlü Bloom üçünde de 3,31). K191: fx bu farkı büyütmez.
    await settle(s);
    const cellDiff = async () => {
      const p = cellMeans(await readStable(s, 'projector'));
      const v = cellMeans(await readStable(s, 'preview'));
      return Math.max(...p.map((x, i) => Math.abs(x - v[i])));
    };
    const dmOff = await cellDiff();
    await s.api.setFace(EL);
    await settle(s);
    const core = (img) => stats(img, worldEllipse(EL, img.w / img.h, FACE.coreScale));
    const outside = (img) => stats(img, { x0: 0, y0: 0.9, x1: 0.2, y1: 1 });
    const off = await readOut(s);
    const offCore = core(off);
    await addFx(s, 'bloomFx', F.bloomStrong);
    await s.api.frames(F.settleFrames + 4);
    const on = await readOut(s);
    const onCore = core(on);
    const dim = await s.api.faceDim();
    console.log(`[e2e] E161 elips çekirdeği luma fx kapalı ${round(offCore.luma, 2)} açık ${round(onCore.luma, 2)}; kısma ${dim}`);
    expect(outside(on).luma, 'pozitif kontrol: elips dışı yanıyor').toBeGreaterThanOrEqual(FACE.outsideLumaMin);
    expect(Math.abs(onCore.luma - offCore.luma), 'elips içi fx açık/kapalı fark').toBeLessThanOrEqual(F.faceTol);
    expect(dim, 'kısma dimMin altına inmez').toBeGreaterThanOrEqual(config.safety.face.dimMin);
    expect(onCore.linLuma / outside(on).linLuma, 'elips çekirdek/dışarı oranı').toBeLessThanOrEqual(FACE.ratioMax);
    // önizleme = projektör (hücre ortalamaları)
    await s.api.setFace(null);
    await settle(s);
    const dm = await cellDiff();
    console.log(`[e2e] E161 önizleme-projektör hücre farkı maks. fx kapalı ${round(dmOff, 2)} açık ${round(dm, 2)} /255`);
    expect(Math.abs(dm - dmOff), 'önizleme = projektör (fx farkı büyütmez)').toBeLessThanOrEqual(F.previewTol);
    await s.shot('fx-onizleme', 'preview');
    // B karartma
    await s.page.evaluate(() => window.studio.blackout.set(true));
    for (let i = 0; i < 3; i++) expectPureBlack(await readOut(s, 'projector'), `karartma + fx okuma ${i}`);
    await s.page.evaluate(() => window.studio.blackout.set(false));
  });

  test('E162 LFO\'ya bağlı Bloom şiddeti değişir; derleme sayısı sabit (K182, K185)', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    await addSmallBright(s);
    const bloom = await addFx(s, 'bloomFx', { radius: 1, threshold: 0 });
    const lfo = await s.api.addNode('lfo');
    await s.api.setParam(lfo, 'rate', F.lfo.rate);
    await s.api.dispatchOk({
      type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: bloom, param: 'strength' },
      map: { range: [F.lfo.strength.min, F.lfo.strength.max], smooth: 0, curve: 'linear', invert: false },
    });
    await settle(s);
    const builds0 = (await fxStats(s)).builds;
    const sums = new Set();
    const strengths = new Set();
    for (let i = 0; i < F.lfo.samples; i++) {
      await s.api.frames(3);
      sums.add(Math.round(lightSum(await readOut(s)) / 50));
      const r = await s.page.evaluate((id) => window.studio.test.resolved(id).strength, bloom);
      strengths.add(Math.round(r * 20));
    }
    const builds1 = (await fxStats(s)).builds;
    console.log(`[e2e] E162 ayrık ışık değeri ${sums.size}, çözülmüş şiddet ${strengths.size}, builds ${builds0} → ${builds1}`);
    recordMetric('chromium.fx.lfo', { distinctLight: sums.size, distinctStrength: strengths.size, builds: [builds0, builds1] });
    expect(strengths.size, 'çözülmüş şiddet değişiyor').toBeGreaterThanOrEqual(F.lfo.minDistinct);
    expect(sums.size, 'çıktı ışığı kare kare değişiyor').toBeGreaterThanOrEqual(F.lfo.minDistinct);
    expect(builds1, 'parametre değişimi derleme yapmaz').toBe(builds0);
  });

  test('E163 4 fx + 1 nesne FPS ≥ 55, fx kare maliyeti; beden efekti + postfx + fx Bloom çökmez (K198, K199)', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    await addSmallBright(s);
    await s.api.frames(30);
    const off = await sampleFrames(s, F.perf.sampleMs);
    for (const op of F.ops) await addFx(s, op);
    await s.api.frames(30);
    const on = await sampleFrames(s, F.perf.sampleMs);
    const st = await fxStats(s);
    const cost = on.frameMs - off.frameMs;
    console.log(`[e2e] E163 FPS fx yok ${round(off.fps, 1)} (${round(off.frameMs, 2)} ms), 4 fx ${round(on.fps, 1)} (${round(on.frameMs, 2)} ms), fark ${round(cost, 2)} ms; builds ${st.builds}, active ${st.active}, skipped ${st.skipped}`);
    recordMetric('chromium.fx.perf', { fpsOff: round(off.fps, 1), fpsOn: round(on.fps, 1), frameMsOff: round(off.frameMs, 2), frameMsOn: round(on.frameMs, 2), costMs: round(cost, 2), builds: st.builds });
    expect(st.active, '4 fx etkin').toBe(4);
    expect(on.fps, '4 fx + 1 nesne FPS').toBeGreaterThanOrEqual(F.perf.fpsMin);
    // kare süresi rAF'a kilitli (≈16,7 ms): fark kare-başı maliyetin üst sınırı değil, alt bilgi. Yine de bütçe aşımı bildirilir.
    test.info().annotations.push({ type: 'olcum', description: `fx FPS ${round(off.fps, 1)} → ${round(on.fps, 1)}; kare ${round(off.frameMs, 2)} → ${round(on.frameMs, 2)} ms` });
    // çift işlem: beden efekti (postfx bloom açık) + fx Bloom
    await s.page.evaluate(() => window.studio.test.vision.setSyntheticBody(true));
    await s.api.addNode('silhouetteGlow', { breath: 0 });
    await s.api.frames(20);
    const both = await sampleFrames(s, F.perf.sampleMs);
    console.log(`[e2e] E163 beden + postfx + fx: ${round(both.fps, 1)} FPS`);
    recordMetric('chromium.fx.perfBody', { fps: round(both.fps, 1) });
    expect(both.fps, 'çift işlem FPS').toBeGreaterThanOrEqual(F.perf.fpsMin);
    expect(whole(await readOut(s)).max, 'çift işlem: çıktı canlı').toBeGreaterThan(0);
    expect((await s.page.evaluate(() => window.studio.test.fxFrames)), 'fx çiziyor').toBeGreaterThan(0);
  });

  test('E164 kaydet → yeniden aç: zincir ve sıra korunur (K181)', async ({ studio }) => {
    const dir = mkdtempSync(join(tmpdir(), 'fx-e164-'));
    try {
      const s = await studio.open({ projector: true });
      await addSmallBright(s);
      const a = await addFx(s, 'bloomFx', F.bloomStrong);
      const b = await addFx(s, 'rgbKaydirFx', { amount: 0.02, angle: 30 });
      const c = await addFx(s, 'filmGrenFx', { intensity: 0.3 });
      await s.api.dispatchOk({ type: 'node.move', id: c, index: (await s.api.state()).order.indexOf(a) });
      const order = await fxOrder(s);
      expect(order).toEqual([c, a, b]);
      const before = await s.api.state();
      const file = join(dir, 'fx.studyo');
      const [dl] = await Promise.all([s.page.waitForEvent('download'), s.api.saveProjectAs()]);
      await dl.saveAs(file);
      expect((await s.api.newProject()).ok).toBe(true);
      expect(await fxOrder(s)).toHaveLength(0);
      const fc = s.page.waitForEvent('filechooser');
      const open = s.api.openProject();
      await (await fc).setFiles(file);
      expect((await open).ok).toBe(true);
      await expect.poll(async () => (await fxOrder(s)).length, { timeout: 5000 }).toBe(3);
      const after = await s.api.state();
      expect(await fxOrder(s), 'fx sırası korunur').toEqual(order);
      expect(after.nodes, 'düğümler derin eşit').toEqual(before.nodes);
      expect(after.version ?? after.meta?.version, 'proje sürümü değişmez').toEqual(before.version ?? before.meta?.version);
      await settle(s);
      expect(await fxFrames(s), 'açılan projede fx çiziyor').toBeGreaterThan(0);
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  });
});
