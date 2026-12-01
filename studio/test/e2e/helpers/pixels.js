// Piksel yardımcıları: PNG çözme (pngjs), readOutput çıktısını görüntüye çevirme, normalize bölgeler (satır 0 = üst),
// dünya birimi (projektör uzayı) → normalize dönüşümü, istatistikler.
import { PNG } from 'pngjs';
import { e2e } from '../e2e.config.js';

export function decodePng(buf) {
  const p = PNG.sync.read(buf);
  return { w: p.width, h: p.height, data: p.data };
}

/** window.studio.test.readOutput sonucu ({ width, height, data }) → { w, h, data } (stats ile uyumlu). */
export const toImage = ({ width, height, data }) => ({ w: width, h: height, data });

export const luma709 = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// sRGB (0..255) → lineer (0..1). Projektörden çıkan fiziksel ışık lineerdir; kısma oranı lineer ışıkta tanımlı.
const LIN = Float64Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
export const linearLuma709 = (r, g, b) => 0.2126 * LIN[r] + 0.7152 * LIN[g] + 0.0722 * LIN[b];

// --- Bölgeler: { x0,y0,x1,y1 } sınır kutusu (normalize) + isteğe bağlı inside(xn, yn) --------------------------
export const rect = (cx, cy, w, h) => ({ x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 });
export const ellipse = (cx, cy, rx, ry) => ({
  x0: cx - rx,
  y0: cy - ry,
  x1: cx + rx,
  y1: cy + ry,
  inside: (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1,
});

/**
 * Dünya birimi (projektör uzayı: dikey [-1,1], yatay [-aspect,aspect], y yukarı) → normalize bölge (satır 0 = üst).
 * @param {number} aspect çıktı genişlik/yükseklik
 */
export const worldRect = ({ cx, cy, w, h }, aspect, scale = 1) =>
  rect((cx / aspect + 1) / 2, (1 - cy) / 2, (w * scale) / (2 * aspect), (h * scale) / 2);
export const worldEllipse = ({ cx, cy, rx, ry }, aspect, scale = 1) =>
  ellipse((cx / aspect + 1) / 2, (1 - cy) / 2, (rx * scale) / (2 * aspect), (ry * scale) / 2);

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

/** Elips dışındaki bölgenin istatistiği: tüm görüntü (elips dış kutusu `scale`× büyütülüp çıkarılarak). */
export function outsideEllipse(img, el, scale) {
  const inner = ellipse(el.x0 + (el.x1 - el.x0) / 2, el.y0 + (el.y1 - el.y0) / 2, ((el.x1 - el.x0) / 2) * scale, ((el.y1 - el.y0) / 2) * scale);
  return stats(img, { x0: 0, y0: 0, x1: 1, y1: 1, inside: (x, y) => !inner.inside(x, y) });
}

/**
 * Önizleme canvas'ı "contain" ile letterbox'lıdır: içerik alanını (en-boy `aspect`) ortalayıp keser. Döner yeni görüntü.
 * @param {{w:number,h:number,data:Uint8ClampedArray}} img
 * @param {number} aspect program (projektör) en-boy oranı
 */
export function cropContain(img, aspect) {
  const ca = img.w / img.h;
  const cw = ca > aspect ? Math.round(img.h * aspect) : img.w;
  const ch = ca > aspect ? img.h : Math.round(img.w / aspect);
  const x0 = Math.floor((img.w - cw) / 2);
  const y0 = Math.floor((img.h - ch) / 2);
  const data = new Uint8ClampedArray(cw * ch * 4);
  for (let y = 0; y < ch; y++) {
    const src = ((y0 + y) * img.w + x0) * 4;
    data.set(img.data.subarray(src, src + cw * 4), y * cw * 4);
  }
  return { w: cw, h: ch, data };
}
