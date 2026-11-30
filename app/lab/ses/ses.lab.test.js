// D1 (K10): saf öznitelik testi. Node'da Meyda.extract (Float32Array) + kendi yedek öznitelikler, bas-2hz.wav fikstürü.
// Sayfa/tarayıcı yolu: test/e2e/lab/ses.spec.js (E29/E30). Eşikler burada ve lab/config.js'te.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lab } from '../config.js';
import { decodeWav16 } from '../_shared/audio.js';
import { ses } from './config.js';
import { Meyda, configureMeyda, extractMeyda, extractOwnRms, dominantFrequency, findPeaks, intervalBpm, spectrumFeatures, spectralFluxOf, rmsOf } from './analiz.js';

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const wavPath = resolve(appRoot, lab.audio.fixture.file);

const TOL = { dominantHz: 0.1, peaks: 1, bpm: 2 }; // F4-plan K10/K11 aralıkları
let wav;
let meyda;
let own;

beforeAll(() => {
  expect(existsSync(wavPath), `fikstür yok: node scripts/make-test-audio.mjs (${wavPath})`).toBe(true);
  wav = decodeWav16(readFileSync(wavPath));
  meyda = extractMeyda(wav.samples);
  own = extractOwnRms(wav.samples);
});

describe('bas-2hz.wav: Meyda.extract (Float32Array, sampleRate elle 48000)', () => {
  it('fikstür 48 kHz mono, 10 s', () => {
    expect(wav.sampleRate).toBe(ses.frame.sampleRate);
    expect(wav.seconds).toBeCloseTo(lab.audio.fixture.seconds, 3);
  });

  it('RMS dizisinin baskın frekansı 2,0 ± 0,1 Hz', () => {
    const d = dominantFrequency(meyda.series.rms, meyda.rateHz);
    expect(Math.abs(d.hz - lab.audio.fixture.beatHz)).toBeLessThanOrEqual(TOL.dominantHz);
  });

  it('10 s içinde 20 ± 1 RMS tepesi', () => {
    const peaks = findPeaks(meyda.series.rms, meyda.rateHz);
    expect(Math.abs(peaks.length - lab.audio.fixture.seconds * lab.audio.fixture.beatHz)).toBeLessThanOrEqual(TOL.peaks);
  });

  it('tepe aralığından BPM 120 ± 2', () => {
    const { bpm } = intervalBpm(findPeaks(meyda.series.rms, meyda.rateHz), meyda.rateHz);
    expect(Math.abs(bpm - 120)).toBeLessThanOrEqual(TOL.bpm);
  });

  it('spektral centroid bas bölgesinde (60 Hz taşıyıcı), bas bandı orta/tizden baskın', () => {
    // darbe anındaki kare: en büyük RMS
    const rms = meyda.series.rms;
    let k = 0;
    for (let i = 0; i < rms.length; i++) if (rms[i] > rms[k]) k = i;
    const hz = meyda.spectrumFeatures.centroidHz[k];
    expect(hz).toBeGreaterThan(20);
    expect(hz).toBeLessThan(400);
    expect(meyda.spectrumFeatures.bas[k]).toBeGreaterThan(10 * meyda.spectrumFeatures.orta[k]);
    expect(meyda.spectrumFeatures.bas[k]).toBeGreaterThan(10 * meyda.spectrumFeatures.tiz[k]);
  });

  it('spectralCentroid bin indeksi birimindedir (Hz değil): kendi Hz dönüşümümüzle tutarlı', () => {
    const rms = meyda.series.rms;
    let k = 0;
    for (let i = 0; i < rms.length; i++) if (rms[i] > rms[k]) k = i;
    const binHz = ses.frame.sampleRate / ses.frame.bufferSize;
    expect(meyda.series.spectralCentroid[k] * binHz).toBeCloseTo(meyda.spectrumFeatures.centroidHz[k], 1);
  });

  it('BULGU: sessiz karede Meyda spectralCentroid NaN verir (0/0); kendi spectrumFeatures 0 verir', () => {
    const quiet = extractMeyda(new Float32Array(ses.frame.bufferSize * 2));
    for (const v of quiet.series.rms) expect(v).toBe(0);
    for (const v of quiet.series.spectralCentroid) expect(v).toBeNaN();
    expect(spectrumFeatures(new Float32Array(512), ses.frame.sampleRate).centroidHz).toBe(0);
  });

  it('BULGU: Meyda.spectralFlux kullanılamaz (ES modülünde ReferenceError ya da NaN); kendi spectralFluxOf çalışır', () => {
    configureMeyda(ses.frame);
    const a = new Float32Array(ses.frame.bufferSize).fill(0.1);
    let threw = false;
    let v;
    try { v = Meyda.extract('spectralFlux', a, a); } catch { threw = true; }
    expect(threw || Number.isNaN(v), 'Meyda spectralFlux düzelmiş olabilir: kendi uygulamaya gerek kalmadı mı, yeniden değerlendir').toBe(true);
    expect(spectralFluxOf(Float32Array.of(1, 3, 2), Float32Array.of(1, 1, 4))).toBe(2); // yalnız artışlar
    // gerçek fikstürde patlama anında akış > 0
    expect(Math.max(...meyda.series.spectralFlux)).toBeGreaterThan(0);
  });
});

