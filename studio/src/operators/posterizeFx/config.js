// posterizeFx/config.js: Posterize çıktı efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const posterizeFxConfig = {
  order: 257,
  defaults: {
    levels: 4, // kanal (ya da parlaklık) başına seviye sayısı
    gamma: 1, // nicemleme öncesi eğri: < 1 koyu tonlara, > 1 açık tonlara daha çok seviye ayırır
    mode: 'kanal',
  },
  ranges: {
    levels: { min: 2, max: 16, step: 1 },
    gamma: { min: 0.5, max: 2, step: 0.01 },
  },
  modes: [
    { value: 'kanal', label: 'Kanal başına' },
    { value: 'parlaklik', label: 'Parlaklık (renk tonu korunur)' },
  ],
  luma: [0.2126, 0.7152, 0.0722], // Rec.709 ağırlıkları (girdi doğrusal ışıkta)
  tiny: 1e-6, // sıfır koruması: pow(0, x) ve bölme için
};
