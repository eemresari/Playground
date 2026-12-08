// aynaFx/config.js: Ayna efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const aynaFxConfig = {
  order: 310,
  defaults: {
    mod: 'yatay',
    merkezX: 0.5, // ayna ekseninin ekran konumu (0 sol, 1 sağ)
    merkezY: 0.5, // (0 alt, 1 üst)
    kenar: 'sol-alt', // hangi taraf kaynak kalır
  },
  ranges: {
    merkezX: { min: 0, max: 1, step: 0.01 },
    merkezY: { min: 0, max: 1, step: 0.01 },
  },
  modes: [
    { value: 'yatay', label: 'Yatay (sol-sağ)' },
    { value: 'dikey', label: 'Dikey (alt-üst)' },
    { value: 'dortlu', label: 'Dörtlü' },
  ],
  sides: [
    { value: 'sol-alt', label: 'Sol / alt kalır' },
    { value: 'sag-ust', label: 'Sağ / üst kalır' },
  ],
};
