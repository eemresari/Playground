// yonBulaniklikFx/config.js: Yönlü bulanıklık efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const yonBulaniklikFxConfig = {
  order: 324,
  defaults: {
    amount: 0.05, // çizgi yarı uzunluğu (ekran yüksekliği oranı)
    angle: 0, // derece, 0 = yatay, saat yönünün tersine
    taps: 24, // örnek sayısı (kalite)
  },
  ranges: {
    amount: { min: 0, max: 0.3, step: 0.001 },
    angle: { min: -180, max: 180, step: 1 },
    taps: { min: 4, max: 64, step: 1 },
  },
  /** Döngü üst sınırı: `taps` uniform ile bu sınıra kadar derlemesiz değişir. */
  maxTaps: 64,
};
