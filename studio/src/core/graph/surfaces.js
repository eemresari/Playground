// surfaces.js — yüzey (projection mapping) geometri doğrulaması ve varsayılanları (ADR-0046). Saf: yalnız config; three/DOM yok.
// Köşeler: çıktı uv'sinde 8 sayılık düz dizi [x0,y0,...,x3,y3], sıra sol-üst, sağ-üst, sağ-alt, sol-alt (y aşağı).
// Maske: null ya da içerik uv'sinde [u0,v0,...] basit çokgen. Dönüş: { ok: true } | { ok: false, code } (kodlar `surface-*`).

import { config as defaultConfig } from '../../config.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isNumArray = (a) => Array.isArray(a) && a.every(isNum);
const fail = (code) => ({ ok: false, code });

/** Köşe dizisi → [[x,y],...] */
export function toPoints(flat) {
  const pts = [];
  for (let i = 0; i + 1 < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
  return pts;
}

/** Çokgenin işaretli alanı (shoelace; y aşağı uzayda saat yönü pozitif). */
export function signedArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    s += x0 * y1 - x1 * y0;
  }
  return s / 2;
}

const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/** Yönlü alan testi için sinyal: -1/0/1 (|değer| ≤ eps → 0). */
const sgn = (v, eps) => (v > eps ? 1 : v < -eps ? -1 : 0);

/** Nokta, [a,b] doğru parçasının sınır kutusunda mı (doğrusal olduğu bilindiğinde "parça üstünde" testi). */
const inBox = (a, b, p, eps) =>
  p[0] >= Math.min(a[0], b[0]) - eps && p[0] <= Math.max(a[0], b[0]) + eps && p[1] >= Math.min(a[1], b[1]) - eps && p[1] <= Math.max(a[1], b[1]) + eps;

/** İki doğru parçası kesişir ya da değiyor mu (uç noktalar ve eş doğrulu örtüşme dahil). */
export function segmentsTouch(a, b, c, d, eps = defaultConfig.surface.geomEpsilon) {
  const d1 = sgn(cross(a, b, c), eps);
  const d2 = sgn(cross(a, b, d), eps);
  const d3 = sgn(cross(c, d, a), eps);
  const d4 = sgn(cross(c, d, b), eps);
  if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  if (d1 === 0 && inBox(a, b, c, eps)) return true;
  if (d2 === 0 && inBox(a, b, d, eps)) return true;
  if (d3 === 0 && inBox(c, d, a, eps)) return true;
  if (d4 === 0 && inBox(c, d, b, eps)) return true;
  return false;
}

/** Çokgen basit mi: bitişik kenarlar yalnız ortak köşede buluşur (geri katlanma yok), bitişik olmayanlar hiç değmez. */
export function isSimplePolygon(pts, eps = defaultConfig.surface.geomEpsilon) {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], c = pts[(i + 2) % n];
    // Bitişik kenar çifti (a→b, b→c): doğrusal ve geri dönüyorsa kenarlar örtüşür.
    if (sgn(cross(a, b, c), eps) === 0 && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0) return false;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // son kenar ilk kenara bitişik
      if (segmentsTouch(a, b, pts[j], pts[(j + 1) % n], eps)) return false;
    }
  }
  return true;
}

function checkCorners(corners, cfg) {
  if (!isNumArray(corners) || corners.length !== 8) return fail('surface-corners-range');
  if (corners.some((v) => v < cfg.cornerMin || v > cfg.cornerMax)) return fail('surface-corners-range');
  const pts = toPoints(corners);
  if (Math.abs(signedArea(pts)) < cfg.minAreaUv) return fail('surface-corners-area');
  // Dışbükey: ardışık üç köşenin yönlü alanı hep aynı işaretli ve sıfırdan farklı (iki yön de kabul: ayna/arka projeksiyon).
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const s = sgn(cross(pts[i], pts[(i + 1) % 4], pts[(i + 2) % 4]), cfg.geomEpsilon);
    if (s === 0 || (sign !== 0 && s !== sign)) return fail('surface-corners-concave');
    sign = s;
  }
  return { ok: true };
}

export function checkMask(mask, cfg = defaultConfig.surface) {
  if (mask === null || mask === undefined) return { ok: true };
  if (!isNumArray(mask) || mask.length % 2 !== 0) return fail('surface-mask-points');
  const n = mask.length / 2;
  if (n < cfg.minMaskPoints || n > cfg.maxMaskPoints) return fail('surface-mask-points');
  if (mask.some((v) => v < cfg.maskMin || v > cfg.maskMax)) return fail('surface-mask-range');
  const pts = toPoints(mask);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (Math.abs(pts[i][0] - pts[j][0]) <= cfg.geomEpsilon && Math.abs(pts[i][1] - pts[j][1]) <= cfg.geomEpsilon) return fail('surface-mask-points');
    }
  }
  if (!isSimplePolygon(pts, cfg.geomEpsilon) || Math.abs(signedArea(pts)) <= cfg.geomEpsilon) return fail('surface-mask-self-intersect');
  if (Math.abs(signedArea(pts)) < cfg.minMaskAreaUv) return fail('surface-mask-area');
  return { ok: true };
}

/**
 * Yüzey geometrisi ve sayısal alanları geçerli mi. Kimlik/ad/sayı sınırı (maxSurfaces) model katmanında (Y3) denetlenir.
 * @param {{corners:number[], mask?:number[]|null, aspect?:number, quality?:number, opacity?:number}} surface
 * @returns {{ok:true}|{ok:false, code:string}}
 */
export function checkSurface(surface, cfg = defaultConfig.surface) {
  if (!surface || typeof surface !== 'object') return fail('surface-corners-range');
  const c = checkCorners(surface.corners, cfg);
  if (!c.ok) return c;
  const m = checkMask(surface.mask, cfg);
  if (!m.ok) return m;
  const { aspect = 0, quality = 1, opacity = 1 } = surface;
  if (!isNum(aspect) || (aspect !== 0 && (aspect < cfg.aspectMin || aspect > cfg.aspectMax))) return fail('surface-aspect');
  if (!isNum(quality) || quality < cfg.qualityMin || quality > 1) return fail('surface-quality');
  if (!isNum(opacity) || opacity < 0 || opacity > 1) return fail('surface-opacity');
  return { ok: true };
}

/** Çıktıda ortalanmış dörtgen; her yeni yüzey (index) hafifçe kayar, `defaultStepCycle` yüzeyde başa döner. */
export function defaultCorners(index = 0, cfg = defaultConfig.surface) {
  const shift = (Math.max(0, Math.floor(index)) % cfg.defaultStepCycle) * cfg.defaultStep;
  const lo = (1 - cfg.defaultSize) / 2 + shift; // index 0 tam ortada
  const hi = lo + cfg.defaultSize;
  return [lo, lo, hi, lo, hi, hi, lo, hi];
}

/** Varsayılanlı yüzey kaydı (doğrulamaz). `index` yalnız varsayılan köşeleri kaydırır, kayda girmez. */
export function createSurface({ id, name, index = 0, ...rest }) {
  return {
    id,
    name,
    enabled: true,
    opacity: 1,
    corners: defaultCorners(index),
    mask: null,
    aspect: 0,
    quality: 1,
    ...rest,
  };
}
