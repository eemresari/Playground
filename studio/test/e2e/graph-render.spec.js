// E38 · graph → render (K21): shape ekle → ≤ 3 kare içinde görünür; opacity 0 → kutu içi maks. kanal 0; geri al → önceki
// piksel değeri ±2; yinele; sil → tüm pikseller 0; silmeyi geri al → yine görünür. Projektör çıktısı (readOutput) ve
// önizleme. chromium + electron.
import { test, expect } from './helpers/studio.js';
import { pollOut, readOut, insideStats, expectPureBlack, maxDiff, framesUntilCenter, round } from './helpers/scene.js';
import { recordMetric } from './helpers/metrics.js';
import { stats, whole, cornerPatches } from './helpers/pixels.js';
import { e2e } from './e2e.config.js';
import { sf, homography, mapUv, px, signedDist, maxOutside, rowSpan, redGreenBoundary } from './helpers/surface.js';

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

  // F20a2 (ADR-0046) K4-K8, K14: yüzey render doğruluğu. Tek test, adımlar sırayla; aynı oturum.
  test('E-SURF yüzey: K4 yüzey yok bayt aynı, K5 köşe, K6 perspektif, K7 maske, K8 iki yüzey + ışık toplama, K14 test deseni', async ({ studio }) => {
    const Y = e2e.surface;
    const s = await studio.open({ projector: true });
    const api = s.api;
    const shapeOn = (x, y, w, h, color) => api.addNode('shape', { form: 'rect', x, y, width: w, height: h, color });
    const full = (color) => shapeOn(0, 0, 4, 4, color); // içerik tuvalini (aspect 1 → [-1,1]²) tümüyle kaplar
    const toPx = (H, img, u, v) => { const [x, y] = mapUv(H, u, v); return [x * img.w, y * img.h]; };
    const settle = () => api.frames(4);

    await test.step('K4 yüzey yok / hepsi kapalı: çıktı bayt aynı, targets 0', async () => {
      await api.addNode(SHAPE.operator, SHAPE.params);
      await settle();
      const ref = await readOut(s);
      expect((await sf(s, 'stats')).targets, 'yüzey yok: hedef 0').toBe(0);
      const off = await sf(s, 'add', { enabled: false });
      await settle();
      const withOff = await readOut(s);
      expect(maxDiff(ref, withOff), 'hepsi kapalı: çıktı bayt aynı').toBe(0);
      expect((await sf(s, 'stats')).targets, 'hepsi kapalı: hedef 0').toBe(0);
      await api.dispatchOk({ type: 'surface.remove', id: off });
      for (const id of Object.keys((await api.state()).nodes)) await api.removeNode(id);
      await settle();
    });

    // K5: düz beyaz içerikli yüzey, trapez köşeleri
    const C = Y.trapezoid;
    const H = homography(C);
    const white = await full('#ffffff');
    const sA = await sf(s, 'add', { corners: C, aspect: 1 });
    await sf(s, 'assign', white, sA);
    await settle();
    await test.step('K5 köşe piksel doğruluğu: iç ≥ 250, dış (0,0,0), kenar ≤ 2 px', async () => {
      const img = (await pollOut(s, (i) => whole(i).max > 0, { maxFrames: 6 })).img;
      await s.shot('yuzey-k5-trapez', 'projector');
      const inner = [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.75, 0.75], [0.25, 0.75]];
      for (const [u, v] of inner) {
        const [x, y] = mapUv(H, u, v);
        const m = Math.min(...px(img, x, y));
        expect(m, `iç nokta H(${u},${v}) → (${x.toFixed(3)},${y.toFixed(3)}) min kanal`).toBeGreaterThanOrEqual(Y.litMin);
      }
      for (const [x, y] of [[0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95]]) {
        expect(px(img, x, y), `dış nokta (${x},${y})`).toEqual([0, 0, 0]);
      }
      const poly = [0, 1, 2, 3].map((k) => [C[2 * k] * img.w, C[2 * k + 1] * img.h]);
      const out = maxOutside(img, poly, Y.outsideMarginPx);
      expect(out.max, `kenardan ≥ ${Y.outsideMarginPx} px dışarıda saf siyah (ihlal ${out.bad} px, ilk ${JSON.stringify(out.at)})`).toBe(0);
      // kenar konumu: orta satırda sol/sağ kenar (düz çizgi TL-BL ve TR-BR)
      const row = Math.round(img.h / 2);
      const yn = (row + 0.5) / img.h;
      const edgeX = (x0, y0, x1, y1) => (x0 + ((yn - y0) / (y1 - y0)) * (x1 - x0)) * img.w;
      const [a, b] = rowSpan(img, row);
      const xl = edgeX(C[0], C[1], C[6], C[7]), xr = edgeX(C[2], C[3], C[4], C[5]);
      console.log(`[e2e] K5 ${img.w}x${img.h} satır ${row}: sol kenar ${a} (beklenen ${xl.toFixed(2)}), sağ kenar ${b} (beklenen ${xr.toFixed(2)})`);
      expect(Math.abs(a - xl), 'sol kenar konumu (px)').toBeLessThanOrEqual(Y.edgeTolPx);
      expect(Math.abs(b - xr), 'sağ kenar konumu (px)').toBeLessThanOrEqual(Y.edgeTolPx);
      recordMetric('chromium.surfaceK5', { w: img.w, h: img.h, leftErrPx: round(Math.abs(a - xl), 2), rightErrPx: round(Math.abs(b - xr), 2) });
    });

    await test.step('K6 perspektif: u=0,5 sınırı H(0,5; v) konumunda ±2 px, afin yaklaşımdan ayırt edilir', async () => {
      await api.removeNode(white);
      const red = await shapeOn(-2, 0, 4, 4, '#ff0000'); // x ∈ [-4,0] → sol yarı (kıskaçlı)
      const green = await shapeOn(2, 0, 4, 4, '#00ff00'); // x ∈ [0,4] → sağ yarı
      await sf(s, 'assign', red, sA);
      await sf(s, 'assign', green, sA);
      await settle();
      const img = (await pollOut(s, (i) => whole(i).max > 0, { maxFrames: 6 })).img;
      await s.shot('yuzey-k6-perspektif', 'projector');
      const [p0x, p0y] = toPx(H, img, 0.5, 0), [p1x, p1y] = toPx(H, img, 0.5, 1);
      // afin yaklaşım: ilk üç köşeden (TL, TR, BL) bilinear olmayan düz eşleme
      const aff = (u, v) => [(C[0] + u * (C[2] - C[0]) + v * (C[6] - C[0])) * img.w, (C[1] + u * (C[3] - C[1]) + v * (C[7] - C[1])) * img.h];
      let maxAffDev = 0;
      for (const row of [Math.round(img.h * 0.35), Math.round(img.h * 0.5), Math.round(img.h * 0.65)]) {
        const t = (row + 0.5 - p0y) / (p1y - p0y);
        const expX = p0x + t * (p1x - p0x);
        const got = redGreenBoundary(img, row);
        const [a0x, a0y] = aff(0.5, 0), [a1x, a1y] = aff(0.5, 1);
        const affX = a0x + ((row + 0.5 - a0y) / (a1y - a0y)) * (a1x - a0x);
        maxAffDev = Math.max(maxAffDev, Math.abs(affX - expX));
        console.log(`[e2e] K6 satır ${row}: ölçülen ${got}, H ${expX.toFixed(2)}, afin ${affX.toFixed(2)}`);
        expect(got, `satır ${row}: kırmızı→yeşil geçişi bulunamadı`).toBeGreaterThan(0);
        expect(Math.abs(got - expX), `satır ${row}: sınır H ile ±${Y.edgeTolPx} px`).toBeLessThanOrEqual(Y.edgeTolPx);
      }
      expect(maxAffDev, 'test afin yaklaşımı ayırt etmeli (afin sapması)').toBeGreaterThanOrEqual(Y.affineMinDevPx);
      await api.removeNode(red);
      await api.removeNode(green);
    });

    await test.step('K7 maske: üçgen içi ≥ 250 dışı 0; içbükey 6 noktalı maskede içbükey bölge 0', async () => {
      const rect = [0.2, 0.1, 0.8, 0.1, 0.8, 0.9, 0.2, 0.9]; // eksen hizalı dörtgen: içerik uv → çıktı doğrusal
      const Hr = homography(rect);
      await sf(s, 'update', sA, { corners: rect });
      const w2 = await full('#ffffff');
      await sf(s, 'assign', w2, sA);
      const tri = [0.5, 0.1, 0.9, 0.9, 0.1, 0.9];
      await sf(s, 'update', sA, { mask: tri });
      await settle();
      let img = (await pollOut(s, (i) => whole(i).max > 0, { maxFrames: 6 })).img;
      await s.shot('yuzey-k7-ucgen', 'projector');
      const at = (u, v) => px(img, ...mapUv(Hr, u, v));
      expect(Math.min(...at(0.5, 0.6)), 'üçgen içi (0,5; 0,6)').toBeGreaterThanOrEqual(Y.litMin);
      expect(Math.min(...at(0.5, 0.85)), 'üçgen içi alt').toBeGreaterThanOrEqual(Y.litMin);
      expect(at(0.15, 0.2), 'üçgen dışı sol-üst').toEqual([0, 0, 0]);
      expect(at(0.85, 0.2), 'üçgen dışı sağ-üst').toEqual([0, 0, 0]);
      // üçgen kenar konumu: v=0,5'te sol kenar u = 0,5 − 0,4·(0,4/0,8)=0,3 → çıktı x
      const row = Math.round(mapUv(Hr, 0.5, 0.5)[1] * img.h - 0.5);
      const [a, b] = rowSpan(img, row);
      const eL = mapUv(Hr, 0.3, 0.5)[0] * img.w, eR = mapUv(Hr, 0.7, 0.5)[0] * img.w;
      console.log(`[e2e] K7 üçgen satır ${row}: ${a}..${b} (beklenen ${eL.toFixed(1)}..${eR.toFixed(1)})`);
      expect(Math.abs(a - eL), 'üçgen sol kenar').toBeLessThanOrEqual(Y.edgeTolPx);
      expect(Math.abs(b - eR), 'üçgen sağ kenar').toBeLessThanOrEqual(Y.edgeTolPx);
      // içbükey 6 noktalı "L": sağ-alt çeyrek ve üst bant yanar, sol-alt çentik karanlık
      await sf(s, 'update', sA, { mask: [0.1, 0.1, 0.9, 0.1, 0.9, 0.9, 0.55, 0.9, 0.55, 0.45, 0.1, 0.45] });
      await settle();
      img = (await pollOut(s, (i) => whole(i).max > 0, { maxFrames: 6 })).img;
      await s.shot('yuzey-k7-icbukey', 'projector');
      expect(at(0.3, 0.7), 'içbükey bölge (çentik)').toEqual([0, 0, 0]);
      expect(at(0.2, 0.9), 'içbükey bölge alt').toEqual([0, 0, 0]);
      expect(Math.min(...at(0.3, 0.25)), 'üst bant yanar').toBeGreaterThanOrEqual(Y.litMin);
      expect(Math.min(...at(0.75, 0.7)), 'sağ kol yanar').toBeGreaterThanOrEqual(Y.litMin);
      const row2 = Math.round(mapUv(Hr, 0.5, 0.7)[1] * img.h - 0.5);
      const [a2] = rowSpan(img, row2);
      const eN = mapUv(Hr, 0.55, 0.7)[0] * img.w;
      expect(Math.abs(a2 - eN), 'içbükey çentik kenarı').toBeLessThanOrEqual(Y.edgeTolPx);
      await api.removeNode(w2);
      await sf(s, 'update', sA, { mask: null });
    });

    await test.step('K8 iki yüzey ayrı içerik + ana katman; çakışmada ışık toplanır, ≤ 255', async () => {
      const A = [0.05, 0.05, 0.45, 0.05, 0.45, 0.5, 0.05, 0.5];
      const B = [0.55, 0.05, 0.95, 0.05, 0.95, 0.5, 0.55, 0.5];
      await sf(s, 'update', sA, { corners: A });
      const sB = await sf(s, 'add', { corners: B, aspect: 1 });
      const nr = await full('#ff0000'), ng = await full('#00ff00');
      const main = await shapeOn(0, -0.6, 0.4, 0.4, '#0000ff'); // ana katman: alt orta
      await sf(s, 'assign', nr, sA);
      await sf(s, 'assign', ng, sB);
      await settle();
      let img = (await pollOut(s, (i) => whole(i).max > 0, { maxFrames: 6 })).img;
      await s.shot('yuzey-k8-iki-yuzey', 'projector');
      expect(px(img, 0.25, 0.28), 'A bölgesi yalnız kırmızı').toEqual([255, 0, 0]);
      expect(px(img, 0.75, 0.28), 'B bölgesi yalnız yeşil').toEqual([0, 255, 0]);
      expect(px(img, 0.5, 0.28), 'A ile B arası boş').toEqual([0, 0, 0]);
      const mb = px(img, 0.5, 0.8);
      expect(mb, 'ana katman nesnesi bükülmeden mavi').toEqual([0, 0, 255]);
      // çakışma: C yüzeyi A'yı kısmen örter, içeriği gri
      const sC = await sf(s, 'add', { corners: [0.25, 0.2, 0.65, 0.2, 0.65, 0.45, 0.25, 0.45], aspect: 1 });
      const ngr = await full('#c0c0c0');
      await sf(s, 'assign', ngr, sC);
      await settle();
      img = (await pollOut(s, (i) => whole(i).max > 0, { maxFrames: 6 })).img;
      await s.shot('yuzey-k8-cakisma', 'projector');
      const single = px(img, 0.55, 0.3); // yalnız C (B x≥0.55 sınırı kenarda değil: 0.55 B'nin sol kenarı; güvenli nokta aşağıda)
      const cOnly = px(img, 0.5, 0.3), overlap = px(img, 0.35, 0.3); // C∩A: x∈[0.25,0.45]
      console.log(`[e2e] K8 yalnız C ${JSON.stringify(cOnly)}, A∩C ${JSON.stringify(overlap)}, kenar ${JSON.stringify(single)}`);
      expect(cOnly, 'yalnız C gri').toEqual([192, 192, 192]);
      expect(Math.max(...overlap), 'toplanan ışık ≤ 255').toBeLessThanOrEqual(255);
      expect(overlap[0], 'kırmızı kanal çakışmada 255 (toplandı, kıskaçlı)').toBe(255);
      expect(overlap[1], 'yeşil kanal C kadar+ (A yeşil katkısı yok): gri korunur').toBeGreaterThanOrEqual(192);
      expect(await api.state().then((st) => st.nodes[main]?.surface), 'ana katman nesnesi yüzeysiz').toBeUndefined();
      expect((await sf(s, 'stats')).targets, 'üç yüzey = üç hedef').toBe(3);
      for (const id of [nr, ng, ngr, main]) await api.removeNode(id);
      for (const id of [sB, sC]) await api.dispatchOk({ type: 'surface.remove', id });
    });

    await test.step('K14 test deseni: köşe işaretleri görünür; durumda ve undo yığınında yok', async () => {
      await sf(s, 'update', sA, { corners: C, aspect: 0 });
      await settle();
      expectPureBlack((await readOut(s)), 'desen kapalı, yüzey içeriksiz');
      const stateBefore = JSON.stringify(await api.state());
      const undoBefore = await api.canUndo();
      await sf(s, 'testPattern', sA);
      await settle();
      const img = (await pollOut(s, (i) => whole(i).max > 0, { maxFrames: 6 })).img;
      await s.shot('yuzey-k14-desen', 'projector');
      // köşe işaretleri: içerik uv'sinde köşenin biraz içinde (0,02; 0,03) → sol-üst kırmızı, sağ-üst yeşil, sağ-alt mavi, sol-alt sarı
      const m = (u, v) => px(img, ...mapUv(H, u, v));
      const [tl, tr, br, bl] = [m(0.02, 0.03), m(0.98, 0.03), m(0.98, 0.97), m(0.02, 0.97)];
      console.log(`[e2e] K14 işaretler: ${JSON.stringify({ tl, tr, br, bl })}`);
      expect(tl[0] > 200 && tl[1] < 60 && tl[2] < 60, `sol-üst kırmızı ${tl}`).toBe(true);
      expect(tr[1] > 200 && tr[0] < 60 && tr[2] < 60, `sağ-üst yeşil ${tr}`).toBe(true);
      expect(br[2] > 200 && br[0] < 60, `sağ-alt mavi ${br}`).toBe(true);
      expect(bl[0] > 200 && bl[1] > 200 && bl[2] < 60, `sol-alt sarı ${bl}`).toBe(true);
      expect(JSON.stringify(await api.state()), 'desen proje durumuna girmez').toBe(stateBefore);
      expect(await api.canUndo(), 'desen undo yığınına girmez').toBe(undoBefore);
      await sf(s, 'testPattern', null);
      await settle();
      expectPureBlack(await readOut(s), 'desen kapanınca siyah');
    });
  });

});
