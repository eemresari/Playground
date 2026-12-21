// maskResample.js: sabit çıktı boyutu, kırpma yerleşimi, dışı "kişi yok", ters çevirme (ADR-0047 §3).
import { describe, expect, it } from 'vitest';
import { embedCropResampled, outSize, resampleFull } from '../../../src/core/inputs/maskResample.js';

const rectOf = (x, y, w, h) => ({ x, y, w, h });

describe('outSize', () => {
  it('genişlik sabit, yükseklik en-boydan (16:9 ve 4:3)', () => {
    expect(outSize(1280, 720, 640)).toEqual({ width: 640, height: 360 });
    expect(outSize(640, 480, 640)).toEqual({ width: 640, height: 480 });
    expect(outSize(1280, 960, 640)).toEqual({ width: 640, height: 480 });
  });
});

describe('resampleFull', () => {
  it('sabit boyuta düşürür; 2x küçültmede 2x2 ortalaması, ortalama korunur', () => {
    const src = new Float32Array(8 * 4);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) src[y * 8 + x] = x < 4 ? 1 : 0;
    const out = new Float32Array(4 * 2);
    resampleFull(src, 8, 4, out, 4, 2, false);
    expect(Array.from(out)).toEqual([1, 1, 0, 0, 1, 1, 0, 0]);
    const grad = Float32Array.from({ length: 16 * 8 }, (_, i) => (i % 16) / 15);
    const o2 = new Float32Array(8 * 4);
    resampleFull(grad, 16, 8, o2, 8, 4, false);
    const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    expect(mean(o2)).toBeCloseTo(mean(grad), 2);
  });

  it('aynı boyutta kimlik; yukarı örneklemede bilineer ara değer', () => {
    const src = Float32Array.from([0, 1, 0.5, 0.25]);
    const same = new Float32Array(4);
    resampleFull(src, 2, 2, same, 2, 2, false);
    expect(Array.from(same)).toEqual(Array.from(src));
    const up = new Float32Array(4 * 2);
    resampleFull(Float32Array.from([0, 1, 0, 1]), 2, 2, up, 4, 2, false);
    expect(up[0]).toBe(0);
    expect(up[3]).toBe(1);
    expect(up[1]).toBeGreaterThan(0);
    expect(up[1]).toBeLessThan(up[2]);
  });

  it('isBackground: çıktı kişi olasılığı (1 - değer)', () => {
    const out = new Float32Array(4);
    resampleFull(new Float32Array(4).fill(0.2), 2, 2, out, 2, 2, true);
    expect(out[0]).toBeCloseTo(0.8, 6);
  });
});

describe('embedCropResampled', () => {
  const W = 1280, H = 720, ow = 640, oh = 360;

  it('kırpma bölgesi hedefe oransal yerleşir, dışı 0', () => {
    const rect = rectOf(320, 180, 640, 360);
    const out = new Float32Array(ow * oh).fill(0.7); // eski içerik ezilmeli
    embedCropResampled(new Float32Array(64 * 36).fill(1), 64, 36, rect, W, H, out, ow, oh, false);
    expect(out[0]).toBe(0);
    expect(out[(oh - 1) * ow + ow - 1]).toBe(0);
    expect(out[180 * ow + 320]).toBe(1); // bölge merkezi
    expect(out[89 * ow + 320]).toBe(0); // bölge üstü (y 180/2 = 90'dan önce)
    expect(out[90 * ow + 160]).toBe(1); // bölgenin sol-üst piksel
    expect(out[90 * ow + 159]).toBe(0);
    let n = 0;
    for (let i = 0; i < out.length; i++) n += out[i];
    expect(n).toBe(320 * 180); // bölge hedefte tam 320×180
  });

  it('kırpılmış kaynaktaki nokta tam karedeki doğru konuma düşer', () => {
    const rect = rectOf(400, 100, 320, 320);
    const src = new Float32Array(320 * 320);
    for (let y = 0; y < 100; y++) for (let x = 0; x < 100; x++) src[(160 + y) * 320 + 160 + x] = 1; // kırpma içi (160..260)
    const out = new Float32Array(ow * oh);
    embedCropResampled(src, 320, 320, rect, W, H, out, ow, oh, false);
    // tam kare (560..660, 260..360) → hedef (280..330, 130..180)
    expect(out[150 * ow + 300]).toBe(1);
    expect(out[150 * ow + 270]).toBe(0);
    expect(out[120 * ow + 300]).toBe(0);
  });

  it('isBackground: dışı yine kişi yok (0), içi ters çevrilir', () => {
    const rect = rectOf(320, 180, 640, 360);
    const out = new Float32Array(ow * oh);
    embedCropResampled(new Float32Array(64 * 36).fill(0), 64, 36, rect, W, H, out, ow, oh, true);
    expect(out[0]).toBe(0);
    expect(out[180 * ow + 320]).toBe(1);
  });

  it('4:3 kamerada çıktı 640×480, kırpma yerleşimi geçerli', () => {
    const { width, height } = outSize(640, 480, 640);
    const rect = rectOf(160, 120, 320, 240);
    const out = new Float32Array(width * height);
    embedCropResampled(new Float32Array(32 * 24).fill(1), 32, 24, rect, 640, 480, out, width, height, false);
    expect(out[240 * width + 320]).toBe(1);
    expect(out[10 * width + 10]).toBe(0);
    expect(out[119 * width + 320]).toBe(0);
    expect(out[120 * width + 320]).toBe(1);
  });
});
