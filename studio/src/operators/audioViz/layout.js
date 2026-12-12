// audioViz/layout.js: Ses görselleştiricinin saf biçimlendirme yardımcıları (Node'da çalışır, three.js yok).
// Hepsi Float32Array'i yerinde yazar; giriş NaN/Infinity olsa bile çıktı sonludur. Konum/döndürme mesh'te
// uygulanır, burada geometri yerelde: merkez orijinde (bar: taban y = 0, x merkezde).
// Operatör core/inputs'u içe aktarmaz (ADR-0016 §2): ham veri `ctx.inputs.audio.raw()` ile gelir.

import { audioVizConfig as C } from './config.js';

const TAU = Math.PI * 2;

const fin = (x, d = 0) => (Number.isFinite(x) ? x : d);
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const pos0 = (x) => Math.max(0, fin(x, 0)); // negatif/NaN/Infinity -> 0 (Infinity: sonlu değil -> 0)

/**
 * Log-frekans bant kenarları: `nBars + 1` değer, fMin'den fMax'a geometrik. fMax Nyquist'e, fMin ≥ 1 Hz'e kırpılır.
 * @param {number} nBars @param {number} sampleRate @param {number} fMinHz @param {number} fMaxHz
 * @param {Float32Array} [out]
 */
export function bandEdges(nBars, sampleRate, fMinHz, fMaxHz, out) {
  const n = Math.max(1, Math.floor(fin(nBars, 1)));
  const edges = out ?? new Float32Array(n + 1);
  const rate = sampleRate > 0 && Number.isFinite(sampleRate) ? sampleRate : C.fallbackSampleRate;
  const hi = Math.min(Math.max(fin(fMaxHz, C.fMaxHz), 2), rate / 2);
  let lo = Math.max(fin(fMinHz, C.fMinHz), 1);
  if (!(hi > lo)) lo = hi * 0.5;
  const step = Math.pow(hi / lo, 1 / n);
  let e = lo;
  for (let j = 0; j <= n; j++) {
    edges[j] = j === n ? hi : e;
    e *= step;
  }
  return edges;
}

/**
 * Spektrum (AnalyserNode byte, 0..255, kutu k = k x sampleRate / (2 x uzunluk) Hz) -> `nBars` bar değeri [0,1].
 * Her bant ≥ 1 kutu içerir (dar bantlar en yakın kutuyu alır); bant değeri = kutuların maksimumu / 255, sonra `curve` üssü.
 * @param {ArrayLike<number>} spectrum @param {number} sampleRate @param {number} nBars
 * @param {number} fMinHz @param {number} fMaxHz @param {number} curve @param {Float32Array} [out]
 * @returns {Float32Array}
 */
export function binSpectrum(spectrum, sampleRate, nBars, fMinHz, fMaxHz, curve, out) {
  let n = Math.max(1, Math.floor(fin(nBars, 1)));
  const res = out ?? new Float32Array(n);
  n = Math.min(n, res.length);
  const m = spectrum ? spectrum.length : 0;
  if (m === 0) {
    res.fill(0, 0, n);
    return res;
  }
  const rate = sampleRate > 0 && Number.isFinite(sampleRate) ? sampleRate : C.fallbackSampleRate;
  const binHz = rate / 2 / m;
  const hiF = Math.min(Math.max(fin(fMaxHz, C.fMaxHz), 2), rate / 2);
  let loF = Math.max(fin(fMinHz, C.fMinHz), 1);
  if (!(hiF > loF)) loF = hiF * 0.5;
  const step = Math.pow(hiF / loF, 1 / n);
  const cv = curve > 0 && Number.isFinite(curve) ? curve : 1;
  let eLo = loF;
  for (let j = 0; j < n; j++) {
    const eHi = j === n - 1 ? hiF : eLo * step;
    let k0 = Math.ceil(eLo / binHz); // kutu merkezi [eLo, eHi) içinde olan kutular
    let k1 = Math.ceil(eHi / binHz) - 1;
    if (k1 < k0) k0 = k1 = Math.round(Math.sqrt(eLo * eHi) / binHz); // dar bant: en yakın kutu
    k0 = clamp(k0, 0, m - 1);
    k1 = clamp(k1, k0, m - 1);
    let mx = 0;
    for (let k = k0; k <= k1; k++) {
      const v = fin(spectrum[k], 0);
      if (v > mx) mx = v;
    }
    res[j] = Math.pow(clamp(mx / 255, 0, 1), cv);
    eLo = eHi;
  }
  return res;
}

