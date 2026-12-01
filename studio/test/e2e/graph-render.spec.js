// E38 · graph → render (K21): shape ekle → ≤ 3 kare içinde görünür; opacity 0 → kutu içi maks. kanal 0; geri al → önceki
// piksel değeri ±2; yinele; sil → tüm pikseller 0; silmeyi geri al → yine görünür. Projektör çıktısı (readOutput) ve
// önizleme. chromium + electron.
import { test, expect } from './helpers/studio.js';
import { pollOut, readOut, insideStats, expectPureBlack, maxDiff, framesUntilCenter } from './helpers/scene.js';
import { recordMetric } from './helpers/metrics.js';
import { stats, whole, cornerPatches } from './helpers/pixels.js';
import { e2e } from './e2e.config.js';

const K = e2e.thresholds;
const SHAPE = e2e.scenes.shape;

const visible = (img) => insideStats(img).luma >= K.shape.insideMeanLumaMin;
const hidden = (img) => whole(img).max === 0;
const insideDark = (img) => insideStats(img).max === 0;

test.describe('E38 graph → render', () => {
  test('E38 shape ekle / opacity / geri al / yinele / sil / geri al', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    const api = s.api;
    expectPureBlack((await pollOut(s, hidden)).img, 'başlangıç');

    // 1) shape ekle → ≤ 3 kare içinde görünür
    const lat = await framesUntilCenter(s, { type: 'node.add', operator: SHAPE.operator, params: SHAPE.params });
    expect(lat.ok, `shape görünmedi (${JSON.stringify(lat)})`).toBe(true);
    expect(lat.frames, 'komuttan görünür kareye çizilen kare sayısı (K21: ≤ 3)').toBeLessThanOrEqual(e2e.waits.frames);
    recordMetric(`${studio.isElectron ? 'electron' : 'chromium'}.shapeVisibleFrames`, lat.frames);
    const id = Object.keys((await api.state()).nodes)[0];
    const added = await pollOut(s, visible);
    expect(added.ok, `shape ${e2e.waits.frames} okuma/kare içinde görünmedi (kutu içi luma ${insideStats(added.img).luma.toFixed(1)}; köprü: ${JSON.stringify(await s.page.evaluate((n) => window.studio.test.node(n), id))})`).toBe(true);
    const lit = added.img;
    const ins = insideStats(lit);
    expect(ins.luma, 'kutu içi ortalama luma').toBeGreaterThanOrEqual(K.shape.insideMeanLumaMin);
    for (const c of cornerPatches()) expect(stats(lit, c).max, `köşe ${c.name}`).toBe(K.shape.cornerMax);
    await s.shot('shape-gorunur', 'projector');
    // önizleme de aynı sahneyi çizer (letterbox: kutu oranı farklı; yalnız ışık var mı + köşe siyah)
    const pv = await readOut(s, 'preview');
    expect(whole(pv).max, 'önizlemede shape görünmeli').toBeGreaterThan(K.litLevel);
    await s.shot('shape-onizleme', 'preview');

    // 2) opacity 0 → kutu içi maks. kanal 0
    await api.setParam(id, 'opacity', 0);
    const faded = await pollOut(s, insideDark);
    expect(faded.ok, `opacity 0: kutu içi maks. kanal ${insideStats(faded.img).max} (0 beklenir)`).toBe(true);
    expectPureBlack(faded.img, 'opacity 0');

    // 3) geri al → opacity 1 → önceki piksel değeri ±2
    expect(await api.canUndo()).toBe(true);
    await api.undo();
    const back = await pollOut(s, visible);
    expect(back.ok, 'geri al sonrası shape yeniden görünmeli').toBe(true);
    expect(maxDiff(back.img, lit), 'geri al sonrası piksel farkı (önceki görüntüye göre)').toBeLessThanOrEqual(K.shape.undoTolerance);

    // 4) yinele → yine opacity 0
    expect(await api.canRedo()).toBe(true);
    await api.redo();
    expect((await pollOut(s, insideDark)).ok, 'yinele sonrası kutu içi karanlık').toBe(true);
    await api.undo();
    expect((await pollOut(s, visible)).ok).toBe(true);

    // 5) sil → tüm pikseller 0
    await api.removeNode(id);
    const gone = await pollOut(s, hidden);
    expect(gone.ok, `silinince: maks. kanal ${whole(gone.img).max}`).toBe(true);
    expectPureBlack(gone.img, 'silinmiş');

    // 6) silmeyi geri al → yine görünür, ilk görüntüyle aynı
    await api.undo();
    const again = await pollOut(s, visible);
    expect(again.ok, 'silmeyi geri al sonrası görünmeli').toBe(true);
    expect(maxDiff(again.img, lit), 'silmeyi geri alınca piksel farkı').toBeLessThanOrEqual(K.shape.undoTolerance);

    // 7) eklemeyi geri al → kaybolur; yinele → döner
    await api.undo();
    expect((await pollOut(s, hidden)).ok, 'eklemeyi geri al → kaybolmalı').toBe(true);
    await api.redo();
    expect((await pollOut(s, visible)).ok, 'eklemeyi yinele → görünmeli').toBe(true);
  });

  test('E38 geçersiz komut: sahne ve geçmiş değişmez', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    const id = await s.api.addNode(SHAPE.operator, SHAPE.params);
    expect((await pollOut(s, visible)).ok).toBe(true);
    const before = await s.api.state();
    const r = await s.api.dispatch({ type: 'node.setParam', id, key: 'opacity', value: 5 }); // aralık dışı
    expect(r.ok).toBe(false);
    expect(await s.api.state()).toEqual(before);
    expect((await pollOut(s, visible)).ok, 'reddedilen komut sahneyi bozmamalı').toBe(true);
  });
});
