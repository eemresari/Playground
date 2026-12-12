// rgbIzFx/config.js: RGB iz (kanal başına ayrı sönüm) geri besleme efektinin sayıları. Koda sayı gömülmez.

export const rgbIzFxConfig = {
  order: 222,
  defaults: { sonumR: 0.94, sonumG: 0.88, sonumB: 0.8, kaydirX: 0.002, kaydirY: 0, kazanc: 1 },
  ranges: {
    sonumR: { min: 0, max: 0.98, step: 0.01 }, // kanal başına sönüm; hepsi ≤ 0,98 (halo siyaha inişi bunu varsayar)
    sonumG: { min: 0, max: 0.98, step: 0.01 },
    sonumB: { min: 0, max: 0.98, step: 0.01 },
    kaydirX: { min: -0.03, max: 0.03, step: 0.001 }, // kare başı ekran genişliği oranı
    kaydirY: { min: -0.03, max: 0.03, step: 0.001 }, // kare başı ekran yüksekliği oranı
    kazanc: { min: 0, max: 1, step: 0.01 }, // ≤ 1: iz girdiden parlak olamaz
  },
  refFps: 60,
  dtMax: 1 / 30,
  sonumMax: 0.98,
};

/**
 * Kare hızından bağımsız adım. `dt` saniye. Etkin sönüm = sonum^(dt·refFps); hareket aynı çarpanla ölçeklenir.
 * Saf (birim test + belge). Geçersiz dt (NaN, ≤0) → 1 kare (refFps'te) varsayılır.
 * @returns {{ scale: number, decay: number }} scale = dt·refFps (kırpılmış), decay = etkin sönüm
 */
export function geriBeslemeAdim(sonum, dt, C = rgbIzFxConfig) {
  const d = Number.isFinite(dt) && dt > 0 ? Math.min(dt, C.dtMax) : 1 / C.refFps;
  const scale = d * C.refFps;
  const s = Math.min(Math.max(Number.isFinite(sonum) ? sonum : 0, 0), C.sonumMax);
  return { scale, decay: Math.pow(s, scale) };
}
