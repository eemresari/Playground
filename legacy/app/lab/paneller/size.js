// size.js: canvas çizim boyutunu panel içeriğinden hesaplar. Saf mantık (DOM yok), Vitest ile test edilir.

/**
 * Viewport içeriği (CSS px) × DPR → canvas çizim boyutu (aygıt pikseli, tam sayı, en az 1).
 * Sıfır/negatif/sonlu olmayan boyut (panel gizli ya da henüz yerleşmemiş) → null: çağıran canvas'a dokunmaz.
 * @returns {{width:number, height:number}|null}
 */
export function canvasSize(cssWidth, cssHeight, dpr = 1) {
  if (![cssWidth, cssHeight, dpr].every(Number.isFinite) || cssWidth <= 0 || cssHeight <= 0 || dpr <= 0) return null;
  return { width: Math.max(1, Math.round(cssWidth * dpr)), height: Math.max(1, Math.round(cssHeight * dpr)) };
}

/** İki boyut en fazla tol piksel farklı mı. */
export const withinPx = (a, b, tol) => Math.abs(a - b) <= tol;

/** Salınımlı genişlik: t (ms) → [min, max] arasında üçgen dalga (periyot ms). Yeniden boyutlandırma yükü için. */
export function sweepWidth(t, { minWidth, maxWidth, periodMs }) {
  const p = ((t % periodMs) + periodMs) % periodMs / periodMs; // 0..1
  const tri = p < 0.5 ? p * 2 : 2 - p * 2; // 0..1..0
  return Math.round(minWidth + (maxWidth - minWidth) * tri);
}