describe('yedek: kendi öznitelikler (Meyda\'sız RMS)', () => {
  it('RMS baskın frekansı ve tepe sayısı Meyda ile aynı aralıkta', () => {
    const d = dominantFrequency(own.rms, own.rateHz);
    expect(Math.abs(d.hz - lab.audio.fixture.beatHz)).toBeLessThanOrEqual(TOL.dominantHz);
    const peaks = findPeaks(own.rms, own.rateHz);
    expect(Math.abs(peaks.length - 20)).toBeLessThanOrEqual(TOL.peaks);
  });

  it('Meyda RMS (hanning) ile kendi RMS yüksek korelasyonlu (r > 0,95); Meyda her zaman pencereli', () => {
    const corr = (x, y) => {
      const n = x.length;
      const mx = x.reduce((p, c) => p + c, 0) / n;
      const my = y.reduce((p, c) => p + c, 0) / n;
      let sxy = 0, sxx = 0, syy = 0;
      for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
      return sxy / Math.sqrt(sxx * syy);
    };
    expect(corr(meyda.series.rms, own.rms)).toBeGreaterThan(0.95);
    // BULGU: Meyda'da 'rectangular' pencere yok (yalnız blackman, sine, hanning, hamming): rms/energy her zaman pencerelidir,
    // seviye ölçeri için kendi rmsOf (pencere yok) daha doğru; Meyda RMS'i hanning kazancı kadar küçük okur.
    let sMeyda = 0, sOwn = 0;
    for (let i = 0; i < own.rms.length; i++) { sMeyda += meyda.series.rms[i] ** 2; sOwn += own.rms[i] ** 2; }
    expect(Math.sqrt(sMeyda / sOwn)).toBeLessThan(1);
  });

  it('spectrumFeatures: tek bin\'de enerji → centroid o binin Hz\'i', () => {
    const amp = new Float32Array(512);
    amp[10] = 1; // bin genişliği = 48000 / 1024 = 46,875 Hz
    expect(spectrumFeatures(amp, 48_000).centroidHz).toBeCloseTo(468.75, 3);
  });

  it('rmsOf: sabit 0,5 → 0,5', () => {
    expect(rmsOf(new Float32Array(256).fill(0.5))).toBeCloseTo(0.5, 6);
  });
});

describe('ölçüm: Meyda.extract ms/blok (rapor, eşik: lab seçim eşiği)', () => {
  it('blok başına p95 (Node, ısınmasız) rapora yazılır ve 1 ms/kare eşiğini aşmaz', () => {
    const sorted = [...meyda.blockMs].sort((a, b) => a - b);
    const p95 = sorted[Math.floor(sorted.length * 0.95)];
    console.log(`[ses] Meyda.extract ${ses.frame.features.length} öznitelik, ${meyda.blocks} blok: p50 ${sorted[Math.floor(sorted.length / 2)].toFixed(3)} ms, p95 ${p95.toFixed(3)} ms`);
    expect(p95).toBeLessThan(lab.selection.signalMsP95 * 4); // Node ısınma payı; asıl karar tarayıcı ölçümünde (E29)
  });
});
