// audioViz-layout.test.js: audioViz saf biçimlendirme yardımcıları (K102-K105; F9b-2 T55). Node'da, three.js'siz.
import { describe, it, expect } from 'vitest';
import { audioVizConfig as C } from '../../src/operators/audioViz/config.js';
import {
  bandEdges, binSpectrum, sampleWave, smoothBars, ribbonIndices, barIndices, ribbonVertexCount,
  fillRibbon, fillBars, fillRing,
} from '../../src/operators/audioViz/layout.js';

const allFinite = (a) => Array.from(a).every(Number.isFinite);
const SR = 48000;
const M = 1024;

describe('config', () => {
  it('varsayılanlar aralıkta, bars üst sınırı maxBars', () => {
    for (const [k, r] of Object.entries(C.ranges)) {
      expect(C.defaults[k], k).toBeGreaterThanOrEqual(r.min);
      expect(C.defaults[k], k).toBeLessThanOrEqual(r.max);
    }
    expect(C.ranges.bars.max).toBe(C.maxBars);
    expect(C.defaults.bars).toBe(C.defaultBars);
    expect(C.forms.map((f) => f.value)).toEqual(['wave', 'bars', 'circle']);
    expect(C.data.map((f) => f.value)).toEqual(['auto', 'waveform', 'spectrum']);
    expect(C.defaults.form).toBe('bars');
  });
});

