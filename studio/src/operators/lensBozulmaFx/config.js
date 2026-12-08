// lensBozulmaFx/config.js: Lens bozulması (Brown-Conrady radyal model) sayıları. Koda sayı gömülmez. Node'da da yüklenebilir.

export const lensBozulmaFxConfig = {
  order: 321,
  defaults: {
    k1: 0.3, // + varil (fısheye), - yastık
    k2: 0, // dördüncü derece radyal terim
    zoom: 1, // > 1 yakınlaştırır (siyah kenarı kapatır), < 1 uzaklaştırır
    merkezX: 0.5, // bozulma merkezi, ekran UV (0..1)
    merkezY: 0.5,
  },
  ranges: {
    k1: { min: -1, max: 1.5, step: 0.01 },
    k2: { min: -1, max: 1.5, step: 0.01 },
    zoom: { min: 0.5, max: 3, step: 0.01 },
    merkezX: { min: 0, max: 1, step: 0.01 },
    merkezY: { min: 0, max: 1, step: 0.01 },
  },
  /** Yarıçap normalizasyonu: r = 1 merkezden yarım ekran yüksekliği uzaklıkta (x en/boy ile ölçekli). */
  radiusScale: 2,
};
