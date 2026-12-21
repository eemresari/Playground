// maskResample.js: segmenter maskesini sabit çıktı boyutuna bilineer örnekler (ADR-0047 §3, F21 karar 5). Saf: DOM/three yok.
// Çıktı her zaman KİŞİ olasılığıdır (isBackground ise 1 - değer). Hedef dizi dışarıdan verilir (ayırma yok); iki yolda da
// aynı boyut: tam kare (resampleFull) ve kırpmalı (embedCropResampled: kırpma bölgesi hedefe oransal, dışı "kişi yok" = 0).
// Piksel merkezi hizalı örnekleme: 2× küçültmede her çıktı pikseli kaynağın 2×2 ortalamasıdır.

/**
 * Sabit çıktı boyutu: genişlik outW, yükseklik girdinin en-boyundan (en az 1).
 * @returns {{ width: number, height: number }}
 */
export function outSize(W, H, outW) {
  const width = Math.max(1, Math.round(outW));
  return { width, height: Math.max(1, Math.round((width * H) / W)) };
}

// Sütun başına önceden hesaplanan indeks/ağırlıklar: modül düzeyinde, yalnız genişleyince yeniden ayrılır.
let colI0 = new Int32Array(0);
let colI1 = new Int32Array(0);
let colW = new Float32Array(0);
function ensureCols(n) {
  if (colI0.length >= n) return;
  colI0 = new Int32Array(n);
  colI1 = new Int32Array(n);
  colW = new Float32Array(n);
}

/**
 * Bölge → hedef örnekleme çekirdeği. Hedef pikselin merkezi (tam kare koordinatında) bölge içindeyse kaynaktan bilineer okunur.
 * @param {Float32Array} src @param {number} sw @param {number} sh
 * @param {number} rx @param {number} ry @param {number} rw @param {number} rh  bölge: tam kare koordinatında (piksel)
 * @param {number} W @param {number} H  tam kare boyutu (hedef bunun ölçeğidir)
 */
function sample(src, sw, sh, rx, ry, rw, rh, W, H, out, ow, oh, isBackground) {
  const sx = ow / W, sy = oh / H;
  const kx = sw / rw, ky = sh / rh;
  ensureCols(ow);
  // Bölgenin hedefte kapladığı sütun/satır aralığı (piksel merkezi bölge içinde olanlar)
  const ox0 = Math.max(0, Math.ceil(rx * sx - 0.5)), ox1 = Math.min(ow, Math.ceil((rx + rw) * sx - 0.5));
  const oy0 = Math.max(0, Math.ceil(ry * sy - 0.5)), oy1 = Math.min(oh, Math.ceil((ry + rh) * sy - 0.5));
  for (let x = ox0; x < ox1; x++) {
    let f = ((x + 0.5) / sx - rx) * kx - 0.5;
    if (f < 0) f = 0; else if (f > sw - 1) f = sw - 1;
    const i0 = f | 0;
    colI0[x] = i0;
    colI1[x] = i0 + 1 < sw ? i0 + 1 : i0;
    colW[x] = f - i0;
  }
  out.fill(0, 0, oy0 * ow);
  out.fill(0, oy1 * ow, oh * ow);
  for (let y = oy0; y < oy1; y++) {
    let f = ((y + 0.5) / sy - ry) * ky - 0.5;
    if (f < 0) f = 0; else if (f > sh - 1) f = sh - 1;
    const j0 = f | 0;
    const j1 = j0 + 1 < sh ? j0 + 1 : j0;
    const wy = f - j0;
    const r0 = j0 * sw, r1 = j1 * sw;
    const row = y * ow;
    if (ox0 > 0) out.fill(0, row, row + ox0);
    if (ox1 < ow) out.fill(0, row + ox1, row + ow);
    for (let x = ox0; x < ox1; x++) {
      const a = colI0[x], b = colI1[x], wx = colW[x];
      const top = src[r0 + a] + (src[r0 + b] - src[r0 + a]) * wx;
      const bot = src[r1 + a] + (src[r1 + b] - src[r1 + a]) * wx;
      const v = top + (bot - top) * wy;
      out[row + x] = isBackground ? 1 - v : v;
    }
  }
}

/**
 * Tam kare maskeyi (sw × sh) ow × oh hedefe örnekler.
 * @param {Float32Array} src @param {Float32Array} out ow × oh (üzerine yazılır)
 * @param {boolean} isBackground  kaynak arka plan olasılığı (kişi = 1 - değer)
 */
export function resampleFull(src, sw, sh, out, ow, oh, isBackground) {
  sample(src, sw, sh, 0, 0, sw, sh, sw, sh, out, ow, oh, isBackground);
}

/**
 * Kırpılmış maskeyi (mw × mh; tam kare W × H içinde `rect` konumunda, rect.w × rect.h genişliğinde) ow × oh hedefe yerleştirir.
 * Kırpma dışı "kişi yok" (0), kırpma bölgesi hedefe oransal; çıktı kişi olasılığı.
 * @param {{ x: number, y: number, w?: number, h?: number }} rect  w/h yoksa mw/mh
 */
export function embedCropResampled(src, mw, mh, rect, W, H, out, ow, oh, isBackground) {
  const rw = rect.w ?? mw, rh = rect.h ?? mh;
  sample(src, mw, mh, rect.x, rect.y, rw, rh, W, H, out, ow, oh, isBackground);
}
