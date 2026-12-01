// video/config.js: Video operatörünün sayıları (ADR-0006 madde 5). Koda sayı gömülmez.
// Uzay: projektör uzayı, dikey [-1, 1], yatay [-outAspect, outAspect], y yukarı (ADR-0018 §3).
// Bu dosya Node'da da çalışır (three/DOM yok). Video her zaman sessiz ve döngüde (ADR-0020 §9; ctx.assets kurar).

export const videoConfig = {
  order: 50, // kütüphanede sıra
  accept: 'video', // `src` varlık türü (ADR-0020 §7)
  /** Varlık yokken/hatalıyken çizilen yer tutucunun en-boy oranı (platform `assets.placeholder.aspect` ile aynı). */
  placeholderAspect: 16 / 9,

  defaults: {
    src: '', // varlık kimliği; '' = yok (yer tutucu çizilir)
    x: 0,
    y: 0,
    height: 1, // dünya birimi: 2 = ekran yüksekliğinin tamamı; genişlik = yükseklik x en-boy
    rotation: 0, // derece
    speed: 1, // oynatma hızı (playbackRate); 0 = duraklat
  },

  ranges: {
    x: { min: -2, max: 2, step: 0.01 },
    y: { min: -1, max: 1, step: 0.01 },
    height: { min: 0.05, max: 2, step: 0.01 },
    rotation: { min: -180, max: 180, step: 1 },
    speed: { min: 0, max: 4, step: 0.05 },
  },
};
