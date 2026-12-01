// Piksel yardımcıları: PNG çözme (pngjs), normalize bölgeler (v aşağı), istatistikler, test silüetinin geometrisi.
// Bölgeler config.mask.testShape ve config.face'ten hesaplanır (uygulama config'i Node'da doğrudan içe aktarılır).
import { PNG } from 'pngjs';
import { config } from '../../../src/config.js';
import { e2e } from '../e2e.config.js';

export function decodePng(buf) {
  const p = PNG.sync.read(buf);
  return { w: p.width, h: p.height, data: p.data };
}

export const luma709 = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// sRGB (0..255) → lineer (0..1). Projektörden çıkan fiziksel ışık lineerdir; kısma oranı (1 - face.dim) lineer ışıkta tanımlı.
const LIN = Float64Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
export const linearLuma709 = (r, g, b) => 0.2126 * LIN[r] + 0.7152 * LIN[g] + 0.0722 * LIN[b];

// --- Bölgeler: { x0,y0,x1,y1 } sınır kutusu (normalize) + isteğe bağlı inside(xn, yn) ---------------------------
export const rect = (cx, cy, w, h) => ({ x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 });
export const ellipse = (cx, cy, rx, ry) => ({
  x0: cx - rx, y0: cy - ry, x1: cx + rx, y1: cy + ry,
  inside: (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1,
});

/** Dört köşe yaması (kenar = size, normalize). */
export function cornerPatches(size = e2e.thresholds.cornerPatch) {
  return [
    { name: 'sol-üst', ...rect(size / 2, size / 2, size, size) },
    { name: 'sağ-üst', ...rect(1 - size / 2, size / 2, size, size) },
    { name: 'sol-alt', ...rect(size / 2, 1 - size / 2, size, size) },
    { name: 'sağ-alt', ...rect(1 - size / 2, 1 - size / 2, size, size) },
  ];
}

/** Bölgedeki piksellerin istatistiği. Piksel merkezi (x+0.5)/w. */
export function stats(img, region, level = 0) {
  const { w, h, data } = img;
  const xa = Math.max(0, Math.floor(region.x0 * w)), xb = Math.min(w - 1, Math.ceil(region.x1 * w) - 1);
  const ya = Math.max(0, Math.floor(region.y0 * h)), yb = Math.min(h - 1, Math.ceil(region.y1 * h) - 1);
  let n = 0, r = 0, g = 0, b = 0, max = 0, above = 0, nonZero = 0, lin = 0;
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      if (region.inside && !region.inside((x + 0.5) / w, (y + 0.5) / h)) continue;
      const i = (y * w + x) * 4;
      const R = data[i], G = data[i + 1], B = data[i + 2];
      n++; r += R; g += G; b += B; lin += linearLuma709(R, G, B);
      const m = Math.max(R, G, B);
      if (m > max) max = m;
      if (m > level) above++;
      if (m > 0) nonZero++;
    }
  }
  const mean = n ? [r / n, g / n, b / n] : [0, 0, 0];
  return { n, mean, luma: luma709(...mean), linLuma: n ? lin / n : 0, max, above, nonZero };
}

/** Tüm görüntüde maks. kanal ve sıfırdan farklı piksel sayısı. */
export const whole = (img) => stats(img, { x0: 0, y0: 0, x1: 1, y1: 1 });

// --- Test silüetinin geometrisi (piksel uzayı) -------------------------------------------------------------
const T = config.mask.testShape;
export const geometry = (w, h) => {
  const aspect = w / h;
  return {
    aspect,
    // normalize merkez/yarıçaplar (x yarıçapı en-boy ile bölünür)
    head: { cx: 0.5, cy: T.headY, rx: T.headR / aspect, ry: T.headR },
    torso: { cx: 0.5, cy: T.torsoY, rx: T.torsoRx / aspect, ry: T.torsoRy },
    faceEllipse: (scale = 1) => {
      const rx = T.headR * config.face.scaleX; // faceTracker.setTest ile aynı birimler
      const ry = rx * config.face.aspectY;
      return ellipse(0.5, T.headY, (rx * scale) / aspect, ry * scale);
    },
    /** Gövde sağ kenarının x'i (piksel) y = torsoY satırında; +ofset kare yüksekliği biriminde dışa. */
    torsoEdgeX: (offsetH) => w * 0.5 + T.torsoRx * h + offsetH * h,
    torsoRowY: T.torsoY * h,
  };
};

/** Test silüeti içinde mi (piksel merkezi, normalize koordinat). */
export function inSilhouette(xn, yn, aspect) {
  const u = (xn - 0.5) * aspect;
  return Math.hypot(u / T.headR, (yn - T.headY) / T.headR) < 1 || Math.hypot(u / T.torsoRx, (yn - T.torsoY) / T.torsoRy) < 1;
}

/** Silüet dışında, silüete en fazla `bandH` (kare yüksekliği) uzaklıktaki piksellerin maskesi (Uint8Array, 1 = bant). */
export function outsideBand(w, h, bandH) {
  const aspect = w / h;
  const INF = 1e20;
  // Silüete olan kare uzaklık: Felzenszwalb dönüşümü (silüet pikselleri 0)
  const f = new Float64Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) f[y * w + x] = inSilhouette((x + 0.5) / w, (y + 0.5) / h, aspect) ? 0 : INF;
  const edt1d = (src, n, out, v, z) => {
    let k = 0;
    v[0] = 0; z[0] = -INF; z[1] = INF;
    const inter = (q, p) => (src[q] + q * q - (src[p] + p * p)) / (2 * q - 2 * p);
    for (let q = 1; q < n; q++) {
      let s = inter(q, v[k]);
      while (s <= z[k]) { k--; s = inter(q, v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; out[q] = (q - v[k]) ** 2 + src[v[k]]; }
  };
  const m = Math.max(w, h);
  const col = new Float64Array(m), res = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) col[y] = f[y * w + x];
    edt1d(col, h, res, v, z);
    for (let y = 0; y < h; y++) f[y * w + x] = res[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) col[x] = f[y * w + x];
    edt1d(col, w, res, v, z);
    for (let x = 0; x < w; x++) f[y * w + x] = res[x];
  }
  const lim = (bandH * h) ** 2;
  const band = new Uint8Array(w * h);
  for (let i = 0; i < band.length; i++) band[i] = f[i] > 0 && f[i] <= lim ? 1 : 0;
  return band;
}

/** Bant maskesindeki piksellerden maks. kanalı `level`'i aşanların sayısı. */
export function countInBand(img, band, level) {
  let n = 0;
  for (let i = 0; i < band.length; i++) {
    if (!band[i]) continue;
    const j = i * 4;
    if (Math.max(img.data[j], img.data[j + 1], img.data[j + 2]) > level) n++;
  }
  return n;
}

/** IEEE half-float (Uint16) → float: readRenderTargetPixelsAsync yedeği HalfFloat rt için Uint16Array döner. */
export function halfToFloat(u16) {
  const s = (u16 & 0x8000) >> 15, e = (u16 & 0x7c00) >> 10, f = u16 & 0x03ff;
  if (e === 0) return (s ? -1 : 1) * 2 ** -14 * (f / 1024);
  if (e === 0x1f) return f ? NaN : (s ? -Infinity : Infinity);
  return (s ? -1 : 1) * 2 ** (e - 15) * (1 + f / 1024);
}
