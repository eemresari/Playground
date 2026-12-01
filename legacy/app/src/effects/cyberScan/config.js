// config.js — Lazer Tarama. Codrops "WebGPU Scanning Effect with Depth Maps" değerleri (tiling 120 / 50,
// smoothstep(0, 0.02) bant, 3 sn power1.out) temel alındı; ızgara izi ve renkler bu projenin.

export const scanConfig = {
  mode: 'loop', // loop: sürekli tekrar | single: Space ile tek tarama
  direction: 'down', // down: yukarıdan aşağı | up | edge: kenardan içe (Codrops'taki derinlik yerine)
  pattern: 'dots', // dots: Codrops effect1 (nokta + hücre gürültüsü) | cross: Codrops effect3 (sdCross)
  duration: 3.0, // bir taramanın süresi (s) — Codrops gsap duration
  pause: 0.8, // döngüde taramalar arası bekleme (s)
  bandWidth: 0.02, // tarama bandı yarı genişliği (tarama koordinatı birimi) — Codrops smoothstep(0, 0.02)
  dotTiling: 120, // Codrops effect1
  crossTiling: 50, // Codrops effect3
  bandGain: 3.0, // bant içindeki desen parlaklığı (Codrops vec3(10,…) HDR; projektörde düşük)
  lineGain: 0.8, // bandın ortasındaki ince lazer çizgisi
  color: '#00f0ff', // bant / desen
  gridColor: '#ff2bd6', // bandın arkasında kalan neon ızgara
  gridGain: 0.6,
  gridDensity: 24, // ızgara hücresi / kare yüksekliği
  gridLine: 0.06, // çizgi kalınlığı (hücre oranı)
  trail: 1.2, // ızgaranın sönme süresi (s)
  pulseSpeed: 0.6, // ızgara çizgileri boyunca akan darbeler (hücre/sn)
  pulseGain: 1.0,
  bboxSmooth: 0.2, // gövde sınır kutusu EMA (taramanın gövdeyi kapsaması için)
};

export const scanModes = [
  { label: 'Sürekli', value: 'loop' },
  { label: 'Tek (Space)', value: 'single' },
];

export const scanDirections = [
  { label: 'Aşağı', value: 'down' },
  { label: 'Yukarı', value: 'up' },
  { label: 'Kenardan içe', value: 'edge' },
];

export const scanPatterns = [
  { label: 'Noktalar', value: 'dots' },
  { label: 'Artılar', value: 'cross' },
];

export const scanColors = [
  { label: 'Cyan', value: '#00f0ff' },
  { label: 'Kırmızı (Codrops)', value: '#ff2020' },
  { label: 'Magenta', value: '#ff2bd6' },
  { label: 'Asit sarı', value: '#f8ff3a' },
  { label: 'Beyaz', value: '#eef4ff' },
];

export const ranges = {
  duration: [0.3, 10, 0.1],
  pause: [0, 5, 0.1],
  bandWidth: [0.002, 0.15, 0.001],
  dotTiling: [20, 300, 1],
  crossTiling: [10, 150, 1],
  bandGain: [0, 10, 0.01],
  lineGain: [0, 4, 0.01],
  gridGain: [0, 3, 0.01],
  gridDensity: [4, 80, 1],
  gridLine: [0.01, 0.3, 0.005],
  trail: [0, 5, 0.05],
  pulseSpeed: [0, 4, 0.01],
  pulseGain: [0, 4, 0.01],
  bboxSmooth: [0.01, 1, 0.01],
};
