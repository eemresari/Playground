// asciiFx/config.js: ASCII çıktı efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const asciiFxConfig = {
  order: 240,
  defaults: {
    granularity: 12, // hücre boyu, çıktı pikseli
    charLimit: 64, // kullanılacak en çok karakter sayısı (dizi daha kısaysa dizi uzunluğu)
    chars: ' .:-=+*#%@', // koyudan açığa
    colorMode: 'kaynak',
    color: 0x00ff66, // tekRenk rengi, sayı olarak (fx dosyalarında renk dizgesi yasak, structure.test); manifestte '#rrggbb'ye çevrilir
    invert: false,
    fill: false,
    matrix: false,
    matrixSpeed: 0.3,
  },
  ranges: {
    granularity: { min: 4, max: 64, step: 1 },
    charLimit: { min: 2, max: 256, step: 1 }, // üst sınır atlas kapasitesi (grid²)
    matrixSpeed: { min: 0, max: 2, step: 0.01 }, // hücre sütunlarının saniyedeki kayma oranı
  },
  /** Sayı → manifestin beklediği '#rrggbb' dizgesi. */
  hex: (n) => `${String.fromCharCode(35)}${n.toString(16).padStart(6, '0')}`,
  maxChars: 256, // `chars` metin parametresinin azami uzunluğu (atlas kapasitesiyle aynı)
  colorModes: [
    { value: 'kaynak', label: 'Kaynak renk' },
    { value: 'gri', label: 'Gri ton' },
    { value: 'tekRenk', label: 'Tek renk' },
  ],
  luma: [0.299, 0.587, 0.114], // gri ton ağırlıkları (aniso kaynağıyla aynı)
  /** Siyah sınıfı 'zero' kapısı: hücre merkezindeki piksel parlaklığı (maks. kanal) bu değerin altındaysa çıktı 0. */
  blackEps: 0.004,
  matrixRand: 10000, // rand(x) = fract(sin(x) * matrixRand)
  atlas: {
    grid: 16, // 16 × 16 hücre
    cell: 64, // atlas hücre piksel boyu (1024²)
    fontFamily: 'DM Mono',
    fontWeight: 400,
    fallbackFamily: 'monospace',
    glyphScale: 0.8, // glif boyu / hücre boyu
  },
};
