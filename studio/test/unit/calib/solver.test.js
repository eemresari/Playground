// solver.js: otomatik kalibrasyon çözücüsü (U-CAL-6..). Sentetik leke görüntüsü ve bilinen projektif dönüşümle.
import { describe, it, expect } from 'vitest';
import { findBlob, blobToCam, gridPoints, gridPoint, solveAuto } from '../../../src/core/calib/solver.js';
import { applyH, solveHomography } from '../../../src/core/calib/homography.js';
import { createCalibration } from '../../../src/core/calib/calibration.js';
import { config } from '../../../src/config.js';
import { mulberry32 } from '../support/vision-helpers.js';

const C = config.calibration;
const A = C.auto;
const W = 160, H = 90;

/** Siyah kare + (cx, cy) merkezli Gauss leke (tepe `peak`). */
function blobFrame(cx, cy, peak = 0.5, sigma = 3, base = 0.1) {
  const f = new Float32Array(W * H).fill(base);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) f[y * W + x] += peak * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * sigma * sigma));
  }
  return f;
}
const dark = () => new Float32Array(W * H).fill(0.1);

describe('solver: findBlob', () => {
  it('U-SOLV-1 leke merkezini alt piksel doğrulukla bulur', () => {
    const c = findBlob(blobFrame(70.4, 40.7), dark(), W, H, A);
    expect(c).not.toBeNull();
    expect(Math.abs(c.x - 70.4)).toBeLessThan(0.15);
    expect(Math.abs(c.y - 40.7)).toBeLessThan(0.15);
  });

  it('U-SOLV-2 fark minDiff altında → null (nokta bulunamadı)', () => {
    expect(findBlob(blobFrame(50, 30, A.minDiff * 0.5), dark(), W, H, A)).toBeNull();
    expect(findBlob(dark(), dark(), W, H, A)).toBeNull();
  });

  it('U-SOLV-3 referans karedeki sabit parlak bölge (ortam ışığı) elenir: yalnız fark sayılır', () => {
    const base = blobFrame(120, 70, 0.6); // sabit ışık kaynağı
    const cur = blobFrame(30, 20, 0.4, 3, 0);
    for (let i = 0; i < cur.length; i++) cur[i] += base[i] - 0.1; // aynı sabit ışık + yeni leke
    const c = findBlob(cur, base, W, H, A);
    expect(c).not.toBeNull();
    expect(Math.abs(c.x - 30)).toBeLessThan(0.3);
    expect(Math.abs(c.y - 20)).toBeLessThan(0.3);
  });

  it('U-SOLV-4 lekenin dışında geniş parlaklaşma (hareket/pozlama) → null', () => {
    const cur = blobFrame(40, 40, 0.5);
    for (let y = 0; y < H; y++) for (let x = 100; x < 150; x++) cur[y * W + x] += 0.35; // büyük ikinci parlak bölge
    expect(findBlob(cur, dark(), W, H, A)).toBeNull();
  });

  it('U-SOLV-5 blobToCam: piksel merkezi +0.5, kamera uv', () => {
    const [u, v] = blobToCam({ x: 79.5, y: 44.5 }, W, H);
    expect(u).toBeCloseTo(0.5, 12);
    expect(v).toBeCloseTo(0.5, 12);
  });
});

describe('solver: ızgara', () => {
  it('U-SOLV-6 gridPoints: cols×rows nokta, satır öncelikli, [margin, 1-margin] içinde, köşeler tam', () => {
    const g = gridPoints(A);
    expect(g).toHaveLength(A.cols * A.rows);
    expect(g[0]).toEqual([A.margin, A.margin]);
    expect(g[A.cols - 1][0]).toBeCloseTo(1 - A.margin, 12);
    expect(g[A.cols][1]).toBeGreaterThan(g[0][1]); // ikinci satır aşağıda
    expect(g[A.cols * A.rows - 1][0]).toBeCloseTo(1 - A.margin, 12);
    expect(g[A.cols * A.rows - 1][1]).toBeCloseTo(1 - A.margin, 12);
    for (const [u, v] of g) {
      expect(u).toBeGreaterThanOrEqual(A.margin - 1e-12);
      expect(v).toBeLessThanOrEqual(1 - A.margin + 1e-12);
    }
    expect(gridPoint(0, 0, { ...A, cols: 1, rows: 1 })).toEqual([0.5, 0.5]); // tek sütun/satır ortada
  });
});

