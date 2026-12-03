// preview.test.js: önizleme görünümlerinin saf mantığı (F8b1 T20; U-PREV-1..7, K31-K34). GPU yok.
import { describe, it, expect } from 'vitest';
import { cameraFactor, maskTintLinear, previewPlan, srgbToLinear } from '../../../src/core/render/preview.js';
import { metaWithSeg } from '../../../src/ui/panels/viewport.js';
import { config } from '../../../src/config.js';

const P = config.ui.preview;
const on = { kamera: true, maske: true, kirpma: true, kenar: true, iskelet: true, el: true, yuzKoruma: true };
const op = { kamera: 0.4, maske: 0.5 };
const state = (view, over = {}) => ({ view, mirror: true, visible: { ...on, ...over.visible }, opacity: { ...op, ...over.opacity } });
const ready = { cameraReady: true, maskReady: true };
const none = { cameraReady: false, maskReady: false };

describe('cameraFactor', () => {
  it('Çıktı 0; Simülasyon opaklığı simCameraDim ile sınırlar; Maske/Hizalama opaklık; opaklık 0 → 0', () => {
    expect(cameraFactor('output', 1, P.simCameraDim)).toBe(0);
    expect(cameraFactor('simulation', 1, P.simCameraDim)).toBe(P.simCameraDim);
    expect(cameraFactor('simulation', 0.1, P.simCameraDim)).toBe(0.1);
    expect(cameraFactor('mask', 0.4, P.simCameraDim)).toBe(0.4);
    expect(cameraFactor('align', 0.4, P.simCameraDim)).toBe(0.4);
    expect(cameraFactor('mask', 0, P.simCameraDim)).toBe(0);
    expect(cameraFactor('mask', NaN, P.simCameraDim)).toBe(0);
  });
});

describe('maskTintLinear (K32)', () => {
  it('varsayılan opaklıkta sRGB kodlu karşılığı rgb × alpha; opaklık 0 → siyah; opaklık alpha ile sınırlı', () => {
    const lin = maskTintLinear(P.maskTint, P.maskTint.alpha);
    const encoded = lin.map((l) => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055) * 255);
    P.maskTint.rgb.forEach((c, i) => expect(Math.abs(encoded[i] - c * P.maskTint.alpha)).toBeLessThan(0.5));
    expect(maskTintLinear(P.maskTint, 0)).toEqual([0, 0, 0]);
    expect(maskTintLinear(P.maskTint, 1)).toEqual(maskTintLinear(P.maskTint, P.maskTint.alpha));
    expect(srgbToLinear(1)).toBeCloseTo(1, 6);
    expect(srgbToLinear(0)).toBe(0);
  });
});

