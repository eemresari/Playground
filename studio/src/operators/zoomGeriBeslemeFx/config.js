// zoomGeriBeslemeFx/config.js: Zoom geri besleme (video feedback) çıktı efektinin sayıları. Koda sayı gömülmez.

export const zoomGeriBeslemeFxConfig = {
  order: 220,
  defaults: { zoom: 0.02, donme: 0.01, kaydirX: 0, kaydirY: 0, sonum: 0.9, kazanc: 1 },
  ranges: {
    zoom: { min: -0.05, max: 0.05, step: 0.001 }, // kare başı ölçek değişimi (±%5): + büyütür (tünel ileri), - küçültür
    donme: { min: -0.1, max: 0.1, step: 0.001 }, // kare başı radyan (~±5,7°)
    kaydirX: { min: -0.05, max: 0.05, step: 0.001 }, // kare başı ekran genişliği oranı
    kaydirY: { min: -0.05, max: 0.05, step: 0.001 },
    sonum: { min: 0, max: 0.98, step: 0.01 }, // 0 = iz yok; 1 hiç sönmez: üst sınır 0,98 (halo siyaha inişi bunu varsayar)
    kazanc: { min: 0, max: 1, step: 0.01 }, // ≤ 1: iz girdiden parlak olamaz (ışık biriktirmez)
  },
  refFps: 60, // sönüm ve hareket değerleri bu kare hızında "kare başı" sayılır
  dtMax: 1 / 30, // kare süresi üst sınırı (sn): takılmada tek karede aşırı sönüm/sıçrama olmaz (hareket çarpanı ≤ refFps·dtMax = 2)
};

/**
 * Kare hızından bağımsız adım. `dt` saniye. Etkin sönüm = sonum^(dt·refFps); hareket (zoom/dönme/kayma) aynı çarpanla ölçeklenir.
 * Saf (birim test + belge). Geçersiz dt (NaN, ≤0) → 1 kare (refFps'te) varsayılır.
 * @returns {{ scale: number, decay: number }} scale = dt·refFps (kırpılmış), decay = etkin sönüm
 */
export function geriBeslemeAdim(sonum, dt, C = zoomGeriBeslemeFxConfig) {
  const d = Number.isFinite(dt) && dt > 0 ? Math.min(dt, C.dtMax) : 1 / C.refFps;
  const scale = d * C.refFps;
  const s = Math.min(Math.max(Number.isFinite(sonum) ? sonum : 0, 0), C.ranges.sonum.max);
  return { scale, decay: Math.pow(s, scale) };
}
