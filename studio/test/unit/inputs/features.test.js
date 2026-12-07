// features.test.js: saf ses öznitelikleri (U-AUD-1..4, K16). Sayılar burada test girdisidir; üretimde
// config.inputs.audio'dan gelir (T4). Spektrum, AnalyserNode benzetimiyle (support/audio-sim.js) üretilir.
import { describe, it, expect } from 'vitest';
import { rmsOf, bandLevels, spectralFlux, envelope, createOnset } from '../../../src/core/inputs/features.js';
import { renderFixture, sine, byteSpectrum, analyserFrames } from '../support/audio-sim.js';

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
});

describe('U-AUD-2 rmsOf ve zarf', () => {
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

});
