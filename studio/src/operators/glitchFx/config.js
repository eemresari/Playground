// glitchFx/config.js: Glitch efektinin sayıları. Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).

/** Fotosensitif sınır (F13b-plan §3 Risk 4): desen yenileme hızı bu değeri aşamaz. */
const maxHz = 12;

export const glitchFxConfig = {
  order: 302,
  maxHz,
  defaults: {
    blok: 0.5, // dijital blok kayması şiddeti
    blokBoyu: 0.08, // blok yüksekliği (UV yüksekliği oranı); genişlik ×blockAspect
    analog: 0.3, // analog titreme (satır kayması, dikey sıçrama, yatay sarsıntı)
    renkAyrim: 0.3, // RGB kanal ayrımı
    tohum: 0, // desen tohumu
    hiz: 6, // desen yenileme hızı (Hz), üst sınır maxHz
    tetik: 1, // genel tetik 0..1 (sinyale bağlanır: ses/LFO); 0 = efekt yok
  },
  ranges: {
    blok: { min: 0, max: 1, step: 0.01 },
    blokBoyu: { min: 0.01, max: 0.3, step: 0.005 },
    analog: { min: 0, max: 1, step: 0.01 },
    renkAyrim: { min: 0, max: 1, step: 0.01 },
    tohum: { min: 0, max: 100, step: 1 },
    hiz: { min: 0, max: maxHz, step: 0.1 },
    tetik: { min: 0, max: 1, step: 0.01 },
  },
  blockAspect: 2.5, // blok genişliği / yüksekliği
  blockActive: 0.5, // blok=1, tetik=1 iken bloğun etkin olma olasılığı
  blockShift: 0.18, // blok=1 iken en büyük yatay kayma (UV)
  blockShiftY: 0.04, // blok=1 iken en büyük dikey kayma (UV)
  blockSwap: 0.25, // etkin blokta kanal sırasının karışma olasılığı (kanal permütasyonu, ışık eklemez)
  analogLine: { height: 2, shift: 0.02, fraction: 0.4 }, // piksel satır yüksekliği, en büyük kayma (UV), etkin satır payı
  analogJump: { amount: 0.04, chance: 0.15 }, // dikey sıçrama: en büyük (UV), adım başına olasılık
  analogShake: 0.01, // yatay sarsıntı en büyük (UV)
  rgbSplit: 0.02, // renkAyrim=1 iken kanal ofseti (UV, genişlik oranı)
};
