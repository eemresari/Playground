// bodyImage.js: görsel → beden maskesi ve maske uzayı ↔ dünya dönüşümü (F9b-4, ADR-0027). Saf: three/DOM/core/render içe aktarılmaz.
// Tuval erişimi enjekte edilir (`createCanvas`), böylece Node/Vitest'te sahte piksel dizisiyle çalışır. Sayılar `config.bodySource`'ta.
// Maske uzayı = görselin kendi uv'si (u sağa, v aşağı, satır 0 üstte); eşik platformun `mask.lo/hi`'si (çağıran `thr` verir).

import { Mask } from '../inputs/mask.js';
import { DistanceField } from '../inputs/distance.js';
import { multiply } from '../calib/homography.js';

const DEG = Math.PI / 180;
const IDENTITY = Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1]);

/** En uzun kenar `maxSide` olacak şekilde küçültülmüş boyut (büyütme yok; en-boy ±1 px; kenarlar ≥ 1). */
export function fitSize(width, height, maxSide) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const k = Math.min(1, maxSide / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

function defaultCreateCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Görseli küçültülmüş tuvale çizip RGBA piksellerini okur (tarayıcı; tuval fabrikası enjekte edilebilir).
 * @param {{ width?: number, height?: number, naturalWidth?: number, naturalHeight?: number }} img  ImageBitmap/HTMLImageElement/canvas
 * @param {{ maxSide: number }} cfg  `config.bodySource`
 * @param {{ createCanvas?: (w: number, h: number) => { getContext: (t: string, o?: object) => any } }} [opts]
 * @returns {{ data: Uint8ClampedArray, width: number, height: number, srcWidth: number, srcHeight: number }}
 */
export function rasterizeImage(img, cfg, { createCanvas = defaultCreateCanvas } = {}) {
  const srcWidth = img.naturalWidth || img.width || 1;
  const srcHeight = img.naturalHeight || img.height || 1;
  const { width, height } = fitSize(srcWidth, srcHeight, cfg.maxSide);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.clearRect?.(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  return { data, width, height, srcWidth, srcHeight };
}

/**
 * RGBA pikselleri → 0..1 maske değerleri. Alfa anlamlıysa alfa, değilse alfa × Rec.709 parlaklık.
 * @param {{ data: ArrayLike<number>, width: number, height: number }} rgba  satır 0 üstte
 * @param {{ alphaMinFraction: number, alphaOpaque: number, luma: number[] }} cfg  `config.bodySource`
 * @returns {{ values: Float32Array, channel: 'alpha'|'luma' }}
 */
export function imageToValues(rgba, cfg) {
  const { data, width, height } = rgba;
  const n = width * height;
  let translucent = 0;
  for (let i = 0, a = 3; i < n; i++, a += 4) if (data[a] < cfg.alphaOpaque) translucent++;
  const useAlpha = translucent >= cfg.alphaMinFraction * n && translucent > 0;
  const values = new Float32Array(n);
  if (useAlpha) {
    for (let i = 0, a = 3; i < n; i++, a += 4) values[i] = data[a] / 255;
  } else {
    const [lr, lg, lb] = cfg.luma;
    const k = 1 / 255 / 255;
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      values[i] = (data[p] * lr + data[p + 1] * lg + data[p + 2] * lb) * data[p + 3] * k;
    }
  }
  return { values, channel: useAlpha ? 'alpha' : 'luma' };
}

/**
 * Görsel pikselleri → maske + uzaklık alanı (bir kez; dönüşüm animasyonu maskeyi yeniden üretmez).
 * @param {{ data: ArrayLike<number>, width: number, height: number }} rgba  (zaten küçültülmüş; bkz. `rasterizeImage`)
 * @param {object} cfg  platform config: `bodySource`, `mask`, `distanceField`
 * @param {{ thr: number }} o  gövde eşiği (platform `maskThreshold`)
 * @returns {{ mask: Mask, dist: DistanceField, aspect: number, channel: 'alpha'|'luma' }}
 */
export function buildImageField(rgba, cfg, { thr }) {
  const { values, channel } = imageToValues(rgba, cfg.bodySource);
  // Tek seferlik: yumuşatma yok (emaAlpha 1), ters çevirme yok, tutma yok.
  const mask = new Mask({ ...cfg.mask, emaAlpha: 1, invert: false }, { now: () => 0 });
  mask.update(values, rgba.width, rgba.height);
  const dist = new DistanceField(cfg.distanceField);
  dist.update(mask, thr);
  return { mask, dist, aspect: rgba.width / rgba.height, channel };
}

/**
 * Görselin (x, y, height, rotation°, aspect) değerlerinden projektör uv'si → maske uv'si homografisi (afin) ve tersi.
 * Biçim `body.js` ile aynı: H proj uv (u sağa, v aşağı, [0,1]) → maske uv; Hinv maske uv → proj uv ([0,1]);
 * `maskToWorldPoint(Hinv, outAspect, u, v)` dünya noktasını verir. Dünya: dikey [-1,1] y yukarı, yatay [-outAspect, outAspect].
 * Görsel (x,y) merkezli, boyutu (height × aspect, height) dünya birimi, `rotation` derece (saat yönü tersi, image operatörü gibi).
 * Geçersiz giriş (height/aspect/outAspect ≤ 0 ya da sonlu değil) → birim matrisler ve `valid: false` (çağıran kapsamı kapatmalı).
 * @returns {{ H: number[], Hinv: number[], valid: boolean }} 3×3 satır düzeni
 */
export function imageHomography({ x, y, height, rotation = 0, aspect }, outAspect) {
  const ok = [x, y, height, rotation, aspect, outAspect].every(Number.isFinite) && height > 0 && aspect > 0 && outAspect > 0;
  if (!ok) return { H: [...IDENTITY], Hinv: [...IDENTITY], valid: false };
  const a = rotation * DEG;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const w = height * aspect;
  const A = outAspect;
  // proj uv → dünya
  const P = [2 * A, 0, -A, 0, -2, 1, 0, 0, 1];
  const T = [1, 0, -x, 0, 1, -y, 0, 0, 1];
  const Rinv = [c, s, 0, -s, c, 0, 0, 0, 1];
  const M = [1 / w, 0, 0.5, 0, -1 / height, 0.5, 0, 0, 1]; // yerel (dünya birimi, y yukarı) → görsel uv
  const H = multiply(M, multiply(Rinv, multiply(T, P)));
  // ters: maske uv → yerel → döndür → öteleme → proj uv
  const Mi = [w, 0, -0.5 * w, 0, -height, 0.5 * height, 0, 0, 1];
  const R = [c, -s, 0, s, c, 0, 0, 0, 1];
  const Ti = [1, 0, x, 0, 1, y, 0, 0, 1];
  const Pi = [1 / (2 * A), 0, 0.5, 0, -0.5, 0.5, 0, 0, 1];
  const Hinv = multiply(Pi, multiply(Ti, multiply(R, Mi)));
  return { H, Hinv, valid: true };
}
