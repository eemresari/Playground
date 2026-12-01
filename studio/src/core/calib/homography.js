// homography.js — 2D projektif dönüşüm (3x3, satır düzeninde dizi [h00,h01,h02,h10,...,h22]).
// solveHomography: N ≥ 4 nokta çifti → en küçük kareler DLT (h22 = 1), Hartley normalizasyonu ile.
// legacy/app/src/calib/homography.js'ten kopya (ADR-0016); tek fark: tekillik eşiği `singularRelDet` parametre (varsayılan platform
// config'inden). Saf: three/DOM yok.

import { config as defaultConfig } from '../../config.js';

export const IDENTITY = Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1]);

/** H·(x, y, 1) → out {x, y, w}. w ≤ 0 ise nokta "arkada" (geçersiz). */
export function applyH(H, x, y, out = { x: 0, y: 0, w: 1 }) {
  const w = H[6] * x + H[7] * y + H[8];
  out.w = w;
  out.x = (H[0] * x + H[1] * y + H[2]) / w;
  out.y = (H[3] * x + H[4] * y + H[5]) / w;
  return out;
}

export function multiply(A, B) {
  const C = new Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
    }
  }
  return C;
}

export function invert(H) {
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const inv = [
    A, -(b * i - c * h), b * f - c * e,
    B, a * i - c * g, -(a * f - c * d),
    C, -(a * h - b * g), a * e - b * d,
  ].map((x) => x / det);
  return normalize(inv);
}

function det3([a, b, c, d, e, f, g, h, i]) {
  return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
}

function normalize(H) {
  const s = H[8];
  return Math.abs(s) > 1e-12 ? H.map((x) => x / s) : H;
}

/** Nokta kümesini merkeze alıp ortalama uzaklığı √2 yapan benzerlik dönüşümü (koşullama için). */
function normalizer(pts) {
  let cx = 0, cy = 0;
  for (const [x, y] of pts) {
    cx += x;
    cy += y;
  }
  cx /= pts.length;
  cy /= pts.length;
  let d = 0;
  for (const [x, y] of pts) d += Math.hypot(x - cx, y - cy);
  d /= pts.length;
  const s = d > 1e-12 ? Math.SQRT2 / d : 1;
  return [s, 0, -s * cx, 0, s, -s * cy, 0, 0, 1];
}

/**
 * src[i] → dst[i] eşleyen H. Noktalar [[x,y],...]. Dejenere (3'ü doğrusal vb.) ise null.
 * @param {number[][]} src @param {number[][]} dst
 * @param {number} [singularRelDet]  tekillik eşiği (varsayılan `config.calibration.singularRelDet`)
 */
export function solveHomography(src, dst, singularRelDet = defaultConfig.calibration.singularRelDet) {
  const n = Math.min(src.length, dst.length);
  if (n < 4) return null;
  const Ts = normalizer(src.slice(0, n));
  const Td = normalizer(dst.slice(0, n));
  const p = { x: 0, y: 0, w: 1 };
  // Normal denklemler: (AᵀA) h = Aᵀb, 8 bilinmeyen.
  const M = Array.from({ length: 8 }, () => new Float64Array(9));
  for (let k = 0; k < n; k++) {
    applyH(Ts, src[k][0], src[k][1], p);
    const x = p.x, y = p.y;
    applyH(Td, dst[k][0], dst[k][1], p);
    const u = p.x, v = p.y;
    const rows = [
      [x, y, 1, 0, 0, 0, -u * x, -u * y, u],
      [0, 0, 0, x, y, 1, -v * x, -v * y, v],
    ];
    for (const r of rows) {
      for (let i = 0; i < 8; i++) {
        if (r[i] === 0) continue;
        for (let j = 0; j < 9; j++) M[i][j] += r[i] * r[j];
      }
    }
  }
  const h = gaussSolve(M);
  if (!h) return null;
  const Hn = [...h, 1];
  // Pivot eşiği yuvarlama hatasıyla aşılabilir (ör. 3 kaynak nokta doğrusal): ölçekten bağımsız
  // determinant ile tekil çözümü reddet. Normalize uzayda geçerli H için bu değer O(1)'dir.
  const fro = Math.hypot(...Hn);
  if (Math.abs(det3(Hn)) / fro ** 3 < singularRelDet) return null;
  const TdInv = invert(Td);
  return normalize(multiply(multiply(TdInv, Hn), Ts));
}

/** Kısmi pivotlu Gauss eliminasyonu; M = [A | b] (8x9). */
function gaussSolve(M) {
  const n = 8;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-12) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      if (f === 0) continue;
      for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j];
    }
  }
  const x = new Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let j = r + 1; j < n; j++) s -= M[r][j] * x[j];
    x[r] = s / M[r][r];
  }
  return x.every(Number.isFinite) ? x : null;
}

/** Her çift için |H·src - dst| (dst biriminde). */
export function residuals(H, src, dst) {
  const p = { x: 0, y: 0, w: 1 };
  return src.map(([x, y], i) => {
    applyH(H, x, y, p);
    return Math.hypot(p.x - dst[i][0], p.y - dst[i][1]);
  });
}
