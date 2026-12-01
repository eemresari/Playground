// features.test.js: saf ses öznitelikleri (U-AUD-1..4, K16). Sayılar burada test girdisidir; üretimde
// config.inputs.audio'dan gelir (T4). Spektrum, AnalyserNode benzetimiyle (support/audio-sim.js) üretilir.
import { describe, it, expect } from 'vitest';
import { rmsOf, bandLevels, spectralFlux, envelope, createOnset } from '../../../src/core/inputs/features.js';
import { renderFixture, fixtureSpec, sine, byteSpectrum, analyserFrames, dominantFrequency, findPeaks } from '../support/audio-sim.js';

const SR = 48_000;
const FFT = 2048;
const DB = { minDb: -100, maxDb: -30 };
const BANDS = { bass: [20, 150], mid: [150, 2000], treble: [2000, 8000] };
const FPS = 60;
const FLUX_SCALE = 8;
const ONSET = { k: 1.5, windowFrames: 43, decaySec: 0.25, minFlux: 0.02, refractorySec: 0.15 };

const levelsOf = (samples) => bandLevels(byteSpectrum(samples, FFT, FFT, DB), SR, FFT, BANDS);

describe('U-AUD-1 bant seviyeleri', () => {
  it('60 Hz sinüs: bas > orta ve tiz', () => {
    const l = levelsOf(sine(60, SR, FFT));
    expect(l.bass).toBeGreaterThan(l.mid);
    expect(l.bass).toBeGreaterThan(l.treble);
    expect(l.bass).toBeGreaterThan(0.2);
  });
  it('1 kHz: orta en büyük; 4 kHz: tiz en büyük', () => {
    const m = levelsOf(sine(1000, SR, FFT));
    expect(m.mid).toBeGreaterThan(m.bass);
    expect(m.mid).toBeGreaterThan(m.treble);
    const t = levelsOf(sine(4000, SR, FFT));
    expect(t.treble).toBeGreaterThan(t.bass);
    expect(t.treble).toBeGreaterThan(t.mid);
  });
  it('sessizlik: tümü 0, NaN yok; değerler 0..1', () => {
    const l = levelsOf(new Float32Array(FFT));
    expect(l).toEqual({ bass: 0, mid: 0, treble: 0 });
    for (const v of Object.values(levelsOf(sine(300, SR, FFT)))) {
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
  it('bin içermeyen dar bant merkeze en yakın bin kullanılır; out yeniden kullanılır', () => {
    const bytes = new Uint8Array(FFT / 2).fill(255);
    const out = {};
    const r = bandLevels(bytes, SR, FFT, { dar: [1, 2] }, out);
    expect(r).toBe(out);
    expect(out.dar).toBe(1);
  });
});

describe('U-AUD-2 rmsOf ve zarf', () => {
  it('rmsOf bilinen değerler: sabit 0,5 → 0,5; genlik 1 sinüs → 0,7071; boş → 0', () => {
    expect(rmsOf(new Float32Array(100).fill(0.5))).toBeCloseTo(0.5, 12);
    expect(rmsOf(sine(1000, SR, SR, 1))).toBeCloseTo(Math.SQRT1_2, 3);
    expect(rmsOf(new Float32Array(0))).toBe(0);
  });
  it('envelope: tepe tutar, exp(−dt/τ) söner, kare hızından bağımsız; 0..1', () => {
    const run = (dt) => {
      const e = envelope(0.5);
      e.trigger(1);
      e.trigger(0.3); // düşük tetik tepeyi bozmaz
      for (let t = 0; t < 0.5 - 1e-9; t += dt) e.update(dt);
      return e.value;
    };
    expect(run(1 / 30)).toBeCloseTo(Math.exp(-1), 3);
    expect(run(1 / 120)).toBeCloseTo(run(1 / 30), 3);
    const e = envelope(0.1);
    e.trigger(5);
    expect(e.value).toBe(1);
  });
});

describe('U-AUD-3 spectralFlux', () => {
  it('önceki yok → 0; yalnız artış sayılır; ölçek ve kırpma', () => {
    const a = new Uint8Array([0, 0, 0, 0]);
    const b = new Uint8Array([255, 0, 0, 0]);
    expect(spectralFlux(b, null)).toBe(0);
    expect(spectralFlux(b, a)).toBeCloseTo(0.25, 12);
    expect(spectralFlux(a, b)).toBe(0); // azalış 0
    expect(spectralFlux(b, a, 10)).toBe(1); // kırpıldı
  });
});

describe('U-AUD-4 fikstür: 2 Hz bas darbesi (bas-2hz)', () => {
  const samples = renderFixture();
  const frames = [...analyserFrames(samples, SR, FFT, FPS, DB)];
  const dt = 1 / FPS;

  it('onset tetiklenmesi 10 s\'de 20 ± 1; sessizlikte tetik yok', () => {
    const onset = createOnset(ONSET);
    let prev = null;
    let fires = 0;
    for (const f of frames) {
      onset.update(spectralFlux(f.bytes, prev, FLUX_SCALE), dt);
      if (onset.fired) fires++;
      prev = f.bytes;
    }
    expect(Math.abs(fires - 20)).toBeLessThanOrEqual(1);

    const quiet = createOnset(ONSET);
    const z = new Uint8Array(FFT / 2);
    for (let i = 0; i < 600; i++) quiet.update(spectralFlux(z, z, FLUX_SCALE), dt);
    expect(quiet.fired).toBe(false);
  });

  it('onset zarfı: 2 Hz baskın frekans (±0,1) ve 20 ± 1 tepe', () => {
    const onset = createOnset(ONSET);
    let prev = null;
    const series = [];
    for (const f of frames) {
      series.push(onset.update(spectralFlux(f.bytes, prev, FLUX_SCALE), dt));
      prev = f.bytes;
    }
    expect(Math.abs(dominantFrequency(series, FPS).hz - 2)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(findPeaks(series, FPS).length - 20)).toBeLessThanOrEqual(1);
  });

  it('bas bandı: 2,00 ± 0,10 Hz ve 20 ± 1 tepe; tepe−dip ≥ 0,5 (K1 ön koşulu)', () => {
    const series = frames.map((f) => bandLevels(f.bytes, SR, FFT, BANDS).bass);
    expect(Math.abs(dominantFrequency(series, FPS).hz - 2)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(findPeaks(series, FPS).length - 20)).toBeLessThanOrEqual(1);
    expect(Math.max(...series) - Math.min(...series)).toBeGreaterThanOrEqual(0.5);
  });

  it('seviye (RMS) 2,00 ± 0,10 Hz', () => {
    const series = frames.map((f) => rmsOf(f.window));
    expect(Math.abs(dominantFrequency(series, FPS).hz - 2)).toBeLessThanOrEqual(0.1);
    expect(fixtureSpec.beatHz).toBe(2);
  });
});
