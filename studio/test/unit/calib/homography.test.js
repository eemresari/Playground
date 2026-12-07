// homography.js: legacy homography testlerinin taşınmış hali (U-CAL: U-HOM-1..8).
import { describe, it, expect } from 'vitest';
import { IDENTITY, applyH, multiply, invert, solveHomography, residuals } from '../../../src/core/calib/homography.js';
import { mulberry32, scaleTo1 } from '../support/vision-helpers.js';

const SEED = 12345;
const NOISE_PX = 1; // ±1 px tekdüze gürültü (PLAN-v1 ölçümüyle aynı düzen)
const MAX_MEAN_ERR_PX = 0.5; // plan eşiği (PLAN-v1'de ölçülen 0.24)
const EXACT = 1e-9;

// Gerçek bir projektif dönüşüm: 1920x1080 projektör pikseli → ~640x360 kamera pikseli.
const H_TRUE = [0.33, 0.02, 40, -0.015, 0.34, 25, 1e-5, 2e-5, 1];
const mapTrue = (x, y) => {
  const p = applyH(H_TRUE, x, y);
  return [p.x, p.y];
};

describe('homography', () => {

  it('U-HOM-2 4 nokta: tam çözüm, artık < 1e-9, h22 = 1', () => {
    const src = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const dst = [[0.1, 0.05], [0.9, 0.15], [0.8, 0.95], [0.2, 0.7]];
    const H = solveHomography(src, dst);
    expect(H).not.toBeNull();
    for (const r of residuals(H, src, dst)) expect(r).toBeLessThan(EXACT);
    expect(H[8]).toBeCloseTo(1, 12);
  });


  it('U-HOM-3 20 nokta + ±1 px tohumlu gürültü: gerçeğe ortalama hata < 0.5 px', () => {
    const rnd = mulberry32(SEED);
    const src = [];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) src.push([192 + c * 384, 108 + r * 288]);
    expect(src.length).toBe(20);
    const dst = src.map(([x, y]) => {
      const [tx, ty] = mapTrue(x, y);
      return [tx + (rnd() * 2 - 1) * NOISE_PX, ty + (rnd() * 2 - 1) * NOISE_PX];
    });
    const H = solveHomography(src, dst);
    expect(H).not.toBeNull();
    const errs = src.map(([x, y]) => {
      const p = applyH(H, x, y);
      const [tx, ty] = mapTrue(x, y);
      return Math.hypot(p.x - tx, p.y - ty);
    });
    expect(errs.reduce((a, b) => a + b, 0) / errs.length).toBeLessThan(MAX_MEAN_ERR_PX);
  });

  it('U-HOM-4 3 nokta doğrusal → null; tüm noktalar aynı → null', () => {
    expect(solveHomography([[0, 0], [1, 0], [2, 0], [0, 1]], [[0, 0], [1, 0], [1, 1], [0, 1]])).toBeNull();
    const p = [[0.5, 0.5], [0.5, 0.5], [0.5, 0.5], [0.5, 0.5]];
    expect(solveHomography(p, p)).toBeNull();
  });



  it('U-HOM-6 multiply(H, invert(H)) ≈ I (ölçek farkına kadar) ve nokta gidiş-dönüşü', () => {
    const H = solveHomography([[0, 0], [1, 0], [1, 1], [0, 1]], [[0.1, 0.05], [0.9, 0.15], [0.8, 0.95], [0.2, 0.7]]);
    const Hi = invert(H);
    expect(Hi).not.toBeNull();
    // invert() sonucu h22 = 1 olacak şekilde ölçekler; ham çarpım k·I çıkar (homojen matrisler ölçek farkına kadar eşdeğer).
    const P = scaleTo1(multiply(H, Hi));
    IDENTITY.forEach((v, i) => expect(Math.abs(P[i] - v)).toBeLessThan(EXACT));
    for (const [x, y] of [[0.2, 0.3], [0.9, 0.1], [0.5, 0.5]]) {
      const q = applyH(H, x, y);
      const b = applyH(Hi, q.x, q.y);
      expect(Math.abs(b.x - x)).toBeLessThan(EXACT);
      expect(Math.abs(b.y - y)).toBeLessThan(EXACT);
    }
  });

  it('U-HOM-6b tekil matris invert → null', () => {
    expect(invert([1, 2, 3, 2, 4, 6, 0, 0, 1])).toBeNull();
  });

  it('U-HOM-7 applyH: w ≤ 0 ise out.w ≤ 0 (nokta arkada)', () => {
    const H = [1, 0, 0, 0, 1, 0, -1, 0, 1]; // w = 1 - x
    expect(applyH(H, 0.5, 0.5).w).toBeGreaterThan(0);
    expect(applyH(H, 1, 0.5).w).toBe(0);
    expect(applyH(H, 2, 0.5).w).toBeLessThanOrEqual(0);
    expect(applyH([1, 0, 0, 0, 1, 0, 0, 0, -1], 0.3, 0.3).w).toBeLessThan(0);
  });


});
