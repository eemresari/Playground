// kuwaharaFx/config.js: Kuwahara (yağlı boya) çıktı efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const kuwaharaFxConfig = {
  order: 270,
  defaults: {
    radius: 4, // kadran kenarı = yarıçap + 1 piksel
    sharpness: 8, // düşük: kadran ortalamalarını karıştırır (yumuşak); yüksek: en düz kadranı seçer (keskin, boyalı)
  },
  ranges: {
    radius: { min: 2, max: 8, step: 1 },
    sharpness: { min: 1, max: 16, step: 0.5 },
  },
  maxRadius: 8, // yarıçap üst sınırı (ranges.radius.max ile aynı); döngü bu sınırı aşmaz
  varianceScale: 1000, // varyans ölçeği, ağırlık = 1 / (1 + (scale * varyans) ^ (keskinlik / 2)) (Kyprianidis/Acerola biçimi)
  /** Siyah kapısı ('zero'): merkez pikselin maks. kanalı bu değerin altındaysa çıktı 0 (ortalama siyaha ışık taşımaz). */
  blackEps: 0.004,
};
