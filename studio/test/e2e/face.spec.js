// E39 · yüz koruma (K22, göz güvenliği): `?test=1` sentetik elips + tam ekran beyaz shape → elips çekirdeği lineer luma
// / elips dışı lineer luma ≤ 0,20; elips dışı ≥ 230 (pozitif kontrol: ışık gerçekten yanıyor). Projektör çıktısı
// ve önizleme. Kısma platformdadır: kapatma yolu yok (kancada yalnız elips girdisi vardır). chromium + electron.
import { test, expect } from './helpers/studio.js';
import { pollOut, readOut, round } from './helpers/scene.js';
import { stats, worldEllipse, outsideEllipse, whole, cropContain } from './helpers/pixels.js';
import { recordMetric } from './helpers/metrics.js';
import { config } from '../../src/config.js';
import { e2e } from './e2e.config.js';
import { sf, fullSurfaceWith } from './helpers/surface.js';

const F = e2e.thresholds.face;
const EL = e2e.scenes.faceEllipse;

/** Elips çekirdeği ve elips dışı için { core, outside, ratio } (lineer ışıkta oran; sRGB luma da raporlanır). */
function measure(img) {
  const aspect = img.w / img.h;
  const core = stats(img, worldEllipse(EL, aspect, F.coreScale));
  const outside = outsideEllipse(img, worldEllipse(EL, aspect, 1), F.outsideScale);
  return { core, outside, ratio: core.linLuma / outside.linLuma };
}

