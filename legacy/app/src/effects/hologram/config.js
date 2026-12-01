// config.js — Hologram. Değerler ektogamat/threejs-vanilla-holographic-material kod varsayılanları;
// fresnelWidth (normal yerine kenara uzaklık), rimColor, gain, fill, lineGain, blinkMin ve glitch bu projenin eklemesi.
import { glitchDefaults, glitchModes } from '../_cyber/glitchDefaults.js';

export const hologramConfig = {
  gain: 1.0, // genel ışık gücü (projektör)
  // Projeksiyon uyarlaması: orijinalde ana renk tam güçte (3B mesh üstünde saydam). Bedende düz dolgu olmasın diye
  // ana renk (dolgu) ve tarama çizgisi katkısı ayrı ölçeklenir. fill = 1, lineGain = 1 → orijinal kompozisyon.
  fill: 0.22,
  lineGain: 2.5,
  color: '#00d5ff', // hologramColor
  rimColor: '#bff9ff', // fresnel kenar rengi (orijinalde beyaz skaler)
  hologramBrightness: 1.0,
  hologramOpacity: 1.0,
  scanlineSize: 8.0,
  signalSpeed: 1.0,
  fresnelAmount: 0.45,
  fresnelOpacity: 1.0,
  fresnelWidth: 0.06, // kenardan içe "yüzey eğimi" mesafesi (kare yüksekliği birimi)
  enableBlinking: true,
  blinkFresnelOnly: true, // yalnızca kenar yanıp söner (gövde sabit — göz konforu)
  // Orijinal: blink alt sınırı = 0.6 - signalSpeed (hız 1'de tam rastgele kare kare yanıp sönme).
  // Bir insanın üstüne yansıtıldığı için alt sınır sabit ve yumuşak tutuldu.
  blinkMin: 0.45,
  burst: 0.5, // Space: güçlü glitch süresi (s)
  glitch: { ...glitchDefaults(), amount: 0.5, caBoost: 0 },
};

export { glitchModes };

export const ranges = {
  gain: [0, 3, 0.01],
  fill: [0, 1, 0.01],
  lineGain: [0, 8, 0.01],
  hologramBrightness: [0, 3, 0.01],
  hologramOpacity: [0, 1, 0.01],
  scanlineSize: [0.5, 30, 0.1],
  signalSpeed: [0, 3, 0.01],
  fresnelAmount: [0, 1.5, 0.01],
  fresnelOpacity: [0, 2, 0.01],
  fresnelWidth: [0.005, 0.3, 0.005],
  blinkMin: [0, 1, 0.01],
};
