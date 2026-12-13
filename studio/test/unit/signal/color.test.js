// color.test.js: OKLab dönüşümü ve karışım (F15c1, ADR-0037 §5; K2). Beklenen ara renkler T0 lab'da culori 4.0.2 ile aynı.
import { describe, it, expect } from 'vitest';
import { hexToOklab, oklabToHex, lerpHex, samplePalette } from '../../../src/core/signals/color.js';

const chan = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const maxDiff = (a, b) => Math.max(...chan(a).map((v, i) => Math.abs(v - chan(b)[i])));

describe('OKLab dönüşümü', () => {
  it('gidiş-dönüş ≤ 1/255 (tohumlu 500 renk)', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 500; i++) {
      const hex = '#' + Math.floor(rnd() * 0xffffff).toString(16).padStart(6, '0');
      expect(maxDiff(oklabToHex(hexToOklab(hex)), hex)).toBeLessThanOrEqual(1);
    }
  });
  it('kutu dışı değer kanal başına kırpılır', () => {
    expect(oklabToHex([0.9, 0.3, 0.3])).toBe('#ff0000');
    expect(oklabToHex([2, 0, 0])).toBe('#ffffff');
    expect(oklabToHex([-1, 0, 0])).toBe('#000000');
  });
});

describe('lerpHex', () => {
  it('uçlar birebir (küçük harf)', () => {
    expect(lerpHex('#FF0000', '#0000ff', 0)).toBe('#ff0000');
    expect(lerpHex('#ff0000', '#0000FF', 1)).toBe('#0000ff');
  });
  it('OKLab ortası bilinen değerler (culori ile aynı)', () => {
    expect(lerpHex('#00ff00', '#ff00ff', 0.5)).toBe('#c6b4b4');
    expect(lerpHex('#0000ff', '#ffff00', 0.5)).toBe('#6cabc7');
  });
  it('K2: kırmızı→mavi ortası sRGB doğrusal ortadan ≥ 8/255 farklı', () => {
    const mid = lerpHex('#ff0000', '#0000ff', 0.5);
    expect(maxDiff(mid, '#800080')).toBeGreaterThanOrEqual(8);
  });
  it('t kırpılır, NaN → 0', () => {
    expect(lerpHex('#102030', '#405060', -1)).toBe('#102030');
    expect(lerpHex('#102030', '#405060', 2)).toBe('#405060');
    expect(lerpHex('#102030', '#405060', NaN)).toBe('#102030');
  });
});

describe('samplePalette', () => {
  it('boş → null, tek durak → o renk', () => {
    expect(samplePalette([], 0.5)).toBeNull();
    expect(samplePalette(['#ABCDEF'], 0.7)).toBe('#abcdef');
  });
  it('duraklar eşit aralıklı: 3 durakta t=0,5 orta durak, uçlar birebir', () => {
    const st = ['#ff0000', '#00ff00', '#0000ff'];
    expect(samplePalette(st, 0)).toBe('#ff0000');
    expect(samplePalette(st, 0.5)).toBe('#00ff00');
    expect(samplePalette(st, 1)).toBe('#0000ff');
    expect(samplePalette(st, 0.25)).toBe(lerpHex('#ff0000', '#00ff00', 0.5));
  });
  it('8 durak, t=NaN → ilk durak', () => {
    const st = ['#000000', '#111111', '#222222', '#333333', '#444444', '#555555', '#666666', '#777777'];
    expect(samplePalette(st, NaN)).toBe('#000000');
    expect(samplePalette(st, 1)).toBe('#777777');
  });
});
