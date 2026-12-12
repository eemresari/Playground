// spektrogram/layout.js: Spektrogramın saf yardımcıları (Node'da çalışır, three.js yok). Girdi NaN/Infinity olsa bile çıktı sonludur.
// Operatör core/inputs'u içe aktarmaz (ADR-0016 §2): ham veri `ctx.inputs.audio.raw()` ile gelir (ADR-0028).

import { spektrogramConfig as C } from './config.js';

const fin = (x, d = 0) => (Number.isFinite(x) ? x : d);

/**
 * Süre birikimi: bu karede yazılacak sütun sayısı. `state.acc` kesirli sütunu taşır (dt'den bağımsız ortalama hız).
 * Sonuç [0, maxCols] aralığına kırpılır (sekme uykusundan dönüşte tek karede tamponu doldurmaz); fazlası atılır.
 * @param {{acc:number}} state @param {number} dt sn @param {number} sure ekran süresi (sn) @param {number} cols @param {number} maxCols
 * @returns {number}
 */
export function advanceColumns(state, dt, sure, cols, maxCols = cols) {
  const perSec = cols / Math.max(fin(sure, 1), 1e-3);
  const acc = (Number.isFinite(state.acc) ? state.acc : 0) + Math.max(fin(dt, 0), 0) * perSec;
  const n = Math.min(Math.floor(acc), Math.max(0, Math.floor(fin(maxCols, 0))));
  state.acc = Math.min(acc - n, 1); // kırpılan fazla birikmez
  return n;
}

/**
 * Spektrum (byte, 0..255; kutu k = k x sampleRate / (2 x uzunluk) Hz) -> tek sütun: `data[y x cols + x]`, y = 0..rows-1
 * (0 = alçak frekans, log aralıklı). Her satır ≥ 1 kutu alır (en büyük kutu), `curve` üssü, 0..255'e yuvarlanır.
 * `spectrum` boş/null -> sessiz sütun (sıfır). Dönüş: sütun içindeki en büyük değer (sessizde 0).
 * @param {Uint8Array} data cols x rows @param {number} cols @param {number} rows @param {number} x sütun
 * @param {ArrayLike<number>|null} spectrum @param {number} sampleRate
 * @param {number} [fMinHz] @param {number} [fMaxHz] @param {number} [curve]
 */
export function writeColumn(data, cols, rows, x, spectrum, sampleRate, fMinHz = C.fMinHz, fMaxHz = C.fMaxHz, curve = C.curve) {
  const col = ((Math.floor(fin(x, 0)) % cols) + cols) % cols;
  const m = spectrum ? spectrum.length : 0;
  if (m === 0) {
    for (let y = 0; y < rows; y++) data[y * cols + col] = 0;
    return 0;
  }
  const rate = sampleRate > 0 && Number.isFinite(sampleRate) ? sampleRate : C.fallbackSampleRate;
  const binHz = rate / 2 / m;
  const hiF = Math.min(Math.max(fin(fMaxHz, C.fMaxHz), 2), rate / 2);
  let loF = Math.max(fin(fMinHz, C.fMinHz), 1);
  if (!(hiF > loF)) loF = hiF * 0.5;
  const step = Math.pow(hiF / loF, 1 / rows);
  const cv = curve > 0 && Number.isFinite(curve) ? curve : 1;
  let peak = 0;
  let eLo = loF;
  for (let y = 0; y < rows; y++) {
    const eHi = y === rows - 1 ? hiF : eLo * step;
    let k0 = Math.floor(eLo / binHz);
    let k1 = Math.ceil(eHi / binHz) - 1;
    if (k1 < k0) k1 = k0; // dar bant: en yakın kutu
    k0 = Math.min(Math.max(k0, 0), m - 1);
    k1 = Math.min(Math.max(k1, k0), m - 1);
    let mx = 0;
    for (let k = k0; k <= k1; k++) {
      const v = fin(spectrum[k], 0);
      if (v > mx) mx = v;
    }
    const q = Math.round(Math.pow(Math.min(mx, 255) / 255, cv) * 255);
    data[y * cols + col] = q;
    if (q > peak) peak = q;
    eLo = eHi;
  }
  return peak;
}

/**
 * Palet arama dokusunu (RGBA, n x 1) durak listesinden doldurur: doğrusal ara değer, alfa 255.
 * @param {Uint8Array|Uint8ClampedArray} out en az 4 x n @param {number} n
 * @param {Array<[number, number[]]>} stops konuma göre artan
 */
export function buildPalette(out, n, stops) {
  const last = stops.length - 1;
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0;
    let s = 0;
    while (s < last - 1 && t > stops[s + 1][0]) s++;
    const [p0, c0] = stops[Math.min(s, last)];
    const [p1, c1] = stops[Math.min(s + 1, last)];
    const k = p1 > p0 ? Math.min(Math.max((t - p0) / (p1 - p0), 0), 1) : 0;
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(c0[c] + (c1[c] - c0[c]) * k);
    out[i * 4 + 3] = 255;
  }
  return out;
}