/**
 * Dalga formunu `n` noktaya eşit aralıkla alt örnekler (en yakın örnek), [-1,1] kırpılı, NaN -> 0.
 * `n` kaynaktan büyükse örnekler tekrarlanır. Boş kaynak -> sıfırlar.
 * @param {ArrayLike<number>} wave @param {number} n @param {Float32Array} [out]
 */
export function sampleWave(wave, n, out) {
  let cnt = Math.max(1, Math.floor(fin(n, 1)));
  const res = out ?? new Float32Array(cnt);
  cnt = Math.min(cnt, res.length);
  const len = wave ? wave.length : 0;
  if (len === 0) {
    res.fill(0, 0, cnt);
    return res;
  }
  const scale = cnt > 1 ? (len - 1) / (cnt - 1) : 0;
  for (let i = 0; i < cnt; i++) res[i] = clamp(fin(wave[Math.round(i * scale)], 0), -1, 1);
  return res;
}

/**
 * Bar değerlerini zamana bağlı üstel yumuşatır: yükselişte saldırı (hızlı), düşüşte bırakma. `dt`'ye göre kuruludur,
 * yani iki dt/2 adımı bir dt adımıyla aynıdır. Sonuç `out`'a (varsayılan `prev`, yerinde) yazılır ve döner.
 * smoothing 0 -> çıktı = girdi. dt ≤ 0 (ve smoothing > 0) -> durum değişmez.
 * @param {Float32Array} prev önceki durum @param {ArrayLike<number>} next yeni değerler
 * @param {number} smoothing [0,1] @param {number} dt sn @param {number} maxSmoothSec
 * @param {number} [attackRatio] @param {Float32Array} [out]
 */
export function smoothBars(prev, next, smoothing, dt, maxSmoothSec, attackRatio = C.attackRatio, out = prev) {
  const n = Math.min(prev.length, next.length, out.length);
  const tau = clamp(fin(smoothing, 0), 0, 1) * pos0(maxSmoothSec); // bırakma zaman sabiti
  const step = pos0(dt);
  const tauAtk = tau * clamp(fin(attackRatio, 1), 0, 1);
  const kRel = tau > 0 ? 1 - Math.exp(-step / tau) : 1;
  const kAtk = tauAtk > 0 ? 1 - Math.exp(-step / tauAtk) : 1;
  for (let i = 0; i < n; i++) {
    const x = fin(next[i], 0);
    if (tau <= 0) {
      out[i] = x;
      continue;
    }
    const p = fin(prev[i], x); // bozuk durum: girdiye atla
    out[i] = p + (x - p) * (x > p ? kAtk : kRel);
  }
  return out;
}

// --- indeks dizileri (statik, bir kez üretilir) ---

/** Şerit/halka indeksi: `segments` dilim, 6 indeks/dilim. Köşe düzeni 2i, 2i+1 (alt/iç, üst/dış); saat yönünün tersi (CCW). */
export function ribbonIndices(segments) {
  const s = Math.max(1, Math.floor(fin(segments, 1)));
  const idx = new Uint16Array(6 * s);
  for (let i = 0; i < s; i++) {
    const a = 2 * i;
    idx.set([a, a + 2, a + 1, a + 1, a + 2, a + 3], 6 * i);
  }
  return idx;
}

/** Bar indeksi: `maxBars` bar, 4 köşe (sol-alt, sağ-alt, sağ-üst, sol-üst) ve 6 indeks/bar; CCW. */
export function barIndices(maxBars) {
  const b = Math.max(1, Math.floor(fin(maxBars, 1)));
  const idx = new Uint16Array(6 * b);
  for (let i = 0; i < b; i++) {
    const v = 4 * i;
    idx.set([v, v + 1, v + 2, v, v + 2, v + 3], 6 * i);
  }
  return idx;
}

/** Şerit/halka köşe sayısı (dilim sayısı N için 2(N+1)). */
export const ribbonVertexCount = (segments) => 2 * (segments + 1);

// --- geometri yazıcıları ---

