// map.test.js: bağlantı eşlemesi ve sinyal sırası (ADR-0019 §1; F7 K5, K6, K7). Saf: core/signals.
import { describe, it, expect } from 'vitest';
import { normalize, smoothStep, createSmoothState, shapeValue, signalOrder, mapValue } from '../../../src/core/signals/index.js';
import { config } from '../../../src/config.js';

const SPEC = { min: -10, max: 10 };

const lin = { range: [0, 1], smooth: 0, curve: 'linear', invert: false };

describe('K5 eşleme', () => {
  it('normalize: çıkış aralığına göre [0,1], kırpma, sonlu olmayan → null', () => {
    expect(normalize(60, 0, 240)).toBeCloseTo(0.25, 12);
    expect(normalize(-5, 0, 1)).toBe(0);
    expect(normalize(5, 0, 1)).toBe(1);
    expect(normalize(NaN, 0, 1)).toBeNull();
    expect(normalize(Infinity, 0, 1)).toBeNull();
    expect(normalize(undefined, 0, 1)).toBeNull();
    expect(normalize(2, 2, 2)).toBe(1); // boş aralık savunması
  });


  it('invert, range (a > b dahil), hedef [min,max] kırpma', () => {
    expect(shapeValue(0.25, { ...lin, invert: true })).toBeCloseTo(0.75, 12);
    expect(shapeValue(0.25, { ...lin, range: [2, 6] })).toBeCloseTo(3, 12);
    expect(shapeValue(0.25, { ...lin, range: [6, 2] })).toBeCloseTo(5, 12);
    expect(shapeValue(1, { ...lin, range: [0, 20] }, SPEC)).toBe(10);
    // sıra: eğri → ters → aralık (ters eğriden sonra)
    expect(shapeValue(0.5, { ...lin, curve: 'ease-in', invert: true, range: [0, 4] })).toBeCloseTo(3, 12);
  });


});

describe('K6 yumuşatma', () => {
  it('basamak yanıtı τ anında %63,2 ± 1; 30 ve 120 fps aynı anda fark ≤ %1', () => {
    const smooth = 0.4;
    const tau = smooth * config.signals.smoothMaxSec;
    const run = (fps) => {
      const st = createSmoothState();
      smoothStep(st, 0, 0, tau);
      const dt = 1 / fps;
      const n = Math.round(tau / dt);
      let s = 0;
      for (let i = 0; i < n; i++) s = smoothStep(st, 1, dt, tau);
      return s;
    };
    const a = run(30);
    const b = run(120);
    expect(Math.abs(a - 0.632)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(b - 0.632)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(a - b)).toBeLessThanOrEqual(0.01);
  });

});

describe('K7 sinyal sırası', () => {
  const node = (id, kind) => ({ id, type: kind === 'signal' ? 'sig' : 'obj', kind, name: id, enabled: true, params: {} });
  const conn = (id, from, to, param = 'p') => ({ id, kind: 'signal', from: { node: from, output: 'value' }, to: { node: to, param } });
  const st = (nodes, conns) => ({
    nodes: Object.fromEntries(nodes.map((n) => [n.id, n])),
    order: nodes.map((n) => n.id),
    connections: Object.fromEntries(conns.map((c) => [c.id, c])),
  });

  it('zincir: hedef kaynaktan sonra (state.order tersine olsa da); bağımsızlar state.order; nesneler sırada yok', () => {
    const s = st([node('c', 'signal'), node('o', 'object'), node('b', 'signal'), node('a', 'signal'), node('z', 'signal')], [
      conn('1', 'a', 'b'),
      conn('2', 'b', 'c'),
      conn('3', 'c', 'o'),
    ]);
    expect(signalOrder(s)).toEqual(['a', 'b', 'c', 'z']); // hazır olanlar arasında state.order önceliği
  });


});


describe('K-F17 kazanç (ADR-0040 §3)', () => {
  const OUT = { min: 0, max: 1 };
  const WIDE = { min: -100, max: 100 };
  const run = (v, map, spec = WIDE) => mapValue(v, OUT, { ...lin, ...map }, spec, createSmoothState(), 1 / 60, config.signals.smoothMaxSec);

  it.each([
    ['gain 2 → 0,6', { gain: 2 }, 0.6],
    ['gain 4 → kırpma 1', { gain: 4 }, 1],
    ['gain yok == gain 1', {}, 0.3],
    ['gain 1', { gain: 1 }, 0.3],
  ])('K-F17 doğrusal, v=0,3: %s', (_n, map, want) => {
    expect(run(0.3, map)).toBeCloseTo(want, 9);
  });

  it('K-F17 sıra: kazanç → ease-in → ters → aralık [0,4]: 0,3 → 2,56', () => {
    expect(run(0.3, { gain: 2, curve: 'ease-in', invert: true, range: [0, 4] })).toBeCloseTo(2.56, 9);
  });

  it('K-F17 kazanç yumuşatmadan önce: basamak girişi hedefi 0,6, τ anında ≈ %63,2 ± 1', () => {
    const smooth = 0.4;
    const tau = smooth * config.signals.smoothMaxSec;
    const st = createSmoothState();
    const map = { ...lin, gain: 2, smooth };
    mapValue(0, OUT, map, WIDE, st, 0, config.signals.smoothMaxSec);
    const dt = 1 / 120;
    const n = Math.round(tau / dt);
    let y = 0;
    for (let i = 0; i < n; i++) y = mapValue(0.3, OUT, map, WIDE, st, dt, config.signals.smoothMaxSec);
    expect(Math.abs(y / 0.6 - 0.632)).toBeLessThanOrEqual(0.01);
    for (let i = 0; i < 100 * n; i++) y = mapValue(0.3, OUT, map, WIDE, st, dt, config.signals.smoothMaxSec);
    expect(y).toBeCloseTo(0.6, 6);
  });
});
