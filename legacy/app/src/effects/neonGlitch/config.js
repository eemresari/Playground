// config.js — Neon Glitch Kontur. Uzunluklar kare yüksekliği biriminde (maske uzayı).
import { glitchDefaults, glitchModes } from '../_cyber/glitchDefaults.js';

// glitch.*: pmndrs GlitchEffect varsayılanları (delay, duration, strength, ratio, columns) — bkz. _cyber/glitch.js.

export const neonConfig = {
  brightness: 1.0,
  color: '#00f0ff', // ana neon (yeşil kanalın konturu)
  fringeA: '#ff2bd6', // RGB ayrışmasında dışa kayan saçak
  fringeB: '#3d5afe', // içe kayan saçak
  width: 0.008, // iç kontur kalınlığı
  halo: 0.7, // dış hâle gücü
  haloWidth: 0.025,
  haloRing: 10, // hâle çevre örnek sayısı (× 2 yarıçap × 3 kanal; derleme zamanı)
  rgbSplit: 1.0, // sabit kromatik ayrışma (three.js ChromaticAberrationNode formülü, strength)
  rgbScale: 1.1, // ChromaticAberrationNode scale
  flicker: 0.25, // neon tüp titremesi (0 = sabit)
  flickerRate: 18, // titreme denemesi / sn
  burst: 0.7, // Space: güçlü glitch süresi (s)
  glitch: { ...glitchDefaults() }, // pmndrs varsayılanları
};

export { glitchModes };

export const ranges = {
  brightness: [0, 3, 0.01],
  width: [0.001, 0.05, 0.001],
  halo: [0, 3, 0.01],
  haloWidth: [0.002, 0.1, 0.001],
  rgbSplit: [0, 5, 0.01],
  rgbScale: [0, 5, 0.01],
  flicker: [0, 1, 0.01],
  flickerRate: [1, 60, 1],
  burst: [0.1, 3, 0.05],
  amount: [0, 3, 0.01],
  caBoost: [0, 5, 0.01],
  ratio: [0, 1, 0.01],
  columns: [0.005, 0.3, 0.005],
};
