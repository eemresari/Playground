// config.js — Silüet Işığı parametreleri. Uzunluklar kare yüksekliği biriminde (maske uzayı, v ekseni).

export const glowConfig = {
  brightness: 0.6, // genel ışık gücü
  color: '#e9b88a', // kehribar
  width: 0.012, // iç kontur kalınlığı (kenardan içeri)
  halo: 0.5, // dış hâle gücü (0 = sadece kontur)
  haloWidth: 0.03, // hâlenin kenardan dışa yayılması
  breath: 0.3, // nefes hızı (Hz kabaca; 0 = sabit ışık)
  breathAmp: 0.35, // nefes genliği
  breathScale: 1.5, // nefesin uzaysal gürültü frekansı (kenar boyunca dalgalanma)
};

export const glowColors = [
  { label: 'Kehribar', value: '#e9b88a' },
  { label: 'Beyaz', value: '#ececf2' },
  { label: 'Mavi', value: '#8fb3d9' },
  { label: 'Kızıl', value: '#d9694e' },
];

export const ranges = {
  brightness: [0, 2, 0.01],
  width: [0.001, 0.08, 0.001],
  halo: [0, 2, 0.01],
  haloWidth: [0.002, 0.12, 0.001],
  breath: [0, 2, 0.01],
  breathAmp: [0, 1, 0.01],
  breathScale: [0.1, 6, 0.1],
};
