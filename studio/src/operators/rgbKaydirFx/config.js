// rgbKaydirFx/config.js: RGB kaydır çıktı efektinin sayıları. Koda sayı gömülmez.

export const rgbKaydirFxConfig = {
  order: 220,
  // amount: doku uv birimi (çıktı genişliğinin oranı); kırmızı +, mavi - yönde kayar → ayrışma ≈ 2 × amount × genişlik.
  // Varsayılan 0,004: 1280 px'te kanallar ≈ 10 px ayrışır (K197: ≥ 1 px).
  defaults: { amount: 0.004, angle: 0 },
  ranges: {
    amount: { min: 0, max: 0.05, step: 0.0005 },
    angle: { min: 0, max: 360, step: 1 }, // derece; 0 = yatay
  },
};
