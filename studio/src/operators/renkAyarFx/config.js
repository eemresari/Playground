// renkAyarFx/config.js: Renk ayarı çıktı efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const renkAyarFxConfig = {
  order: 280,
  defaults: { brightness: 0, contrast: 1, saturation: 1, hue: 0, temperature: 0, gamma: 1 },
  ranges: {
    brightness: { min: -1, max: 1, step: 0.01 },
    contrast: { min: 0, max: 2, step: 0.01 },
    saturation: { min: 0, max: 2, step: 0.01 },
    hue: { min: -180, max: 180, step: 1 },
    temperature: { min: -1, max: 1, step: 0.01 },
    gamma: { min: 0.5, max: 2, step: 0.01 },
  },
  /** Sıcaklık ±1'de kırmızı/mavi çarpan sapması (sRGB, çarpımsal: siyahı kaldırmaz). */
  temperatureGain: { red: 0.25, blue: 0.25, green: 0.05 },
  luma: [0.2126, 0.7152, 0.0722], // Rec.709; sRGB'ye kodlu değerde algısal parlaklık için
  pivot: 0.5, // kontrast gri ekseni
  /** Gamma tabanı: pow(c, 1 / gamma) olduğundan gamma > 1 aydınlatır. Sıfıra bölmeyi önler. */
  minGamma: 0.05,
};
