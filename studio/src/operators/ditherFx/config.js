// ditherFx/config.js: Dither çıktı efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const ditherFxConfig = {
  order: 250,
  defaults: {
    pattern: 'bayer4',
    pixelSize: 2, // ekran pikseli başına dither hücresi
    mode: 'ikiRenk',
    colorA: 0x000000, // koyu renk, sayı olarak (fx dosyalarında renk dizgesi yasak, structure.test); manifestte '#rrggbb'ye çevrilir
    colorB: 0xffffff, // açık renk
    levels: 2,
    spread: 1,
    contrast: 1,
    linear: false,
  },
  ranges: {
    pixelSize: { min: 1, max: 16, step: 1 },
    levels: { min: 2, max: 8, step: 1 },
    spread: { min: 0, max: 1, step: 0.01 }, // dither genliği: 0 = düz eşikleme (0.5), 1 = tam matris
    contrast: { min: 0.5, max: 2, step: 0.01 }, // 0.5 gri eksenli
  },
  /** Sayı → manifestin beklediği '#rrggbb' dizgesi. */
  hex: (n) => `${String.fromCharCode(35)}${n.toString(16).padStart(6, '0')}`,
  patterns: [
    { value: 'bayer2', label: 'Bayer 2×2' },
    { value: 'bayer4', label: 'Bayer 4×4' },
    { value: 'bayer8', label: 'Bayer 8×8' },
    { value: 'kume4', label: 'Kümelenmiş nokta 4×4' },
    { value: 'cizgiYatay', label: 'Yatay çizgi' },
    { value: 'cizgiDikey', label: 'Dikey çizgi' },
    { value: 'gurultu', label: 'Gürültü' },
  ],
  modes: [
    { value: 'ikiRenk', label: 'İki renk' },
    { value: 'kanal', label: 'RGB kanal' },
    { value: 'gri', label: 'Gri ton' },
  ],
  bayerBits: { bayer2: 1, bayer4: 2, bayer8: 3 }, // matris kenarı = 2^bit
  /** 4×4 kümelenmiş nokta (Ulichney tarzı) sıra tablosu, satır satır; değerler 0..15 sıra. */
  kume4: [12, 5, 6, 13, 4, 0, 1, 7, 11, 3, 2, 8, 15, 10, 9, 14],
  linePeriod: 4, // çizgi eşiği: hücre sayısı olarak tekrar aralığı (4 → 4 kalınlık basamağı)
  // Interleaved gradient noise (Jimenez 2014): fract(a * fract(dot(p, [b, c]))). Dokusuz, hata yayma görünümüne yakın.
  ign: { a: 52.9829189, b: 0.06711056, c: 0.00583715 },
  luma: [0.2126, 0.7152, 0.0722], // Rec.709 ağırlıkları; girdi doğrusal ışıkta olduğundan Y (parlaklık) verir
  /** Siyah sınıfı 'lifts': hücre girdisi (maks. kanal) bu değerin altındaysa seviye 0 (eşik, kontrast ya da yayılma 1'e çıkaramaz). */
  blackEps: 0.004,
};
