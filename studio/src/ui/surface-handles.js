// surface-handles.js: Yüzeyler görünümünün saf mantığı (F20b2 Y18, ADR-0046). DOM/GPU yok, Vitest ile sınanır.
// Kullanan: ui/surface-layer.js (SVG katmanı + işaretçi/klavye). Kurallar core/graph/surfaces.js (`checkSurface`, `checkMask`); burada yalnız
// "hareket geçerli mi, yeni dizi ne" kararı verilir: geçersiz hareket `null` döner, çağıran noktayı son geçerli yerinde bırakır.
//   dragCorner(corners, i, dxUv, dyUv, cfg)            köşeyi çıktı uv'sinde kaydır (alan / dışbükeylik / aralık reddi → null)
//   nudgeCorner(corners, i, dir, big, outW, outH, cfg) ok = 1 çıktı px, Shift = 10 px (config.ui.surface)
//   startMask() / insertMaskPoint / removeMaskPoint / moveMaskPoint   maske (içerik uv'si, düz [x,y,...]); 3–16 nokta, basit çokgen
//   hitHandle(points, x, y, r) / nearestEdge(poly, x, y, r)           ekran pikselinde isabet (r px)
//   maskToOutput(corners, mask) / outputToMask(corners, x, y)         içerik uv ↔ çıktı uv (homografi ve tersi)
//   uvToScreen(frame, u, v) / screenToUv(frame, x, y)                 çıktı uv ↔ çerçeve pikseli
import { config } from '../config.js';
import { checkSurface, checkMask } from '../core/graph/surfaces.js';
import { cornersToH } from '../core/render/surfaceMath.js';
import { applyH, invert } from '../core/calib/homography.js';
import { UNIT_POLY } from '../core/render/surfacePlan.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const DIRS = Object.freeze({ left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] });

/** Ok yönü adları (nudgeCorner): `ArrowLeft` → 'left' eşlemesi çağıranda. */
export const NUDGE_DIRS = Object.freeze(Object.keys(DIRS));

const validCorners = (corners) => Array.isArray(corners) && corners.length === 8 && corners.every(isNum);

/**
 * Köşe `index`'i (0 = sol-üst, 1 = sağ-üst, 2 = sağ-alt, 3 = sol-alt) çıktı uv'sinde (dxUv, dyUv) kaydırır.
 * Sonuç yüzey kurallarına uymuyorsa (aralık, alan, içbükey) `null`; çağıran sürüklemede önceki geçerli köşeyi korur.
 * @returns {number[] | null} yeni 8 sayılık köşe dizisi (girdi değişmez)
 */
export function dragCorner(corners, index, dxUv, dyUv, cfg = config.surface) {
  if (!validCorners(corners) || !Number.isInteger(index) || index < 0 || index > 3 || !isNum(dxUv) || !isNum(dyUv)) return null;
  const next = corners.slice();
  next[index * 2] += dxUv;
  next[index * 2 + 1] += dyUv;
  return checkSurface({ corners: next }, cfg).ok ? next : null;
}

/**
 * Klavye adımı: ok = `nudgePx`, Shift = `nudgeBigPx` çıktı pikseli (config.ui.surface). `dir`: 'left'|'right'|'up'|'down'.
 * @returns {number[] | null} reddedilirse null
 */
export function nudgeCorner(corners, index, dir, big, outW, outH, cfg = config.surface, ui = config.ui.surface) {
  const d = DIRS[dir];
  if (!d || !isNum(outW) || !isNum(outH) || !(outW > 0) || !(outH > 0)) return null;
  const px = big ? ui.nudgeBigPx : ui.nudgePx;
  return dragCorner(corners, index, (d[0] * px) / outW, (d[1] * px) / outH, cfg);
}

/** Maske yokken "maske düzenle" başlatır: içerik tuvalinin 4 köşesi (birim kare) düz dizi olarak. */
export const startMask = () => UNIT_POLY.flat();

const pointOf = (pt) => (Array.isArray(pt) ? { x: pt[0], y: pt[1] } : pt);

