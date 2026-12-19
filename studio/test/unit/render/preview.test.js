// preview.test.js: önizleme görünümlerinin saf mantığı (F8b1 T20; U-PREV-1..7, K31-K34). GPU yok.
import { describe, it, expect } from 'vitest';
import { maskTintLinear, previewPlan } from '../../../src/core/render/preview.js';
import { config } from '../../../src/config.js';

const P = config.ui.preview;
const state = (view, over = {}) => ({ view, mirror: true, visible: { ...on, ...over.visible }, opacity: { ...op, ...over.opacity } });
const ready = { cameraReady: true, maskReady: true };

const on = { kamera: true, maske: true, kirpma: true, kenar: true, iskelet: true, el: true, yuzKoruma: true };
const op = { kamera: 0.4, maske: 0.5 };
const none = { cameraReady: false, maskReady: false };

describe('previewPlan', () => {
  it('Çıktı: doğrudan yol (kamera/maske ne olursa olsun, ayna uygulanmaz) (K31, K33)', () => {
    expect(previewPlan(state('output'), ready, P)).toEqual({ path: 'direct', camera: 0, mask: null, output: true, mirror: false });
    expect(previewPlan(state('surfaces'), ready, P)).toEqual({ path: 'direct', camera: 0, mask: null, output: true, mirror: false }); // F20b2: Yüzeyler çıktı tabanlı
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

});

