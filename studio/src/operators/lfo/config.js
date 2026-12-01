// lfo/config.js: LFO operatörünün sayıları (ADR-0006 madde 5). Koda sayı gömülmez.

export const lfoConfig = {
  order: 20, // kütüphanede sıra (shape 10'dan sonra)

  shapes: [
    { value: 'sin', label: 'Sinüs' },
    { value: 'triangle', label: 'Üçgen' },
    { value: 'square', label: 'Kare' },
    { value: 'saw', label: 'Testere' },
  ],

  defaults: { shape: 'sin', rate: 1, phase: 0 },
  ranges: {
    rate: { min: 0.01, max: 20, step: 0.01 }, // Hz
    phase: { min: 0, max: 1, step: 0.01 }, // çevrim oranı
  },

  output: { min: 0, max: 1 },
  squareDuty: 0.5, // kare dalga: p < duty iken 1
};
