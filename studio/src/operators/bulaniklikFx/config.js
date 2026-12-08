// bulaniklikFx/config.js: Bulanıklık efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const bulaniklikFxConfig = {
  order: 323,
  defaults: {
    amount: 0.02, // disk yarıçapı (ekran yüksekliği oranı)
    taps: 24, // örnek sayısı (kalite)
  },
  ranges: {
    amount: { min: 0, max: 0.15, step: 0.001 },
    taps: { min: 4, max: 64, step: 1 },
  },
  /** Döngü üst sınırı: `taps` uniform ile bu sınıra kadar derlemesiz değişir. */
  maxTaps: 64,
  /** Vogel diski altın açısı (radyan). */
  goldenAngle: 2.399963229728653,
};
