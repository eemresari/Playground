// audio-sim.js: Node'da AnalyserNode benzetimi (test yardımcısı). Fikstür örnekleri (bas-2hz: 48 kHz, 10 s, 2 Hz'de
// 60 Hz bas darbesi) ve getByteFrequencyData (Blackman pencere, dB → bayt) üretir. Gerçek AnalyserNode değildir;
// öznitelik doğruluğunun saf katmanda ölçülmesi içindir.

export const fixtureSpec = {
  sampleRate: 48_000, seconds: 10, carrierHz: 60, beatHz: 2, offsetMs: 100,
  attackMs: 3, decayTauMs: 40, burstMs: 150, amplitude: 0.8,
};

/** Float32 örnekler (-1..1): make-test-audio ile aynı darbe modeli. */
export function renderFixture(spec = fixtureSpec) {
  const { sampleRate, seconds, carrierHz, beatHz, offsetMs, attackMs, decayTauMs, burstMs, amplitude } = spec;
  const n = Math.round(sampleRate * seconds);
  const out = new Float32Array(n);
  const period = sampleRate / beatHz;
  const offset = (offsetMs / 1000) * sampleRate;
  const burst = Math.round((burstMs / 1000) * sampleRate);
  const attack = (attackMs / 1000) * sampleRate;
  const tau = (decayTauMs / 1000) * sampleRate;
  for (let k = 0; ; k++) {
    const start = Math.round(offset + k * period);
    if (start >= n) break;
    for (let j = 0; j < burst && start + j < n; j++) {
      out[start + j] = Math.sin((2 * Math.PI * carrierHz * j) / sampleRate) * Math.min(1, j / attack) * Math.exp(-j / tau) * amplitude;
    }
  }
  return out;
}

export function sine(hz, sampleRate, n, amplitude = 0.5) {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.sin((2 * Math.PI * hz * i) / sampleRate) * amplitude;
  return out;
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

/** samples[end - fftSize, end) penceresinin getByteFrequencyData karşılığı (smoothing 0). */
export function byteSpectrum(samples, end, fftSize, { minDb, maxDb }) {
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  const a = 0.16;
  for (let i = 0; i < fftSize; i++) {
    const idx = end - fftSize + i;
    const w = 0.5 * (1 - a) - 0.5 * Math.cos((2 * Math.PI * i) / fftSize) + 0.5 * a * Math.cos((4 * Math.PI * i) / fftSize);
    re[i] = idx >= 0 && idx < samples.length ? samples[idx] * w : 0;
  }
  fft(re, im);
  const out = new Uint8Array(fftSize / 2);
  for (let k = 0; k < out.length; k++) {
    const mag = Math.hypot(re[k], im[k]) / fftSize;
    const db = 20 * Math.log10(Math.max(mag, 1e-12));
    out[k] = Math.max(0, Math.min(255, Math.floor((255 * (db - minDb)) / (maxDb - minDb))));
  }
  return out;
}

/** Tüm örnekleri `fps` karesiyle gez: her karede { t, bytes, rms }. */
export function* analyserFrames(samples, sampleRate, fftSize, fps, db) {
  const step = sampleRate / fps;
  for (let end = fftSize; end <= samples.length; end += step) {
    const e = Math.round(end);
    yield { t: e / sampleRate, bytes: byteSpectrum(samples, e, fftSize, db), window: samples.subarray(e - fftSize, e) };
  }
}

/** Dizinin baskın frekansı (Hann pencereli DFT taraması). */
export function dominantFrequency(series, rateHz, { minHz = 0.5, maxHz = 10, stepHz = 0.01 } = {}) {
  const n = series.length;
  const m = series.reduce((s, v) => s + v, 0) / n;
  const x = Float64Array.from(series, (v, i) => (v - m) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1))));
  let best = { hz: NaN, magnitude: -1 };
  for (let f = minHz; f <= maxHz + 1e-9; f += stepHz) {
    const w = (2 * Math.PI * f) / rateHz;
    let re = 0, im = 0;
    for (let i = 0; i < n; i++) { re += x[i] * Math.cos(w * i); im -= x[i] * Math.sin(w * i); }
    const mag = Math.hypot(re, im);
    if (mag > best.magnitude) best = { hz: f, magnitude: mag };
  }
  return best;
}

/** Yerel tepeler (eşik = max × oran, tepeler arası en az minDistanceSec). İndeks dizisi. */
export function findPeaks(series, rateHz, { thresholdRatio = 0.5, minDistanceSec = 0.25 } = {}) {
  let max = 0;
  for (const v of series) if (v > max) max = v;
  const thr = max * thresholdRatio;
  const minDist = Math.ceil(minDistanceSec * rateHz);
  const peaks = [];
  for (let i = 1; i < series.length - 1; i++) {
    if (series[i] < thr || series[i] < series[i - 1] || series[i] <= series[i + 1]) continue;
    const last = peaks[peaks.length - 1];
    if (last !== undefined && i - last < minDist) {
      if (series[i] > series[last]) peaks[peaks.length - 1] = i;
      continue;
    }
    peaks.push(i);
  }
  return peaks;
}
