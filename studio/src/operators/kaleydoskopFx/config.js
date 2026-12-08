// kaleydoskopFx/config.js: Kaleydoskop efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const kaleydoskopFxConfig = {
  order: 311,
  defaults: {
    dilim: 6, // dilim (segment) sayısı, tamsayı
    donme: 0, // derece: dilim desenini ve kaynak bölgeyi döndürür
    merkezX: 0.5, // kutupsal merkez (0 sol, 1 sağ)
    merkezY: 0.5, // (0 alt, 1 üst)
    yakinlik: 1.5, // 1 = olduğu gibi, >1 kaynağa yaklaşır (dışarıdan örnek azalır)
  },
  ranges: {
    dilim: { min: 2, max: 24, step: 1 },
    donme: { min: -180, max: 180, step: 1 },
    merkezX: { min: 0, max: 1, step: 0.01 },
    merkezY: { min: 0, max: 1, step: 0.01 },
    yakinlik: { min: 0.5, max: 4, step: 0.01 },
  },
};
