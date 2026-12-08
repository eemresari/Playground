// sokDalgasiFx/config.js: Şok dalgası efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const sokDalgasiFxConfig = {
  order: 313,
  defaults: {
    yaricap: 0.3, // halka yarıçapı, 0..1 (1 = merkezden en uzak köşe); zamanı sinyal (LFO/tetik) sürer
    kalinlik: 0.08, // halka kalınlığı (aynı birim)
    guc: 0.06, // yer değiştirme (ekran yüksekliği oranı; negatif = içe çeker)
    merkezX: 0.5, // halka merkezi (0 sol, 1 sağ)
    merkezY: 0.5, // (0 alt, 1 üst)
    sonum: 1, // halka büyüdükçe zayıflama: 0 = zayıflamaz, 1 = yarıçap 1'de sıfır
  },
  ranges: {
    yaricap: { min: 0, max: 1, step: 0.005 },
    kalinlik: { min: 0.005, max: 0.5, step: 0.005 },
    guc: { min: -0.2, max: 0.2, step: 0.002 },
    merkezX: { min: 0, max: 1, step: 0.01 },
    merkezY: { min: 0, max: 1, step: 0.01 },
    sonum: { min: 0, max: 1, step: 0.01 },
  },
  /** Kalınlık ve merkez uzaklığı bölmelerinde sıfıra bölünmeyi önleyen alt sınır. */
  epsilon: 0.0001,
};
