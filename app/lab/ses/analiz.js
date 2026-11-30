// analiz.js: D1 saf ses analizi (DOM/Web Audio yok; Node'da Vitest ve tarayıcıda sayfa aynı kodu kullanır).
//   - Meyda.extract (Float32Array) ile kare kare öznitelik
//   - kendi öznitelikler (AnalyserNode yedeği): RMS, centroid, bant enerjileri
//   - RMS dizisi → baskın frekans (DFT taraması), tepe sayısı
import Meyda from 'meyda';
import { summarize } from '../_shared/stats.js';
import { ses } from './config.js';

/** Meyda'nın genel durumunu ayarlar (tekil nesne: sampleRate AudioContext'ten okunmaz, elle verilir). */
export function configureMeyda({ bufferSize, sampleRate, windowing } = ses.frame) {
  Meyda.bufferSize = bufferSize;
  Meyda.sampleRate = sampleRate;
  Meyda.windowingFunction = windowing;
  return Meyda;
}

export { Meyda };

/** Kare kare dilimler: hop adımıyla bufferSize uzunluğunda görünümler (kopya yok). */
export function* frames(samples, bufferSize, hopSize) {
  for (let o = 0; o + bufferSize <= samples.length; o += hopSize) yield samples.subarray(o, o + bufferSize);
}

/** Zaman alanı RMS (kendi yol; pencere yok). */
export function rmsOf(frame) {
  let s = 0;
  for (let i = 0; i < frame.length; i++) s += frame[i] * frame[i];
  return Math.sqrt(s / frame.length);
}

/**
 * Genlik spektrumundan (doğrusal, bin sayısı = N/2) centroid (Hz) ve bant enerjileri.
 * Meyda'nın spectralCentroid'i bin indeksi birimindedir (Hz değil); Hz = bin × sampleRate / bufferSize.
 * @param {ArrayLike<number>} amp  doğrusal genlik, bin k = k × sampleRate / (2 × amp.length) Hz
 */
export function spectrumFeatures(amp, sampleRate, bands = ses.bands) {
  const n = amp.length;
  const binHz = sampleRate / (2 * n);
  let num = 0;
  let den = 0;
  for (let k = 0; k < n; k++) {
    num += k * amp[k];
    den += amp[k];
  }
  const out = { centroidHz: den > 0 ? (num / den) * binHz : 0, bands: {} };
  for (const [name, [lo, hi]] of Object.entries(bands)) {
    let e = 0;
    for (let k = Math.ceil(lo / binHz); k < n && k * binHz < hi; k++) e += amp[k] * amp[k];
    out.bands[name] = e;
  }
  return out;
}

/**
 * Spektral flux (kendi): iki ardışık genlik spektrumu arasındaki yarım dalga düzeltilmiş artış toplamı.
 * BULGU (meyda 5.6.3): Meyda'nın spectralFlux'ı kullanılamaz. Zaman alanındaki pencereli sinyale bakar (spektruma değil),
 * döngü indeksi negatiftir (undefined → NaN) ve bildirimsiz global `x` kullanır (ES modülü/katı kipte ReferenceError).
 */
export function spectralFluxOf(amp, prevAmp) {
  let sf = 0;
  const n = Math.min(amp.length, prevAmp.length);
  for (let k = 0; k < n; k++) {
    const d = amp[k] - prevAmp[k];
    if (d > 0) sf += d;
  }
  return sf;
}

/** AnalyserNode.getFloatFrequencyData (dB) → doğrusal genlik (yerinde değil, yeni dizi). */
export function dbToLinear(db, out = new Float32Array(db.length)) {
  for (let i = 0; i < db.length; i++) out[i] = Number.isFinite(db[i]) ? 10 ** (db[i] / 20) : 0;
  return out;
}

/**
 * Tüm örnekleri Meyda.extract ile işler. Dönen seriler hop başına bir değer; blockMs her blok için extract süresi.
 * @returns {{ blocks:number, rateHz:number, series:Record<string,Float32Array>, spectrumFeatures:{centroidHz:Float32Array,bas:Float32Array,orta:Float32Array,tiz:Float32Array}, blockMs:number[] }}
 */
