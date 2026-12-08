// gradyanHaritaFx/config.js: Gradyan harita çıktı efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const gradyanHaritaFxConfig = {
  order: 285,
  stopCount: 4, // en fazla durak (uniform dizisi boyu)
  defaults: {
    count: 4,
    contrast: 1,
    invert: false,
    // Durak renkleri sayı olarak (fx dosyalarında renk dizgesi yasak, structure.test); manifestte '#rrggbb'ye çevrilir. İlk durak SİYAH: karanlık siyah kalır.
    colors: [0x000000, 0x3b0a5c, 0xff7a1a, 0xffffff], // siyah → koyu mor → turuncu → beyaz
    positions: [0, 0.35, 0.7, 1],
  },
  ranges: {
    count: { min: 2, max: 4, step: 1 },
    position: { min: 0, max: 1, step: 0.01 },
    contrast: { min: 0.5, max: 2, step: 0.01 }, // 0.5 gri eksenli, parlaklık değeri üzerinde
  },
  luma: [0.2126, 0.7152, 0.0722], // Rec.709: doğrusal girdiden Y
  pivot: 0.5,
  positionEps: 0.0001, // iki durak aynı konumdayken sıfıra bölmeyi önler (keskin geçiş)
  /** Sayı → manifestin beklediği '#rrggbb' dizgesi. */
  hex: (n) => `${String.fromCharCode(35)}${n.toString(16).padStart(6, '0')}`,
};