/**
 * `edgeIndex`. kenara (nokta i → i+1; son kenar sonuncudan ilke döner) `pt` (içerik uv'si) eklenir; yeni nokta sıra `edgeIndex + 1` olur.
 * En çok `maxMaskPoints`; sonuç kendini kesiyor / alan altı ise `null`. `pt` aralığa kıskaçlanır.
 * @returns {number[] | null}
 */
export function insertMaskPoint(mask, edgeIndex, pt, cfg = config.surface) {
  if (!Array.isArray(mask) || mask.length % 2 !== 0) return null;
  const n = mask.length / 2;
  const p = pointOf(pt);
  if (n >= cfg.maxMaskPoints || !Number.isInteger(edgeIndex) || edgeIndex < 0 || edgeIndex >= n || !p || !isNum(p.x) || !isNum(p.y)) return null;
  const at = (edgeIndex + 1) * 2;
  const next = [...mask.slice(0, at), clamp(p.x, cfg.maskMin, cfg.maskMax), clamp(p.y, cfg.maskMin, cfg.maskMax), ...mask.slice(at)];
  return checkMask(next, cfg).ok ? next : null;
}

/** `i`. maske noktasını siler. En az `minMaskPoints` kalmalı; sonuç geçersizse `null`. */
export function removeMaskPoint(mask, i, cfg = config.surface) {
  if (!Array.isArray(mask) || mask.length % 2 !== 0) return null;
  const n = mask.length / 2;
  if (n - 1 < cfg.minMaskPoints || !Number.isInteger(i) || i < 0 || i >= n) return null;
  const next = mask.slice();
  next.splice(i * 2, 2);
  return checkMask(next, cfg).ok ? next : null;
}

/** `i`. maske noktasını (x, y) (içerik uv'si, aralığa kıskaçlı) konumuna taşır; kendini kesen/alan altı sonuç `null`. */
export function moveMaskPoint(mask, i, x, y, cfg = config.surface) {
  if (!Array.isArray(mask) || mask.length % 2 !== 0 || !Number.isInteger(i) || i < 0 || i >= mask.length / 2 || !isNum(x) || !isNum(y)) return null;
  const next = mask.slice();
  next[i * 2] = clamp(x, cfg.maskMin, cfg.maskMax);
  next[i * 2 + 1] = clamp(y, cfg.maskMin, cfg.maskMax);
  return checkMask(next, cfg).ok ? next : null;
}

/**
 * `radiusPx` içindeki en yakın noktanın dizini (yoksa -1). Noktalar ve (x, y) aynı piksel uzayında.
 * @param {{ x: number, y: number }[]} points
 */
export function hitHandle(points, x, y, radiusPx) {
  let best = -1;
  let bestD = radiusPx * radiusPx;
  for (let i = 0; i < points.length; i++) {
    const dx = points[i].x - x;
    const dy = points[i].y - y;
    const d = dx * dx + dy * dy;
    if (d <= bestD) {
      best = i;
      bestD = d;
    }
  }
  return best;
}

/**
 * Kapalı çokgenin (x, y)'ye en yakın kenarı: `radiusPx` içindeyse `{ index, t, x, y, dist }` (kenar i = nokta i → i+1; (x, y) kenara izdüşüm), değilse null.
 * @param {{ x: number, y: number }[]} poly
 */
export function nearestEdge(poly, x, y, radiusPx) {
  const n = poly.length;
  let best = null;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const len2 = ex * ex + ey * ey;
    const t = len2 > 0 ? clamp(((x - a.x) * ex + (y - a.y) * ey) / len2, 0, 1) : 0;
    const px = a.x + t * ex;
    const py = a.y + t * ey;
    const dist = Math.hypot(x - px, y - py);
    if (dist <= radiusPx && (!best || dist < best.dist)) best = { index: i, t, x: px, y: py, dist };
  }
  return best;
}

/** Maske noktaları (içerik uv'si) → çıktı uv'si `[{x,y}]`; köşeler dejenere ya da bir nokta "arkada" (w ≤ 0) ise null. */
export function maskToOutput(corners, mask) {
  const H = cornersToH(corners);
  if (!H || !Array.isArray(mask)) return null;
  const out = [];
  for (let i = 0; i + 1 < mask.length; i += 2) {
    const p = applyH(H, mask[i], mask[i + 1]);
    if (!(p.w > 0) || !isNum(p.x) || !isNum(p.y)) return null;
    out.push({ x: p.x, y: p.y });
  }
  return out;
}

