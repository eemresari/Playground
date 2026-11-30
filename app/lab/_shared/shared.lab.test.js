// _shared yardımcılarının birim testleri (Vitest, tarayıcısız): stats, mask, audio (WAV çözümü) ve fikstür üreticisi.
import { describe, it, expect } from 'vitest';
import { lab } from '../config.js';
import { percentile, mean, std, summarize } from './stats.js';
import { maskCoverage, buildMaskData, cornerRects, insideRect, rectStats, analyzePixels } from './mask.js';
import { decodeWav16 } from './audio.js';
import { renderSamples, encodeWav } from '../../scripts/make-test-audio.mjs';

describe('stats', () => {
  it('percentile: doğrusal aradeğerleme, sıra bağımsız', () => {
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(percentile([1, 2, 3, 4], 50)).toBe(2.5);
    expect(percentile([1, 2, 3, 4], 0)).toBe(1);
    expect(percentile([1, 2, 3, 4], 100)).toBe(4);
    expect(percentile([7], 95)).toBe(7);
    expect(percentile([], 50)).toBeNaN();
  });
  it('mean/std/summarize', () => {
    expect(mean([1, 2, 3])).toBe(2);
    expect(std([2, 2, 2])).toBe(0);
    expect(std([1, 3])).toBe(1);
    const s = summarize([1, 2, 3, 4, 5]);
    expect(s).toMatchObject({ n: 5, min: 1, max: 5, mean: 3, p50: 3 });
    expect(summarize([]).n).toBe(0);
  });
});

describe('mask', () => {
  const shape = lab.mask.shape;
  it('elips: merkez 1, uzak 0, yumuşak kenar arada', () => {
    expect(maskCoverage(shape.cx, shape.cy, shape, 0)).toBe(1);
    expect(maskCoverage(0.02, 0.02, shape, lab.mask.soft)).toBe(0);
    const edge = maskCoverage(shape.cx + shape.rx * 0.96, shape.cy, shape, lab.mask.soft);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(1);
  });
  it('buildMaskData: boyut, köşeler 0, merkez 255', () => {
    const { width, height } = lab.mask.size;
    const d = buildMaskData(width, height, lab.mask);
    expect(d.length).toBe(width * height);
    expect(d[0]).toBe(0);
    expect(d[width * height - 1]).toBe(0);
    expect(d[Math.floor(height / 2) * width + Math.floor(width / 2)]).toBe(255);
  });
  it('köşe yamaları 4 tane ve kare dışına taşmaz; maske içi kutu elipsin içinde', () => {
    const c = cornerRects(1280, 720, lab.corners);
    expect(c).toHaveLength(4);
    for (const r of c) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(1280);
      expect(r.y + r.h).toBeLessThanOrEqual(720);
    }
    const b = insideRect(1280, 720, lab.mask);
    for (const [px, py] of [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]) {
      expect(maskCoverage(px / 1280, py / 720, lab.mask.shape, 0)).toBe(1);
    }
  });
  it('analyzePixels: siyah kare → köşe 0, luma 0; içine ışık → luma > eşik, köşe 0', () => {
    const W = 320, H = 180;
    const rgba = new Uint8Array(W * H * 4);
    for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255; // alfa
    const black = analyzePixels(rgba, W, H, lab);
    expect(black.cornerMax).toBe(0);
    expect(black.nonZero).toBe(0);
    const b = insideRect(W, H, lab.mask);
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) rgba.set([200, 200, 200], (y * W + x) * 4);
    const lit = analyzePixels(rgba, W, H, lab);
    expect(lit.cornerMax).toBe(0);
    expect(lit.insideMeanLuma).toBeGreaterThanOrEqual(lab.insideMinLuma);
    // köşeye bir piksel yazılırsa yakalanır
    rgba.set([0, 3, 0], 0);
    expect(analyzePixels(rgba, W, H, lab).cornerMax).toBe(3);
    expect(rectStats(rgba, W, { x: 0, y: 0, w: 1, h: 1 }).nonZero).toBe(1);
  });
});

describe('test ses fikstürü (make-test-audio)', () => {
  const spec = lab.audio.fixture;
  const wav = encodeWav(renderSamples(spec), spec.sampleRate);
  const dec = decodeWav16(wav);
  it('başlık: 48 kHz, mono, 16 bit, 10 s', () => {
    expect(dec).toMatchObject({ sampleRate: spec.sampleRate, channels: 1, bits: 16, frames: spec.sampleRate * spec.seconds });
    expect(dec.seconds).toBeCloseTo(spec.seconds, 6);
  });
  it('zarf tepeleri 2 Hz: 20 darbe, aralık 0,5 s, tepe genliği ~amplitude', () => {
    const win = Math.round(spec.sampleRate * 0.01); // 10 ms pencerelerde tepe
    const peaks = [];
    const gap = Math.round(spec.sampleRate * 0.25); // darbeler arası en az 250 ms
    let last = -gap;
    for (let i = 0; i + win <= dec.samples.length; i += win) {
      let m = 0;
      for (let j = i; j < i + win; j++) m = Math.max(m, Math.abs(dec.samples[j]));
      if (m > spec.amplitude * 0.3 && i - last >= gap) { peaks.push(i); last = i; }
    }
    expect(peaks).toHaveLength(20);
    for (let k = 1; k < peaks.length; k++) expect((peaks[k] - peaks[k - 1]) / spec.sampleRate).toBeCloseTo(1 / spec.beatHz, 1);
    let top = 0;
    for (const v of dec.samples) top = Math.max(top, Math.abs(v));
    expect(top).toBeLessThanOrEqual(spec.amplitude + 1e-3);
    expect(top).toBeGreaterThan(spec.amplitude * 0.5);
  });
  it('WAV olmayan bayt hata verir', () => {
    expect(() => decodeWav16(new ArrayBuffer(64))).toThrow(/WAV/);
  });
});
