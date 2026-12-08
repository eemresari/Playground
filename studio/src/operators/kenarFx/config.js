// kenarFx/config.js: Kenar (Sobel) çıktı efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const kenarFxConfig = {
  order: 260,
  defaults: {
    thickness: 1, // Sobel örnek aralığı, ekran pikseli
    threshold: 0.15, // kenar gücü bu değerin altında 0
    strength: 1.5, // eşik üstü kenar parlaklığı çarpanı
    mode: 'kenar',
    colorMode: 'tekRenk',
    color: 0xffffff, // tek renk, sayı olarak (fx dosyalarında renk dizgesi yasak, structure.test); manifestte '#rrggbb'ye çevrilir
  },
  ranges: {
    thickness: { min: 1, max: 4, step: 0.1 },
    threshold: { min: 0, max: 1, step: 0.01 },
    strength: { min: 0, max: 4, step: 0.05 },
  },
  /** Sayı → manifestin beklediği '#rrggbb' dizgesi. */
  hex: (n) => `${String.fromCharCode(35)}${n.toString(16).padStart(6, '0')}`,
  modes: [
    { value: 'kenar', label: 'Yalnız kenar' },
    { value: 'ust', label: 'Görüntü + kenar' },
  ],
  colorModes: [
    { value: 'kaynak', label: 'Kaynak renk' },
    { value: 'tekRenk', label: 'Tek renk' },
  ],
  luma: [0.2126, 0.7152, 0.0722], // Rec.709; girdi doğrusal ışıkta olduğundan parlaklık Y
  softness: 0.1, // eşik üstü smoothstep geçiş genişliği (normalize gradyan birimi)
  /** Siyah kapısı ('zero'): merkez pikselin maks. kanalı bu değerin altındaysa çıktı 0 (kenar yalnız parlak taraftaki piksellere çizilir). */
  blackEps: 0.004,
};
