import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createInjector, decayFor, stepsFor } from '../../src/operators/sivi/inject.js';

const dir = (id) => fileURLToPath(new URL(`../../src/operators/${id}/inject.js`, import.meta.url));

// Sahte beden: maske uv [0,1]² → dünya [-1,1]² (x sağa, y yukarı; v aşağı olduğu için y = 1 - 2v)
function fakeBody(w, h, data, extra = {}) {
  return {
    store: { width: w, height: h, cpu: Float32Array.from(data), version: 1, hasMask: true },
    maskToWorld(u, v, out) {
      out.x = 2 * u - 1;
      out.y = 1 - 2 * v;
      return true;
    },
    ...extra,
  };
}
const RECT = { x: -1, y: -1, w: 2, h: 2 };
const mk = (g = 2, oversample = 1) => createInjector({ gridW: g, gridH: g, maxHands: 2, oversample });

describe('inject', () => {
  it('occ [0,1] içinde; body null ya da bayat → sıfır, el boş, kuvvet sıfır', () => {
    const inj = mk(4, 2);
    inj.update(fakeBody(4, 4, Array(16).fill(5)), null, 1 / 60, RECT);
    for (const v of inj.occ) expect(v >= 0 && v <= 1).toBe(true);
    inj.update(null, { hands: [] }, 1 / 60, RECT);
    expect(inj.occ.every((v) => v === 0)).toBe(true);
    inj.update(fakeBody(4, 4, Array(16).fill(1), { stale: true }), null, 1 / 60, RECT);
    expect(inj.occ.every((v) => v === 0)).toBe(true);
    const f = inj.force(1, 1, { x: 9, y: 9 });
    expect([f.x, f.y]).toEqual([0, 0]);
    expect(inj.hands.length).toBe(0);
  });

  it('elle hesap 1: 2x2 maske, ızgara 2x2 (oversample 1) → hücre = maske pikseli', () => {
    const inj = mk();
    inj.update(fakeBody(2, 2, [0.2, 0.4, 0.6, 0.8]), null, 1 / 60, RECT);
    // satır 0 (v küçük, dünya y yukarı = iy 1): iy=1 → [0.2,0.4]; iy=0 → [0.6,0.8]
    expect(Array.from(inj.occ)).toEqual([0.6, 0.8, 0.2, 0.4].map((x) => Math.fround(x)));
  });

  it('elle hesap 2: 4x4 maske → 2x2 ızgara, hücre 2x2 pikselin ortalaması', () => {
    const inj = mk(2, 2);
    const m = [1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0.5, 0.5, 0, 0, 0.5, 0.5];
    inj.update(fakeBody(4, 4, m), null, 1 / 60, RECT);
    // üst-sol=1 (iy1,ix0), üst-sağ=0 (iy1,ix1), alt-sol=0 (iy0,ix0), alt-sağ=0.5 (iy0,ix1)
    expect(inj.occ[0]).toBeCloseTo(0, 6);
    expect(inj.occ[1]).toBeCloseTo(0.5, 6);
    expect(inj.occ[2]).toBeCloseTo(1, 6);
    expect(inj.occ[3]).toBeCloseTo(0, 6);
  });

  it('elle hesap 3: kuvvet = -grad(occ) * |occ - prev|; el sayısı ≤ maxHands ve hız = Δkonum/dt', () => {
    const g = createInjector({ gridW: 3, gridH: 1, maxHands: 2, oversample: 1 });
    const rect = { x: -1, y: -1, w: 2, h: 2 };
    g.update(fakeBody(3, 1, [0, 0, 0]), null, 1 / 60, rect);
    g.update(fakeBody(3, 1, [0, 0.5, 1]), null, 1 / 60, rect);
    // orta hücre: occ 0.5, prev 0, grad = (1 - 0) / 2 = 0.5 → fx = -0.5 * 0.5
    const f = g.force(1, 0, { x: 0, y: 0 });
    expect(f.x).toBeCloseTo(-0.25, 6);
    expect(f.y).toBeCloseTo(0, 6);
    const lm = (x) => Array.from({ length: 21 }, () => ({ x, y: 0.5, z: 0 }));
    const body = fakeBody(3, 1, [0, 0, 0]);
    const fr = (x) => ({ hands: [0, 1, 2].map((i) => ({ handedness: `H${i}`, landmarks: lm(x) })) });
    g.update(body, fr(0.25), 0.1, rect);
    g.update(body, fr(0.35), 0.1, rect);
    expect(g.hands.length).toBe(2);
    expect(g.hands[0].vx).toBeCloseTo(0.2 / 0.1, 6); // dünya x = 2u-1 → Δ=0.2
    g.update(body, fr(0.5), NaN, rect);
    expect(g.hands[0].vx).toBe(0);
  });

  it('decayFor: aynı süre için aynı toplam sönüm; dt > maxDt kırpılır', () => {
    const a = decayFor(0.9, 1 / 30) ** 2;
    const b = decayFor(0.9, 1 / 60) ** 4;
    expect(Math.abs(a - b) / b).toBeLessThan(0.05);
    expect(decayFor(0.9, 5, 60, 0.1)).toBeCloseTo(decayFor(0.9, 0.1, 60), 12);
    expect(decayFor(0.9, NaN)).toBe(1);
  });

  it('stepsFor: 1 s boyunca toplam adım dt bağımsız', () => {
    const run = (dt) => {
      let acc = 0;
      let total = 0;
      for (let t = 0; t < 1 - 1e-9; t += dt) {
        const r = stepsFor(dt, 100, 8, acc);
        acc = r.acc;
        total += r.steps;
      }
      return total;
    };
    for (const dt of [1 / 30, 1 / 60]) expect(Math.abs(run(dt) - 100) / 100).toBeLessThan(0.05);
    expect(stepsFor(1, 100, 8, 0)).toEqual({ steps: 8, acc: 0 });
  });

  const copies = ['sivi', 'reaksiyonDifuzyon', 'suru', 'parcacikAlani'].filter((id) => existsSync(dir(id)));
  it.skipIf(copies.length < 2)('kopyalar bayt-eş', () => {
    const ref = readFileSync(dir('sivi'), 'utf8');
    for (const id of copies) expect(readFileSync(dir(id), 'utf8'), id).toBe(ref);
  });
});