describe('previewPlan', () => {
  it('Çıktı: doğrudan yol (kamera/maske ne olursa olsun, ayna uygulanmaz) (K31, K33)', () => {
    expect(previewPlan(state('output'), ready, P)).toEqual({ path: 'direct', camera: 0, mask: null, output: true, mirror: false });
  });

  it('Simülasyon: kamera yok/kapalı/opaklık 0 → doğrudan (= Çıktı); kamera var → compose, çıktı + kamera tabanı, maske yok', () => {
    expect(previewPlan(state('simulation'), none, P).path).toBe('direct');
    expect(previewPlan(state('simulation', { visible: { kamera: false } }), ready, P).path).toBe('direct');
    expect(previewPlan(state('simulation', { opacity: { kamera: 0 } }), ready, P).path).toBe('direct');
    const p = previewPlan(state('simulation'), ready, P);
    expect(p).toMatchObject({ path: 'compose', output: true, mask: null, mirror: true });
    expect(p.camera).toBeCloseTo(0.35, 6); // min(0.4, simCameraDim)
  });

  it('Maske: kamera + ton + sahne (F9b-1 K81, varsayılan açık); maske yok/kapalı/opaklık 0 → ton yok; hepsi yoksa yine compose (siyah)', () => {
    const p = previewPlan(state('mask'), ready, P);
    expect(p.path).toBe('compose');
    expect(p.output).toBe(true);
    expect(p.camera).toBe(0.4);
    expect(p.mask).toEqual(maskTintLinear(P.maskTint, 0.5));
    expect(previewPlan(state('mask'), { cameraReady: false, maskReady: false }, P)).toMatchObject({ path: 'compose', camera: 0, mask: null });
    expect(previewPlan(state('mask', { visible: { maske: false } }), ready, P).mask).toBeNull();
    expect(previewPlan(state('mask', { opacity: { maske: 0 } }), ready, P).mask).toBeNull();
    expect(previewPlan(state('mask', { opacity: { kamera: 0 } }), ready, P).camera).toBe(0);
  });

  it('Hizalama: kamera tabanı + sahne (varsayılan açık); maske yok; ayna durumu aktarılır; sahne kapalıysa output:false', () => {
    const p = previewPlan({ ...state('align'), mirror: false }, ready, P);
    expect(p).toMatchObject({ path: 'compose', output: true, mask: null, camera: 0.4, mirror: false });
    expect(previewPlan(state('align', { visible: { sahne: false } }), ready, P).output).toBe(false);
  });

  it('K81 sahne: Maske/Hizalama + sahne açık + kamera kapalı → compose, output:true, camera:0; sahne kapalı → output:false', () => {
    for (const view of ['mask', 'align']) {
      const cam = { kamera: false };
      expect(previewPlan(state(view, { visible: { ...cam, sahne: true } }), ready, P)).toMatchObject({ path: 'compose', output: true, camera: 0 });
      expect(previewPlan(state(view, { visible: { ...cam, sahne: false } }), ready, P)).toMatchObject({ path: 'compose', output: false, camera: 0 });
      expect(previewPlan(state(view, { visible: cam }), none, P)).toMatchObject({ output: true, camera: 0 }); // alan yok = açık
    }
    expect(previewPlan(state('mask', { visible: { sahne: false, kamera: false, maske: false } }), ready, P).mask).toBeNull();
  });

  it('K81 Simülasyon: kamera yok + sahne açık → direct (K33); ikisi kapalı → compose siyah; yalnız kamera → compose output:false; opaklık < 1 → compose', () => {
    expect(previewPlan(state('simulation', { visible: { kamera: false, sahne: true } }), ready, P).path).toBe('direct');
    expect(previewPlan(state('simulation', { visible: { kamera: false, sahne: false } }), ready, P)).toMatchObject({ path: 'compose', output: false, camera: 0, mask: null });
    expect(previewPlan(state('simulation', { visible: { sahne: false } }), ready, P)).toMatchObject({ path: 'compose', output: false });
    expect(previewPlan(state('simulation', { visible: { kamera: false }, opacity: { sahne: 0.5 } }), ready, P)).toMatchObject({ path: 'compose', output: true, outOpacity: 0.5 });
  });

  it('K81 Çıktı: sahne kapalı olsa da hep direct', () => {
    expect(previewPlan(state('output', { visible: { sahne: false } }), ready, P).path).toBe('direct');
  });

  it('K121 Düzenle: Simülasyon gibi; kamera yok/kapalı + sahne açık + opaklık 1 → direct; sahne kapalı → compose output:false; kamera açık → simülasyon çarpanı; mask hep null', () => {
    expect(cameraFactor('edit', 1, P.simCameraDim)).toBe(cameraFactor('simulation', 1, P.simCameraDim));
    expect(cameraFactor('edit', 0.1, P.simCameraDim)).toBe(0.1);
    expect(previewPlan(state('edit', { visible: { kamera: false, sahne: true } }), ready, P).path).toBe('direct');
    expect(previewPlan(state('edit', { visible: { kamera: true, sahne: true } }), none, P).path).toBe('direct'); // kamera hazır değil
    expect(previewPlan(state('edit', { visible: { kamera: false, sahne: false } }), ready, P)).toMatchObject({ path: 'compose', output: false, camera: 0, mask: null });
    const cam = previewPlan(state('edit', { visible: { kamera: true, sahne: true }, opacity: { kamera: 1 } }), ready, P);
    expect(cam).toMatchObject({ path: 'compose', output: true, camera: P.simCameraDim, mask: null, mirror: false }); // Düzenle'de ayna her zaman kapalı (state.mirror=true)
    expect(cam.camera).toBe(previewPlan(state('simulation', { visible: { kamera: true }, opacity: { kamera: 1 } }), ready, P).camera);
    expect(previewPlan(state('edit', { visible: { kamera: false }, opacity: { sahne: 0.5 } }), ready, P)).toMatchObject({ path: 'compose', outOpacity: 0.5, mirror: false });
    for (const vis of [{ maske: true }, { maske: false }]) expect(previewPlan(state('edit', { visible: vis }), ready, P).mask).toBeNull();
  });

  it('kapsam "cikti" (tüm katmanlar görünmez) → Maske/Hizalama kamera ve ton çizmez', () => {
    const none_ = Object.fromEntries(Object.keys(on).map((k) => [k, false]));
    const p = previewPlan({ view: 'mask', mirror: true, visible: none_, opacity: op }, ready, P);
    expect(p).toMatchObject({ camera: 0, mask: null });
  });
});

describe('metaWithSeg', () => {
  it('seg p50 varsa eklenir, yoksa meta aynen', () => {
    expect(metaWithSeg('a', { p50: 5.84 })).toBe('a · seg 5.8 ms');
    expect(metaWithSeg('a', { p50: null })).toBe('a');
    expect(metaWithSeg('a', undefined)).toBe('a');
  });
});
