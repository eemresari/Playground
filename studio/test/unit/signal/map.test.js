// map.test.js: bağlantı eşlemesi ve sinyal sırası (ADR-0019 §1; F7 K5, K6, K7). Saf: core/signals.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import {
  curves,
  normalize,
  smoothAlpha,
  smoothStep,
  createSmoothState,
  shapeValue,
  mapValue,
  signalOrder,
  changedKeys,
  createEvaluator,
} from '../../../src/core/signals/index.js';
import { config } from '../../../src/config.js';
import { violations, walk, strip, read, relStudio, studioRoot } from '../support/scan.js';

const lin = { range: [0, 1], smooth: 0, curve: 'linear', invert: false };
const OUT = { min: 0, max: 1 };
const SPEC = { min: -10, max: 10 };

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

  it('config eğri adlarının hepsi tanımlı; uçlar 0→0, 1→1; orta noktalar ve monotonluk', () => {
    for (const name of config.connection.curves) {
      const f = curves[name];
      expect(typeof f).toBe('function');
      expect(f(0)).toBe(0);
      expect(f(1)).toBe(1);
      let prev = -Infinity;
      for (let i = 0; i <= 100; i++) {
        const y = f(i / 100);
        expect(y).toBeGreaterThanOrEqual(prev);
        prev = y;
      }
    }
    expect(curves.linear(0.5)).toBe(0.5);
    expect(curves['ease-in'](0.5)).toBeCloseTo(0.25, 12);
    expect(curves['ease-out'](0.5)).toBeCloseTo(0.75, 12);
    expect(curves['ease-in-out'](0.5)).toBeCloseTo(0.5, 12);
  });

  it('invert, range (a > b dahil), hedef [min,max] kırpma', () => {
    expect(shapeValue(0.25, { ...lin, invert: true })).toBeCloseTo(0.75, 12);
    expect(shapeValue(0.25, { ...lin, range: [2, 6] })).toBeCloseTo(3, 12);
    expect(shapeValue(0.25, { ...lin, range: [6, 2] })).toBeCloseTo(5, 12);
    expect(shapeValue(1, { ...lin, range: [0, 20] }, SPEC)).toBe(10);
    // sıra: eğri → ters → aralık (ters eğriden sonra)
    expect(shapeValue(0.5, { ...lin, curve: 'ease-in', invert: true, range: [0, 4] })).toBeCloseTo(3, 12);
  });

  it('smooth 0 → çıkış girdiyle birebir (her örnekte)', () => {
    const st = createSmoothState();
    for (const v of [0, 0.3, 1, 0.1, 0.9, 0.5]) {
      expect(mapValue(v, OUT, lin, SPEC, st, 1 / 60, config.signals.smoothMaxSec)).toBe(v);
    }
  });

  it('sinyal yok → null ve yumuşatma durumu sıfırlanır (geri gelince ilk örnekten başlar)', () => {
    const st = createSmoothState();
    const map = { ...lin, smooth: 1 };
    mapValue(0, OUT, map, SPEC, st, 1 / 60, 1);
    mapValue(1, OUT, map, SPEC, st, 1 / 60, 1);
    expect(mapValue(NaN, OUT, map, SPEC, st, 1 / 60, 1)).toBeNull();
    expect(st.primed).toBe(false);
    expect(mapValue(0.8, OUT, map, SPEC, st, 1 / 60, 1)).toBeCloseTo(0.8, 12);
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

  it('smoothAlpha: τ ≤ 0 → 1; dt ≤ 0 → 0', () => {
    expect(smoothAlpha(0.016, 0)).toBe(1);
    expect(smoothAlpha(0, 0.5)).toBe(0);
    expect(smoothAlpha(0.5, 0.5)).toBeCloseTo(1 - Math.exp(-1), 12);
  });
});

