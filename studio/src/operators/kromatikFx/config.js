// kromatikFx/config.js: Kromatik sapma efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const kromatikFxConfig = {
  order: 322,
  defaults: {
    strength: 0.5, // 0 = sapma yok
    x: 0.5, // merkez (UV, 0 sol/alt, 1 sağ/üst)
    y: 0.5,
    falloff: 1, // sapmanın merkezden uzaklıkla artış üssü (1 doğrusal, >1 yalnız kenarlarda)
  },
  ranges: {
    strength: { min: 0, max: 1, step: 0.01 },
    x: { min: 0, max: 1, step: 0.01 },
    y: { min: 0, max: 1, step: 0.01 },
    falloff: { min: 0.25, max: 4, step: 0.05 },
  },
  /** strength = 1 iken köşede (r = 1) kırmızı/mavi örnek konumunun merkezden ölçek farkı (±). */
  maxScale: 0.06,
  /** pow(0, falloff) için alt sınır. */
  rMin: 0.0001,
};
