// slitScanFx/config.js: Slit-scan (kayan şerit) geri besleme efektinin sayıları. Koda sayı gömülmez.
// Tek önceki kareyle çalışır (env.previous): şerit konumda girdi, geri kalan önceki karenin 1+ piksel kaymışı × sönüm.

export const slitScanFxConfig = {
  order: 223,
  defaults: { yon: 'yatay', konum: 0.5, genislik: 0.04, hiz: 2, sonum: 0.95 },
  ranges: {
    konum: { min: 0, max: 1, step: 0.01 }, // şeridin ekrandaki konumu (şeride dik eksende)
    genislik: { min: 0.002, max: 0.5, step: 0.002 }, // şerit kalınlığı (eksen oranı); en az 1 piksel
    hiz: { min: 1, max: 8, step: 1 }, // kare başı TAM piksel (kesirli kayma örneği bulanıklaştırır)
    sonum: { min: 0, max: 0.98, step: 0.01 }, // 1 hiç sönmez: üst sınır 0,98
  },
  yonler: [
    { value: 'yatay', label: 'Yatay şerit (iz dikey akar)' },
    { value: 'dikey', label: 'Dikey şerit (iz yatay akar)' },
  ],
  refFps: 60,
  dtMax: 1 / 30,
  sonumMax: 0.98,
};

/**
 * Kare hızından bağımsız adım. `dt` saniye. Etkin sönüm = sonum^(dt·refFps); hareket aynı çarpanla ölçeklenir.
 * Saf (birim test + belge). Geçersiz dt (NaN, ≤0) → 1 kare (refFps'te) varsayılır.
 * @returns {{ scale: number, decay: number }} scale = dt·refFps (kırpılmış), decay = etkin sönüm
 */
export function geriBeslemeAdim(sonum, dt, C = slitScanFxConfig) {
  const d = Number.isFinite(dt) && dt > 0 ? Math.min(dt, C.dtMax) : 1 / C.refFps;
  const scale = d * C.refFps;
  const s = Math.min(Math.max(Number.isFinite(sonum) ? sonum : 0, 0), C.sonumMax);
  return { scale, decay: Math.pow(s, scale) };
}

/**
 * Kare başı tam piksel kayma. hiz refFps'te "kare başı px"; dt'ye göre ölçeklenir ama TAM sayıya yuvarlanır (en az 1):
 * kesirli kayma bilinear örneklemeyle şeridi her karede bulanıklaştırırdı.
 */
export function slitKaymaPx(hiz, dt, C = slitScanFxConfig) {
  const { scale } = geriBeslemeAdim(0, dt, C);
  const h = Number.isFinite(hiz) ? Math.min(Math.max(hiz, C.ranges.hiz.min), C.ranges.hiz.max) : C.ranges.hiz.min;
  return Math.max(1, Math.round(h * scale));
}
