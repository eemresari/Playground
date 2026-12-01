// glitchDefaults.js — pmndrs GlitchEffect varsayılanları (constructor). Efekt config'leri bunu kopyalayıp değiştirir.

export const glitchDefaults = () => ({
  mode: 'sporadic', // off | sporadic | mild | wild
  amount: 1.0, // genel güç çarpanı (bizim eklememiz)
  caBoost: 1.0, // glitch anında kromatik ofset çarpanı (bizim eklememiz)
  delay: [1.5, 3.5],
  duration: [0.6, 1.0],
  strength: [0.3, 1.0],
  ratio: 0.85,
  columns: 0.05,
});

export const glitchModes = [
  { label: 'Kapalı', value: 'off' },
  { label: 'Ara sıra', value: 'sporadic' },
  { label: 'Hafif', value: 'mild' },
  { label: 'Vahşi', value: 'wild' },
];