describe('savunma: hedef sayı değil / aralıksız → taban (inceleme #4)', () => {
  it('mapValue: hedef min/max sonlu değilse null ve yumuşatma sıfırlanır', () => {
    for (const spec of [{}, { min: 0 }, { max: 1 }, { min: NaN, max: 1 }, { min: 0, max: Infinity }, undefined]) {
      const st = createSmoothState();
      expect(mapValue(0.5, OUT, lin, spec, st, 1 / 60, 1), JSON.stringify(spec)).toBeNull();
      expect(st.primed).toBe(false);
    }
    expect(mapValue(0.5, OUT, lin, SPEC, createSmoothState(), 1 / 60, 1)).toBe(0.5);
  });

  it('evaluator.resolve: hedef belirtim type number değilse ya da min/max yoksa taban (aynı referans)', () => {
    const specs = {
      n: { type: 'number', min: 0, max: 10, default: 0 },
      b: { type: 'bool', default: false },
      t: { type: 'text', min: 0, max: 10, default: 'a' },
      open: { type: 'number', default: 0 }, // min/max yok
    };
    const entryOf = (type) => (type === 'sig' ? { specs: {}, outputs: { v: { min: 0, max: 1 } } } : { specs, outputs: {} });
    const nodes = {
      s: { id: 's', type: 'sig', kind: 'signal', params: {} },
      o: { id: 'o', type: 'obj', kind: 'object', params: Object.freeze({ n: 1, b: false, t: 'a', open: 3 }) },
    };
    const conn = (id, param) => ({ id, from: { node: 's', output: 'v' }, to: { node: 'o', param }, map: { ...lin, range: [0, 10] } });
    const ev = createEvaluator({ entryOf, config });
    const outputsOf = () => ({ v: 0.5 });
    ev.sync({ nodes, order: ['s', 'o'], connections: { c1: conn('c1', 'b'), c2: conn('c2', 't'), c3: conn('c3', 'open') } });
    const r = ev.resolve(nodes.o, outputsOf, 1 / 60, null);
    expect(r.params).toBe(nodes.o.params); // hiçbiri çözülmedi → taban
    ev.sync({ nodes, order: ['s', 'o'], connections: { c4: conn('c4', 'n'), c1: conn('c1', 'b') } });
    const r2 = ev.resolve(nodes.o, outputsOf, 1 / 60, null);
    expect(r2.params.n).toBe(5);
    expect(r2.params.b).toBe(false);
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

  it('elmas: a → b, a → c, b → d, c → d', () => {
    const s = st(['d', 'c', 'b', 'a'].map((id) => node(id, 'signal')), [
      conn('1', 'a', 'b'),
      conn('2', 'a', 'c'),
      conn('3', 'b', 'd', 'p'),
      conn('4', 'c', 'd', 'q'),
    ]);
    const o = signalOrder(s);
    expect(o).toEqual(['a', 'c', 'b', 'd']);
  });

  it('changedKeys: değişen, eklenen, silinen anahtarlar', () => {
    expect(changedKeys({ a: 1, b: 2, c: 3 }, { a: 1, b: 5, d: 4 }).sort()).toEqual(['b', 'c', 'd']);
    expect(changedKeys({ a: NaN }, { a: NaN })).toEqual([]);
  });
});

describe('U-STR core/signals saflığı', () => {
  it('core/signals yalnız kendi klasörünü içe aktarır; DOM globalleri yok', () => {
    const files = walk(join(studioRoot, 'src/core/signals'));
    expect(files.length).toBeGreaterThanOrEqual(3);
    const v = violations(files, ({ spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (resolved === null) return `paket yasak: ${spec}`;
      return resolved.startsWith('src/core/signals/') ? null : `izinli olmayan modül: ${resolved}`;
    });
    expect(v).toEqual([]);
    const DOM = /\b(window|document|localStorage|navigator|performance|requestAnimationFrame|AudioContext)\b/;
    const bad = files.filter((f) => DOM.test(strip(read(f)).bare)).map(relStudio);
    expect(bad).toEqual([]);
  });
});
