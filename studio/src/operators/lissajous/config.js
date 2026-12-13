// lissajous/config.js: Lissajous (XY) ses nesnesinin sayıları (ADR-0006 madde 5). Koda sayı gömülmez.
// Uzay: projektör uzayı, dikey [-1, 1], yatay [-outAspect, outAspect], y yukarı (ADR-0018 §3).
// Mono: raw() tek kanal dalga verir; gerçek L/R ayrı iş (Sonra). x = s[i], y = s[i + gecikme].

export const lissajousConfig = {
  order: 37, // kütüphanede sıra (audioViz 35, spektrogram 36)
  maxPoints: 512, // şerit geometrisinin ayrıldığı en çok nokta (WebGPU: geometri yeniden kurulmaz)
  epsilon: 1e-9, // dejenere teğet uzunluğu eşiği (şerit normali)

  defaults: {
    x: 0,
    y: 0,
    boyut: 1.2, // dünya birimi: çizim alanının kenarı (genlik 1 = boyut / 2)
    gecikme: 24, // örnek; tek sinüs = daire/elips (48 kHz'de 440 Hz için çeyrek periyot = 27)
    nokta: 256, // kullanılan örnek sayısı
    kalinlik: 0.01,
    renk: '#7dffb0',
    kazanc: 1,
    rotation: 0, // derece
  },

  ranges: {
    x: { min: -3, max: 3, step: 0.01 },
    y: { min: -1.5, max: 1.5, step: 0.01 },
    boyut: { min: 0.05, max: 4, step: 0.01 },
    gecikme: { min: 1, max: 256, step: 1 },
    nokta: { min: 16, max: 512, step: 1 }, // max = maxPoints
    kalinlik: { min: 0.002, max: 0.2, step: 0.001 },
    kazanc: { min: 0, max: 8, step: 0.05 },
    rotation: { min: -180, max: 180, step: 1 },
  },
};
