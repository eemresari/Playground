// previewGeometry.test.js: F8b1 T19a saf önizleme geometrisi (U-GEO-1..3).
import { describe, it, expect } from 'vitest';
import { fitRect, mirrorU, mapU, uvToRect } from '../../../src/core/render/previewGeometry.js';

describe('mirrorU / mapU', () => {
  it('mirrorU(u) = 1 − u; iki kez uygulamak özdeştir', () => {
    expect(mirrorU(0)).toBe(1);
    expect(mirrorU(0.25)).toBe(0.75);
    expect(mirrorU(mirrorU(0.3))).toBeCloseTo(0.3, 12);
  });
  it('mapU ayna kapalıyken u\'yu değiştirmez', () => {
    expect(mapU(0.2, false)).toBe(0.2);
    expect(mapU(0.2, true)).toBe(0.8);
  });
});

describe('fitRect', () => {
  it('contain: geniş kaynak dar hedefte letterbox (üst/alt boşluk), oran korunur', () => {
    const r = fitRect(16, 9, 100, 100);
    expect(r).toEqual({ x: 0, y: (100 - 56.25) / 2, w: 100, h: 56.25 });
  });
  it('contain: dar kaynak geniş hedefte pillarbox (yan boşluk)', () => {
    const r = fitRect(9, 16, 160, 90);
    expect(r.h).toBe(90);
    expect(r.w).toBeCloseTo(50.625, 10);
    expect(r.x).toBeCloseTo((160 - 50.625) / 2, 10);
    expect(r.y).toBe(0);
  });
  it('aynı oran hedefin tamamını doldurur; cover hedefi aşar', () => {
    expect(fitRect(640, 360, 1280, 720)).toEqual({ x: 0, y: 0, w: 1280, h: 720 });
    const c = fitRect(16, 9, 100, 100, 'cover');
    expect(c.h).toBe(100);
    expect(c.w).toBeCloseTo(177.78, 1);
    expect(c.x).toBeLessThan(0);
  });
  it('geçersiz boyutta hedefin tamamı döner (NaN yok)', () => {
    expect(fitRect(0, 0, 100, 50)).toEqual({ x: 0, y: 0, w: 100, h: 50 });
    expect(fitRect(16, 9, 0, 0)).toEqual({ x: 0, y: 0, w: 0, h: 0 });
  });
});

describe('uvToRect', () => {
  it('ayna kapalı/açık: u yatay çevrilir, v değişmez; overlay mirrorU ile aynı kural', () => {
    const rect = { x: 10, y: 20, w: 200, h: 100 };
    expect(uvToRect(0.25, 0.5, rect, false)).toEqual({ x: 60, y: 70 });
    expect(uvToRect(0.25, 0.5, rect, true)).toEqual({ x: 10 + mirrorU(0.25) * 200, y: 70 });
  });
});