describe('solver: solveAuto', () => {
  // Gerçek dönüşüm: projektör uv → kamera uv (hafif perspektif).
  const H_TRUE = [0.8, 0.05, 0.08, -0.04, 0.82, 0.07, 0.02, 0.03, 1];
  const CAM = { w: 640, h: 360 };
  const truth = (u, v) => {
    const p = applyH(H_TRUE, u, v);
    return [p.x, p.y];
  };
  function pairs(noisePx, seed = 7, outliers = []) {
    const rnd = mulberry32(seed);
    const proj = gridPoints(A);
    const cam = proj.map(([u, v], i) => {
      const [x, y] = truth(u, v);
      if (outliers.includes(i)) return [x + 30 / CAM.w, y - 25 / CAM.w]; // ~30 px yanlış leke
      return [x + ((rnd() * 2 - 1) * noisePx) / CAM.w, y + ((rnd() * 2 - 1) * noisePx) / CAM.w];
    });
    return { proj, cam };
  }

  it('U-SOLV-7 temiz 20 nokta: kabul, hata ≈ 0, H gerçeğe eşit', () => {
    const { proj, cam } = pairs(0);
    const r = solveAuto({ proj, cam, camSize: CAM });
    expect(r.ok).toBe(true);
    expect(r.keep).toHaveLength(A.cols * A.rows);
    expect(r.errorPx).toBeLessThan(1e-6);
    const p = applyH(r.H, 0.5, 0.5);
    const [tx, ty] = truth(0.5, 0.5);
    expect(Math.abs(p.x - tx)).toBeLessThan(1e-9);
    expect(Math.abs(p.y - ty)).toBeLessThan(1e-9);
  });

  it('U-SOLV-8 ±1 px gürültü: kabul (hata ≤ maxErrorPx), gerçeğe kamera pikselinde < 1 px', () => {
    const { proj, cam } = pairs(1);
    const r = solveAuto({ proj, cam, camSize: CAM });
    expect(r.ok).toBe(true);
    expect(r.errorPx).toBeLessThanOrEqual(A.maxErrorPx);
    const p = applyH(r.H, 0.3, 0.6);
    const [tx, ty] = truth(0.3, 0.6);
    expect(Math.hypot(p.x - tx, p.y - ty) * CAM.w).toBeLessThan(1);
  });

  it('U-SOLV-9 aykırı değer: 2 yanlış leke elenir, kalan hata düşük, keep onları içermez', () => {
    const bad = [3, 11];
    const { proj, cam } = pairs(0.3, 7, bad);
    const r = solveAuto({ proj, cam, camSize: CAM });
    expect(r.ok).toBe(true);
    for (const k of bad) expect(r.keep).not.toContain(k);
    expect(r.keep.length).toBe(A.cols * A.rows - bad.length);
    expect(r.errorPx).toBeLessThan(1);
    expect(r.proj).toHaveLength(r.keep.length);
    expect(r.cam).toHaveLength(r.keep.length);
  });

  it('U-SOLV-10 kalite kapısı: hata maxErrorPx üstündeyse reddedilir (code error), kalibrasyona dokunulmaz', () => {
    const { proj, cam } = pairs(12); // ±12 px gürültü: aykırı elemeyle bile kapıyı geçmez
    const calib = createCalibration({ screenSize: () => ({ w: 1280, h: 720 }) });
    const before = JSON.stringify(calib.toJSON('x'));
    const r = solveAuto({ proj, cam, camSize: CAM });
    expect(r.ok).toBe(false);
    expect(r.code).toBe('error');
    expect(r.errorPx).toBeGreaterThan(A.maxErrorPx);
    expect(r.message).toContain('değiştirilmedi');
    expect(JSON.stringify(calib.toJSON('x'))).toBe(before); // çağıran r.ok=false iken yazmaz
  });

  it('U-SOLV-11 az nokta (< minPairs) → code few, mesaj bulunan/toplam sayısını içerir', () => {
    const { proj, cam } = pairs(0);
    const r = solveAuto({ proj: proj.slice(0, C.minPairs - 1), cam: cam.slice(0, C.minPairs - 1), camSize: CAM, total: 20 });
    expect(r).toMatchObject({ ok: false, code: 'few' });
    expect(r.message).toContain(`${C.minPairs - 1}/20`);
  });

  it('U-SOLV-12 dejenere düzen (hepsi doğrusal) → code degenerate', () => {
    const proj = [[0.1, 0.5], [0.3, 0.5], [0.6, 0.5], [0.9, 0.5]];
    const r = solveAuto({ proj, cam: proj, camSize: CAM });
    expect(r).toMatchObject({ ok: false, code: 'degenerate' });
  });

  it('U-SOLV-13 başarılı sonuç Calibration.solve ile aynı H ve hatayı üretir (çözücü ↔ durum tutarlı)', () => {
    const { proj, cam } = pairs(0.5, 11);
    const r = solveAuto({ proj, cam, camSize: CAM });
    expect(r.ok).toBe(true);
    const c = createCalibration({ screenSize: () => ({ w: 1280, h: 720 }) });
    c.setPoints(r.proj, r.cam);
    expect(c.solve(CAM, 'otomatik')).toBe(true);
    r.H.forEach((v, i) => expect(Math.abs(c.H[i] - v)).toBeLessThan(1e-9));
    expect(c.errorPx).toBeCloseTo(r.errorPx, 9);
    expect(solveHomography(r.proj, r.cam)).not.toBeNull();
  });

  it('U-SOLV-14 eşik config\'ten: sıkı maxErrorPx ile aynı veri reddedilir', () => {
    const { proj, cam } = pairs(1);
    const strict = { ...C, auto: { ...A, maxErrorPx: 0.01 } };
    expect(solveAuto({ proj, cam, camSize: CAM, config: strict })).toMatchObject({ ok: false, code: 'error' });
  });
});
