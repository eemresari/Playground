// oneeuro.js: 1€ filtresi (Casiez, Roussel, Vogel; CHI 2012). Saf: içe aktarma yok, DOM/saat yok; zaman damgası çağırandan gelir.
// Sıfırdan yazıldı (CATALOG kararı: 1eurofilter yalnız referans). Kare hızından bağımsız: alfa, gerçek `dt`'den (saniye) hesaplanır.
// Sayılar (minCutoff, beta, dCutoff) config.inputs.vision.filter'dan gelir (ADR-0021 §4).

const TWO_PI = 2 * Math.PI;

/** Kesme frekansı (Hz) ve adım süresi (s) → alçak geçiren alfa. */
export function smoothingAlpha(cutoff, dt) {
  const tau = 1 / (TWO_PI * cutoff);
  return 1 / (1 + tau / dt);
}

/**
 * @param {{ minCutoff: number, beta: number, dCutoff: number }} cfg
 * @returns {{ filter(x: number, t: number): number, reset(): void }}  t saniye, artan olmalı
 */
export function createOneEuro(cfg) {
  const { minCutoff, beta, dCutoff } = cfg;
  let tPrev = null;
  let xRaw = 0; // önceki ham değer
  let xHat = 0; // önceki süzülmüş değer
  let dxHat = 0; // önceki süzülmüş türev

  return {
    filter(x, t) {
      if (tPrev === null) {
        tPrev = t;
        xRaw = x;
        xHat = x;
        dxHat = 0;
        return x;
      }
      const dt = t - tPrev;
      if (!(dt > 0)) return xHat; // aynı/geri zaman damgası: durumu bozma
      const dx = (x - xRaw) / dt;
      dxHat += smoothingAlpha(dCutoff, dt) * (dx - dxHat);
      const cutoff = minCutoff + beta * Math.abs(dxHat);
      xHat += smoothingAlpha(cutoff, dt) * (x - xHat);
      tPrev = t;
      xRaw = x;
      return xHat;
    },
    reset() {
      tPrev = null;
    },
  };
}
