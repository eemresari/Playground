// pikselFx/config.js: Piksel çıktı efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const pikselFxConfig = {
  order: 256,
  defaults: {
    cell: 12, // hücre genişliği (ekran pikseli); kare kilidi açıkken hücre boyu
    cellY: 12, // hücre yüksekliği; yalnız kare kilidi kapalıyken
    lock: true, // kare kilidi: yükseklik = genişlik
    shape: 'kare',
    gap: 0, // hücre arası boşluk, hücre boyunun oranı
  },
  ranges: {
    cell: { min: 2, max: 64, step: 1 },
    cellY: { min: 2, max: 64, step: 1 },
    gap: { min: 0, max: 0.5, step: 0.01 },
  },
  shapes: [
    { value: 'kare', label: 'Kare' },
    { value: 'daire', label: 'Daire' },
    { value: 'elmas', label: 'Elmas' },
  ],
  edgeSoft: 1, // şekil kenar bandı (ekran pikseli): kenar yumuşatma
};
