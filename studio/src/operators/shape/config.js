// shape/config.js: Şekil operatörünün sayıları (ADR-0006 madde 5). Koda sayı gömülmez.
// Uzay: projektör uzayı, dikey [-1, 1], yatay [-outAspect, outAspect], y yukarı pozitif (ADR-0018 §3).

export const shapeConfig = {
  order: 10, // kütüphanede sıra
  ellipseSegments: 64, // elips çevre dilim sayısı

  forms: [
    { value: 'rect', label: 'Dikdörtgen' },
    { value: 'ellipse', label: 'Elips' },
  ],

  defaults: {
    form: 'rect',
    x: 0,
    y: 0,
    width: 0.5, // dünya birimi: 2 = kare yüksekliğinin tamamı
    height: 0.5,
    rotation: 0, // derece
    color: '#ffffff',
  },

  ranges: {
    x: { min: -3, max: 3, step: 0.01 }, // yarı genişlik outAspect: 21:9 = 2,33, 32:9 = 3,56
    y: { min: -1.5, max: 1.5, step: 0.01 },
    width: { min: 0.005, max: 6, step: 0.01 },
    height: { min: 0.005, max: 6, step: 0.01 },
    rotation: { min: -180, max: 180, step: 1 },
  },
};
