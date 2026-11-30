// stats.js: yüzdelik ve özet istatistikler. Saf mantık (DOM/GPU yok), Vitest ile test edilir.

/** Doğrusal aradeğerlemeli yüzdelik (p: 0..100). Boş dizi → NaN. */
export function percentile(values, p) {
  const n = values.length;
  if (!n) return NaN;
  const a = Float64Array.from(values).sort();
  if (n === 1) return a[0];
  const pos = (Math.min(100, Math.max(0, p)) / 100) * (n - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}

export function mean(values) {
  if (!values.length) return NaN;
  let s = 0;
  for (const v of values) s += v;
  return s / values.length;
}

/** Popülasyon standart sapması. */
export function std(values) {
  if (!values.length) return NaN;
  const m = mean(values);
  let s = 0;
  for (const v of values) s += (v - m) * (v - m);
  return Math.sqrt(s / values.length);
}

/** { n, min, max, mean, p50, p95, p99 } (boş dizide alanlar NaN, n = 0). */
export function summarize(values) {
  const n = values.length;
  if (!n) return { n: 0, min: NaN, max: NaN, mean: NaN, p50: NaN, p95: NaN, p99: NaN };
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { n, min, max, mean: mean(values), p50: percentile(values, 50), p95: percentile(values, 95), p99: percentile(values, 99) };
}
