// halftoneFx/config.js: Halftone çıktı efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const halftoneFxConfig = {
  order: 255,
  defaults: {
    mode: 'nokta',
    cell: 12, // döndürülmüş ızgarada hücre kenarı (ekran pikseli)
    angle: 45, // derece; CMYK'da 45 = standart 15/75/0/45 açıları, fark kadar hep birlikte döner
    softness: 0.2, // nokta kenar yumuşaklığı 0..1
    colorMode: 'kaynak',
    color: 0xffffff, // tek renk modunda nokta (CMYK'da kağıt/ışık) rengi; sayı (fx dosyalarında renk dizgesi yasak), manifestte '#rrggbb'
  },
  ranges: {
    cell: { min: 4, max: 48, step: 1 },
    angle: { min: 0, max: 180, step: 1 },
    softness: { min: 0, max: 1, step: 0.01 },
  },
  /** Sayı → manifestin beklediği '#rrggbb' dizgesi. */
  hex: (n) => `${String.fromCharCode(35)}${n.toString(16).padStart(6, '0')}`,
  modes: [
    { value: 'nokta', label: 'Nokta (parlaklık)' },
    { value: 'cmyk', label: 'CMYK' },
  ],
  colorModes: [
    { value: 'kaynak', label: 'Kaynak renk' },
    { value: 'tek', label: 'Tek renk' },
  ],
  /** CMYK ızgara açıları (derece): C, M, Y, K. Klasik ofset baskı açıları. */
  cmykAngles: { c: 15, m: 75, y: 0, k: 45 },
  cmykBaseAngle: 45, // angle bu değerdeyken CMYK açıları aynen uygulanır
  /** Hücre içinde örnekleme noktaları (hücre kenarı biriminde, merkezden sapma): küçük nesneler hücre merkezini ıskalamasın. */
  taps: [[0, 0], [-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]],
  fullRadius: Math.SQRT1_2, // birim hücreyi köşeleriyle kaplayan nokta yarıçapı
  edgeSoftScale: 0.6, // yumuşaklığın nokta yarıçapına oranı (kenar bandı = 1 px + softness * r * bu)
  luma: [0.2126, 0.7152, 0.0722], // Rec.709; girdi doğrusal ışıkta
  /** Siyah sınıfı 'zero': hücre girdisi (maks. kanal) bu değerin altındaysa çıktı tam 0 (nokta çapı 0, CMYK'da kenar sızıntısı yok). */
  blackEps: 0.004,
  inkColors: { c: [0, 1, 1], m: [1, 0, 1], y: [1, 1, 0], k: [0, 0, 0] }, // çarpımsal mürekkep geçirgenliği (ışık süzgeci)
};
