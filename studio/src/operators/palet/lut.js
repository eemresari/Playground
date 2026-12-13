// palet/lut.js: palet duraklarından gradyan arama dokusunun baytları (F15c3, ADR-0037 §4). Saf: DOM ve three yok.
// Örnekleme `core/signals/color.js` `samplePalette` ile YAPILIR (renk bağındaki palet gezintisiyle aynı OKLab gradyanı; katman kuralı
// istisnası: test/unit/structure.test.js `PALET_SHARED`). Baytlar ham sRGB'dir (renk yönetimi yok); shader sonucu EOTF ile doğrusala çevirir.

import { samplePalette } from '../../core/signals/color.js';

/**
 * i. texel = samplePalette(stops, i / (size - 1)) (ham sRGB baytları), alfa 255. Duraklar boşsa siyah.
 * @param {string[]} stops '#rrggbb' dizisi (aktif duraklar)
 * @param {number} size texel sayısı (>= 1)
 * @param {Uint8Array} [out] verilirse (uzunluk >= size * 4) yeniden kullanılır
 * @returns {Uint8Array} RGBA8, uzunluk size * 4
 */
export function buildPaletteLut(stops, size, out) {
  const data = out ?? new Uint8Array(size * 4);
  const last = Math.max(1, size - 1);
  for (let i = 0; i < size; i++) {
    const n = parseInt(samplePalette(stops, i / last)?.slice(1) ?? '0', 16);
    const o = i * 4;
    data[o] = (n >> 16) & 255;
    data[o + 1] = (n >> 8) & 255;
    data[o + 2] = n & 255;
    data[o + 3] = 255;
  }
  return data;
}
