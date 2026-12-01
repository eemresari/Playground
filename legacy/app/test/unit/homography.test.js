import { describe, it, expect } from 'vitest';
import { IDENTITY, applyH, multiply, invert, solveHomography, residuals } from '../../src/calib/homography.js';
import { mulberry32, scaleTo1 } from './_helpers.js';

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
  it('U-HOM-1 IDENTITY noktayı değiştirmez', () => {
    for (const [x, y] of [[0, 0], [0.3, 0.7], [-5, 12], [1920, 1080]]) {
      const p = applyH(IDENTITY, x, y);
      expect(p.x).toBeCloseTo(x, 12);
      expect(p.y).toBeCloseTo(y, 12);
      expect(p.w).toBe(1);
    }
  });

  it('U-HOM-2 4 nokta: tam çözüm, artık < 1e-9', () => {
    const src = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const dst = [[0.1, 0.05], [0.9, 0.15], [0.8, 0.95], [0.2, 0.7]];
    const H = solveHomography(src, dst);
    expect(H).not.toBeNull();
    for (const r of residuals(H, src, dst)) expect(r).toBeLessThan(EXACT);
    expect(H[8]).toBeCloseTo(1, 12); // h22 = 1 normalizasyonu
  });

  it('U-HOM-2b 4 nokta, piksel ölçeğinde gerçek dönüşümü geri verir', () => {
    const src = [[100, 80], [1800, 120], [1750, 1000], [150, 950]];
    const dst = src.map(([x, y]) => mapTrue(x, y));
    const H = solveHomography(src, dst);
    expect(H).not.toBeNull();
    for (const r of residuals(H, src, dst)) expect(r).toBeLessThan(1e-6); // piksel biriminde, kayan nokta payı
    // Eğitimde olmayan bir noktada da doğru mu?
    const p = applyH(H, 960, 540);
    const [tx, ty] = mapTrue(960, 540);
    expect(p.x).toBeCloseTo(tx, 6);
    expect(p.y).toBeCloseTo(ty, 6);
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
    // Tahmin ile gürültüsüz gerçek arasındaki hata (gürültülü ölçüme değil): 20 nokta gürültüyü ortalar.
    const errs = src.map(([x, y]) => {
      const p = applyH(H, x, y);
      const [tx, ty] = mapTrue(x, y);
      return Math.hypot(p.x - tx, p.y - ty);
    });
    const mean = errs.reduce((a, b) => a + b, 0) / errs.length;
    expect(mean).toBeLessThan(MAX_MEAN_ERR_PX);
  });

  it('U-HOM-4 3 nokta doğrusal → null', () => {
    const src = [[0, 0], [1, 0], [2, 0], [0, 1]];
    const dst = [[0, 0], [1, 0], [1, 1], [0, 1]];
    expect(solveHomography(src, dst)).toBeNull();
  });

  it('U-HOM-4b tüm noktalar aynı → null', () => {
    const p = [[0.5, 0.5], [0.5, 0.5], [0.5, 0.5], [0.5, 0.5]];
    expect(solveHomography(p, p)).toBeNull();
  });

  it('U-HOM-5 n < 4 → null', () => {
    const src = [[0, 0], [1, 0], [1, 1]];
    expect(solveHomography(src, src)).toBeNull();
    expect(solveHomography([], [])).toBeNull();
    // src ve dst uzunluğu farklıysa küçük olan sayılır
    expect(solveHomography([[0, 0], [1, 0], [1, 1], [0, 1]], [[0, 0], [1, 0], [1, 1]])).toBeNull();
  });

  it('U-HOM-6 multiply(H, invert(H)) ≈ I (ölçek farkına kadar) ve nokta gidiş-dönüşü', () => {
    const H = solveHomography(
      [[0, 0], [1, 0], [1, 1], [0, 1]],
      [[0.1, 0.05], [0.9, 0.15], [0.8, 0.95], [0.2, 0.7]],
    );
    const Hi = invert(H);
    expect(Hi).not.toBeNull();
    // Not: invert() sonucu h22 = 1 olacak şekilde ölçekler; ham çarpım k·I çıkar (homojen matrisler ölçek farkına
    // kadar eşdeğerdir). Bu yüzden çarpım [8] elemanına bölünerek I ile karşılaştırılır. Test planı "≈ I" derken
    // bu eşdeğerliği kastediyordu; gerçek kullanım (applyH) ölçekten bağımsızdır, aşağıda ayrıca sınanır.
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
    expect(invert([1, 2, 3, 2, 4, 6, 0, 0, 1])).toBeNull(); // 1. ve 2. satır orantılı
  });

  it('U-HOM-7 applyH: w ≤ 0 ise out.w ≤ 0 (nokta arkada)', () => {
    const H = [1, 0, 0, 0, 1, 0, -1, 0, 1]; // w = 1 - x
    expect(applyH(H, 0.5, 0.5).w).toBeGreaterThan(0);
    expect(applyH(H, 1, 0.5).w).toBe(0);
    expect(applyH(H, 2, 0.5).w).toBeLessThanOrEqual(0);
    expect(applyH([1, 0, 0, 0, 1, 0, 0, 0, -1], 0.3, 0.3).w).toBeLessThan(0);
  });

  it('U-HOM-7b applyH çıktı nesnesini yeniden kullanır', () => {
    const out = { x: 0, y: 0, w: 1 };
    expect(applyH(IDENTITY, 0.25, 0.75, out)).toBe(out);
    expect(out.x).toBe(0.25);
    expect(out.y).toBe(0.75);
  });

  it('U-HOM-8 residuals: uzunluk ve değer', () => {
    const src = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const dst = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const r0 = residuals(IDENTITY, src, dst);
    expect(r0).toHaveLength(4);
    r0.forEach((v) => expect(v).toBe(0));
    // dst 3-4-5 üçgeniyle kaydırılırsa artık = 5
    const shifted = dst.map(([x, y]) => [x + 3, y + 4]);
    const r = residuals(IDENTITY, src, shifted);
    expect(r).toHaveLength(4);
    r.forEach((v) => expect(v).toBeCloseTo(5, 12));
    expect(residuals(IDENTITY, [], [])).toEqual([]);
  });
});
