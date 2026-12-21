// crop.js (↺ legacy segmenter kırpma): kırpma dikdörtgeni, kenara değince tam kare, tam kareye yerleştirme, sınır kutusu.
import { describe, expect, it } from 'vitest';
import { config } from '../../../src/config.js';
import { createCropper, cropTouchesEdge, embedCropped } from '../../../src/core/inputs/crop.js';

const C = config.inputs.vision.segmentation.crop;
const W = 1280;
const H = 720;
const box = (x0, y0, x1, y1) => ({ empty: false, x0, y0, x1, y1 });

describe('createCropper.rect', () => {
  it('ilk kare tam kare (null); done(false) sonrası kırpma açılır', () => {
    const c = createCropper(C);
    expect(c.rect(box(0.4, 0.2, 0.6, 0.8), W, H)).toBeNull();
    c.done(false);
    const r = c.rect(box(0.4, 0.2, 0.6, 0.8), W, H);
    expect(r).not.toBeNull();
    expect(r.w).toBe(r.h);
    // kutu yüksekliği 0,6 × 720 = 432 → (1 + 2×0,3) = 691 px kare
    expect(r.w).toBe(Math.round(432 * (1 + 2 * C.margin)));
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w).toBeLessThanOrEqual(W);
    expect(r.y + r.h).toBeLessThanOrEqual(H);
  });

  it('kişi (paylı kutu) kare kırpmaya sığmıyorsa tam kare: kırpık/tam karede gidip gelme yok (kameraya yakın kişi)', () => {
    const c = createCropper(C);
    c.rect(box(0.1, 0, 0.9, 1), W, H);
    // 5 kare boyunca kişi tüm kareyi kaplıyor (genişlik 0,8 × 1280 = 1024 px > 720): her karede tam kare
    for (let i = 0; i < 5; i++) {
      c.done(false);
      expect(c.rect(box(0.1, 0, 0.9, 1), W, H)).toBeNull();
    }
    // sığan kutuda yine kırpılır (0,25 × 720 = 180 → 288 px)
    c.done(false);
    expect(c.rect(box(0.45, 0.3, 0.55, 0.55), W, H)).not.toBeNull();
    // paysız sığan ama paylı sığmayan kutu (yükseklik 0,9 × 720 = 648 → 1037 px > 720): tam kare
    c.done(false);
    expect(c.rect(box(0.4, 0.05, 0.6, 0.95), W, H)).toBeNull();
  });

});

describe('embedCropped', () => {
  const rect = { x: 10, y: 6, w: 8, h: 8 };
  const mk = (fill) => new Float32Array(64).fill(fill);

  it('kırpılmış maskeyi doğru konuma koyar, dışı kişi yok (kişi modeli 0, arka plan modeli 1)', () => {
    const data = mk(0);
    data[3 * 8 + 4] = 1; // kırpma içi (4, 3)
    const full = new Float32Array(40 * 30);
    const touch = embedCropped(data, 8, 8, rect, 40, 30, false, full, 3);
    expect(touch).toBe(false);
    expect(full[(6 + 3) * 40 + 10 + 4]).toBe(1);
    expect(full[0]).toBe(0);
    const bg = new Float32Array(40 * 30);
    embedCropped(mk(1), 8, 8, rect, 40, 30, true, bg, 3);
    expect(bg[0]).toBe(1); // dışı arka plan = 1
    expect(bg[(6 + 3) * 40 + 10 + 4]).toBe(1);
  });

  it('cropTouchesEdge: embedCropped dönüşüyle aynı (kenarda kişi → true, ortada false, kare kenarında false)', () => {
    const edge = mk(0);
    edge[0 * 8 + 4] = 1; // kırpma üst kenarı, rect.y > 0
    const mid = mk(0);
    mid[3 * 8 + 4] = 1;
    for (const [d, bg] of [[edge, false], [mid, false], [mk(0), true], [mk(1), true]]) {
      const full = new Float32Array(40 * 30);
      expect(cropTouchesEdge(d, 8, 8, rect, 40, 30, bg, 3)).toBe(embedCropped(d, 8, 8, rect, 40, 30, bg, full, 3));
    }
    expect(cropTouchesEdge(edge, 8, 8, rect, 40, 30, false, 3)).toBe(true);
    expect(cropTouchesEdge(mid, 8, 8, rect, 40, 30, false, 3)).toBe(false);
    expect(cropTouchesEdge(edge, 8, 8, { x: 0, y: 0 }, 8, 8, false, 3)).toBe(false); // kare kenarı
  });

});

