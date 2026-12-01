// mask.js: sentetik maske (elips) ve piksel çözümleme. Saf mantık (DOM/GPU yok), Vitest ile test edilir.
// Kullanım (render denemelerinde): ışık × maske → maske dışı zemin siyah kalır (K8).
//   const data = buildMaskData(w, h, lab.mask)  → Uint8Array (tek kanal, 0..255); maskTexture() ile dokuya çevrilir.
//   const r = analyzePixels(rgba, W, H, lab)    → { cornerMax, insideMeanLuma, ... }

/** Elips kapsama değeri 0..1 (u, v normalize). soft = kenar yumuşaklığı (elips yarıçapına göre oran). */
export function maskCoverage(u, v, { cx, cy, rx, ry }, soft = 0) {
  const r = Math.hypot((u - cx) / rx, (v - cy) / ry); // 1 = elips kenarı
  if (soft <= 0) return r <= 1 ? 1 : 0;
  const lo = 1 - soft;
  if (r <= lo) return 1;
  if (r >= 1) return 0;
  const t = (r - lo) / soft;
  return 1 - t * t * (3 - 2 * t); // 1 - smoothstep
}

/** @returns {Uint8Array} width*height, tek kanal (satır 0 ilk satır; elips simetrik olduğundan yön önemsiz) */
export function buildMaskData(width, height, { shape, soft }) {
  const out = new Uint8Array(width * height);
  for (let y = 0, i = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x++, i++) out[i] = Math.round(maskCoverage((x + 0.5) / width, v, shape, soft) * 255);
  }
  return out;
}

/** Tek kanallı maske → three DataTexture (R). THREE çağıran verir (bu dosya three'ye bağlı değil, testlenebilir kalsın). */
export function maskTexture(THREE, mask) {
  const { width, height } = mask.size;
  const tex = new THREE.DataTexture(buildMaskData(width, height, mask), width, height, THREE.RedFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Dikdörtgen: piksel koordinatı {x, y, w, h} (y = üstten). */
export function cornerRects(width, height, { size, inset = 0 }) {
  const w = Math.max(1, Math.round(width * size));
  const h = Math.max(1, Math.round(height * size));
  const ix = Math.round(width * inset);
  const iy = Math.round(height * inset);
  return [
    { name: 'sol-ust', x: ix, y: iy, w, h },
    { name: 'sag-ust', x: width - ix - w, y: iy, w, h },
    { name: 'sol-alt', x: ix, y: height - iy - h, w, h },
    { name: 'sag-alt', x: width - ix - w, y: height - iy - h, w, h },
  ];
}

/** Maske içi kutu (elips yarı eksenlerinin insideScale kadarı; elipsin içinde kalır). */
export function insideRect(width, height, { shape, insideScale }) {
  const hw = shape.rx * insideScale * width;
  const hh = shape.ry * insideScale * height;
  const x = Math.round(shape.cx * width - hw);
  const y = Math.round(shape.cy * height - hh);
  return { name: 'icerde', x, y, w: Math.max(1, Math.round(hw * 2)), h: Math.max(1, Math.round(hh * 2)) };
}

/** Rec.709 luma (8 bit değerler, 0..255). */
export const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Bir dikdörtgendeki istatistikler: maks. kanal (RGB), ortalama luma, sıfır olmayan piksel sayısı. rgba: Uint8(Clamped)Array. */
export function rectStats(rgba, width, rect) {
  let maxChannel = 0;
  let sumLuma = 0;
  let nonZero = 0;
  const n = rect.w * rect.h;
  for (let y = rect.y; y < rect.y + rect.h; y++) {
    let i = (y * width + rect.x) * 4;
    for (let x = 0; x < rect.w; x++, i += 4) {
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
      const m = r > g ? (r > b ? r : b) : g > b ? g : b;
      if (m > maxChannel) maxChannel = m;
      if (m > 0) nonZero++;
      sumLuma += luma(r, g, b);
    }
  }
  return { maxChannel, meanLuma: sumLuma / n, nonZero, pixels: n };
}

/**
 * Tüm kareyi çözümler (K8): köşe yamaları maks. kanalı (0 olmalı), maske içi ortalama luma, tüm karede sıfır olmayan piksel.
 * @param {Uint8Array|Uint8ClampedArray} rgba width*height*4, satır 0 = üst
 * @param {{corners:object, mask:object}} labCfg lab/config.js `lab` nesnesi
 */
export function analyzePixels(rgba, width, height, labCfg) {
  const corners = cornerRects(width, height, labCfg.corners).map((r) => ({ name: r.name, ...rectStats(rgba, width, r) }));
  const inside = rectStats(rgba, width, insideRect(width, height, labCfg.mask));
  const all = rectStats(rgba, width, { x: 0, y: 0, w: width, h: height });
  return {
    width,
    height,
    cornerMax: Math.max(...corners.map((c) => c.maxChannel)),
    corners,
    insideMeanLuma: inside.meanLuma,
    insideMaxChannel: inside.maxChannel,
    nonZero: all.nonZero,
    maxChannel: all.maxChannel,
  };
}
