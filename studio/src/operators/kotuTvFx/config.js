// kotuTvFx/config.js: Kötü TV efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const kotuTvFxConfig = {
  order: 303,
  defaults: {
    bozulma: 0.7, // genel bozulma çarpanı
    kalin: 0.5, // yumuşak, kalın dalga bozulması
    ince: 0.4, // ince tane bozulması
    yatayKayma: 0, // sabit yatay kayma (UV; taşan kısım siyah)
    dikKayma: 0, // dikey kayma / yuvarlanma (UV; taşan kısım siyah)
    hiz: 0.3, // bozulma dalgalarının akış hızı
    statik: 0.3, // çarpan statik gürültü
  },
  ranges: {
    bozulma: { min: 0, max: 1, step: 0.01 },
    kalin: { min: 0, max: 1, step: 0.01 },
    ince: { min: 0, max: 1, step: 0.01 },
    yatayKayma: { min: -0.25, max: 0.25, step: 0.005 },
    dikKayma: { min: -1, max: 1, step: 0.01 },
    hiz: { min: 0, max: 1, step: 0.01 },
    statik: { min: 0, max: 1, step: 0.01 },
  },
  thick: { freq: 3, amp: 0.2, boost: 5 }, // kalın dalga: noise sıklığı, genliği, üstel güçlendirme (kalin=1 iken)
  fine: { freq: 50, amp: 0.01 }, // ince tane: noise sıklığı, en büyük ofset (UV)
  staticDepth: 0.6, // statik=1 iken en büyük karartma payı (çarpan, ışık eklemez)
  staticFps: 30, // statik yenileme hızı (Hz)
  scan: { thickness: 6, depth: 0.15 }, // hafif tarama çizgisi: piksel kalınlığı, çarpan derinliği (≤ 1)
};
