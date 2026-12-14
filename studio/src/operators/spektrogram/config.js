// spektrogram/config.js: Spektrogram operatörünün sayıları (ADR-0006 madde 5). Koda sayı gömülmez.
// Uzay: projektör uzayı, dikey [-1, 1], yatay [-outAspect, outAspect], y yukarı (ADR-0018 §3).

export const spektrogramConfig = {
  order: 36, // kütüphanede sıra (audioViz 35, lissajous 37)
  cols: 256, // zaman ekseni: halka tamponun sütun sayısı (sabit; tampon yeniden ayrılmaz)
  rows: 128, // frekans ekseni: satır sayısı (log aralıklı bantlar)
  fMinHz: 40, // alt frekans (Hz)
  fMaxHz: 16000, // üst frekans (Hz); Nyquist'e kırpılır
  fallbackSampleRate: 48000, // örnekleme hızı bilinmiyorsa (≤ 0 / sonlu değil) varsayılan (Hz)
  curve: 0.8, // kutu değerinin üssü (< 1: sessiz bantlar daha görünür)
  paletteSize: 256, // ısı paleti arama dokusunun genişliği

  // Isı paletleri: [konum 0..1, [r, g, b] 0..255]. İlk durak SİYAH olmalı (0 = görünmez, AdditiveBlending; saf siyah zemin)
  palettes: {
    isi: [[0, [0, 0, 0]], [0.25, [70, 0, 110]], [0.5, [200, 20, 40]], [0.75, [255, 170, 20]], [1, [255, 255, 235]]],
    buz: [[0, [0, 0, 0]], [0.35, [10, 40, 150]], [0.7, [30, 190, 230]], [1, [235, 255, 255]]],
    yesil: [[0, [0, 0, 0]], [0.4, [0, 90, 40]], [0.75, [60, 220, 90]], [1, [230, 255, 200]]],
    gri: [[0, [0, 0, 0]], [1, [255, 255, 255]]],
  },

  palette: [
    { value: 'isi', label: 'Isı' },
    { value: 'buz', label: 'Buz' },
    { value: 'yesil', label: 'Yeşil' },
    { value: 'gri', label: 'Gri' },
  ],

  // Zamanın aktığı yön: dikey = zaman y ekseninde (frekans x'te); rev = en yeni sütun başta (sol/alt)
  directions: {
    sola: { vertical: 0, rev: 0 }, // yeni sağda, görüntü sola kayar
    saga: { vertical: 0, rev: 1 }, // yeni solda, görüntü sağa kayar
    yukari: { vertical: 1, rev: 0 }, // yeni üstte, görüntü yukarı kayar
    asagi: { vertical: 1, rev: 1 }, // yeni altta, görüntü aşağı kayar
  },
  dir: [
    { value: 'sola', label: 'Sola' },
    { value: 'saga', label: 'Sağa' },
    { value: 'yukari', label: 'Yukarı' },
    { value: 'asagi', label: 'Aşağı' },
  ],

  defaults: {
    x: 0,
    y: 0,
    width: 2.4, // dünya birimi
    height: 1.0,
    rotation: 0, // derece
    sure: 8, // ekranın kapsadığı süre (sn)
    gain: 1, // kazanç (shader'da)
    palet: 'isi',
    yon: 'sola',
  },

  ranges: {
    x: { min: -3, max: 3, step: 0.01 }, // yarı genişlik outAspect: 21:9 = 2,33, 32:9 = 3,56
    y: { min: -1.5, max: 1.5, step: 0.01 },
    width: { min: 0.05, max: 6, step: 0.01 },
    height: { min: 0.05, max: 3, step: 0.01 },
    rotation: { min: -180, max: 180, step: 1 },
    sure: { min: 1, max: 30, step: 0.5 },
    gain: { min: 0, max: 8, step: 0.05 },
  },
};
