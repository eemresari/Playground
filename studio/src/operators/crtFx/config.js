// crtFx/config.js: CRT efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const crtFxConfig = {
  order: 300,
  defaults: {
    scanline: 0.5, // tarama çizgisi koyuluğu (0 = yok)
    sayi: 240, // tüm ekrandaki tarama çizgisi sayısı
    maske: 'aperture',
    maskeSiddet: 0.5,
    egrilik: 0.15, // ekran eğriliği (0 = düz)
    kose: 0.06, // yuvarlak köşe yarıçapı (ekran yüksekliğinin yarısı = 1)
  },
  ranges: {
    scanline: { min: 0, max: 1, step: 0.01 },
    sayi: { min: 60, max: 1080, step: 1 },
    maskeSiddet: { min: 0, max: 1, step: 0.01 },
    egrilik: { min: 0, max: 0.5, step: 0.01 },
    kose: { min: 0, max: 0.4, step: 0.01 },
  },
  maskeler: [
    { value: 'yok', label: 'Yok' },
    { value: 'aperture', label: 'Aperture (RGB şerit)' },
    { value: 'slot', label: 'Slot (tuğla)' },
  ],
  /** Tarama çizgisi profili: parlaklık^beamShape (küçük = geniş, yumuşak ışın). */
  beamShape: 0.5,
  /** Kenar yumuşatma: çizgi başına piksel bu aralıkta desenden ortalamaya geçer (düşük çözünürlükte moiré yok, önizleme = projektör). */
  scanAaPx: [2, 4],
  /** Maske üçlüsünde sönük kanalların kalan parlaklığı (1 = maske etkisiz). Üst sınır 1: ışık eklenmez. */
  maskDim: 0.35,
  apertureWidth: 3, // piksel: bir RGB üçlüsü
  slotHeight: 4, // piksel: slot satır yüksekliği
  slotGap: 0.3, // slot satırında koyu boşluk oranı
  slotGapDim: 0.5, // boşluktaki parlaklık çarpanı
  cornerSoft: 0.01, // köşe kenarı yumuşaklığı (yarım yükseklik birimi)
};
