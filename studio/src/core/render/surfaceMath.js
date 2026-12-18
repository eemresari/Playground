// surfaceMath.js — yüzey bükme matematiği (ADR-0046). Saf: three/DOM yok; render (ağ ya da H⁻¹ yöntemi) ve testler paylaşır.

import { solveHomography } from '../calib/homography.js';
import { config as defaultConfig } from '../../config.js';

const UNIT_SQUARE = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** İçerik birim karesi → çıktı uv'sindeki dörtgen (köşe sırası: sol-üst, sağ-üst, sağ-alt, sol-alt). Dejenere ise null. */
export function cornersToH(corners) {
  if (!Array.isArray(corners) || corners.length !== 8) return null;
  const pts = [];
  for (let i = 0; i < 8; i += 2) pts.push([corners[i], corners[i + 1]]);
  const H = solveHomography(UNIT_SQUARE, pts);
  return H && H.every(Number.isFinite) ? H : null;
}

/**
 * İçerik uv'si (u sağa, v aşağı) → klip koordinatı, homojen: [x·w, y·w, 0, w]. GPU bölmeyi yapar; uv ara değeri
 * perspektif-doğru kalır. Klip: x,y ∈ [-1,1], y yukarı (çıktı uv'si y aşağı olduğundan Y çevrilir).
 * H·(u,v,1) = (X,Y,W) → clip = (2X − W, W − 2Y, 0, W).
 */
export function contentUvToClip(H, u, v, out = [0, 0, 0, 0]) {
  const X = H[0] * u + H[1] * v + H[2];
  const Y = H[3] * u + H[4] * v + H[5];
  const W = H[6] * u + H[7] * v + H[8];
  out[0] = 2 * X - W;
  out[1] = W - 2 * Y;
  out[2] = 0;
  out[3] = W;
  return out;
}

const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function inTriangle(p, a, b, c, eps) {
  const d1 = cross(a, b, p), d2 = cross(b, c, p), d3 = cross(c, a, p);
  const neg = d1 < -eps || d2 < -eps || d3 < -eps;
  const pos = d1 > eps || d2 > eps || d3 > eps;
  return !(neg && pos); // sınır dahil içeride
}

/**
 * Basit çokgenin (mask: [u0,v0,...], 3..16 nokta) kulak kırpma üçgenlemesi: yalnız indeks üretir.
 * Dönüş: n−2 üçgen için düz indeks dizisi (3(n−2)); nokta i = (mask[2i], mask[2i+1]). Üçgenlenemezse (kendini kesen vb.) null.
 * Eş doğrulu köşeler sıfır alanlı üçgenle atılır (alan korunur, üçgen sayısı n−2 kalır).
 */
export function triangulateMask(mask, eps = defaultConfig.surface.geomEpsilon) {
  if (!Array.isArray(mask) || mask.length % 2 !== 0 || mask.length < 6) return null;
  const n = mask.length / 2;
  const pts = [];
  for (let i = 0; i < n; i++) pts.push([mask[2 * i], mask[2 * i + 1]]);
  let area2 = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  if (Math.abs(area2) <= eps) return null;
  const dir = area2 > 0 ? 1 : -1; // dışbükey köşe: cross · dir > 0
  const rest = pts.map((_, i) => i);
  const out = [];
  while (rest.length > 3) {
    let cut = -1;
    for (let k = 0; k < rest.length && cut < 0; k++) {
      const ia = rest[(k + rest.length - 1) % rest.length], ib = rest[k], ic = rest[(k + 1) % rest.length];
      if (cross(pts[ia], pts[ib], pts[ic]) * dir <= eps) continue; // içbükey ya da eş doğrulu
      let empty = true;
      for (const j of rest) {
        if (j === ia || j === ib || j === ic) continue;
        if (inTriangle(pts[j], pts[ia], pts[ib], pts[ic], eps)) { empty = false; break; }
      }
      if (empty) cut = k;
    }
    if (cut < 0) { // kulak yok: eş doğrulu köşeyi at (sıfır alanlı üçgen)
      for (let k = 0; k < rest.length && cut < 0; k++) {
        const ia = rest[(k + rest.length - 1) % rest.length], ib = rest[k], ic = rest[(k + 1) % rest.length];
        if (Math.abs(cross(pts[ia], pts[ib], pts[ic])) <= eps) cut = k;
      }
    }
    if (cut < 0) return null;
    const ia = rest[(cut + rest.length - 1) % rest.length], ic = rest[(cut + 1) % rest.length];
    out.push(ia, rest[cut], ic);
    rest.splice(cut, 1);
  }
  out.push(rest[0], rest[1], rest[2]);
  return out;
}

/**
 * Yüzey içerik tuvalinin piksel boyutu. Yükseklik = min(programHeight × quality, maxContentHeight), genişlik = yükseklik × a,
 * a = aspect || programWidth/programHeight. Tamsayı, ≥ 1.
 */
export function contentSize({ programWidth, programHeight, aspect = 0, quality = 1, maxContentHeight = defaultConfig.surface.maxContentHeight }) {
  const height = Math.max(1, Math.round(Math.min(programHeight * quality, maxContentHeight)));
  const a = aspect > 0 ? aspect : programWidth / programHeight;
  const width = Math.max(1, Math.round(height * a));
  return { width, height };
}
