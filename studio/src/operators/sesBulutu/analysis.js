// sesBulutu/analysis.js: Ses Bulutu'nun saf ses analizi (Node'da çalışır, three.js yok). Kare başı bir kez çağrılır, ayırma yapmaz.
// Girdi: raw() ({ spectrum: Uint8Array 0..255, sampleRate }) ve frame() ({ level, onset, ... }) ya da null (ses yok).
// Çıktı: log-frekans bantları [0,1] (zarf: hızlı saldırı, yavaş bırakma), bas/orta/tiz ortalamaları ve tek karelik vuruş gücü.
// Operatör core/inputs'u içe aktarmaz (ADR-0016 §2); bant eşleme audioViz/layout.js binSpectrum'dan uyarlandı (klasörler arası içe aktarma yok).

import { sesBulutuConfig as C } from './config.js';

const fin = (x, d = 0) => (Number.isFinite(x) ? x : d);
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

/**
 * Spektrum → `out.length` log-frekans bant [0,1] (kutuların maksimumu / 255, `curve` üssü). Boş/geçersiz → 0.
 * @param {ArrayLike<number> | null} spectrum @param {number} sampleRate @param {Float32Array} out
 */
export function logBands(spectrum, sampleRate, out, fMinHz = C.fMinHz, fMaxHz = C.fMaxHz, curve = C.curve) {
  const n = out.length;
  const m = spectrum ? spectrum.length : 0;
  if (m === 0 || n === 0) return out.fill(0);
  const rate = sampleRate > 0 && Number.isFinite(sampleRate) ? sampleRate : C.fallbackSampleRate;
  const binHz = rate / 2 / m;
  const hiF = Math.min(Math.max(fMaxHz, 2), rate / 2);
  let loF = Math.max(fMinHz, 1);
  if (!(hiF > loF)) loF = hiF * 0.5;
  const step = Math.pow(hiF / loF, 1 / n);
  let eLo = loF;
  for (let j = 0; j < n; j++) {
    const eHi = j === n - 1 ? hiF : eLo * step;
    let k0 = Math.ceil(eLo / binHz);
    let k1 = Math.ceil(eHi / binHz) - 1;
    if (k1 < k0) k0 = k1 = Math.round(Math.sqrt(eLo * eHi) / binHz);
    k0 = clamp(k0, 0, m - 1);
    k1 = clamp(k1, k0, m - 1);
    let mx = 0;
    for (let k = k0; k <= k1; k++) {
      const v = fin(spectrum[k], 0);
      if (v > mx) mx = v;
    }
    out[j] = Math.pow(clamp(mx / 255, 0, 1), curve);
    eLo = eHi;
  }
  return out;
}

const mean = (a, i0, i1) => {
  let s = 0;
  for (let i = i0; i < i1; i++) s += a[i];
  return i1 > i0 ? s / (i1 - i0) : 0;
};

/**
 * Kalıcı analiz durumu. `update(raw, frame, dt, { tepki, yumusatma })` her kare; dönüş nesnesi yeniden kullanılır.
 * @param {number} [bins]
 */
export function createAnalysis(bins = C.bins) {
  const target = new Float32Array(bins);
  const bands = new Float32Array(bins);
  const K = C.kick;
  const out = { bands, bass: 0, mid: 0, treble: 0, level: 0, kick: 0, live: false };
  let avg = 0;
  let since = Infinity;
  let prevOnset = 0;
  let peak = C.agc.floor;
  let armed = true; // histerezis: tetikten sonra enerji eşiğin altına inene dek yeniden tetiklemez (uzun bas notası)

  return {
    out,
    reset() {
      bands.fill(0);
      avg = 0;
      since = Infinity;
      prevOnset = 0;
      peak = C.agc.floor;
      armed = true;
      Object.assign(out, { bass: 0, mid: 0, treble: 0, level: 0, kick: 0, live: false });
    },
    /**
     * @param {{ spectrum?: ArrayLike<number>, sampleRate?: number } | null} raw
     * @param {{ level?: number, onset?: number } | null} frame
     * @param {number} dt @param {{ tepki: number, yumusatma: number }} p
     */
    update(raw, frame, dt, p) {
      const step = clamp(fin(dt, 0), 0, C.maxDt);
      const gain = Math.max(0, fin(p.tepki, 1));
      const live = !!(raw && raw.spectrum && raw.spectrum.length);
      out.live = live;
      if (live) {
        logBands(raw.spectrum, raw.sampleRate, target);
        let mx = 0;
        for (let i = 0; i < bins; i++) if (target[i] > mx) mx = target[i];
        const kP = 1 - Math.exp(-step / (mx > peak ? C.agc.attackSec : C.agc.releaseSec));
        peak += (mx - peak) * kP;
        const norm = Math.max(peak, C.agc.floor);
        const lo = 1 - C.agc.range;
        for (let i = 0; i < bins; i++) target[i] = clamp(Math.pow(clamp((target[i] / norm - lo) / C.agc.range, 0, 1), C.agc.exp) * gain, 0, 1);
      } else target.fill(0);

      const rel = C.releaseSec * (0.2 + 1.6 * clamp(fin(p.yumusatma, 0.5), 0, 1));
      const kA = 1 - Math.exp(-step / C.attackSec);
      const kR = 1 - Math.exp(-step / rel);
      for (let i = 0; i < bins; i++) {
        const t = target[i];
        const b = fin(bands[i], 0);
        bands[i] = b + (t - b) * (t > b ? kA : kR);
      }

      const iB = Math.max(1, Math.round(bins * C.bassEnd));
      const iM = Math.max(iB + 1, Math.round(bins * C.midEnd));
      out.bass = mean(bands, 0, iB);
      out.mid = mean(bands, iB, iM);
      out.treble = mean(bands, iM, bins);
      out.level = live ? clamp(fin(frame?.level, mean(bands, 0, bins)) * gain, 0, 1) : 0;

      // Vuruş: anlık bas (zarfsız hedef) yavaş ortalamayı aşınca ya da onset yükselen kenarı. Tek kare güç.
      const e = live ? mean(target, 0, iB) : 0;
      since += step;
      let kick = 0;
      const above = e > K.minEnergy && e > avg * K.ratio;
      if (!above) armed = true;
      if (live && since >= K.refractorySec) {
        if (above && armed) {
          kick = clamp((e - avg) * K.gain + 0.25, 0, K.max);
          armed = false;
        }
        const on = fin(frame?.onset, 0);
        if (on >= K.onsetThreshold && prevOnset < K.onsetThreshold) kick = Math.max(kick, clamp(on, 0, K.max));
        if (kick > 0) since = 0;
      }
      prevOnset = fin(frame?.onset, 0);
      avg += (e - avg) * (1 - Math.exp(-step / K.avgSec));
      out.kick = kick;
      return out;
    },
  };
}
