// maskSmooth.js: uyarlamalı EMA (K10), bayt, bbox (mask.js eşdeğeri).
import { describe, expect, it } from 'vitest';
import { config } from '../../../src/config.js';
import { Mask } from '../../../src/core/inputs/mask.js';
import { adaptiveAlpha, createSmoother, resetSmoother, smoothInto, smoothstep } from '../../../src/core/inputs/maskSmooth.js';

const AD = config.mask.adaptive;
const cfgOf = (alphaMin) => ({ alphaMin, d0: AD.d0, d1: AD.d1, bboxThreshold: config.mask.bboxThreshold });

function gauss(seed) {
  let s = seed >>> 0;
  const u = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) + 1) / 4294967297;
  return (sigma) => sigma * Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
}
const std = (a) => {
  const m = a.reduce((s, v) => s + v, 0) / a.length;
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length);
};

describe('adaptiveAlpha', () => {
  it('d=0 → alphaMin, d≥d1 → 1, monoton ve [alphaMin,1] içinde; alphaMin=1 → 1', () => {
    expect(adaptiveAlpha(0, 0.3, 0.04, 0.3)).toBe(0.3);
    expect(adaptiveAlpha(0.3, 0.3, 0.04, 0.3)).toBe(1);
    expect(adaptiveAlpha(5, 0.3, 0.04, 0.3)).toBe(1);
    let prev = 0;
    for (let d = 0; d <= 0.4; d += 0.01) {
      const a = adaptiveAlpha(d, 0.3, 0.04, 0.3);
      expect(a).toBeGreaterThanOrEqual(prev);
      expect(a).toBeGreaterThanOrEqual(0.3);
      expect(a).toBeLessThanOrEqual(1);
      prev = a;
    }
    expect(adaptiveAlpha(0.1, 1, 0.04, 0.3)).toBe(1);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
  });
});

describe('smoothInto', () => {
  it('ilk kare α=1 (çıktı = girdi), bayt yuvarlama ve reset sonrası yine α=1', () => {
    const st = createSmoother();
    const inp = Float32Array.from([0, 0.5, 1, 0.2]);
    smoothInto(st, inp, 2, 2, cfgOf(0.3));
    expect(Array.from(st.cpu)).toEqual(Array.from(inp));
    expect(Array.from(st.bytes)).toEqual([0, 128, 255, 51]);
    smoothInto(st, new Float32Array(4), 2, 2, cfgOf(0.3)); // d küçük değil → ama α<1 olabilir
    resetSmoother(st);
    smoothInto(st, inp, 2, 2, cfgOf(0.3));
    expect(Array.from(st.cpu)).toEqual(Array.from(inp));
  });

  it('K10: durağan gürültüde σ ≤ %50; 0→1 basamak 1 karede ≥ 0,95', () => {
    const n = 64, sigma = 0.02, N = 300;
    const g = gauss(7);
    const st = createSmoother();
    const out = [], inn = [];
    for (let f = 0; f < N; f++) {
      const inp = new Float32Array(n).map(() => 0.5 + g(sigma));
      smoothInto(st, inp, 8, 8, cfgOf(0.3));
      if (f >= 20) { out.push(...st.cpu); inn.push(...inp); }
    }
    expect(std(out)).toBeLessThanOrEqual(0.5 * std(inn));
    smoothInto(st, new Float32Array(n).fill(0), 8, 8, cfgOf(0.3));
    smoothInto(st, new Float32Array(n).fill(1), 8, 8, cfgOf(0.3));
    expect(Math.min(...st.cpu)).toBeGreaterThanOrEqual(0.95);
  });

  it('alphaMin=1 → çıktı girdiye eşit', () => {
    const st = createSmoother();
    smoothInto(st, new Float32Array(4).fill(0.9), 2, 2, cfgOf(1));
    const inp = Float32Array.from([0.1, 0.12, 0.5, 0.52]);
    smoothInto(st, inp, 2, 2, cfgOf(1));
    expect(Array.from(st.cpu)).toEqual(Array.from(inp));
  });

  it('bbox ve bayt Mask.update ile eşdeğer (α=1)', () => {
    const w = 16, h = 8;
    const inp = new Float32Array(w * h);
    for (let y = 2; y < 6; y++) for (let x = 4; x < 10; x++) inp[y * w + x] = 0.9;
    const st = createSmoother();
    smoothInto(st, inp, w, h, cfgOf(0.6));
    const m = new Mask(config.mask, { now: () => 0 });
    m.update(inp, w, h);
    expect(st.bbox).toEqual(m.bbox);
    expect(Array.from(st.bytes)).toEqual(Array.from(m.bytes));
    smoothInto(st, new Float32Array(w * h), w, h, cfgOf(0.6));
    resetSmoother(st);
    expect(st.bbox.empty).toBe(true);
    smoothInto(st, new Float32Array(w * h), w, h, cfgOf(0.6));
    expect(st.bbox.empty).toBe(true);
  });
});
