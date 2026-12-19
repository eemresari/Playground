// Çıktı efekti e2e'si (ADR-0031 diyeti): E159 Bloom/sıra/kaldırınca eski, E160 tüm fx siyah zemin + halo, E161 yüz koruma + B.
// fx listesi src/operators manifestlerinden okunur (helpers/fx.js fxOperators).
// Teşhis: window.studio.test.fxFrames / fxStats() (testHooks.js). Sayılar e2e.config.js `fx`. Yalnız Chromium.
import { test, expect } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { sf } from './helpers/surface.js';
import { readOut, pollOut, expectPureBlack, maxDiff, round } from './helpers/scene.js';
import { stats, whole, worldEllipse } from './helpers/pixels.js';
import { readStable } from './helpers/ui-flows.js';
import { recordMetric } from './helpers/metrics.js';
import { config } from '../../src/config.js';
import { buildPaletteLut } from '../../src/operators/palet/lut.js';
import {
  addFx, addSmallBright, cellMeans, channelSeparationPx, fxFrames, fxOrder, fxStats, identical, lightSum, maxFarFrom, fxOperators,
} from './helpers/fx.js';

const F = e2e.fx;
const EL = e2e.scenes.faceEllipse;
const FW = e2e.scenes.fullWhite;
const FACE = e2e.thresholds.face;
const settle = (s) => s.api.frames(F.settleFrames);

