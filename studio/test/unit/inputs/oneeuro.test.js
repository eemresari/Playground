// oneeuro.js + landmarkFilter.js (F8 K9, U-1EURO-1..3): gürültü bastırma, rampa gecikmesi, kare hızı bağımsızlığı.
import { describe, expect, it } from 'vitest';
import { config } from '../../../src/config.js';
import { createLandmarkFilter, createHandsFilter } from '../../../src/core/inputs/landmarkFilter.js';
import { createOneEuro } from '../../../src/core/inputs/oneeuro.js';
import { mulberry32 } from '../support/vision-helpers.js';

const F = config.inputs.vision.filter;
const gauss = (rnd) => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const std = (a) => {
  const m = a.reduce((s, x) => s + x, 0) / a.length;
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length);
};

describe('U-1EURO 1€ filtresi', () => {
  it('U-1EURO-1 gürültülü sabit girdi (σ 0,01, 30 Hz): çıkış σ ≤ 0,004', () => {
    const rnd = mulberry32(7);
    const f = createOneEuro(F);
    const out = [];
    for (let i = 0; i < 600; i++) out.push(f.filter(0.5 + 0.01 * gauss(rnd), i / 30));
    expect(std(out.slice(60))).toBeLessThanOrEqual(0.004);
  });

  it('U-1EURO-2 1 birim/s rampada gecikme ≤ 2 kare', () => {
    const f = createOneEuro(F);
    let y = 0;
    const dt = 1 / 30;
    for (let i = 0; i <= 150; i++) y = f.filter(i * dt * 1.0, i * dt);
    const lagFrames = (150 * dt - y) / dt; // birim/s = 1 → kare başına dt birim
    expect(lagFrames).toBeLessThanOrEqual(2);
    expect(lagFrames).toBeGreaterThan(0);
  });

  it('U-1EURO-3 kare hızından bağımsız: 30 ve 60 Hz rampada gecikme (saniye) aynı', () => {
    const lag = (hz) => {
      const f = createOneEuro(F);
      let y = 0;
      const dt = 1 / hz;
      const steps = 4 * hz;
      for (let i = 0; i <= steps; i++) y = f.filter(i * dt, i * dt);
      return steps * dt - y;
    };
    const l30 = lag(30);
    const l60 = lag(60);
    expect(Math.abs(l30 - l60)).toBeLessThan(0.01);
  });

  it('ilk örnek aynen döner; aynı/geri zaman damgası durumu bozmaz; reset yeniden başlatır', () => {
    const f = createOneEuro(F);
    expect(f.filter(0.3, 1)).toBe(0.3);
    const a = f.filter(0.4, 1.033);
    expect(f.filter(0.9, 1.033)).toBe(a); // dt = 0
    expect(f.filter(0.9, 1.0)).toBe(a); // geri
    f.reset();
    expect(f.filter(0.8, 5)).toBe(0.8);
  });

  it('büyük zaman boşluğundan sonra yeni değere hızla oturur (alfa → 1)', () => {
    const f = createOneEuro(F);
    f.filter(0.1, 0);
    expect(f.filter(0.9, 10)).toBeGreaterThan(0.85);
  });
});

describe('landmarkFilter', () => {
  const lm = (x) => [
    { x, y: 0.5, z: 0, visibility: 0.9 },
    { x: x + 0.1, y: 0.4, z: 0.1, visibility: 0.8 },
  ];

  it('çıktı donmuş, visibility/presence geçer, giriş değişmez', () => {
    const f = createLandmarkFilter(F);
    const input = lm(0.5);
    const out = f.apply(input, 0);
    expect(Object.isFrozen(out)).toBe(true);
    expect(Object.isFrozen(out[0])).toBe(true);
    expect(out[0]).toEqual({ x: 0.5, y: 0.5, z: 0, visibility: 0.9 });
    expect(Object.isFrozen(input[0])).toBe(false);
    const p = f.apply([{ x: 0.1, y: 0.1, z: 0, visibility: 1, presence: 0.7 }], 1);
    expect(p[0].presence).toBe(0.7);
  });

  it('her nokta bağımsız süzülür; reset taze başlatır', () => {
    const f = createLandmarkFilter(F);
    f.apply(lm(0.2), 0);
    const o = f.apply(lm(0.2), 1 / 30);
    expect(o[0].x).toBeCloseTo(0.2, 6);
    expect(o[1].x).toBeCloseTo(0.3, 6);
    f.reset();
    expect(f.apply(lm(0.9), 2)[0].x).toBe(0.9);
  });

  it('el süzgeci: etiket başına ayrı; kaybolan elin süzgeci düşer; aynı etiket #2', () => {
    const f = createHandsFilter(F);
    const hand = (name, x) => ({ handedness: name, score: 0.9, landmarks: [{ x, y: 0.5, z: 0 }] });
    const a = f.apply([hand('Left', 0.2), hand('Right', 0.8)], 0);
    expect(Object.isFrozen(a)).toBe(true);
    expect(a[0].landmarks[0].x).toBe(0.2);
    f.apply([hand('Left', 0.2)], 0.05); // Right yok → süzgeci düşer
    const back = f.apply([hand('Left', 0.2), hand('Right', 0.1)], 0.1);
    expect(back[1].landmarks[0].x).toBe(0.1); // taze: 0,8'e doğru süzülmedi
    const two = createHandsFilter(F).apply([hand('Left', 0.1), hand('Left', 0.9)], 0);
    expect(two.map((h) => h.landmarks[0].x)).toEqual([0.1, 0.9]);
  });
});