/** Çıktı uv noktası → içerik uv'si (ters homografi); dejenere ya da arkada ise null. */
export function outputToMask(corners, x, y) {
  const H = cornersToH(corners);
  const inv = H ? invert(H) : null;
  if (!inv) return null;
  const p = applyH(inv, x, y);
  return p.w > 0 && isNum(p.x) && isNum(p.y) ? { x: p.x, y: p.y } : null;
}

/** Çıktı uv'si → çerçeve pikseli (çerçeve `{x,y,w,h}`: çıktının önizlemedeki dikdörtgeni; y aşağı). */
export const uvToScreen = (frame, u, v) => ({ x: frame.x + u * frame.w, y: frame.y + v * frame.h });

/** Çerçeve pikseli → çıktı uv'si. */
export const screenToUv = (frame, x, y) => ({ x: (x - frame.x) / frame.w, y: (y - frame.y) / frame.h });

// --- Büyüteç / küçük resim / itme pad'i yardımcıları (F20b2 Y18b) ----------------------------------------------------------------

/** Köşe `i`'nin çıktı pikseli konumu (yuvarlak) ya da geçersizse null. */
export function cornerOutputPx(corners, i, outW, outH) {
  if (!validCorners(corners) || !Number.isInteger(i) || i < 0 || i > 3 || !isNum(outW) || !isNum(outH)) return null;
  return { x: Math.round(corners[i * 2] * outW), y: Math.round(corners[i * 2 + 1] * outH) };
}

/** Çıktı uv noktası → çıktı pikseli (yuvarlak). */
export const uvToOutputPx = (u, v, outW, outH) => ({ x: Math.round(u * outW), y: Math.round(v * outH) });

/** Büyüteç görünüm kutusu: `pt` (sahne pikseli) merkezli, `size` px'lik kutunun `zoom` kat büyütülmüş kaynak dikdörtgeni. */
export function loupeViewBox(pt, size, zoom) {
  const s = size / zoom;
  return { x: pt.x - s / 2, y: pt.y - s / 2, w: s, h: s };
}

/**
 * Büyüteç kutusunun sahnedeki sol-üst konumu: noktanın altında `gap` px; sığmazsa üstüne; yatayda sahne içinde kıskaçlı.
 * @param {{x:number,y:number}} pt @param {number} size @param {{w:number,h:number}} bounds sahne boyu
 */
export function loupePlace(pt, size, bounds, gap) {
  let top = pt.y + gap;
  if (top + size > bounds.h) top = pt.y - gap - size;
  return { left: clamp(pt.x - size / 2, 0, Math.max(0, bounds.w - size)), top: clamp(top, 0, Math.max(0, bounds.h - size)) };
}

/**
 * Büyüteçteki 2B kopya için kaynak canvas dikdörtgeni (kaynak pikseli). `box`: canvas'ın sahnedeki dikdörtgeni; `src`: canvas'ın iç çözünürlüğü.
 * Kutu boşsa null.
 */
export function loupeSource(pt, size, zoom, box, src) {
  if (!box || !(box.w > 0) || !(box.h > 0) || !src || !(src.w > 0) || !(src.h > 0)) return null;
  const v = loupeViewBox(pt, size, zoom);
  return { sx: ((v.x - box.x) / box.w) * src.w, sy: ((v.y - box.y) / box.h) * src.h, sw: (v.w / box.w) * src.w, sh: (v.h / box.h) * src.h };
}

/** Küçük resim çokgeni: köşeler (çıktı uv) → `w × h` kutuda "x,y x,y ..." dizgisi; kutuya kıskaçlanmaz (taşan kırpılır). */
export function thumbPoints(pointsUv, w, h) {
  return pointsUv.map((p) => `${Math.round(p.x * w * 10) / 10},${Math.round(p.y * h * 10) / 10}`).join(' ');
}
