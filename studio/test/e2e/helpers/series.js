// Seri analizi (F7 T6): düzensiz örnekli zaman serisi için baskın frekans (DFT taraması) ve tepe bulma.
// legacy/app/lab/ses/analiz.js `dominantFrequency` / `findPeaks` / `timedPeaks` uyarlaması. Headless Chromium'da rAF
// ~30 Hz ve düzensiz olabildiği için örnekler gerçek zamanla (ms) birlikte verilir; DFT düzensiz zamanlarla hesaplanır.
import { e2e } from '../e2e.config.js';

/**
 * Ortalaması çıkarılmış, Hann pencereli, düzensiz zamanlı DFT taraması.
 * @param {number[]} times ms (artan)
 * @param {number[]} values
 * @returns {{ hz:number, magnitude:number }}
 */
export function dominantFrequency(times, values, { minHz, maxHz, stepHz } = e2e.signals.dominant) {
  const n = values.length;
  if (n < 4) return { hz: NaN, magnitude: -1 };
  let mean = 0;
  for (const v of values) mean += v;
  mean /= n;
  const t0 = times[0];
  const span = times[n - 1] - t0;
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = (values[i] - mean) * (0.5 - 0.5 * Math.cos((2 * Math.PI * (times[i] - t0)) / span));
  let best = { hz: NaN, magnitude: -1 };
  for (let f = minHz; f <= maxHz + 1e-9; f += stepHz) {
    const w = 2 * Math.PI * f / 1000;
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i++) {
      const a = w * (times[i] - t0);
      re += x[i] * Math.cos(a);
      im -= x[i] * Math.sin(a);
    }
    const mag = Math.hypot(re, im);
    if (mag > best.magnitude) best = { hz: f, magnitude: mag };
  }
  return best;
}

/** Yerel tepeler (eşik = max × thresholdRatio, tepeler arası ≥ minDistanceMs; yakın ikiden büyüğü). Dönen: indeks dizisi. */
export function findPeaks(times, values, { thresholdRatio, minDistanceMs } = e2e.signals.peaks) {
  let max = -Infinity;
  for (const v of values) if (v > max) max = v;
  const min = Math.min(...values);
  const thr = min + (max - min) * thresholdRatio; // dip taşınmış eşik: değerler 0'dan başlamak zorunda değil
  const peaks = [];
  for (let i = 1; i < values.length - 1; i++) {
    // plato çift sayımı (yinelenen örnek): >= solda, > sağda
    if (values[i] < thr || values[i] < values[i - 1] || values[i] <= values[i + 1]) continue;
    const last = peaks[peaks.length - 1];
    if (last !== undefined && times[i] - times[last] < minDistanceMs) {
      if (values[i] > values[last]) peaks[peaks.length - 1] = i;
      continue;
    }
    peaks.push(i);
  }
  return peaks;
}

/** Tepe − dip. */
export const swing = (values) => Math.max(...values) - Math.min(...values);
