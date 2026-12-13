// lirik/config.js: Lirik operatörünün sayıları (ADR-0006 madde 5, ADR-0041). Koda sayı gömülmez.

export const lirikConfig = {
  order: 31, // kütüphanede sıra: Ses (30) yanında

  // Tetik zarfı zaman sabiti τ (sn): zarf = exp(−geçenSüre / τ). Bağlanamaz (sinyal döngüsü, ≤ 12 Hz kuralı).
  sonum: { min: 0.05, max: 2, step: 0.01, default: 0.25, unit: 's' },

  // Çıkış anahtarı → etiket. Hepsi 0..1.
  outputs: {
    satir: 'Satır',
    kelime: 'Kelime',
    satirIlerleme: 'Satır ilerlemesi',
    sarkiIlerleme: 'Şarkı ilerlemesi',
    caliyor: 'Çalıyor',
  },
};
