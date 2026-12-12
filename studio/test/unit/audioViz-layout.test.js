// audioViz-layout.test.js: audioViz saf biçimlendirme yardımcıları (K102-K105; F9b-2 T55). Node'da, three.js'siz.
import { describe, it, expect } from 'vitest';
import { audioVizConfig as C } from '../../src/operators/audioViz/config.js';
import { bandEdges, binSpectrum, sampleWave, smoothBars, ribbonVertexCount, fillRibbon, fillBars, fillRing, fillRadial } from '../../src/operators/audioViz/layout.js';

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

describe('K8 fillRadial', () => {
  const MAXB = C.maxBars;
  const P = { bars: 16, maxBars: MAXB, width: 1, height: 0.5, gain: 1, gap: 0.25 };

  it('N çubuk, köşeler sonlu; bars kırpılır; NaN/sıfır boyutta sonlu', () => {
    const pos = new Float32Array(12 * MAXB);
    const v = new Float32Array(MAXB).fill(1);
    expect(fillRadial(pos, v, P)).toEqual({ vertexCount: 64, indexCount: 96 });
    expect(fillRadial(pos, v, { ...P, bars: 9999 }).vertexCount).toBe(4 * MAXB); // üst sınır
    expect(fillRadial(pos, v, { ...P, bars: 0 }).vertexCount).toBe(4); // alt sınır 1
    const bad = new Float32Array(MAXB).fill(NaN);
    bad[1] = Infinity;
    fillRadial(pos, bad, { bars: NaN, maxBars: MAXB, width: NaN, height: NaN, gain: Infinity, gap: NaN });
    expect(allFinite(pos)).toBe(true);
    for (const z of [{ width: 0 }, { height: 0 }, { gap: 5 }, { width: 0, height: 0 }]) {
      fillRadial(pos, v, { ...P, ...z });
      expect(allFinite(pos), JSON.stringify(z)).toBe(true);
    }
  });

  it('sessizde sıfır yükseklik; dolu değerde dış yarıçap = iç + değer x height x gain', () => {
    const pos = new Float32Array(12 * MAXB);
    fillRadial(pos, new Float32Array(16), P);
    for (let i = 0; i < 16; i++) {
      const o = 12 * i;
      expect(Math.hypot(pos[o + 6], pos[o + 7])).toBeCloseTo(Math.hypot(pos[o], pos[o + 1]), 6); // dış köşe = iç köşe
    }
    fillRadial(pos, new Float32Array(16).fill(1), { ...P, gap: 0 });
    expect(pos[1]).toBeCloseTo(P.width / 2, 6); // çubuk 0 tepede (açı 0): y = yarıçap
    expect(pos[7]).toBeCloseTo(P.width / 2 + P.height * P.gain, 6);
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

// ---- F13c B: spektrogram halka tamponu ve lissajous şeridi (K8) ----
import { spektrogramConfig as SC } from '../../src/operators/spektrogram/config.js';
import { advanceColumns, writeColumn, buildPalette } from '../../src/operators/spektrogram/layout.js';
import { lissajousConfig as LC } from '../../src/operators/lissajous/config.js';
import { fillLissajous, lissajousVertexCount } from '../../src/operators/lissajous/layout.js';

describe('K8 spektrogram halka tamponu', () => {
  it('boyut sabit, sütun başına tek yazma; sessizde sıfır; sütun hızı süre/dt\'den; palet 0 = siyah', () => {
    const data = new Uint8Array(SC.cols * SC.rows);
    const spec = Uint8Array.from({ length: 1024 }, (_, i) => (i * 7) % 256);
    expect(writeColumn(data, SC.cols, SC.rows, 3, spec, 48000)).toBeGreaterThan(0);
    expect(data.length).toBe(SC.cols * SC.rows);
    for (let y = 0; y < SC.rows; y++) for (let x = 0; x < SC.cols; x++) if (x !== 3) expect(data[y * SC.cols + x]).toBe(0); // yalnız hedef sütun
    expect(writeColumn(data, SC.cols, SC.rows, 3, null, 48000)).toBe(0); // sessiz sütun
    expect(data.every((v) => v === 0)).toBe(true);
    writeColumn(data, SC.cols, SC.rows, -1, [NaN, Infinity, 300], NaN); // kötü girdi + negatif indeks sarılır
    expect(data.every((v) => Number.isFinite(v) && v >= 0 && v <= 255)).toBe(true);
    // 256 sütun / 8 sn = 32 sütun/sn: 1 sn = 32 sütun (kesir taşınır), dt = NaN/negatif = 0
    const st = { acc: 0 };
    let total = 0;
    for (let i = 0; i < 60; i++) total += advanceColumns(st, 1 / 60, 8, SC.cols);
    expect(Math.abs(total - 32)).toBeLessThanOrEqual(1);
    expect(advanceColumns({ acc: 0 }, NaN, 8, SC.cols)).toBe(0);
    expect(advanceColumns({ acc: 0 }, 1000, 8, SC.cols)).toBe(SC.cols); // uzun dt tamponu aşmaz
    for (const stops of Object.values(SC.palettes)) {
      const pal = buildPalette(new Uint8Array(SC.paletteSize * 4), SC.paletteSize, stops);
      expect([pal[0], pal[1], pal[2]]).toEqual([0, 0, 0]);
    }
  });
});

describe('K8 lissajous şeridi', () => {
  it('nokta ≤ 512 ve kötü girdide sonlu; kısa dalga ve sessizde çökmez', () => {
    const pos = new Float32Array(lissajousVertexCount(LC.maxPoints) * 3);
    const wave = Float32Array.from({ length: 2048 }, (_, i) => Math.sin(i / 4));
    const P = { ...LC.defaults, maxPoints: LC.maxPoints };
    expect(fillLissajous(pos, wave, { ...P, nokta: 9999 })).toBe(2 * LC.maxPoints); // 512'ye kırpılır
    expect(pos.every(Number.isFinite)).toBe(true);
    expect(fillLissajous(pos, new Float32Array(10).fill(NaN), { ...P, gecikme: 9999, kalinlik: NaN, kazanc: Infinity, boyut: NaN })).toBeGreaterThan(0);
    expect(pos.every(Number.isFinite)).toBe(true);
    expect(fillLissajous(pos, null, P)).toBe(0);
    expect(pos.every((x) => x === 0)).toBe(true);
    expect(fillLissajous(pos, new Float32Array(2048), P)).toBe(2 * P.nokta); // sessiz dalga: tek nokta, sonlu
    expect(pos.every(Number.isFinite)).toBe(true);
  });
});