/**
 * Yatay polyline şerit. `values`: N+1 örnek, [-1,1] (dalga formu); y = değer x height x gain; şerit `thickness` kalınlığında,
 * yerel normal doğrultusunda. Köşe düzeni 2i (alt), 2i+1 (üst). Merkez orijinde.
 * @param {Float32Array} positions xyz, en az 2(N+1) x 3
 * @param {ArrayLike<number>} values
 * @param {{width:number,height:number,thickness:number,gain:number,count?:number}} p count: kullanılan örnek sayısı N+1 (varsayılan values.length; subarray gerekmez)
 * @returns {number} yazılan köşe sayısı (2(N+1)); N < 1 ise 0
 */
export function fillRibbon(positions, values, { width, height, thickness, gain, count }) {
  const n = Math.min(count ?? values.length, values.length) - 1;
  if (n < 1 || positions.length < 6 * (n + 1)) return 0;
  const w = pos0(width);
  const amp = fin(height, 0) * fin(gain, 0);
  const half = pos0(thickness) / 2;
  const py = (i) => fin(values[i], 0) * amp;
  for (let i = 0; i <= n; i++) {
    const x = (i / n - 0.5) * w;
    const y = py(i);
    // teğet: merkezi fark (uçlarda tek yönlü)
    const i0 = i === 0 ? 0 : i - 1;
    const i1 = i === n ? n : i + 1;
    const dx = ((i1 - i0) / n) * w;
    const dy = py(i1) - py(i0);
    const len = Math.hypot(dx, dy);
    const nx = len > C.epsilon ? -dy / len : 0;
    const ny = len > C.epsilon ? dx / len : 1; // dejenere: dikey normal
    const o = 6 * i;
    positions[o] = x - nx * half;
    positions[o + 1] = y - ny * half;
    positions[o + 2] = 0;
    positions[o + 3] = x + nx * half;
    positions[o + 4] = y + ny * half;
    positions[o + 5] = 0;
  }
  return 2 * (n + 1);
}

/**
 * Dikdörtgen sütunlar, tabandan (y = 0) yukarı, x merkezde. Bar yüksekliği = thickness + max(değer,0) x height x gain
 * (en alçak bar thickness). `bars` [1, maxBars] aralığına kırpılır; kullanılmayan köşeler (0,0,0) (dejenere).
 * Köşe düzeni bar başına: sol-alt, sağ-alt, sağ-üst, sol-üst.
 * @param {Float32Array} positions xyz, en az 4 x maxBars x 3
 * @param {ArrayLike<number>} values en az `bars` değer, [0,1]
 * @param {{bars:number,maxBars:number,width:number,height:number,thickness:number,gain:number,gap:number}} p
 * @returns {{vertexCount:number,indexCount:number}} kullanılan köşe ve indeks sayısı (setDrawRange için)
 */
export function fillBars(positions, values, { bars, maxBars, width, height, thickness, gain, gap }) {
  const cap = Math.max(1, Math.min(Math.floor(fin(maxBars, 1)), Math.floor(positions.length / 12)));
  const b = clamp(Math.floor(fin(bars, 1)), 1, cap);
  const w = pos0(width);
  const slot = w / b;
  const barW = slot * (1 - clamp(fin(gap, 0), 0, C.maxGap));
  const amp = fin(height, 0) * fin(gain, 0);
  const th = pos0(thickness);
  for (let i = 0; i < b; i++) {
    const v = i < values.length ? Math.max(fin(values[i], 0), 0) : 0;
    const top = Math.max(th + v * amp, 0);
    const cx = (i + 0.5) * slot - w / 2;
    const x0 = cx - barW / 2;
    const x1 = cx + barW / 2;
    const o = 12 * i;
    positions[o] = x0;
    positions[o + 1] = 0;
    positions[o + 2] = 0;
    positions[o + 3] = x1;
    positions[o + 4] = 0;
    positions[o + 5] = 0;
    positions[o + 6] = x1;
    positions[o + 7] = top;
    positions[o + 8] = 0;
    positions[o + 9] = x0;
    positions[o + 10] = top;
    positions[o + 11] = 0;
  }
  positions.fill(0, 12 * b, 12 * cap);
  return { vertexCount: 4 * b, indexCount: 6 * b };
}

