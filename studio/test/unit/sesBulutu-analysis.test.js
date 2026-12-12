// sesBulutu/analysis.js: log bantlar, otomatik kazanç ve vuruş algısı (saf).
import { describe, it, expect } from 'vitest';
import { logBands, createAnalysis } from '../../src/operators/sesBulutu/analysis.js';
import { seedParticles } from '../../src/operators/sesBulutu/index.js';
import { sesBulutuConfig as C } from '../../src/operators/sesBulutu/config.js';

const DT = 1 / 60;
const P = { tepki: 1, yumusatma: 0.5 };
const spec = (fill) => Uint8Array.from({ length: 1024 }, (_, k) => fill(k));
const raw = (s) => ({ spectrum: s, sampleRate: 48000 });

describe('sesBulutu analiz', () => {
  it('logBands: boş/NaN girdide sonlu sıfır, dolu girdide [0,1]', () => {
    const out = new Float32Array(C.bins);
    expect([...logBands(null, 48000, out)].every((v) => v === 0)).toBe(true);
    logBands(spec(() => NaN), NaN, out);
    expect([...out].every((v) => Number.isFinite(v) && v === 0)).toBe(true);
    logBands(spec((k) => (k * 13) % 256), 48000, out);
    expect([...out].every((v) => v >= 0 && v <= 1)).toBe(true);
  });

  it('ses yokken bantlar sıfıra iner, vuruş yok; yüksek sabit seste biçim korunur (bantlar doymaz)', () => {
    const a = createAnalysis();
    let o;
    for (let i = 0; i < 120; i++) o = a.update(null, null, DT, P);
    expect(o.live).toBe(false);
    expect(o.kick).toBe(0);
    expect(Math.max(...o.bands)).toBe(0);
    // Yüksek ses, eğimli spektrum: AGC sonrası bas yüksek, tiz düşük kalmalı (hepsi 1'e doymaz)
    const tilt = spec((k) => Math.max(0, 250 - 18 * Math.log2(k + 1))); // müzik gibi log eğim (oktav başı ~ -5 dB)
    for (let i = 0; i < 300; i++) o = a.update(raw(tilt), null, DT, P);
    expect(o.bass).toBeGreaterThan(0.6);
    expect(o.treble).toBeLessThan(o.bass * 0.6);
  });

  it('bas darbesi vuruş üretir, sabit seste tekrar tetiklemez, kick tek karelik', () => {
    const a = createAnalysis();
    const quiet = spec(() => 20);
    const hit = spec((k) => (k < 8 ? 255 : 20));
    for (let i = 0; i < 120; i++) a.update(raw(quiet), null, DT, P);
    const k1 = a.update(raw(hit), null, DT, P).kick;
    expect(k1).toBeGreaterThan(0);
    expect(a.update(raw(hit), null, DT, P).kick).toBe(0); // refrakter + tek kare
    let later = 0;
    for (let i = 0; i < 240; i++) later += a.update(raw(hit), null, DT, P).kick;
    expect(later).toBe(0); // sabit bas: ortalama yetişir, vuruş yok
  });

  it('seedParticles: sonlu konum, açı [0, 2π), toz oranı yaklaşık', () => {
    const n = 4096;
    const pos = new Float32Array(n * 4);
    const data = new Float32Array(n * 4);
    seedParticles(pos, data, n, C.defaults.boyut);
    expect([...pos].every(Number.isFinite) && [...data].every(Number.isFinite)).toBe(true);
    let dust = 0;
    for (let i = 0; i < n; i++) {
      expect(data[i * 4]).toBeGreaterThanOrEqual(0);
      expect(data[i * 4]).toBeLessThan(Math.PI * 2);
      if (data[i * 4 + 2] > 1 - C.sim.dustRatio) dust++;
    }
    expect(dust / n).toBeGreaterThan(C.sim.dustRatio * 0.7);
    expect(dust / n).toBeLessThan(C.sim.dustRatio * 1.3);
  });
});