test.describe('E39 yüz koruma', () => {
  test('E39 elips çekirdeği ≤ 0,20 × dışarısı; dışarısı ≥ 230; yüz yoksa kısma yok; kıskaç: kısma ≥ dimMin, kapatma anahtarı yok', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    await s.api.addNode(e2e.scenes.fullWhite.operator, e2e.scenes.fullWhite.params);

    // Yüz yok: tüm kare beyaz, kısma 0
    expect(await s.api.faceDim(), 'yüz yokken kısma').toBe(0);
    const white = (await pollOut(s, (i) => whole(i).max === 255 && stats(i, { x0: 0, y0: 0, x1: 1, y1: 1 }).luma >= F.outsideLumaMin)).img;
    const noFace = measure(white);
    expect(noFace.core.luma, 'yüz yokken elips içi ışık (kısma olmamalı)').toBeGreaterThanOrEqual(F.outsideLumaMin);

    // Yüz var: elips çekirdeğinde ışık kısılır
    await s.api.setFace(EL);
    const { ok, img } = await pollOut(s, (i) => measure(i).ratio <= F.ratioMax, { maxFrames: 6 });
    const m = measure(img);
    const dim = await s.api.faceDim();
    console.log(`[e2e] yüz koruma ${img.w}x${img.h}: çekirdek lineer ${m.core.linLuma.toFixed(4)} / dışarı ${m.outside.linLuma.toFixed(4)} = ${m.ratio.toFixed(4)}; sRGB luma çekirdek ${m.core.luma.toFixed(1)}, dışarı ${m.outside.luma.toFixed(1)}; kısma ${dim}`);
    recordMetric(`${studio.isElectron ? 'electron' : 'chromium'}.faceRatio`, { ratio: round(m.ratio, 4), coreLinear: round(m.core.linLuma, 4), outsideLinear: round(m.outside.linLuma, 4), dim });
    expect(m.outside.luma, 'elips dışı luma (pozitif kontrol: ışık yanıyor)').toBeGreaterThanOrEqual(F.outsideLumaMin);
    expect(ok, `elips çekirdeği / dışarı oranı ${m.ratio.toFixed(4)} > ${F.ratioMax}`).toBe(true);
    expect(m.ratio).toBeLessThanOrEqual(F.ratioMax);
    expect(dim, 'uygulanan kısma dimMin altında olamaz').toBeGreaterThanOrEqual(config.safety.face.dimMin);
    expect(dim).toBeLessThanOrEqual(1);
    await s.shot('yuz-projektor', 'projector');

    // Önizleme canvas'ı da aynı güvenlik bileşiminden geçer (kısma orada da var): ortası dışarıdan belirgin karanlık
    const pv = await readOut(s, 'preview');
    expect(pv.w, 'önizleme canvas genişliği').toBeGreaterThan(0);
    // letterbox çubukları hariç içerik alanı (program en-boy oranı = projektör görüntüsününki)
    const mp = measure(cropContain(pv, img.w / img.h));
    expect(mp.outside.luma, 'önizleme elips dışı (letterbox hariç)').toBeGreaterThanOrEqual(F.outsideLumaMin);
    expect(mp.ratio, 'önizleme çekirdek/dışarı oranı').toBeLessThanOrEqual(F.ratioMax);
    await s.shot('yuz-onizleme', 'preview');

    // Yüz kaybolunca kısma kalkar
    await s.api.setFace(null);
    await readOut(s, 'projector'); // kısma çizilen karede güncellenir: bir kare bekle
    expect(await s.api.faceDim(), 'yüz kalkınca kısma').toBe(0);
    const back = await pollOut(s, (i) => measure(i).core.luma >= F.outsideLumaMin);
    expect(back.ok, 'yüz kalkınca ışık geri gelmeli').toBe(true);

    // Kıskaç (eski ikinci test, B7b'de birleştirildi): uygulanan kısma >= dimMin; kancada ve window.studio üzerinde kapatma anahtarı yok
    await s.api.setFace(EL);
    await s.api.frames(2);
    const dim2 = await s.api.faceDim();
    expect(dim2).toBeGreaterThanOrEqual(config.safety.face.dimMin);
    const keys = await s.page.evaluate(() => Object.keys(window.studio.test));
    expect(keys.filter((k) => /dim.*(off|disable)|disable|safety|bypass/i.test(k)), 'test kancasında kısmayı kapatan anahtar olmamalı').toEqual([]);
    expect(await s.page.evaluate(() => Object.keys(window.studio))).not.toContain('safety');

    // F19b1 K21: hedefli fx katmanı varken de elips içi kısılır (güvenlik bileşimin sonunda)
    const st = await s.api.state();
    const whiteId = Object.keys(st.nodes).find((id) => st.nodes[id].type === e2e.scenes.fullWhite.operator);
    await s.api.dispatchOk({ type: 'node.add', operator: 'rgbKaydirFx', params: { amount: 0.02, angle: 0 }, targets: [whiteId] });
    const lay = await pollOut(s, (i) => measure(i).ratio <= F.ratioMax && measure(i).outside.luma >= F.outsideLumaMin, { maxFrames: 8 });
    const ml = measure(lay.img);
    console.log(`[e2e] K21 hedefli katman: katman ${JSON.stringify(await s.page.evaluate(() => window.studio.test.fxLayers()))}, oran ${ml.ratio.toFixed(4)}, dışarı luma ${ml.outside.luma.toFixed(1)}`);
    expect((await s.page.evaluate(() => window.studio.test.fxLayers())).active, 'K21 hedefli katman etkin').toBe(1);
    expect(ml.outside.luma, 'K21 pozitif kontrol: elips dışı yanıyor').toBeGreaterThanOrEqual(F.outsideLumaMin);
    expect(ml.ratio, 'K21 hedefli katmanla çekirdek/dışarı oranı').toBeLessThanOrEqual(F.ratioMax);
    await s.shot('yuz-hedefli-fx', 'projector');
    // F20a2 K9: yüzey içeriği üstünde yüz koruma + opaklık/enabled kıskaçları (ADR-0046: güvenlik yüzeylerden sonra)
    await test.step('K9 yüzey içeriği üstünde yüz elipsi + opacity 0/0,5/1 monoton + enabled:false', async () => {
      for (const id of Object.keys((await s.api.state()).nodes)) await s.api.removeNode(id);
      const { surface } = await fullSurfaceWith(s);
      await s.api.setFace(null);
      await s.api.frames(3);

      const steps = [];
      for (const op of e2e.surface.opacitySteps) {
        await sf(s, 'update', surface, { opacity: op });
        await s.api.frames(3);
        const img = await readOut(s);
        steps.push({ op, max: whole(img).max, luma: stats(img, { x0: 0, y0: 0, x1: 1, y1: 1 }).luma });
      }
      console.log(`[e2e] K9 opaklık ölçümü: ${JSON.stringify(steps)}`);
      expect(steps[0].max, 'opacity 0: alan (0,0,0)').toBe(0);
      expect(steps[1].luma, 'opacity 0,5 > 0').toBeGreaterThan(steps[0].luma);
      expect(steps[2].luma, 'opacity 1 > 0,5').toBeGreaterThan(steps[1].luma);
      await sf(s, 'update', surface, { enabled: false });
      await s.api.frames(3);
      // Kapalı yüzeyin nesneleri hiç çizilmez (ana katmanda da değil): alan (0,0,0), hedef kurulmaz (plan K9, sahne güvenliği)
      const offStats = await sf(s, 'stats');
      expect(whole(await readOut(s)).max, 'enabled:false → alan (0,0,0)').toBe(0);
      expect(offStats.targets, 'enabled:false → yüzey hedefi kurulmaz').toBe(0);
      await sf(s, 'update', surface, { enabled: true });
      await s.api.frames(3);
      await s.api.setFace(EL);
      const r = await pollOut(s, (i) => measure(i).ratio <= F.ratioMax, { maxFrames: 8 });
      const my = measure(r.img);
      console.log(`[e2e] K9 yüzey içeriği üstünde yüz koruma: oran ${my.ratio.toFixed(4)}, dışarı luma ${my.outside.luma.toFixed(1)}`);
      expect(my.outside.luma, 'K9 pozitif kontrol: elips dışı yüzey içeriği yanıyor').toBeGreaterThanOrEqual(F.outsideLumaMin);
      expect(my.ratio, 'K9 yüzey içeriğinde çekirdek/dışarı oranı').toBeLessThanOrEqual(F.ratioMax);
      await s.shot('yuz-yuzey-icerigi', 'projector');
    });
  });
});
