// stats.js — HTML Kaynak ölçüm yardımcıları (saf; Node'da birim testlenir).

/**
 * Yüzdelik (doğrusal enterpolasyon). values sıralı olmak zorunda değil. Boş dizi → NaN.
 * @param {number[]} values
 * @param {number} p 0..100
 */
export function percentile(values, p) {
  const n = values.length;
  if (!n) return NaN;
  const s = Float64Array.from(values).sort();
  if (n === 1) return s[0];
  const pos = (Math.min(100, Math.max(0, p)) / 100) * (n - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

/** @param {number[]} values */
export function summarize(values) {
  const n = values.length;
  if (!n) return { n: 0, p50: NaN, p95: NaN, mean: NaN, max: NaN };
  let sum = 0;
  let max = -Infinity;
  for (const v of values) {
    sum += v;
    if (v > max) max = v;
  }
  return { n, p50: percentile(values, 50), p95: percentile(values, 95), mean: sum / n, max };
}
