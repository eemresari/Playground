// color.js: sRGB hex ↔ OKLab ve karışım (F15c1, ADR-0037 §5). Saf; three içe aktarılmaz.
// Formüller: Björn Ottosson, "A perceptual color space for image processing" (2020, kamuya açık). T0 lab: culori 4.0.2
// `interpolate(...,'oklab')` ile 5000 karışımda fark 0/255, gidiş-dönüş 0/255; 100 karışım p95 0,034 ms.
// Kutu dışı değer kanal başına kırpılır (doğrusal [0,1], sonra sRGB [0,1]; F15c3'te config.palette.gamutClip'e bağlanacak; şimdilik sabit kırpma).

const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const clamp01 = (v) => Math.min(1, Math.max(0, v));

/**
 * '#rrggbb' → [L, a, b] (OKLab).
 * @param {string} hex
 * @returns {[number, number, number]}
 */
export function hexToOklab(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = toLin(((n >> 16) & 255) / 255);
  const g = toLin(((n >> 8) & 255) / 255);
  const b = toLin((n & 255) / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/**
 * [L, a, b] (OKLab) → '#rrggbb' (kutu dışı kanal kırpılır).
 * @param {[number, number, number]} lab
 * @returns {string}
 */
export function oklabToHex([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const ch = (v) => Math.round(clamp01(toSrgb(clamp01(v))) * 255);
  const r = ch(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const g = ch(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const bl = ch(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
}

/** t sayı değilse 0; [0,1]'e kırpılır. */
const unit = (t) => (Number.isFinite(t) ? clamp01(t) : 0);

/**
 * A→B OKLab karışımı. Uçlar birebir döner (t=0 → a, t=1 → b; küçük harf).
 * @param {string} a '#rrggbb'
 * @param {string} b '#rrggbb'
 * @param {number} t 0..1
 * @returns {string}
 */
export function lerpHex(a, b, t) {
  const u = unit(t);
  if (u === 0) return a.toLowerCase();
  if (u === 1) return b.toLowerCase();
  const A = hexToOklab(a);
  const B = hexToOklab(b);
  return oklabToHex([A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u]);
}

/**
 * İki OKLab noktası arası karışım (önbellekli Lab'larla çağrı için; her karede hexToOklab tekrarlanmasın).
 * @param {[number, number, number]} A
 * @param {[number, number, number]} B
 * @param {number} t 0..1 (kırpılır)
 * @returns {string}
 */
export function lerpOklab(A, B, t) {
  const u = unit(t);
  return oklabToHex([A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u]);
}

/**
 * Eşit aralıklı duraklar boyunca örnekleme (palet boyunca gezinme, ADR-0037). 1 durak → o renk; boş → null.
 * @param {string[]} stops '#rrggbb' dizisi
 * @param {number} t 0..1
 * @returns {string|null}
 */
export function samplePalette(stops, t) {
  if (!Array.isArray(stops) || stops.length === 0) return null;
  if (stops.length === 1) return stops[0].toLowerCase();
  const x = unit(t) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  return lerpHex(stops[i], stops[i + 1], x - i);
}