describe('K102 binSpectrum', () => {
  const run = (spec, n = 32, sr = SR) => binSpectrum(spec, sr, n, C.fMinHz, C.fMaxHz, 1);

  it('N bar, hepsi [0,1]', () => {
    const spec = new Uint8Array(M).map((_, i) => (i * 7) % 256);
    const out = run(spec, 40);
    expect(out.length).toBe(40);
    for (const v of out) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('yalnız 1 kHz kutusu dolu: en yüksek bar 1 kHz bandını içeren bar', () => {
    const n = 32;
    const spec = new Uint8Array(M);
    spec[Math.round(1000 / (SR / 2 / M))] = 255;
    const out = run(spec, n);
    const edges = bandEdges(n, SR, C.fMinHz, C.fMaxHz);
    const band = Array.from(edges.slice(0, n)).findIndex((lo, j) => 1000 >= lo && 1000 < edges[j + 1]);
    expect(out.indexOf(Math.max(...out))).toBe(band);
    expect(out[band]).toBe(1);
    expect(out.filter((v) => v > 0).length).toBe(1);
  });

  it('bant kenarları artan ve fMin..fMax içinde (Nyquist kırpılı)', () => {
    const e = bandEdges(24, SR, C.fMinHz, C.fMaxHz);
    expect(e[0]).toBeCloseTo(C.fMinHz, 3);
    expect(e[24]).toBeCloseTo(C.fMaxHz, 1);
    for (let j = 0; j < 24; j++) {
      expect(e[j + 1]).toBeGreaterThan(e[j]);
      expect(Math.sqrt(e[j] * e[j + 1])).toBeGreaterThan(C.fMinHz);
      expect(Math.sqrt(e[j] * e[j + 1])).toBeLessThan(C.fMaxHz);
    }
    expect(bandEdges(8, 8000, C.fMinHz, 16000)[8]).toBe(4000);
  });

  it('bant değeri kutuların maksimumu / 255, curve üssü uygulanır', () => {
    const spec = new Uint8Array(M).fill(51); // bantlarda 0.2
    expect(run(spec, 16)[8]).toBeCloseTo(0.2, 6);
    const c = binSpectrum(spec, SR, 16, C.fMinHz, C.fMaxHz, 0.5);
    expect(c[8]).toBeCloseTo(Math.sqrt(0.2), 5);
  });

  it('boş / sıfır dizi -> hepsi 0', () => {
    expect(Array.from(run(new Uint8Array(0)))).toEqual(new Array(32).fill(0));
    expect(Array.from(run(new Uint8Array(M)))).toEqual(new Array(32).fill(0));
    expect(Array.from(run(null))).toEqual(new Array(32).fill(0));
  });

  it('sampleRate ≠ 48 kHz (ve bozuk) için sonlu; her bant ≥ 1 kutu görür', () => {
    const spec = new Uint8Array(M).fill(255);
    for (const sr of [8000, 22050, 44100, 96000, 0, NaN, -1, Infinity]) {
      const out = run(spec, 64, sr);
      expect(allFinite(out), String(sr)).toBe(true);
      expect(Array.from(out).every((v) => v === 1), `dolu spektrum ${sr}`).toBe(true);
    }
  });

  it('out verilirse yerinde yazılır; bozuk parametreler sonlu', () => {
    const out = new Float32Array(16);
    expect(binSpectrum(new Uint8Array(M).fill(9), SR, 16, C.fMinHz, C.fMaxHz, 1, out)).toBe(out);
    const bad = binSpectrum(new Uint8Array(M).fill(9), SR, NaN, NaN, NaN, NaN);
    expect(allFinite(bad)).toBe(true);
    expect(allFinite(binSpectrum(new Uint8Array(M).fill(9), SR, 8, 5000, 100, 1))).toBe(true); // fMin > fMax
  });
});

describe('K103 sampleWave', () => {
  it('N noktaya eşit aralıkla indirger; uçlar korunur', () => {
    const w = Float32Array.from({ length: 2048 }, (_, i) => i / 2047);
    const o = sampleWave(w, 129);
    expect(o.length).toBe(129);
    expect(o[0]).toBe(0);
    expect(o[128]).toBeCloseTo(1, 6);
    expect(o[64]).toBeCloseTo(0.5, 2);
    for (let i = 1; i < 129; i++) expect(o[i]).toBeGreaterThanOrEqual(o[i - 1]);
  });

  it('[-1,1] kırpılı, NaN/Infinity -> 0', () => {
    const o = sampleWave(Float32Array.from([5, -5, NaN, Infinity, 0.25]), 5);
    expect(Array.from(o)).toEqual([1, -1, 0, 0, 0.25]);
  });

  it('sıfır dizi -> sıfırlar; boş kaynak ve N > uzunluk güvenli', () => {
    expect(Array.from(sampleWave(new Float32Array(2048), 16))).toEqual(new Array(16).fill(0));
    expect(Array.from(sampleWave(new Float32Array(0), 4))).toEqual([0, 0, 0, 0]);
    const o = sampleWave(Float32Array.from([-1, 1]), 9);
    expect(o.length).toBe(9);
    expect(allFinite(o)).toBe(true);
    expect(o[0]).toBe(-1);
    expect(o[8]).toBe(1);
    expect(sampleWave(Float32Array.from([0.5]), 1)[0]).toBe(0.5);
  });
});

describe('K105 smoothBars', () => {
  const S = 0.5;
  const MAX = C.maxSmoothSec;

  it('smoothing 0 -> çıktı = girdi (dt 0 dahil)', () => {
    const next = Float32Array.from([0.1, 0.9, 0.4]);
    for (const dt of [0.016, 0, 1]) {
      const prev = Float32Array.from([1, 0, 0.7]);
      smoothBars(prev, next, 0, dt, MAX);
      expect(Array.from(prev)).toEqual(Array.from(next));
    }
  });

  it('yükselen girdide saldırı, düşende bırakma (saldırı daha hızlı); hedefi aşmaz', () => {
    const up = smoothBars(Float32Array.from([0]), [1], S, 0.05, MAX);
    const down = smoothBars(Float32Array.from([1]), [0], S, 0.05, MAX);
    expect(up[0]).toBeGreaterThan(0);
    expect(up[0]).toBeLessThan(1);
    expect(down[0]).toBeGreaterThan(0);
    expect(down[0]).toBeLessThan(1);
    expect(up[0]).toBeGreaterThan(1 - down[0]); // yükseliş katı ilerlemeden fazla
    expect(smoothBars(Float32Array.from([0.2]), [0.8], S, 1e6, MAX)[0]).toBeCloseTo(0.8, 6);
  });

  it('iki dt/2 adımı ≈ bir dt adımı (≤ 1e-3), iki yönde', () => {
    for (const [p, x] of [[0, 1], [1, 0], [0.3, 0.6]]) {
      const a = smoothBars(Float32Array.from([p]), [x], S, 0.032, MAX);
      const b = Float32Array.from([p]);
      smoothBars(b, [x], S, 0.016, MAX);
      smoothBars(b, [x], S, 0.016, MAX);
      expect(Math.abs(a[0] - b[0])).toBeLessThanOrEqual(1e-3);
    }
  });

  it('dt 0 durumu bozmaz; NaN girdi/durum sonlu; out ayrı diziye yazar', () => {
    const prev = Float32Array.from([0.3, 0.8]);
    smoothBars(prev, [1, 0], S, 0, MAX);
    expect(Array.from(prev).map((v) => +v.toFixed(6))).toEqual([0.3, 0.8]);
    const bad = Float32Array.from([NaN, Infinity]);
    smoothBars(bad, [NaN, 0.5], S, NaN, NaN);
    expect(allFinite(bad)).toBe(true);
    const out = new Float32Array(1);
    const p2 = Float32Array.from([0.5]);
    expect(smoothBars(p2, [0.5], S, 0.016, MAX, undefined, out)).toBe(out);
    expect(p2[0]).toBe(0.5);
  });
});

describe('K104 indeks dizileri', () => {
  it('ribbonIndices / barIndices boyut ve aralık', () => {
    const r = ribbonIndices(C.waveSegments);
    expect(r.length).toBe(6 * C.waveSegments);
    expect(Math.max(...r)).toBe(ribbonVertexCount(C.waveSegments) - 1);
    const b = barIndices(C.maxBars);
    expect(b.length).toBe(6 * C.maxBars);
    expect(Math.max(...b)).toBe(4 * C.maxBars - 1);
  });
});

describe('K104 fillRibbon', () => {
  const N = C.waveSegments;
  const P = { width: 2, height: 0.5, thickness: 0.1, gain: 1 };

  it('köşe sayısı 2(N+1), merkez orijinde, düz dalga thickness kalınlığında yatay şerit', () => {
    const pos = new Float32Array(3 * ribbonVertexCount(N));
    expect(fillRibbon(pos, new Float32Array(N + 1), P)).toBe(2 * (N + 1));
    expect(pos[0]).toBeCloseTo(-1, 6);
    expect(pos[6 * N]).toBeCloseTo(1, 6);
    for (let i = 0; i <= N; i++) {
      expect(pos[6 * i + 1]).toBeCloseTo(-0.05, 6);
      expect(pos[6 * i + 4]).toBeCloseTo(0.05, 6);
    }
  });

  it('değer y yüksekliğini height x gain ile ölçer', () => {
    const v = new Float32Array(N + 1).fill(1);
    const pos = new Float32Array(3 * ribbonVertexCount(N));
    fillRibbon(pos, v, { ...P, gain: 2 });
    expect(pos[1] + pos[4]).toBeCloseTo(2 * 1.0, 5); // iki kenarın ortası = 0,5 x 2
  });

  it('NaN/Infinity girişte ve sıfır boyutta sonlu', () => {
    const pos = new Float32Array(3 * ribbonVertexCount(N));
    const bad = new Float32Array(N + 1).fill(NaN);
    bad[3] = Infinity;
    expect(fillRibbon(pos, bad, { width: NaN, height: Infinity, thickness: NaN, gain: NaN })).toBe(2 * (N + 1));
    expect(allFinite(pos)).toBe(true);
    const v = Float32Array.from({ length: N + 1 }, (_, i) => Math.sin(i));
    for (const z of [{ width: 0 }, { height: 0 }, { thickness: 0 }, { width: 0, height: 0, thickness: 0 }]) {
      fillRibbon(pos, v, { ...P, ...z });
      expect(allFinite(pos), JSON.stringify(z)).toBe(true);
    }
    fillRibbon(pos, v, { ...P, thickness: 0 });
    for (let i = 0; i <= N; i++) expect(pos[6 * i + 1]).toBeCloseTo(pos[6 * i + 4], 6); // dejenere şerit
  });

  it('çok kısa değer dizisi 0 köşe yazar', () => {
    expect(fillRibbon(new Float32Array(6), [0], P)).toBe(0);
  });
});

describe('K104 fillBars', () => {
  const MAXB = C.maxBars;
  const P = { bars: 16, maxBars: MAXB, width: 3.2, height: 1, thickness: 0.05, gain: 1, gap: 0.25 };

  it('4·bars köşe, 6·bars indeks, tabandan yukarı; en alçak bar thickness', () => {
    const pos = new Float32Array(12 * MAXB).fill(9);
    const vals = Float32Array.from({ length: 16 }, (_, i) => i / 15);
    const r = fillBars(pos, vals, P);
    expect(r).toEqual({ vertexCount: 64, indexCount: 96 });
    expect(pos[1]).toBe(0);
    expect(pos[4]).toBe(0);
    expect(pos[7]).toBeCloseTo(0.05, 6); // bar 0 üst = thickness
    expect(pos[12 * 15 + 7]).toBeCloseTo(1.05, 5); // en yüksek bar = thickness + height
    expect(pos[0]).toBeGreaterThanOrEqual(-1.6);
    expect(pos[12 * 15 + 3]).toBeLessThanOrEqual(1.6 + 1e-6);
    // barlar sıralı, birbirine değmiyor (gap)
    expect(pos[12]).toBeGreaterThan(pos[3]);
  });

  it('kullanılmayan köşeler dejenere (0)', () => {
    const pos = new Float32Array(12 * MAXB).fill(9);
    fillBars(pos, new Float32Array(16), P);
    for (let i = 12 * 16; i < pos.length; i++) expect(pos[i]).toBe(0);
  });

  it('bars > maxBars kırpılır; bars < 1 en az 1', () => {
    const pos = new Float32Array(12 * 8);
    expect(fillBars(pos, new Float32Array(500), { ...P, bars: 500, maxBars: 8 })).toEqual({ vertexCount: 32, indexCount: 48 });
    expect(fillBars(pos, new Float32Array(8), { ...P, bars: 0, maxBars: 8 }).vertexCount).toBe(4);
    expect(fillBars(pos, new Float32Array(8), { ...P, bars: NaN, maxBars: 8 }).vertexCount).toBe(4);
  });

  it('NaN/Infinity girişte ve sıfır boyutta sonlu', () => {
    const pos = new Float32Array(12 * MAXB);
    const bad = new Float32Array(16).fill(NaN);
    bad[2] = Infinity;
    fillBars(pos, bad, { bars: NaN, maxBars: MAXB, width: NaN, height: NaN, thickness: NaN, gain: Infinity, gap: NaN });
    expect(allFinite(pos)).toBe(true);
    const v = new Float32Array(16).fill(1);
    for (const z of [{ width: 0 }, { height: 0 }, { thickness: 0 }, { width: 0, height: 0, thickness: 0 }, { gap: 5 }]) {
      fillBars(pos, v, { ...P, ...z });
      expect(allFinite(pos), JSON.stringify(z)).toBe(true);
    }
    fillBars(pos, v, { ...P, height: 0, thickness: 0 });
    expect(pos[7]).toBe(0); // yükseklik 0
  });

  it('değerler eksikse (values < bars) sonlu', () => {
    const pos = new Float32Array(12 * MAXB);
    fillBars(pos, new Float32Array(2), P);
    expect(allFinite(pos)).toBe(true);
  });
});

describe('K104 fillRing', () => {
  const N = C.waveSegments;
  const P = { width: 1, height: 0.2, thickness: 0.04, gain: 1 };

  it('köşe sayısı 2(N+1); kapalı: ilk ve son kesit çakışık', () => {
    const pos = new Float32Array(3 * ribbonVertexCount(N));
    const vals = Float32Array.from({ length: N + 1 }, (_, i) => (i % 7) / 7);
    expect(fillRing(pos, vals, P)).toBe(2 * (N + 1));
    for (let c = 0; c < 6; c++) expect(pos[c]).toBeCloseTo(pos[6 * N + c], 6);
  });

  it('yarıçap = width/2 + değer·height·gain; kesit iç/dış ± thickness/2', () => {
    const pos = new Float32Array(3 * ribbonVertexCount(N));
    const vals = new Float32Array(N + 1).fill(0.5);
    fillRing(pos, vals, { ...P, gain: 2 });
    const r = 0.5 + 0.5 * 0.2 * 2;
    for (const i of [0, 17, N >> 1, N - 1]) {
      expect(Math.hypot(pos[6 * i], pos[6 * i + 1])).toBeCloseTo(r - 0.02, 5);
      expect(Math.hypot(pos[6 * i + 3], pos[6 * i + 4])).toBeCloseTo(r + 0.02, 5);
    }
    expect(pos[0]).toBeCloseTo(0, 6); // tepeden başlar
    expect(pos[1]).toBeGreaterThan(0);
  });

  it('NaN/Infinity girişte ve sıfır boyutta sonlu; yarıçap negatife inmez', () => {
    const pos = new Float32Array(3 * ribbonVertexCount(N));
    const bad = new Float32Array(N + 1).fill(NaN);
    bad[5] = -Infinity;
    fillRing(pos, bad, { width: NaN, height: NaN, thickness: Infinity, gain: NaN });
    expect(allFinite(pos)).toBe(true);
    const v = new Float32Array(N + 1).fill(-1);
    for (const z of [{ width: 0 }, { height: 0 }, { thickness: 0 }, { width: 0, height: 0, thickness: 0 }, { height: 9 }]) {
      fillRing(pos, v, { ...P, ...z });
      expect(allFinite(pos), JSON.stringify(z)).toBe(true);
    }
    fillRing(pos, v, { ...P, width: 0, height: 0, thickness: 0 });
    expect(pos.every((x) => x === 0)).toBe(true); // tek noktaya çöker
  });
});
