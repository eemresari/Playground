// vinyetFx/config.js: Vinyet efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const vinyetFxConfig = {
  order: 299,
  defaults: {
    radius: 0.7, // temiz bölge yarıçapı (köşe = 1)
    softness: 0.5, // karartmanın tam değere ulaştığı mesafe genişliği
    strength: 0.8, // 0 = karartma yok, 1 = kenarlar tam siyah
    aspect: 'ekran',
    x: 0, // merkez ötelemesi (ekran genişliği/yüksekliği oranı; +x sağ, +y yukarı)
    y: 0,
  },
  ranges: {
    radius: { min: 0, max: 1.5, step: 0.01 },
    softness: { min: 0, max: 1, step: 0.01 },
    strength: { min: 0, max: 1, step: 0.01 },
    x: { min: -0.5, max: 0.5, step: 0.01 },
    y: { min: -0.5, max: 0.5, step: 0.01 },
  },
  aspects: [
    { value: 'ekran', label: 'Ekran oranı (elips)' },
    { value: 'daire', label: 'Daire' },
  ],
  /** Yumuşaklık 0 iken smoothstep'in sıfıra bölünmemesi için alt sınır (mesafe birimi). */
  softMin: 0.0001,
};
