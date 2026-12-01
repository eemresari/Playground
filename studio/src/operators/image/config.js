// image/config.js: Görsel operatörünün sayıları (ADR-0006 madde 5). Koda sayı gömülmez.
// Uzay: projektör uzayı, dikey [-1, 1], yatay [-outAspect, outAspect], y yukarı (ADR-0018 §3).
// Bu dosya Node'da da çalışır (three/DOM yok).

export const imageConfig = {
  order: 40, // kütüphanede sıra (shape 10, line 20, text 30; video 50, model 60)
  accept: 'image', // `src` varlık türü (ADR-0020 §7)
  /** Varlık yokken/hatalıyken çizilen yer tutucunun en-boy oranı (platform `assets.placeholder.aspect` ile aynı). */
  placeholderAspect: 16 / 9,

  defaults: {
    src: '', // varlık kimliği; '' = yok (yer tutucu çizilir)
    x: 0,
    y: 0,
    height: 1, // dünya birimi: 2 = ekran yüksekliğinin tamamı; genişlik = yükseklik x en-boy
    rotation: 0, // derece
  },

  ranges: {
    x: { min: -2, max: 2, step: 0.01 },
    y: { min: -1, max: 1, step: 0.01 },
    height: { min: 0.05, max: 2, step: 0.01 },
    rotation: { min: -180, max: 180, step: 1 },
  },
};
