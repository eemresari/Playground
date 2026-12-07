// solver.js: otomatik kalibrasyon çözücüsü (U-CAL-6..). Sentetik leke görüntüsü ve bilinen projektif dönüşümle.
import { describe, it, expect } from 'vitest';
import { findBlob, gridPoints, solveAuto } from '../../../src/core/calib/solver.js';
import { applyH } from '../../../src/core/calib/homography.js';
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


  it('U-SOLV-12 dejenere düzen (hepsi doğrusal) → code degenerate', () => {
    const proj = [[0.1, 0.5], [0.3, 0.5], [0.6, 0.5], [0.9, 0.5]];
    const r = solveAuto({ proj, cam: proj, camSize: CAM });
    expect(r).toMatchObject({ ok: false, code: 'degenerate' });
  });


});
