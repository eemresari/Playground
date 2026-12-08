// vhsFx/config.js: VHS efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

export const vhsFxConfig = {
  order: 301,
  defaults: {
    izKayma: 0.3, // satır başına yatay kayma şiddeti
    renkTasma: 0.4, // renk (chroma) yatay bulanıklığı / taşması
    takip: 0.5, // takip (tracking) bandı şiddeti
    takipHiz: 0.15, // bandın ekranda kayma hızı (tur/sn)
    gurultu: 0.2, // çarpan gürültü şiddeti
  },
  ranges: {
    izKayma: { min: 0, max: 1, step: 0.01 },
    renkTasma: { min: 0, max: 1, step: 0.01 },
    takip: { min: 0, max: 1, step: 0.01 },
    takipHiz: { min: 0, max: 1, step: 0.01 },
    gurultu: { min: 0, max: 1, step: 0.01 },
  },
  maxJitter: 0.012, // izKayma=1 iken en büyük satır kayması (UV, genişlik oranı)
  jitterFps: 24, // satır kayması yenileme hızı (Hz)
  lineHeight: 2, // piksel: kayma satır yüksekliği
  maxBleed: 0.012, // renkTasma=1 iken chroma örnekleme yarıçapı (UV, genişlik oranı)
  chromaGate: 0.03, // merkez luma bu eşiğin altında chroma kısılır: siyah piksele renk taşmaz (ADR-0030 zero)
  band: {
    width: 0.12, // bant yarı kalınlığı (UV yüksekliği)
    maxShift: 0.06, // takip=1 iken bant içi en büyük yatay kayma (UV)
    dim: 0.35, // takip=1 iken bant içi karartma payı
    wobble: 90, // bant içi dalga sıklığı
  },
  noise: {
    depth: 0.6, // gurultu=1 iken en büyük karartma payı (çarpan)
    fps: 30, // gürültü yenileme hızı (Hz)
    streak: 0.5, // yatay çizgi gürültüsünün payı (0..1)
  },
  /** Luma ağırlıkları (Rec.709, doğrusal). */
  luma: [0.2126, 0.7152, 0.0722],
};
