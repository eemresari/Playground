// solver.js: otomatik kalibrasyonun saf çözücüsü (ADR-0023; legacy/app/src/calib/calibrationUI.js `findBlob` + `runAuto` sonrası
// hesap bölümünden uyarlandı). Kamera/projektör/zamanlama (runner, probe, pattern) core/calib/runner.js'tedir (T10); burası yalnız:
//   1) projektör ızgarası, 2) fark görüntüsünden leke merkezi, 3) aykırı değer eleme + kalite kapısı.
// Saf: three/DOM yok. Sayılar `config.calibration` (auto, minPairs, singularRelDet) parametresinden.
//
// Legacy'den farklar: hata pikseli ölçeği `max(camW, camH)` (legacy yalnız genişlik; yatay kamerada aynı, `Calibration.solve` ile tutarlı);
// asgari nokta `config.calibration.minPairs`; hata fırlatmak yerine `{ ok: false, code, message }` döner; kalite kapısı ADR-0023 §3.

import { config as defaultConfig } from '../../config.js';
import { invert, residuals, solveHomography } from './homography.js';

const lerp = (a, b, t) => a + (b - a) * t;

/** Izgara noktası (i. sütun, j. satır) projektör uv'sinde. */
export function gridPoint(i, j, A) {
  return [
    lerp(A.margin, 1 - A.margin, A.cols > 1 ? i / (A.cols - 1) : 0.5),
    lerp(A.margin, 1 - A.margin, A.rows > 1 ? j / (A.rows - 1) : 0.5),
  ];
}

/** Tüm ızgara, satır öncelikli (runner'ın gezme sırası). */
export function gridPoints(A) {
  const out = [];
  for (let j = 0; j < A.rows; j++) for (let i = 0; i < A.cols; i++) out.push(gridPoint(i, j, A));
  return out;
}

/**
 * cur - base farkında en parlak lekenin ağırlıklı merkezi (probe pikseli). Bulunamazsa null.
 * Lekenin dışında (searchRadius ötesi) parlaklaşan piksel oranı `maxStray`'ı aşarsa (hareket/pozlama) güvenilmez → null.
 * @param {Float32Array} cur @param {Float32Array} base  luma 0..1, W×H
 * @param {{ minDiff: number, searchRadius: number, centroidFrac: number, maxStray: number }} A  `config.calibration.auto`
 * @returns {{ x: number, y: number }|null}
 */
export function findBlob(cur, base, W, H, A) {
  let max = 0, mi = -1;
  for (let i = 0; i < cur.length; i++) {
    const d = cur[i] - base[i];
    if (d > max) {
      max = d;
      mi = i;
    }
  }
  if (max < A.minDiff) return null;
  const mx = mi % W, my = (mi / W) | 0;
  const R = A.searchRadius;
  const thr = max * A.centroidFrac;
  let sw = 0, sx = 0, sy = 0, inside = 0, stray = 0;
  for (let y = 0; y < H; y++) {
    const iny = Math.abs(y - my) <= R;
    for (let x = 0; x < W; x++) {
      const d = cur[y * W + x] - base[y * W + x] - thr;
      if (d <= 0) continue;
      if (!iny || Math.abs(x - mx) > R) {
        stray++; // lekenin dışında parlaklaşma: hareket/pozlama → güvenilmez
        continue;
      }
      inside++;
      sw += d;
      sx += d * x;
      sy += d * y;
    }
  }
  if (stray > inside * A.maxStray) return null;
  return sw > 0 ? { x: sx / sw, y: sy / sw } : { x: mx, y: my };
}

/** Probe pikseli merkezi → kamera uv'si (piksel merkezi +0.5). */
export function blobToCam(c, W, H) {
  return [(c.x + 0.5) / W, (c.y + 0.5) / H];
}

/**
 * Bulunan nokta çiftlerinden kalibrasyon: aykırı değer eleme (kalıntısı medyanın çok üstünde olanlar atılır, yeniden çözülür) ve
 * kalite kapısı (ortalama hata `maxErrorPx` üstündeyse kabul edilmez: çağıran mevcut kalibrasyona dokunmaz).
 * @param {{ proj: number[][], cam: number[][], camSize: {w:number,h:number}, total?: number, config?: object }} p
 *   proj/cam: projektör ve kamera uv'si, aynı sırada; total: denenen nokta sayısı (mesajlar için); config: `config.calibration`
 * @returns {{ ok: true, proj: number[][], cam: number[][], keep: number[], errorPx: number, H: number[], Hinv: number[] }
 *   | { ok: false, code: 'few'|'degenerate'|'error', message: string, errorPx?: number }}
 */
export function solveAuto({ proj, cam, camSize, total = proj.length, config = defaultConfig.calibration }) {
  const A = config.auto;
  const min = config.minPairs;
  if (proj.length < min || cam.length !== proj.length) {
    return { ok: false, code: 'few', message: `sadece ${proj.length}/${total} nokta bulundu (oda karanlık mı, kamera duvarı görüyor mu?)` };
  }
  const camPx = Math.max(camSize.w, camSize.h) || 1;
  let keep = proj.map((_, k) => k);
  const H0 = solveHomography(proj, cam, config.singularRelDet);
  if (!H0) return { ok: false, code: 'degenerate', message: 'nokta düzeni dejenere' };
  const res = residuals(H0, proj, cam).map((r) => r * camPx);
  const med = [...res].sort((a, b) => a - b)[res.length >> 1];
  const lim = Math.max(A.outlierPx, A.outlierK * med);
  const filtered = keep.filter((k) => res[k] <= lim);
  if (filtered.length >= min) keep = filtered;

  const kp = keep.map((k) => proj[k]), kc = keep.map((k) => cam[k]);
  const H1 = solveHomography(kp, kc, config.singularRelDet);
  const Hinv = H1 && invert(H1);
  if (!H1 || !Hinv) return { ok: false, code: 'degenerate', message: 'nokta düzeni dejenere' };
  const r1 = residuals(H1, kp, kc);
  const errorPx = (r1.reduce((a, b) => a + b, 0) / r1.length) * camPx;
  if (errorPx > A.maxErrorPx) {
    return {
      ok: false,
      code: 'error',
      errorPx,
      message: `hata çok yüksek (${errorPx.toFixed(1)} px, ${keep.length}/${total} nokta): kalibrasyon değiştirilmedi`,
    };
  }
  return { ok: true, proj: kp, cam: kc, keep, errorPx, H: H1, Hinv };
}
