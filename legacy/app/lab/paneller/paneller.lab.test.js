// D6 paneller: saf mantık testleri (tarayıcısız).
import { describe, it, expect } from 'vitest';
import { canvasSize, withinPx, sweepWidth } from './size.js';
import { paneller } from './config.js';

describe('canvasSize', () => {
  it('CSS px × DPR, tam sayıya yuvarlar', () => {
    expect(canvasSize(700, 400, 1)).toEqual({ width: 700, height: 400 });
    expect(canvasSize(700.4, 400.6, 2)).toEqual({ width: 1401, height: 801 });
    expect(canvasSize(100.5, 50, 1.5)).toEqual({ width: 151, height: 75 });
  });
  it('sıfır, negatif ya da sonlu olmayan boyut null (gizli panel)', () => {
    expect(canvasSize(0, 100, 1)).toBeNull();
    expect(canvasSize(100, -1, 1)).toBeNull();
    expect(canvasSize(NaN, 100, 1)).toBeNull();
    expect(canvasSize(100, 100, 0)).toBeNull();
  });
  it('çok küçük boyut en az 1 piksel', () => {
    expect(canvasSize(0.2, 0.2, 1)).toEqual({ width: 1, height: 1 });
  });
});

describe('withinPx', () => {
  it('tolerans sınırı dahil', () => {
    expect(withinPx(100, 101, 1)).toBe(true);
    expect(withinPx(100, 102, 1)).toBe(false);
  });
});

describe('sweepWidth', () => {
  const r = paneller.resize;
  it('min ve max arasında kalır, periyotta tepe ve dip verir', () => {
    expect(sweepWidth(0, r)).toBe(r.minWidth);
    expect(sweepWidth(r.periodMs / 2, r)).toBe(r.maxWidth);
    expect(sweepWidth(r.periodMs, r)).toBe(r.minWidth);
    for (let t = 0; t < 2000; t += 17) {
      const w = sweepWidth(t, r);
      expect(w).toBeGreaterThanOrEqual(r.minWidth);
      expect(w).toBeLessThanOrEqual(r.maxWidth);
    }
  });
});
