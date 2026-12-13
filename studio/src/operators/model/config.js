// model/config.js: 3D model operatörünün sayıları (ADR-0006 madde 5). Koda sayı gömülmez.
// Uzay: projektör uzayı, dikey [-1, 1], yatay [-outAspect, outAspect], y yukarı (ADR-0018 §3).
// Bu dosya Node'da da çalışır (three/DOM yok).

export const modelConfig = {
  order: 60, // kütüphanede sıra
  accept: 'model', // `src` varlık türü (ADR-0020 §7)
  placeholderAspect: 1, // modelin yer tutucusu kare (kutu = `size` x `size`)

  defaults: {
    src: '', // varlık kimliği; '' = yok (yer tutucu çizilir)
    x: 0,
    y: 0,
    size: 1, // sınırlayıcı kutu yüksekliği, dünya birimi (2 = ekran yüksekliğinin tamamı)
    rotX: 0, // derece
    rotY: 0, // derece
    rotation: 0, // derece; ekran düzlemi (Z) dönüşü, konum pivotu etrafında (root.rotation.z)
    spin: 0, // derece/saniye; rotY'ye eklenen birikim
    light: 1.5, // ışık şiddeti çarpanı
  },

  ranges: {
    x: { min: -2, max: 2, step: 0.01 },
    y: { min: -1, max: 1, step: 0.01 },
    size: { min: 0.05, max: 2, step: 0.01 },
    rotX: { min: -180, max: 180, step: 1 },
    rotY: { min: -180, max: 180, step: 1 },
    rotation: { min: -180, max: 180, step: 1 },
    spin: { min: -180, max: 180, step: 1 },
    light: { min: 0, max: 4, step: 0.05 },
  },

  /**
   * Yalnız bu modelin materyallerine kapsanan ışıklar (material.lightsNode; sahneye eklenmez, sahne geneli ışık
   * yok). Konum modelin merkezine göre dünya uzayında; şiddet = `light` x oran.
   */
  // Beyaz kutuda (light 1,5) yaklaşık sRGB luma: ön ~0,87, üst ~0,77, sağ ~0,64, sol/arka ~0,47 (doyma yok;
  // yüzler ayırt edilir). Fiziksel ışık: yaygın = şiddet x cos / π.
  lights: {
    directional: { position: [1, 1.5, 3], color: '#ffffff', ratio: 1.3 },
    hemisphere: { sky: '#ffffff', ground: '#555555', ratio: 0.4 },
  },

  /** Düzenle sınırı (`bounds()`): dünya biriminde en küçük kenar (sıfır/NaN korunması). */
  bounds: { min: 0.02 },

  /** Sınırlayıcı kutu bu değerden küçükse (dünya birimi, model uzayı) model boş sayılır. */
  minExtent: 1e-6,
};
