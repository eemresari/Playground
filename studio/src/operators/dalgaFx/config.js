// dalgaFx/config.js: Dalga efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const dalgaFxConfig = {
  order: 312,
  defaults: {
    genlik: 0.02, // yer değiştirme (ekran yüksekliği oranı)
    frekans: 6, // merkezden dışa halka sayısı (ekran yüksekliği başına)
    hiz: 0.5, // dalga hızı (devir/sn; negatif = içe)
    merkezX: 0.5, // dalga merkezi (0 sol, 1 sağ)
    merkezY: 0.5, // (0 alt, 1 üst)
    sonum: 1, // uzaklıkla sönüm: 0 = sönmez
  },
  ranges: {
    genlik: { min: 0, max: 0.1, step: 0.001 },
    frekans: { min: 0, max: 30, step: 0.1 },
    hiz: { min: -3, max: 3, step: 0.01 },
    merkezX: { min: 0, max: 1, step: 0.01 },
    merkezY: { min: 0, max: 1, step: 0.01 },
    sonum: { min: 0, max: 8, step: 0.05 },
  },
  /** Merkezde yön vektörünün sıfıra bölünmemesi için alt sınır (yükseklik birimi). */
  radiusMin: 0.0001,
};
