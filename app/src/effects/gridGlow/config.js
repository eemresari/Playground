// config.js — Grid Glow (Shadertoy) parametreleri ve sayıları. Platform sayıları src/config.js'te.

export const gridGlowConfig = {
  speed: 1, // zaman çarpanı (iTime = birikmiş t × hız)
  intensity: 1, // ışık çarpanı (shader × mask × yoğunluk; yüz koruma platformda)
  scale: 1, // büyütme: > 1 ızgara büyür (kare ortasından yakınlaşır), < 1 küçülür
};

export const ranges = {
  speed: [0, 4, 0.01],
  intensity: [0, 2, 0.01],
  scale: [0.25, 4, 0.01],
};

// Shader'ın sanal çözünürlüğü: fragCoord = uv × (referenceHeight × outAspect, referenceHeight). Gerçek piksel sayısından
// bağımsız (shader yalnız en-boy ve r.y'ye bağlı; 1080 ızgara kalınlığını/fog ayarını Shadertoy'daki 1080p ile eşler).
export const render = {
  referenceHeight: 1080,
  // fragCoord'a eklenen yarım-piksel altı kayma: tek sayıda piksel genişliğinde merkez pikseli tam C = r/2 olur,
  // I.x = 0 → Z/I = NaN (bloom'a yayılır). Görünür etkisi yok.
  fragEpsilon: 0.01,
  // Shadertoy çıktısı ekran (sRGB) değeridir; platform ışığı lineer iş akışında (çıkışta sRGB'ye kodlanır). true: Shadertoy'daki görünüm.
  decodeSRGB: true,
};

// Shadertoy çeviri karşılaştırması (test/e2e/pages/shader-compare.html, E17/K14). Eşikler /255 birimindedir.
export const compare = {
  width: 320,
  height: 180,
  times: [0, 1.5, 7.25], // iTime örnekleri (saniye)
  thresholds: {
    meanMax: 1, // kanal başına ortalama mutlak fark
    p99Max: 3, // piksel başına maks. kanal farkının %99'u
    maxMax: 8, // en büyük kanal farkı
  },
};
