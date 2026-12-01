// overlayMath.js: 2B overlay'ın sayısal saf yardımcıları (F8b1 T24; DOM/three yok). ui/overlay/geometry.js yeniden dışa aktarır.
// Bayt/kanal/yüzdelik sabitleri burada (ui modüllerinde sihirli sayı yok).

/** Projektör çıktısının köşeleri (uv): kalibrasyon çıktı çerçevesi bunları H ile kamera uzayına taşır. */
export const PROJECTOR_CORNERS = Object.freeze([[0, 0], [1, 0], [1, 1], [0, 1]]);
const BYTE_MAX = 255;
const RGBA = 4;
const P95 = 0.95;

/**
 * Kenar alanı bayt dokusu → RGBA (ton). Gövde içinde (bayt > 0) kenara yakınlık vurgulanır: alfa = alpha × (1 − bayt/255);
 * gövde dışı ve en derin iç şeffaf. `out` (Uint8ClampedArray, w*h*4) yazılır.
 * @returns {number} alfası > 0 olan piksel sayısı
 */
export function edgeToRgba(bytes, w, h, rgb, alpha, out) {
  const n = w * h;
  let count = 0;
  for (let i = 0; i < n; i++) {
    const b = bytes[i] ?? 0;
    const a = b > 0 ? Math.round(BYTE_MAX * alpha * (1 - b / BYTE_MAX)) : 0;
    const o = i * RGBA;
    out[o] = rgb[0];
    out[o + 1] = rgb[1];
    out[o + 2] = rgb[2];
    out[o + 3] = a;
    if (a > 0) count++;
  }
  return count;
}

/** Halka tampon p95 (çizim süresi). */
export function createSampler(size) {
  const buf = [];
  let i = 0;
  return {
    add(x) {
      if (buf.length < size) buf.push(x);
      else buf[i++ % size] = x;
    },
    p95() {
      if (!buf.length) return 0;
      const s = [...buf].sort((a, b) => a - b);
      return s[Math.min(s.length - 1, Math.floor(s.length * P95))];
    },
    get n() {
      return buf.length;
    },
  };
}
