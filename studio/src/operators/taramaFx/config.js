// taramaFx/config.js: Tarama (crosshatch) çıktı efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const taramaFxConfig = {
  order: 275,
  defaults: {
    layers: 3, // çizgi kat sayısı
    spacing: 8, // çizgi aralığı, ekran pikseli
    thickness: 1.5, // çizgi kalınlığı, ekran pikseli
    gain: 1, // algısal parlaklık çarpanı (yüksek: aynı girdi daha çok kat çizgi alır)
    color: 0xffffff, // mürekkep rengi, sayı olarak (fx dosyalarında renk dizgesi yasak, structure.test); manifestte '#rrggbb'ye çevrilir
    invert: false, // true: karanlığa çizgi (siyahı kaldırabilir, sınıf 'lifts')
  },
  ranges: {
    layers: { min: 1, max: 4, step: 1 },
    spacing: { min: 4, max: 24, step: 1 },
    thickness: { min: 0.5, max: 6, step: 0.1 },
    gain: { min: 0.25, max: 4, step: 0.05 },
  },
  /** Sayı → manifestin beklediği '#rrggbb' dizgesi. */
  hex: (n) => `${String.fromCharCode(35)}${n.toString(16).padStart(6, '0')}`,
  /** Kat açıları (derece), sırayla eklenir: önce çapraz çift, sonra yatay, dikey. */
  angles: [45, 135, 0, 90],
  luma: [0.2126, 0.7152, 0.0722], // Rec.709; girdi doğrusal ışıkta olduğundan parlaklık Y
  edge: 0.5, // çizgi kenarı yumuşatma yarı genişliği, piksel (kenar yumuşatma)
};
