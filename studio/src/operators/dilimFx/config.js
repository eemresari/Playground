// dilimFx/config.js: Dilim (şerit kayması) efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const dilimFxConfig = {
  order: 320,
  defaults: {
    sayi: 12, // şerit sayısı
    kayma: 0.15, // şerit başına azami kayma (ekran genişliği/yüksekliği oranı); sinyale bağlanır
    yon: 'yatay', // yatay: yatay şeritler x'e kayar; dikey: dikey şeritler y'ye kayar
    tohum: 1, // şerit rastgeleliği
    hiz: 4, // kayma desenini yenileme hızı (Hz); 0 = sabit desen
  },
  ranges: {
    sayi: { min: 2, max: 64, step: 1 },
    kayma: { min: 0, max: 1, step: 0.01 },
    tohum: { min: 0, max: 100, step: 1 },
    // Fotosensitif sınır (F13b Risk 4): desen yenileme hızı en çok 12 Hz.
    hiz: { min: 0, max: 12, step: 0.1 },
  },
  yonler: [
    { value: 'yatay', label: 'Yatay şeritler' },
    { value: 'dikey', label: 'Dikey şeritler' },
  ],
  /** Şerit hash'i için sabitler (sin tabanlı kıvrık hash). */
  hash: { dot: [12.9898, 78.233], mul: 43758.5453, tohumAdim: 7.13 },
};
