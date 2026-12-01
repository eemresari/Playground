// previewGeometry.js: önizleme görünümlerinin SAF geometrisi (F8b1; GPU/DOM yok, Vitest ile sınanır).
// Hem GPU görünümleri (core/render/preview.js) hem 2B overlay aynı kuralı kullanır: ayna `mirrorU`, oturtma `fitRect`.
// Koordinatlar: kamera uzayı uv, u sağa, v aşağı, [0,1]. Aynalama yalnız yatay (u) eksende.

/** Yatay ayna: u → 1 − u. */
export function mirrorU(u) {
  return 1 - u;
}

/** Ayna açıksa mirrorU, değilse aynı değer. */
export function mapU(u, mirror) {
  return mirror ? mirrorU(u) : u;
}

/**
 * Kaynağı (en-boy oranı korunarak) hedefe oturtur.
 * 'contain': tamamı görünür (letterbox/pillarbox); 'cover': hedefi doldurur (taşan kırpılır).
 * @param {number} srcW @param {number} srcH  kaynak boyutu (px ya da yalnız oran)
 * @param {number} dstW @param {number} dstH  hedef boyutu
 * @param {'contain'|'cover'} [mode]
 * @returns {{ x: number, y: number, w: number, h: number }}  hedef içindeki dikdörtgen (hedef birimiyle); geçersiz girdide hedefin tamamı
 */
export function fitRect(srcW, srcH, dstW, dstH, mode = 'contain') {
  if (!(srcW > 0) || !(srcH > 0) || !(dstW > 0) || !(dstH > 0)) return { x: 0, y: 0, w: Math.max(0, dstW || 0), h: Math.max(0, dstH || 0) };
  const sa = srcW / srcH;
  const da = dstW / dstH;
  const fitWidth = mode === 'cover' ? sa < da : sa >= da; // true: genişliği hedefe eşitle
  const w = fitWidth ? dstW : dstH * sa;
  const h = fitWidth ? dstW / sa : dstH;
  return { x: (dstW - w) / 2, y: (dstH - h) / 2, w, h };
}

/**
 * Kamera uv noktasını (u, v) oturtulmuş dikdörtgen içinde hedef piksele çevirir (ayna uygulanır).
 * @param {number} u @param {number} v
 * @param {{ x: number, y: number, w: number, h: number }} rect  fitRect sonucu
 * @param {boolean} [mirror]
 * @returns {{ x: number, y: number }}
 */
export function uvToRect(u, v, rect, mirror = false) {
  return { x: rect.x + mapU(u, mirror) * rect.w, y: rect.y + v * rect.h };
}