/**
 * Kapalı halka şeridi: tepeden başlayıp saat yönünde, yarıçap = width/2 + değer x height x gain (≥ 0), radyal `thickness`
 * kalınlığında. `values`: N+1 örnek; son kesit ilkine eşitlenir (kapalı, çakışık), values[N] kullanılmaz. Köşe düzeni 2i (iç), 2i+1 (dış).
 * @param {Float32Array} positions xyz, en az 2(N+1) x 3
 * @param {ArrayLike<number>} values
 * @param {{width:number,height:number,thickness:number,gain:number,count?:number}} p width: çap; count: kullanılan örnek sayısı N+1 (varsayılan values.length)
 * @returns {number} yazılan köşe sayısı (2(N+1)); N < 1 ise 0
 */
export function fillRing(positions, values, { width, height, thickness, gain, count }) {
  const n = Math.min(count ?? values.length, values.length) - 1;
  if (n < 1 || positions.length < 6 * (n + 1)) return 0;
  const r0 = pos0(width) / 2;
  const amp = fin(height, 0) * fin(gain, 0);
  const half = pos0(thickness) / 2;
  for (let i = 0; i <= n; i++) {
    const k = i === n ? 0 : i; // son kesit = ilk kesit (tam çakışık)
    const ang = (k / n) * TAU;
    const s = Math.sin(ang);
    const c = Math.cos(ang);
    const r = Math.max(r0 + fin(values[k], 0) * amp, 0);
    const rIn = Math.max(r - half, 0);
    const rOut = r + half;
    const o = 6 * i;
    positions[o] = rIn * s;
    positions[o + 1] = rIn * c;
    positions[o + 2] = 0;
    positions[o + 3] = rOut * s;
    positions[o + 4] = rOut * c;
    positions[o + 5] = 0;
  }
  return 2 * (n + 1);
}

/**
 * Dairesel çubuklar (radyal): merkezden dışa `bars` çubuk, tepeden başlayıp saat yönünde. İç yarıçap = width/2;
 * çubuk uzunluğu = max(değer,0) x height x gain (sessizde 0: çubuk iç çembere çöker). Çubuğun teğetsel genişliği
 * iç çember yayı x (1 - gap). `fillBars` ile aynı köşe düzeni ve indeks dizisi (sol-alt, sağ-alt, sağ-üst, sol-üst;
 * "alt" = iç yarıçap). `bars` [1, maxBars] aralığına kırpılır; kullanılmayan köşeler (0,0,0).
 * @param {Float32Array} positions xyz, en az 4 x maxBars x 3
 * @param {ArrayLike<number>} values en az `bars` değer, [0,1]
 * @param {{bars:number,maxBars:number,width:number,height:number,gain:number,gap:number}} p width: iç çember çapı
 * @returns {{vertexCount:number,indexCount:number}} setDrawRange için
 */
export function fillRadial(positions, values, { bars, maxBars, width, height, gain, gap }) {
  const cap = Math.max(1, Math.min(Math.floor(fin(maxBars, 1)), Math.floor(positions.length / 12)));
  const b = clamp(Math.floor(fin(bars, 1)), 1, cap);
  const r0 = pos0(width) / 2;
  const halfW = ((TAU * r0) / b) * (1 - clamp(fin(gap, 0), 0, C.maxGap)) / 2; // teğetsel yarı genişlik
  const amp = fin(height, 0) * fin(gain, 0);
  for (let i = 0; i < b; i++) {
    const v = i < values.length ? Math.max(fin(values[i], 0), 0) : 0;
    const r1 = r0 + Math.max(v * amp, 0);
    const ang = (i / b) * TAU;
    const s = Math.sin(ang); // radyal birim: (s, c); teğet birim: (c, -s)
    const c = Math.cos(ang);
    const o = 12 * i;
    positions[o] = r0 * s - halfW * c;
    positions[o + 1] = r0 * c + halfW * s;
    positions[o + 2] = 0;
    positions[o + 3] = r0 * s + halfW * c;
    positions[o + 4] = r0 * c - halfW * s;
    positions[o + 5] = 0;
    positions[o + 6] = r1 * s + halfW * c;
    positions[o + 7] = r1 * c - halfW * s;
    positions[o + 8] = 0;
    positions[o + 9] = r1 * s - halfW * c;
    positions[o + 10] = r1 * c + halfW * s;
    positions[o + 11] = 0;
  }
  positions.fill(0, 12 * b, 12 * cap);
  return { vertexCount: 4 * b, indexCount: 6 * b };
}
