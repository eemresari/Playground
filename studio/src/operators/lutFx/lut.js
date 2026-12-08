// lutFx/lut.js: prosedürel 3D LUT üretimi (saf JS, three/DOM yok; Node'da test edilebilir). Girdi ve çıktı sRGB (algısal) 0..1.

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => x * x * (3 - 2 * x);

/** Bir görünümü tek renge uygular (r, g, b: sRGB 0..1). (0,0,0) → (0,0,0). */
export function gradeColor(look, luma, r, g, b) {
  const c = [r, g, b].map((v, i) => Math.pow(clamp01(v * look.gain[i]), look.gamma[i]));
  const y = c[0] * luma[0] + c[1] * luma[1] + c[2] * luma[2];
  const s = c.map((v) => y + (v - y) * look.saturation);
  const o = s.map((v) => clamp01(v));
  const l = clamp01(o[0] * luma[0] + o[1] * luma[1] + o[2] * luma[2]);
  const ws = 4 * l * (1 - l) * (1 - l);
  const wh = l * l;
  return o.map((v, i) => {
    const curved = v + (smooth(v) - v) * look.curve;
    return clamp01(curved + look.shadow[i] * ws + look.highlight[i] * wh);
  });
}

/**
 * size³ RGBA8 tablo. Dizin: x (kırmızı) en hızlı, sonra y (yeşil), sonra z (mavi) = Data3DTexture düzeni.
 * @param {number} size @param {object} look config.looks öğesi @param {number[]} luma
 */
export function buildLutData(size, look, luma, out = new Uint8Array(size * size * size * 4)) {
  const m = size - 1;
  let k = 0;
  for (let z = 0; z < size; z++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const c = gradeColor(look, luma, x / m, y / m, z / m);
        out[k++] = Math.round(c[0] * 255);
        out[k++] = Math.round(c[1] * 255);
        out[k++] = Math.round(c[2] * 255);
        out[k++] = 255;
      }
  return out;
}
