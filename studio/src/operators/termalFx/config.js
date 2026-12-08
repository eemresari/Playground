// termalFx/config.js: Termal kamera efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const termalFxConfig = {
  order: 295,
  defaults: {
    palette: 'demir',
    contrast: 1,
    threshold: 0, // eşik altı (soğuk) kesim: bu parlaklığın altı siyah
  },
  ranges: {
    contrast: { min: 0.5, max: 2, step: 0.01 }, // gri eksenli (0.5)
    threshold: { min: 0, max: 0.9, step: 0.01 }, // 0..1 algısal parlaklık; üst sınır < 1 (paleti genişletirken sıfıra bölünmez)
  },
  palettes: [
    { value: 'demir', label: 'Demir (sıcak)' },
    { value: 'gokkusagi', label: 'Gökkuşağı' },
    { value: 'beyazSicak', label: 'Beyaz sıcak (gri)' },
  ],
  /**
   * Palet durakları [konum 0..1, 0xRRGGBB sRGB]. Konumlar artan; İLK DURAK SİYAH (0x000000) olmak zorunda:
   * siyah girdi siyah kalır (siyah sınıfı 'zero'). Aralar sRGB'de doğrusal karıştırılır.
   */
  stops: {
    demir: [[0, 0x000000], [0.15, 0x1b0a6b], [0.35, 0x7b1fa2], [0.55, 0xd7263d], [0.72, 0xff7a00], [0.88, 0xffe135], [1, 0xffffff]],
    gokkusagi: [[0, 0x000000], [0.2, 0x0000ff], [0.4, 0x00ffff], [0.6, 0x00ff00], [0.8, 0xffff00], [1, 0xff0000]],
    beyazSicak: [[0, 0x000000], [1, 0xffffff]],
  },
  luma: [0.2126, 0.7152, 0.0722], // Rec.709; girdi doğrusal ışıkta olduğundan Y (parlaklık) verir
  /** Siyah kapısı: girdi maks. kanalı bu değerin altındaysa sıcaklık 0 (kontrast < 1 siyahı kaldıramaz). */
  blackEps: 0.004,
};
