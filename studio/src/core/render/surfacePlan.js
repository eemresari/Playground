// surfacePlan.js — yüzey render uzlaştırma kuralları (ADR-0046; F20a2 Y7). Saf: three/DOM yok, birim testlenebilir.
// `surfaces.js` (GPU) kaynak kurma/bırakma kararını, maske çokgenini ve test deseni eşlemesini buradan alır.

import { cornersToH } from './surfaceMath.js';
import { config as defaultConfig } from '../../config.js';

/** Birim kare (maske yoksa içerik tuvalinin tamamı): [[u,v],...] sol-üst, sağ-üst, sağ-alt, sol-alt. */
export const UNIT_POLY = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** Yüzey kaynak tutar mı: `enabled` (ve listede ilk `maxSurfaces` içinde). Bozuk (dejenere) köşe de tutar, yalnız çizilmez. */
export function isResident(surface) {
  return !!surface && surface.enabled !== false;
}

/** Yüzey şimdi çizilebilir mi: kaynak tutuyor ve köşeler geçerli homografi veriyor. */
export function isDrawable(surface) {
  return isResident(surface) && cornersToH(surface.corners) !== null;
}

/**
 * Uzlaştırma planı. `currentIds`: şu an kaynağı olan yüzey kimlikleri. Dönüş: `resident` (sıra korunur, ilk `maxSurfaces` etkin yüzey),
 * `build` (kaynağı yok → kurulacak), `release` (artık etkin değil/silinmiş → bırakılacak), `keep`.
 * Yüzey listesi boşsa ya da hepsi devre dışıysa `resident` boş: hiç hedef/ağ kurulmaz.
 * @param {Iterable<string>} currentIds
 * @param {{ id: string, enabled?: boolean }[]} surfaces
 * @param {number} [maxSurfaces]
 */
export function planSurfaces(currentIds, surfaces, maxSurfaces = defaultConfig.surface.maxSurfaces) {
  const have = new Set(currentIds);
  const resident = (surfaces ?? []).filter(isResident).slice(0, maxSurfaces);
  const want = new Set(resident.map((s) => s.id));
  return {
    resident,
    build: resident.filter((s) => !have.has(s.id)).map((s) => s.id),
    release: [...have].filter((id) => !want.has(id)),
    keep: resident.filter((s) => have.has(s.id)).map((s) => s.id),
  };
}

/** Maske çokgeni (içerik uv'si): null/geçersiz uzunluk → birim kare; en çok `maxPoints` nokta. [[u,v],...] */
export function maskPolygon(mask, cfg = defaultConfig.surface) {
  if (!Array.isArray(mask) || mask.length % 2 !== 0 || mask.length / 2 < cfg.minMaskPoints) return UNIT_POLY;
  const pts = [];
  for (let i = 0; i + 1 < mask.length && pts.length < cfg.maxMaskPoints; i += 2) {
    if (!Number.isFinite(mask[i]) || !Number.isFinite(mask[i + 1])) return UNIT_POLY;
    pts.push([mask[i], mask[i + 1]]);
  }
  return pts;
}

/** Çokgenin sınır kutusu + marj: düz 4 köşe [x0,y0, x1,y0, x1,y1, x0,y1] (içerik uv'si; kenar yumuşatma için marj). */
export function polyBounds(poly, margin) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return [x0 - margin, y0 - margin, x1 + margin, y0 - margin, x1 + margin, y1 + margin, x0 - margin, y1 + margin];
}

/** Test deseni ayarı bu yüzeye uygulanır mı: 'all' hepsi, kimlik yalnız o, null hiçbiri. */
export function patternApplies(setting, id) {
  return setting === 'all' || (setting != null && setting === id);
}

/** Yüzey içerik en-boyu: `aspect > 0` ise o, değilse program en-boyu (genişlik/yükseklik). */
export function surfaceAspect(surface, programWidth, programHeight) {
  return surface && surface.aspect > 0 ? surface.aspect : programWidth / programHeight;
}
