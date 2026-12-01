// line/config.js: Çizgi operatörünün sayıları (ADR-0006 madde 5). Koda sayı gömülmez.
// Uzay: projektör uzayı, dikey [-1, 1], yatay [-outAspect, outAspect], y yukarı (ADR-0018 §3).

export const lineConfig = {
  order: 20, // kütüphanede sıra (shape 10, text 30)
  segments: 128, // şerit uzunluk boyunca dilim sayısı (köşe sayısı = 2 x (segments + 1))
  flatBelowWaves: 0.25, // waves bu değerin altında genlik doğrusal sönümlenir; 0 = tam düz (süreksizlik yok)

  defaults: {
    x: 0,
    y: 0,
    length: 1.2, // dünya birimi
    rotation: 0, // derece
    thickness: 0.02, // dünya birimi
    color: '#ffffff',
    amplitude: 0.1, // dünya birimi
    waves: 2, // uzunluk boyunca dalga sayısı
    speed: 0.5, // Hz: faz saniyede bu kadar tur (eksi: ters yön)
  },

  ranges: {
    x: { min: -3, max: 3, step: 0.01 }, // yarı genişlik outAspect: 21:9 = 2,33, 32:9 = 3,56
    y: { min: -1.5, max: 1.5, step: 0.01 },
    length: { min: 0.02, max: 6, step: 0.01 },
    rotation: { min: -180, max: 180, step: 1 },
    thickness: { min: 0.002, max: 0.5, step: 0.001 },
    amplitude: { min: 0, max: 1, step: 0.005 },
    waves: { min: 0, max: 20, step: 0.1 },
    speed: { min: -4, max: 4, step: 0.05 },
  },
};
