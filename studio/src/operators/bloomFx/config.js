// bloomFx/config.js: Bloom çıktı efektinin sayıları (ADR-0006 madde 5). Koda sayı gömülmez.

export const bloomFxConfig = {
  order: 200, // kütüphanede sıra (çıktı efektleri nesne/sinyalden sonra)
  defaults: { strength: 0.8, radius: 0.5, threshold: 0.2 },
  ranges: {
    strength: { min: 0, max: 3, step: 0.01 }, // eklenen ışık çarpanı
    radius: { min: 0, max: 1, step: 0.01 }, // 0 sıkı, 1 geniş yayılım
    threshold: { min: 0, max: 2, step: 0.01 }, // lineer parlaklık eşiği (HDR girdi >1 olabilir)
  },
};
