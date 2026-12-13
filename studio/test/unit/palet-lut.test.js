// palet-lut.test.js: palet çıktı eşleme LUT'u (F15c3, ADR-0037 §4) ve palet fx.gate beyanı. DOM/GPU yok.
import { describe, it, expect } from 'vitest';
import { buildPaletteLut } from '../../src/operators/palet/lut.js';
import { paletConfig } from '../../src/operators/palet/config.js';
import palet from '../../src/operators/palet/index.js';
import { samplePalette } from '../../src/core/signals/color.js';
import { config } from '../../src/config.js';

const stops = paletConfig.presets[0].colors.map(paletConfig.hex);
const px = (lut, i) => [...lut.subarray(i * 4, i * 4 + 4)];
const bytes = (hex) => [1, 3, 5].map((o) => parseInt(hex.slice(o, o + 2), 16));

describe('buildPaletteLut', () => {
  const size = config.palette.lutSize;
  const lut = buildPaletteLut(stops, size);
  it('uzunluk size*4, alfa 255, uçlar birebir ilk ve son durak', () => {
    expect(lut).toBeInstanceOf(Uint8Array);
    expect(lut.length).toBe(size * 4);
    expect(px(lut, 0)).toEqual([...bytes(stops[0]), 255]);
    expect(px(lut, size - 1)).toEqual([...bytes(stops[stops.length - 1]), 255]);
    for (let i = 0; i < size; i++) expect(lut[i * 4 + 3]).toBe(255);
  });
  it('orta texel samplePalette ile en çok ±1 farklı', () => {
    for (const i of [1, 63, 127, 128, 200, 254]) {
      const want = bytes(samplePalette(stops, i / (size - 1)));
      px(lut, i).slice(0, 3).forEach((v, k) => expect(Math.abs(v - want[k])).toBeLessThanOrEqual(1));
    }
  });
  it('count kırpması: yalnız ilk N durak kullanılır', () => {
    const two = buildPaletteLut(stops.slice(0, 2), size);
    expect(px(two, size - 1)).toEqual([...bytes(stops[1]), 255]);
    expect(px(two, size - 1)).not.toEqual(px(lut, size - 1));
  });
  it('out tamponu yeniden kullanılır; boş duraklar siyah', () => {
    const out = new Uint8Array(size * 4);
    expect(buildPaletteLut(stops, size, out)).toBe(out);
    expect(px(buildPaletteLut([], 4), 2)).toEqual([0, 0, 0, 255]);
  });
});

describe('palet manifesti (F15c3)', () => {
  it('fx.gate eslestir (bool), siyah sınıfı lifts; count aralığı ve yuva sayısı config.palette ile aynı', () => {
    expect(palet.fx).toEqual({ black: 'lifts', gate: 'eslestir' });
    expect(palet.params.eslestir.type).toBe('bool');
    expect(palet.params.count.min).toBe(config.palette.minColors);
    expect(palet.params.count.max).toBe(config.palette.maxColors);
    expect(Object.keys(palet.params).filter((k) => /^c\d+$/.test(k))).toHaveLength(config.palette.maxColors);
  });
  it('setParams: build öncesi ve renk/count değişiminde fırlatmaz, dispose temiz', async () => {
    const inst = await palet.create({ assets: {} });
    expect(() => inst.setParams({ count: 2, c1: '#000000', c2: '#ffffff' }, new Set(['count', 'c1', 'c2']))).not.toThrow();
    expect(() => inst.dispose()).not.toThrow();
  });
});
