// crop.js (↺ legacy segmenter kırpma): kırpma dikdörtgeni, kenara değince tam kare, tam kareye yerleştirme, sınır kutusu.
import { describe, expect, it } from 'vitest';
import { config } from '../../../src/config.js';
import { createCropper, embedCropped, maskBBox } from '../../../src/core/inputs/crop.js';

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

  it('kapalı ya da kutu boş/yok → null', () => {
    const off = createCropper({ ...C, enabled: false });
    off.done(false);
    expect(off.rect(box(0.4, 0.2, 0.6, 0.8), W, H)).toBeNull();
    const c = createCropper(C);
    c.done(false);
    expect(c.rect(null, W, H)).toBeNull();
    expect(c.rect({ empty: true, x0: 0, y0: 0, x1: 1, y1: 1 }, W, H)).toBeNull();
  });

  it('en küçük kenar minSize × yükseklik; kare yüksekliğini aşmaz', () => {
    const c = createCropper(C);
    c.done(false);
    const small = c.rect(box(0.5, 0.5, 0.52, 0.52), W, H);
    expect(small.w).toBe(Math.round(C.minSize * H));
    const c2 = createCropper(C);
    c2.done(false);
    expect(c2.rect(box(0, 0, 1, 1), W, H).w).toBe(H);
  });

  it('büyüme anında, küçülme yumuşak', () => {
    const c = createCropper(C);
    c.done(false);
    const a = c.rect(box(0.45, 0.4, 0.55, 0.6), W, H); // küçük
    const b = c.rect(box(0.2, 0.1, 0.8, 0.9), W, H); // büyük hedef → anında
    expect(b.w).toBeGreaterThan(a.w);
    const target = Math.min(Math.round(0.8 * H * (1 + 2 * C.margin)), H);
    expect(b.w).toBe(target);
    const c3 = c.rect(box(0.45, 0.4, 0.55, 0.6), W, H); // tekrar küçük → yarıya yaklaşır
    expect(c3.w).toBeLessThan(b.w);
    expect(c3.w).toBeGreaterThan(a.w);
  });

  it('kenara değdi (done(true)) → sonraki kare tam kare; lost() de', () => {
    const c = createCropper(C);
    c.done(false);
    expect(c.rect(box(0.4, 0.2, 0.6, 0.8), W, H)).not.toBeNull();
    c.done(true);
    expect(c.rect(box(0.4, 0.2, 0.6, 0.8), W, H)).toBeNull();
    c.done(false);
    expect(c.rect(box(0.4, 0.2, 0.6, 0.8), W, H)).not.toBeNull();
    c.lost();
    expect(c.rect(box(0.4, 0.2, 0.6, 0.8), W, H)).toBeNull();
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

  it('kırpma kenarı kare kenarı değilken kenarda kişi varsa touch', () => {
    const data = mk(0);
    data[0 * 8 + 4] = 1; // üst kenar (tarama 2 adımlı: çift sütun), rect.y > 0
    expect(embedCropped(data, 8, 8, rect, 40, 30, false, new Float32Array(1200), 3)).toBe(true);
  });

  it('kare kenarına oturan kırpma kenarı touch saymaz', () => {
    const r = { x: 0, y: 0, w: 8, h: 8 };
    const data = mk(0);
    data[0 * 8 + 4] = 1; // üst kenar ama rect.y = 0 (kare kenarı)
    data[3 * 8 + 0] = 1; // sol kenar, rect.x = 0
    expect(embedCropped(data, 8, 8, r, 40, 30, false, new Float32Array(1200), 3)).toBe(false);
  });
});

describe('maskBBox', () => {
  it('kişi kutusu normalize; boş maske empty', () => {
    const w = 40, h = 20;
    const d = new Float32Array(w * h);
    for (let y = 4; y < 12; y++) for (let x = 10; x < 20; x++) d[y * w + x] = 1;
    const b = maskBBox(d, w, h, false, 0.5);
    expect(b.empty).toBe(false);
    expect(b.x0).toBeCloseTo(10 / w, 5);
    expect(b.y0).toBeCloseTo(4 / h, 5);
    expect(b.x1).toBeGreaterThanOrEqual(19 / w);
    expect(b.x1).toBeLessThanOrEqual(21 / w);
    expect(maskBBox(new Float32Array(w * h), w, h, false, 0.5).empty).toBe(true);
  });

  it('arka plan modeli: kişi = 1 - değer', () => {
    const w = 20, h = 20;
    const d = new Float32Array(w * h).fill(1);
    for (let y = 2; y < 10; y++) for (let x = 2; x < 10; x++) d[y * w + x] = 0;
    const b = maskBBox(d, w, h, true, 0.5);
    expect(b.empty).toBe(false);
    expect(b.x1).toBeLessThan(0.7);
  });
});
