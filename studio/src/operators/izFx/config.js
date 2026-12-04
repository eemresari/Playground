// izFx/config.js: İz (AfterImage) çıktı efektinin sayıları. Koda sayı gömülmez.

export const izFxConfig = {
  order: 210,
  defaults: { damp: 0.88 },
  ranges: {
    damp: { min: 0, max: 0.98, step: 0.01 }, // 0 = iz yok; yüksek = uzun kuyruk (1 hiç sönmez: üst sınır 0,98)
  },
};
