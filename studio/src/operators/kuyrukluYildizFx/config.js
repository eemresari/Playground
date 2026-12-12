// kuyrukluYildizFx/config.js: Kuyruklu yıldız (eşik üstü parlaklık iz bırakır) geri besleme efektinin sayıları. Koda sayı gömülmez.

export const kuyrukluYildizFxConfig = {
  order: 221,
  defaults: { yon: 90, uzaklik: 0.006, esik: 0.5, sonum: 0.9, kazanc: 1 },
  ranges: {
    yon: { min: -180, max: 180, step: 1 }, // derece: izin aktığı yön (0 sağ, 90 yukarı)
    uzaklik: { min: 0, max: 0.05, step: 0.001 }, // kare başı ekran yüksekliği oranı
    esik: { min: 0, max: 1, step: 0.01 }, // yalnız bu parlaklığın üstü iz bırakır; iz bunun altına inince kesilir
    sonum: { min: 0, max: 0.98, step: 0.01 }, // 1 hiç sönmez: üst sınır 0,98 (halo siyaha inişi bunu varsayar)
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
export function geriBeslemeAdim(sonum, dt, C = kuyrukluYildizFxConfig) {
  const d = Number.isFinite(dt) && dt > 0 ? Math.min(dt, C.dtMax) : 1 / C.refFps;
  const scale = d * C.refFps;
  const s = Math.min(Math.max(Number.isFinite(sonum) ? sonum : 0, 0), C.sonumMax);
  return { scale, decay: Math.pow(s, scale) };
}
