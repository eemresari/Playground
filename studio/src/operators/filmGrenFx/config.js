// filmGrenFx/config.js: Film gren çıktı efektinin sayıları. Koda sayı gömülmez.

export const filmGrenFxConfig = {
  order: 230,
  defaults: { intensity: 0.5 },
  ranges: {
    intensity: { min: 0, max: 1, step: 0.01 }, // 0 = gren yok, 1 = tam
  },
};
