// audioViz-layout.test.js: audioViz saf biçimlendirme yardımcıları (K102-K105; F9b-2 T55). Node'da, three.js'siz.
import { describe, it, expect } from 'vitest';
import { audioVizConfig as C } from '../../src/operators/audioViz/config.js';
import { bandEdges, binSpectrum, sampleWave, smoothBars, ribbonVertexCount, fillRibbon, fillBars, fillRing } from '../../src/operators/audioViz/layout.js';

const allFinite = (a) => Array.from(a).every(Number.isFinite);
const SR = 48000;
const M = 1024;

describe('K102 binSpectrum', () => {
  const run = (spec, n = 32, sr = SR) => binSpectrum(spec, sr, n, C.fMinHz, C.fMaxHz, 1);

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

});

describe('K103 sampleWave', () => {

  it('[-1,1] kırpılı, NaN/Infinity -> 0', () => {
    const o = sampleWave(Float32Array.from([5, -5, NaN, Infinity, 0.25]), 5);
    expect(Array.from(o)).toEqual([1, -1, 0, 0, 0.25]);
  });

});

describe('K105 smoothBars', () => {
  const S = 0.5;
  const MAX = C.maxSmoothSec;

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

});

describe('K104 fillRibbon', () => {
  const N = C.waveSegments;
  const P = { width: 2, height: 0.5, thickness: 0.1, gain: 1 };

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

});

describe('K104 fillBars', () => {
  const MAXB = C.maxBars;
  const P = { bars: 16, maxBars: MAXB, width: 3.2, height: 1, thickness: 0.05, gain: 1, gap: 0.25 };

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

});

describe('K104 fillRing', () => {
  const N = C.waveSegments;
  const P = { width: 1, height: 0.2, thickness: 0.04, gain: 1 };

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