export function extractMeyda(samples, cfg = ses.frame, now = () => performance.now()) {
  configureMeyda(cfg);
  const names = cfg.features.filter((n) => n !== 'spectralFlux'); // Meyda'nın spectralFlux'ı kullanılamaz (aşağıda)
  const scalar = names.filter((n) => n !== 'amplitudeSpectrum');
  const count = Math.floor((samples.length - cfg.bufferSize) / cfg.hopSize) + 1;
  const series = Object.fromEntries([...scalar, 'spectralFlux'].map((n) => [n, new Float32Array(count)]));
  const sf = { centroidHz: new Float32Array(count), bas: new Float32Array(count), orta: new Float32Array(count), tiz: new Float32Array(count) };
  const blockMs = [];
  let prevAmp = null;
  let i = 0;
  for (const f of frames(samples, cfg.bufferSize, cfg.hopSize)) {
    const t0 = now();
    const r = Meyda.extract(names, f); // spectralFlux Meyda'dan alınmaz (bozuk, bkz. spectralFluxOf)
    blockMs.push(now() - t0);
    for (const n of scalar) series[n][i] = r[n] ?? 0;
    series.spectralFlux[i] = prevAmp ? spectralFluxOf(r.amplitudeSpectrum, prevAmp) : 0;
    prevAmp = Float32Array.from(r.amplitudeSpectrum);
    const s = spectrumFeatures(r.amplitudeSpectrum, cfg.sampleRate);
    sf.centroidHz[i] = s.centroidHz;
    sf.bas[i] = s.bands.bas;
    sf.orta[i] = s.bands.orta;
    sf.tiz[i] = s.bands.tiz;
    i++;
  }
  return { blocks: i, rateHz: cfg.sampleRate / cfg.hopSize, series, spectrumFeatures: sf, blockMs };
}

/** Yalnız kendi öznitelikler (RMS, zaman alanı): Meyda'sız yedek yol. */
export function extractOwnRms(samples, cfg = ses.frame, now = () => performance.now()) {
  const count = Math.floor((samples.length - cfg.bufferSize) / cfg.hopSize) + 1;
  const rms = new Float32Array(count);
  const blockMs = [];
  let i = 0;
  for (const f of frames(samples, cfg.bufferSize, cfg.hopSize)) {
    const t0 = now();
    rms[i++] = rmsOf(f);
    blockMs.push(now() - t0);
  }
  return { blocks: i, rateHz: cfg.sampleRate / cfg.hopSize, rms, blockMs };
}

/**
 * Dizinin baskın salınım frekansı (Hz): ortalama çıkar, Hann pencere, [minHz, maxHz] aralığında DFT taraması.
 * @returns {{ hz:number, magnitude:number }}
 */
export function dominantFrequency(series, rateHz, { minHz, maxHz, stepHz } = ses.dominant) {
  const n = series.length;
  let m = 0;
  for (let i = 0; i < n; i++) m += series[i];
  m /= n;
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = (series[i] - m) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  let best = { hz: NaN, magnitude: -1 };
  for (let f = minHz; f <= maxHz + 1e-9; f += stepHz) {
    const w = (2 * Math.PI * f) / rateHz;
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i++) {
      re += x[i] * Math.cos(w * i);
      im -= x[i] * Math.sin(w * i);
    }
    const mag = Math.hypot(re, im);
    if (mag > best.magnitude) best = { hz: f, magnitude: mag };
  }
  return best;
}

/** Yerel tepeler: eşik = max × thresholdRatio, tepeler arası en az minDistanceMs. İndeks dizisi. */
export function findPeaks(series, rateHz, { thresholdRatio, minDistanceMs } = ses.peaks) {
  let max = 0;
  for (const v of series) if (v > max) max = v;
  const thr = max * thresholdRatio;
  const minDist = Math.ceil((minDistanceMs / 1000) * rateHz);
  const peaks = [];
  for (let i = 1; i < series.length - 1; i++) {
    if (series[i] < thr || series[i] < series[i - 1] || series[i] <= series[i + 1]) continue;
    const last = peaks[peaks.length - 1];
    if (last !== undefined && i - last < minDist) {
      if (series[i] > series[last]) peaks[peaks.length - 1] = i; // yakın iki tepeden büyüğü
      continue;
    }
    peaks.push(i);
  }
  return peaks;
}

/** Tepe indekslerinden medyan aralık (ms) ve BPM (60000 / aralık). */
export function intervalBpm(peakIdx, rateHz) {
  if (peakIdx.length < 2) return { medianMs: NaN, bpm: NaN };
  const d = [];
  for (let i = 1; i < peakIdx.length; i++) d.push(((peakIdx[i] - peakIdx[i - 1]) / rateHz) * 1000);
  const s = summarize(d);
  return { medianMs: s.p50, bpm: 60_000 / s.p50 };
}

/** Süre dizisi özeti (ms). */
export const msSummary = (arr) => summarize(arr);

/** Düzensiz örnekli seri (zaman ms, değer): eşik üstü yerel tepe sayısı ve zamanları (rAF ile AnalyserNode yoklaması için). */
export function timedPeaks(times, values, { thresholdRatio, minDistanceMs } = ses.peaks) {
  let max = 0;
  for (const v of values) if (v > max) max = v;
  const thr = max * thresholdRatio;
  const out = [];
  for (let i = 1; i < values.length - 1; i++) {
    if (values[i] < thr || values[i] < values[i - 1] || values[i] <= values[i + 1]) continue;
    const last = out[out.length - 1];
    if (last !== undefined && times[i] - times[last] < minDistanceMs) {
      if (values[i] > values[last]) out[out.length - 1] = i;
      continue;
    }
    out.push(i);
  }
  return out.map((i) => times[i]);
}