test.describe('F10a1 çıktı efektleri', () => {

  test('E159 Bloom eklenen ışık; enabled:false ve mix=0 bayt aynı; sıra A→B ≠ B→A (K183, K197)', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    const bright = await addSmallBright(s);
    await pollOut(s, (i) => whole(i).max > 200);
    await settle(s);
    const base = await readOut(s);
    expect(await fxFrames(s), 'fx yokken fxFrames 0 (zincir hiç kurulmadı)').toBe(0);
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
    // fx'ler kaldırılınca çıktı bayt bayt eski (K184)
    await s.api.removeNode(rgb);
    await s.api.removeNode(bloom);
    await settle(s);
    expect(identical(base, await readOut(s)), 'fx kaldırılınca çıktı eskiyle aynı').toBe(true);

    // F15c3 K13: palet, eşleme kapalı: çıktı palet yokkenkiyle bayt aynı, halka sayılmaz
    const palet = await addFx(s, 'palet', { count: 3, c1: '#102040', c2: '#ff8000', c3: '#00ffc0', eslestir: false });
    await settle(s);
    expect(identical(base, await readOut(s)), 'K13 eslestir kapalı palet: çıktı paletsizle aynı').toBe(true);
    expect((await fxStats(s))?.active ?? 0, 'K13 kapalı palet etkin halka sayılmaz').toBe(0);
    // K14: eşleme açık, mix 1: gri girdiler → LUT rengi (bağımsız hesap: buildPaletteLut), ±3/255
    const stops = ['#102040', '#ff8000', '#00ffc0'];
    const lut = buildPaletteLut(stops, config.palette.lutSize);
    await s.api.dispatchOk({ type: 'node.setEnabled', id: bright, enabled: false });
    const gray = await s.api.addNode(FW.operator, { ...FW.params, color: '#898989' });
    await s.api.setParam(palet, 'eslestir', true);
    await s.api.setParam(palet, 'mix', 1);
    const center = { x0: 0.45, y0: 0.45, x1: 0.55, y1: 0.55 };
    const lutAt = (g) => { const f = (g / 255) * (config.palette.lutSize - 1); const i = Math.floor(f), j = Math.min(config.palette.lutSize - 1, i + 1), a = f - i; return [0, 1, 2].map((c) => lut[i * 4 + c] * (1 - a) + lut[j * 4 + c] * a); };
    for (const g of [0x89, 0xbc, 0xe1]) { // doğrusal ≈ 0,25 / 0,5 / 0,75
      await s.api.setParam(gray, 'color', `#${g.toString(16).repeat(3)}`);
      await settle(s);
      expect((await fxStats(s))?.active, 'K14 pozitif kontrol: eşleme açık palet etkin').toBe(1);
      const got = stats(await readOut(s), center).mean;
      const want = lutAt(g);
      console.log(`[e2e] K14 gri ${g}: çıktı ${got.map((v) => round(v, 1))} beklenen ${want.map((v) => round(v, 1))}`);
      for (let c = 0; c < 3; c++) expect(Math.abs(got[c] - want[c]), `K14 gri ${g} kanal ${c}`).toBeLessThanOrEqual(3);
    }
    await s.shot('fx-palet-esle', 'projector');
    // K17: renk değişimi çıktıyı değiştirir, zincir yeniden derlenmez
    const before = await readOut(s);
    const builds0 = (await fxStats(s)).builds;
    await s.api.setParam(palet, 'c2', '#00ff00');
    await settle(s);
    expect(maxDiff(before, await readOut(s)), 'K17 c2 değişince çıktı değişir').toBeGreaterThan(3);
    expect((await fxStats(s)).builds, 'K17 renk değişimi derleme sayacını artırmaz').toBe(builds0);

    // F19b1 K18/K19/K20: nesneye özel fx katmanı (ADR-0042)
    for (const nid of Object.keys((await s.api.state()).nodes)) await s.api.removeNode(nid);
    const box = (wx, wy, w, img) => ({ x0: 0.5 + (wx - w) * 0.5 / (img.w / img.h), x1: 0.5 + (wx + w) * 0.5 / (img.w / img.h), y0: 0.5 - (wy + w) * 0.5, y1: 0.5 - (wy - w) * 0.5 }); // dünya birimi = yarım kare yüksekliği
    const band = (img, x0, x1) => {
      const out = [];
      for (let y = 0; y < img.h; y++) for (let x = Math.floor(x0 * img.w); x < Math.ceil(x1 * img.w); x++) { const i = (y * img.w + x) * 4; out.push(img.data[i], img.data[i + 1], img.data[i + 2]); }
      return out;
    };
    const bandDiff = (a, b, x0, x1) => { const A = band(a, x0, x1); const B = band(b, x0, x1); let m = 0; for (let i = 0; i < A.length; i++) m = Math.max(m, Math.abs(A[i] - B[i])); return m; };
    const shapeA = await s.api.addNode('shape', { form: 'rect', x: -0.6, y: 0, width: 0.4, height: 0.4, color: '#ffffff' });
    const shapeB = await s.api.addNode('shape', { form: 'rect', x: 0.6, y: 0, width: 0.4, height: 0.4, color: '#ffffff' });
    await settle(s);
    const ref = await readOut(s);
    const aspect = ref.w / ref.h;
    const aMax = 0.5 - 0.1 / aspect; // A bölgesi sol, B sağ (dünya x ±0,6 → ekranda ≈ ±0,17 kare genişliği)
    const tfx = await s.api.dispatchOk({ type: 'node.add', operator: 'rgbKaydirFx', params: { amount: 0.05, angle: 0 }, targets: [shapeA] });
    await settle(s);
    const hit = await readOut(s);
    const dA = bandDiff(ref, hit, 0, aMax);
    const dB = bandDiff(ref, hit, 0.5 + 0.1 / aspect, 1);
    const lay = await s.page.evaluate(() => window.studio.test.fxLayers());
    const sceneA = await s.page.evaluate((id) => window.studio.test.nodeScene(id), shapeA);
    const sceneB = await s.page.evaluate((id) => window.studio.test.nodeScene(id), shapeB);
    console.log(`[e2e] K18 A bölgesi farkı ${dA}, B bölgesi farkı ${dB}, katman ${JSON.stringify(lay)}, sahneler A=${sceneA} B=${sceneB}`);
    await s.shot('fx-hedefli', 'projector');
    expect(dB, 'K18 hedefsiz nesne (B) bölgesi fx\'siz referansla aynı').toBe(0);
    expect(dA, 'K18 hedefli nesne (A) bölgesi farklı').toBeGreaterThan(F.orderDiffMin);
    expect(sceneA, 'K18 A fx katmanında').toBe('layer');
    expect(sceneB, 'K18 B tabanda').toBe('program');
    expect(lay.active, 'K18 tek etkin katman').toBe(1);
    // K19: hedef kaldırılınca B de değişir; tek geri al ile geri döner
    await s.api.dispatchOk({ type: 'node.setTargets', id: tfx, targets: null });
    await settle(s);
    const all = await readOut(s);
    expect(bandDiff(ref, all, 0.5 + 0.1 / aspect, 1), 'K19 hedef kalkınca B de değişir').toBeGreaterThan(F.orderDiffMin);
    await s.api.storeUndo();
    await settle(s);
    const back = await readOut(s);
    expect(bandDiff(hit, back, 0, 1), 'K19 tek geri al hedefli çıktıyı geri getirir').toBe(0);
    // K20: 4 farklı hedef kümesi → en çok 3 katman, atlanan katmanın nesnesi çizilmeye devam eder
    await s.api.removeNode(tfx);
    await s.api.removeNode(shapeA);
    await s.api.removeNode(shapeB);
    const xs = [-0.6, -0.2, 0.2, 0.6];
    const shapes = [];
    for (const x of xs) shapes.push(await s.api.addNode('shape', { form: 'rect', x, y: 0, width: 0.12, height: 0.12, color: '#ffffff' }));
    for (const id of shapes) await s.api.dispatchOk({ type: 'node.add', operator: 'rgbKaydirFx', params: { amount: 0.02, angle: 0 }, targets: [id] });
    await settle(s);
    const lay4 = await s.page.evaluate(() => window.studio.test.fxLayers());
    const scenes = await s.page.evaluate((ids) => ids.map((id) => window.studio.test.nodeScene(id)), shapes);
    const img4 = await readOut(s);
    await s.shot('fx-k20', 'projector');
    console.log(`[e2e] K20 katman ${JSON.stringify(lay4)}, sahneler ${scenes.join(',')}`);
    expect(lay4.active, 'K20 etkin katman ≤ 3').toBeLessThanOrEqual(3);
    expect(lay4.skipped, 'K20 atlanan ≥ 1').toBeGreaterThanOrEqual(1);
    shapes.forEach((id, k) => {
      const b = box(xs[k], 0, 0.05, img4);
      expect(stats(img4, b).max, `K20 nesne ${k} (${scenes[k]}) çizilir`).toBeGreaterThan(200);
    });
    // Ölçüm: 3 katman × 2 halka, rAF fps
    for (let k = 0; k < 3; k++) await s.api.dispatchOk({ type: 'node.add', operator: 'bloomFx', params: { strength: 1, radius: 0.5, threshold: 0.2 }, targets: [shapes[k]] });
    await settle(s);
    const perf = await s.page.evaluate(() => new Promise((res) => {
      const t = window.studio.test; const f0 = t.fxLayerFrames; let n = 0; const t0 = performance.now(); const times = [];
      let last = t0;
      const tick = (now) => { times.push(now - last); last = now; n++; if (now - t0 < 3000) requestAnimationFrame(tick); else res({ fps: n / ((now - t0) / 1000), layers: t.fxLayers(), layerFrames: t.fxLayerFrames - f0, maxMs: Math.max(...times.slice(2)), avgMs: (now - t0) / n }); };
      requestAnimationFrame(tick);
    }));
    console.log(`[e2e] hedefli ölçüm ${JSON.stringify(perf)}`);
    recordMetric('chromium.fx.targetedLayers', { fps: round(perf.fps, 1), avgMs: round(perf.avgMs, 2), maxMs: round(perf.maxMs, 1), layers: perf.layers });
    expect(perf.fps, 'hedefli 3 katman × 2 halka fps').toBeGreaterThanOrEqual(F.perf.fpsMin);

    // F19b2 K28: Inspector Hedef bölümü (ADR-0042 §8)
    await test.step('K28 Inspector hedef: Seçili nesneler + işaretleme → setTargets, piksel yalnız o nesne; Space; [] uyarı; Tüm çıktıya uygula', async () => {
      for (const nid of Object.keys((await s.api.state()).nodes)) await s.api.removeNode(nid);
      const sA = await s.api.addNode('shape', { form: 'rect', x: -0.6, y: 0, width: 0.4, height: 0.4, color: '#ffffff' });
      const sB = await s.api.addNode('shape', { form: 'rect', x: 0.6, y: 0, width: 0.4, height: 0.4, color: '#ffffff' });
      const fxId = await s.api.dispatchOk({ type: 'node.add', operator: 'rgbKaydirFx', params: { amount: 0.05, angle: 0 } });
      await settle(s);
      const ref = await readOut(s); // fx tüm çıktıda
      const aspect = ref.w / ref.h;
      const bandOf = (img, x0, x1) => { const o = []; for (let y = 0; y < img.h; y++) for (let x = Math.floor(x0 * img.w); x < Math.ceil(x1 * img.w); x++) { const i = (y * img.w + x) * 4; o.push(img.data[i], img.data[i + 1], img.data[i + 2]); } return o; };
      const bd = (a, b, x0, x1) => { const A = bandOf(a, x0, x1); const B = bandOf(b, x0, x1); let m = 0; for (let i = 0; i < A.length; i++) m = Math.max(m, Math.abs(A[i] - B[i])); return m; };
      const aMax = 0.5 - 0.1 / aspect;
      const bMin = 0.5 + 0.1 / aspect;
      await s.page.locator(`.outliner-row[data-node-id="${fxId}"]`).first().click();
      const grp = s.page.getByTestId('fx-target');
      await expect(grp, 'Inspector Hedef grubu').toBeVisible();
      await expect(s.page.getByTestId('fx-target-label'), 'etiket: Tüm çıktı').toHaveText('Tüm çıktı');
      const h0 = (await s.api.state()).order.length;
      await s.page.getByTestId('fx-target-mode-sel').click();
      await settle(s);
      expect((await s.api.state()).nodes[fxId].targets, 'Seçili nesneler: []').toEqual([]);
      await expect(s.page.getByTestId('fx-target-warn'), '[] iken uyarı').toBeVisible();
      const none = await readOut(s);
      // [] iken fx hiçbir şeye uygulanmaz → çıktı fx'siz; işaretleyince A bölgesi değişir
      const item = (id) => s.page.locator(`[data-testid="fx-target-item"][data-target="${id}"]`);
      await item(sA).focus();
      await s.page.keyboard.press('Space');
      await settle(s);
      expect((await s.api.state()).nodes[fxId].targets, 'Space ile işaretlendi').toEqual([sA]);
      await expect(item(sA)).toBeChecked();
      await expect(s.page.getByTestId('fx-target-warn')).toBeHidden();
      const onA = await readOut(s);
      const dA = bd(none, onA, 0, aMax), dB = bd(none, onA, bMin, 1);
      console.log(`[e2e] K28 işaretle: A bölgesi farkı ${dA}, B bölgesi farkı ${dB}`);
      expect(dB, 'K28 B bölgesi değişmez').toBe(0);
      expect(dA, 'K28 A bölgesi değişir').toBeGreaterThan(F.orderDiffMin);
      await s.shot('fx-hedef-inspector', 'projector');
      // işareti kaldır → [] (tek komut), uyarı; Tüm çıktıya uygula
      await s.page.evaluate(() => document.activeElement?.blur?.());
      await item(sA).click();
      await settle(s);
      expect((await s.api.state()).nodes[fxId].targets, 'işaret kalkınca []').toEqual([]);
      await expect(s.page.getByTestId('fx-target-warn')).toBeVisible();
      await s.page.getByTestId('fx-target-all').click();
      await settle(s);
      expect((await s.api.state()).nodes[fxId].targets, 'Tüm çıktıya uygula: targets yok').toBeUndefined();
      expect(bd(ref, await readOut(s), 0, 1), 'tüm çıktı = ilk referans').toBe(0);
      void sB; void h0;
    });
    await test.step('F20a2 K10 yüzey fx\'i yalnız o yüzeyi işler; tüm-çıktı fx yüzeyleri de işler; fx yoksa ek hedef yok', async () => {
      for (const id of Object.keys((await s.api.state()).nodes)) await s.api.removeNode(id);
      const sa = await sf(s, 'add', { corners: [0.05, 0.2, 0.45, 0.2, 0.45, 0.8, 0.05, 0.8], aspect: 1 });
      const sb = await sf(s, 'add', { corners: [0.55, 0.2, 0.95, 0.2, 0.95, 0.8, 0.55, 0.8], aspect: 1 });
      const mk = (x, y) => ({ form: 'rect', x, y, width: 0.8, height: 0.8, color: '#ffffff' });
      const nA = await s.api.addNode('shape', mk(0, 0)), nB = await s.api.addNode('shape', mk(0, 0));
      await sf(s, 'assign', nA, sa);
      await sf(s, 'assign', nB, sb);
      const nMain = await s.api.addNode('shape', { form: 'rect', x: 0, y: -0.85, width: 0.3, height: 0.2, color: '#ffffff' }); // ana katman: alt orta
      await settle(s);
      expect((await sf(s, 'stats')).targets, 'fx yokken hedef = yüzey sayısı (ek pingpong yok)').toBe(2);
      const ref = await readOut(s);
      const reg = (img, x0, x1, y0 = 0, y1 = 1) => stats(img, { x0, x1, y0, y1 });
      const diffIn = (a, b, x0, x1, y0, y1) => {
        let m = 0;
        for (let y = Math.floor(y0 * a.h); y < Math.ceil(y1 * a.h); y++) for (let x = Math.floor(x0 * a.w); x < Math.ceil(x1 * a.w); x++) { const i = (y * a.w + x) * 4; for (let c = 0; c < 3; c++) m = Math.max(m, Math.abs(a.data[i + c] - b.data[i + c])); }
        return m;
      };
      expect(reg(ref, 0.05, 0.45, 0.2, 0.8).max, 'pozitif kontrol: A yanıyor').toBeGreaterThan(200);
      // yüzey fx'i: yalnız A (kenar yumuşatma için bölgeyi biraz daralt: kutu içi; fx kayması dışarı taşan halo yaratabilir, bu yüzden A bölgesi yüzey çerçevesi)
      const fxA = await s.api.dispatchOk({ type: 'node.add', operator: 'rgbKaydirFx', params: { amount: 0.05, angle: 0 } });
      await s.api.dispatchOk({ type: 'node.setSurface', id: fxA, surface: sa });
      await settle(s);
      const hit = await readOut(s);
      const dA = diffIn(ref, hit, 0.05, 0.45, 0.2, 0.8), dB = diffIn(ref, hit, 0.5, 1, 0, 1), dMain = diffIn(ref, hit, 0.4, 0.6, 0.85, 1);
      console.log(`[e2e] K10 yüzey fx: A farkı ${dA}, B farkı ${dB}, ana katman farkı ${dMain}, hedef ${(await sf(s, 'stats')).targets}, skippedFx ${(await sf(s, 'stats')).skippedFx}`);
      await s.shot('fx-yuzey', 'projector');
      expect(dA, 'K10 A fark ≥ 40/255').toBeGreaterThanOrEqual(40);
      expect(dB, 'K10 B farkı 0').toBe(0);
      expect(dMain, 'K10 ana katman farkı 0').toBe(0);
      // tüm-çıktı fx: hem A hem B (ve ana katman) işlenir. fxA'yı ana katmana al, yeni fx'i çıktı fx'i bırak.
      await s.api.dispatchOk({ type: 'node.setSurface', id: fxA, surface: null });
      await s.api.dispatchOk({ type: 'node.setParam', id: fxA, key: 'enabled', value: false }).catch(() => {});
      await s.api.removeNode(fxA);
      await s.api.dispatchOk({ type: 'node.add', operator: 'rgbKaydirFx', params: { amount: 0.05, angle: 0 } });
      await settle(s);
      const all = await readOut(s);
      const eA = diffIn(ref, all, 0.05, 0.45, 0.2, 0.8), eB = diffIn(ref, all, 0.55, 0.95, 0.2, 0.8);
      console.log(`[e2e] K10 tüm-çıktı fx: A farkı ${eA}, B farkı ${eB}`);
      expect(eA, 'tüm-çıktı fx A yüzeyini işler').toBeGreaterThanOrEqual(40);
      expect(eB, 'tüm-çıktı fx B yüzeyini işler').toBeGreaterThanOrEqual(40);
      expect(nMain).toBeTruthy();
    });
  });

  test('E160 tüm fx (manifestten): boş sahne uç parametre her piksel (0,0,0); tek parlak nesne + her fx: halo ve köşeler (K188, K189)', async ({ studio }) => {
    const ops = await fxOperators();
    expect(ops.length, 'manifestten en az bir fx okundu').toBeGreaterThan(0);
    const s = await studio.open({ projector: true });
    for (const { id, extreme } of ops) await addFx(s, id, extreme);
    // zincir en çok config.fx.maxActive halka uygular (core/render/fx.js): fx'ler maxActive'lik dilimlerle açılır, hepsi sırayla sınanır
    const order0 = await fxOrder(s);
    const setOnly = async (nids) => { for (const nid of order0) await s.api.dispatchOk({ type: 'node.setEnabled', id: nid, enabled: nids.includes(nid) }); };
    for (let k = 0; k < order0.length; k += config.fx.maxActive) {
      const slice = order0.slice(k, k + config.fx.maxActive);
      await setOnly(slice);
      await s.api.frames(F.iz.frames);
      const st = await fxStats(s);
      expect(st?.active, 'pozitif kontrol: dilimdeki tüm fx etkin').toBe(slice.length);
      expect(await fxFrames(s), 'pozitif kontrol: fx çizildi').toBeGreaterThan(0);
      for (const which of ['projector', 'preview']) {
        for (let i = 0; i < 4; i++) expectPureBlack(await readOut(s, which), `boş sahne + fx dilimi ${k} (${which}, okuma ${i})`);
      }
    }
    await setOnly(order0);
    await s.shot('fx-siyah-bos', 'projector');
    // her fx tek başına: küçük parlak nesne etrafında halo sınırı (halo sınıfı) ve köşeler
    const bright = await addSmallBright(s);
    const ids = {};
    for (const nid of await fxOrder(s)) ids[(await s.api.state()).nodes[nid].type] = nid;
    for (const { id, black } of ops) {
      for (const [type, nid] of Object.entries(ids)) await s.api.dispatchOk({ type: 'node.setEnabled', id: nid, enabled: type === id });
      await s.api.frames(F.iz.frames);
      const img = await readOut(s);
      expect(whole(img).max, `${id}: pozitif kontrol nesne yanıyor`).toBeGreaterThan(200);
      const far = maxFarFrom(img, { halfW: F.smallBright.width / 2, halfH: F.smallBright.height / 2 }, config.fx.haloCheckDistance);
      expect(far.n, `${id}: uzak bölge boş değil`).toBeGreaterThan(0);
      if (black === 'halo') expect(far.max, `${id}: nesneden ≥ ${config.fx.haloCheckDistance} uzak bölge (0,0,0)`).toBe(0);
      for (const c of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const w = 16;
        const r = stats(img, { x0: c[0] ? 1 - w / img.w : 0, y0: c[1] ? 1 - w / img.h : 0, x1: c[0] ? 1 : w / img.w, y1: c[1] ? 1 : w / img.h });
        expect(r.max, `${id}: köşe ${c}`).toBe(0);
      }
    }
    await s.shot('fx-halo', 'projector');
    // K4 (F13c): geri besleme izi nesne kalkınca ≤ F.feedbackBlackFrames karede tam (0,0,0) (sonum ≤ 0,98 + halo blackFloor, ADR-0030 §5)
    // hareketli varsayılan parametreler (kayma/dönme/zoom açık) + en uzun sönüm (sonum* = max): en kötü gerçek kullanım
    const fbOps = ops.filter((o) => o.feedback);
    const fb = fbOps.map((o) => o.id);
    if (fb.length) {
      for (const o of fbOps) for (const [k, v] of Object.entries(o.defaults)) await s.api.setParam(ids[o.id], k, k.startsWith('sonum') ? o.ranges[k].max : v);
      for (const [type, nid] of Object.entries(ids)) await s.api.dispatchOk({ type: 'node.setEnabled', id: nid, enabled: fb.includes(type) });
      await s.api.frames(F.iz.frames);
      expect((await fxStats(s))?.active, 'K4 pozitif kontrol: tüm geri besleme fx etkin').toBe(fb.length);
      expect(whole(await readOut(s)).max, 'K4 pozitif kontrol: geri besleme açık, nesne yanıyor').toBeGreaterThan(200);
      await s.api.dispatchOk({ type: 'node.setEnabled', id: bright, enabled: false });
      await s.api.frames(2);
      expect(whole(await readOut(s)).max, 'K4 pozitif kontrol: nesne kalkınca iz kalıntısı var (geri besleme çalışıyor)').toBeGreaterThan(0);
      await s.api.frames(F.feedbackBlackFrames);
      expectPureBlack(await readOut(s), `K4 nesne kalkınca geri besleme izi ${F.feedbackBlackFrames} karede siyah (${fb.join(', ')})`);
    }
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
    for (const { id, extreme } of await fxOperators()) await addFx(s, id, extreme);
    // zincir en çok config.fx.maxActive halka uygular: dilimlerle sırayla sınanır (dilim 0 önizleme karşılaştırmasında kalır)
    const order0 = await fxOrder(s);
    const setOnly = async (nids) => { for (const nid of order0) await s.api.dispatchOk({ type: 'node.setEnabled', id: nid, enabled: nids.includes(nid) }); };
    for (let k = order0.length - (order0.length % config.fx.maxActive || config.fx.maxActive); k >= 0; k -= config.fx.maxActive) {
      await setOnly(order0.slice(k, k + config.fx.maxActive));
      await s.api.frames(F.settleFrames + 4);
      const on = await readOut(s);
      const onCore = core(on);
      const dim = await s.api.faceDim();
      console.log(`[e2e] E161 dilim ${k}: elips çekirdeği luma fx kapalı ${round(offCore.luma, 2)} açık ${round(onCore.luma, 2)}; kısma ${dim}`);
      // F13a: koyultan fx'ler (vinyet köşeyi, termal beyazı) çıktıyı kendi başına karartır; yüz korumanın değişmezi "fx elips içine ışık EKLEMEZ".
      // Bu yüzden elips içi karşılaştırma tek yönlü (açık ≤ kapalı + tol), pozitif kontrol fx'siz taban ve fx'li çıktının en parlağı.
      expect(outside(off).luma, `dilim ${k}: pozitif kontrol: elips dışı (fx'siz taban) yanıyor`).toBeGreaterThanOrEqual(FACE.outsideLumaMin);
      expect(whole(on).max, `dilim ${k}: pozitif kontrol: fx'li çıktı yanıyor`).toBeGreaterThan(0);
      expect(onCore.luma - offCore.luma, `dilim ${k}: elips içi fx ışık eklemez`).toBeLessThanOrEqual(F.faceTol);
      expect(dim, 'kısma dimMin altına inmez').toBeGreaterThanOrEqual(config.safety.face.dimMin);
      expect(onCore.linLuma / Math.max(outside(off).linLuma, 1e-9), `dilim ${k}: elips çekirdek (fx'li) / dışarı (fx'siz taban) oranı`).toBeLessThanOrEqual(FACE.ratioMax);
    }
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

});
