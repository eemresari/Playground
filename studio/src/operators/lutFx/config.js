// lutFx/config.js: LUT çıktı efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).
// Görünümler (look) çalışma anında prosedürel 3D tabloya pişirilir (LUT dosyası yok, çevrimdışı). Hepsi sRGB'de, (0,0,0) → (0,0,0):
// işlem sırası kanal çarpanı (gain) → gamma üssü → doygunluk → S eğrisi (smoothstep karışımı) → bölünmüş ton (gölge/açık; siyahta ağırlık 0).

export const lutFxConfig = {
  order: 290,
  size: 33, // tablo kenarı (33³ = 35937 örnek, 8 bit RGBA)
  defaults: { look: 'sicak', intensity: 1 },
  ranges: { intensity: { min: 0, max: 1, step: 0.01 } },
  luma: [0.2126, 0.7152, 0.0722], // Rec.709, sRGB'ye kodlu değerde doygunluk için
  /** Bölünmüş ton ağırlıkları (l = parlaklık 0..1): gölge 4 l (1-l)², açık l². Her ikisi l=0'da sıfır → siyah siyah kalır. */
  looks: [
    { value: 'sicak', label: 'Sıcak', gain: [1.08, 1.0, 0.9], gamma: [0.96, 1, 1.06], saturation: 1.08, curve: 0.2, shadow: [0.04, 0.015, -0.02], highlight: [0.05, 0.03, -0.04] },
    { value: 'soguk', label: 'Soğuk', gain: [0.92, 1.0, 1.1], gamma: [1.05, 1, 0.95], saturation: 1.0, curve: 0.2, shadow: [-0.02, 0.015, 0.05], highlight: [-0.03, 0.01, 0.05] },
    { value: 'tealTuruncu', label: 'Teal-turuncu', gain: [1, 1, 1], gamma: [1, 1, 1], saturation: 1.12, curve: 0.3, shadow: [-0.07, 0.04, 0.07], highlight: [0.1, 0.04, -0.09] },
    { value: 'solgun', label: 'Solgun (bleach bypass)', gain: [1, 1, 1], gamma: [1.05, 1.05, 1.05], saturation: 0.45, curve: 0.55, shadow: [0, 0, 0], highlight: [0.01, 0.01, 0] },
  ],
};
