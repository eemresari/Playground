// audioViz/config.js: Ses görselleştirici operatörünün sayıları (ADR-0006 madde 5). Koda sayı gömülmez.
// Uzay: projektör uzayı, dikey [-1, 1], yatay [-outAspect, outAspect], y yukarı (ADR-0018 §3).

export const audioVizConfig = {
  order: 35, // kütüphanede sıra (shape 10, line 20, audio 30, text 30; image 40)
  maxBars: 128, // bar geometrisinin ayrıldığı en çok bar (fazlası kırpılır; WebGPU: geometri yeniden kurulmaz)
  defaultBars: 32, // varsayılan bar sayısı
  waveSegments: 128, // dalga ve daire şeridinin dilim sayısı (köşe sayısı = 2 x (waveSegments + 1))
  fMinHz: 40, // spektrum bantlamanın alt frekansı (Hz)
  fMaxHz: 16000, // üst frekans (Hz); örnekleme hızının yarısını geçemez (layout kırpar)
  barGap: 0.25, // barlar arası boşluk, bar aralığının oranı [0, 1)
  curve: 0.8, // spektrum bar değerinin üssü (< 1: sessiz bantlar daha görünür)
  maxSmoothSec: 0.5, // smoothing = 1 iken bırakma zaman sabiti (sn)
  fallbackSampleRate: 48000, // örnekleme hızı bilinmiyorsa (≤ 0 / sonlu değil) varsayılan (Hz)
  maxGap: 0.99, // bar boşluk oranının üst sınırı (bar genişliği sıfıra inmesin)
  epsilon: 1e-12, // dejenere teğet uzunluğu eşiği (şerit normali)
  boundsSpan: { wave: 2, bars: 1, radyal: 2 }, // Düzenle sınırı yüksekliği: genlik çarpanı (dalga ±sapma = 2, bar yalnız yukarı = 1)
  attackRatio: 0.2, // saldırı zaman sabiti = bırakma zaman sabiti x bu oran (yükseliş daha hızlı)

  forms: [
    { value: 'wave', label: 'Dalga' },
    { value: 'bars', label: 'Bar' },
    { value: 'circle', label: 'Daire' },
    { value: 'radyal', label: 'Radyal' }, // dairesel çubuklar (F13c); sona eklendi, kayıtlı projeler değişmez
  ],

  data: [
    { value: 'auto', label: 'Otomatik' }, // wave: dalga formu, bars/circle: spektrum
    { value: 'waveform', label: 'Dalga formu' },
    { value: 'spectrum', label: 'Spektrum' },
  ],

  defaults: {
    form: 'bars',
    x: 0,
    y: 0,
    width: 1.6, // dünya birimi: dalga/bar uzunluğu; daire için çap
    height: 0.4, // genlik: dalga sapması, en yüksek bar, halka yarıçap sapması
    thickness: 0.02, // çizgi kalınlığı; barda en alçak bar yüksekliği
    color: '#ffffff',
    gain: 1, // kazanç
    rotation: 0, // derece
    bars: 32,
    smoothing: 0.5, // 0 = yumuşatma yok, 1 = en yavaş
    data: 'auto',
  },

  ranges: {
    x: { min: -3, max: 3, step: 0.01 }, // yarı genişlik outAspect: 21:9 = 2,33, 32:9 = 3,56
    y: { min: -1.5, max: 1.5, step: 0.01 },
    width: { min: 0.02, max: 6, step: 0.01 },
    height: { min: 0, max: 3, step: 0.01 },
    thickness: { min: 0.002, max: 0.5, step: 0.001 },
    gain: { min: 0, max: 8, step: 0.05 },
    rotation: { min: -180, max: 180, step: 1 },
    bars: { min: 4, max: 128, step: 1 }, // max = maxBars
    smoothing: { min: 0, max: 1, step: 0.01 },
  },
};
