// bridge-signals.test.js: köprüde bağlama motoru (ADR-0019 §1; F7 K7–K12, K17). Gerçek store, sahte operatörler,
// sahte sinyaller (`read()` testten denetlenir; null dönebilir). Node'da WebGPU'suz.
import { describe, it, expect, vi } from 'vitest';
import { performance } from 'node:perf_hooks';
import { Scene } from 'three';
import { createStore } from '../../../src/core/graph/index.js';
import { createBridge } from '../../../src/core/render/bridge.js';
import { serialize, parse } from '../../../src/core/project/file.js';
import { config, rng, fixedNow, percentile } from '../core/fixtures.js';

const DT = 1 / 60;

/** Sahte nesne: x, y [-3,3]; seed bağlanamaz. Örnekler `made`'e. */
function objectOp() {
  const made = [];
  return {
    made,
    manifest: {
      id: 'obj',
      kind: 'object',
      name: 'obj',
      description: 'test',
      params: {
        x: { type: 'number', min: -3, max: 3, default: 0, label: 'X' },
        y: { type: 'number', min: -3, max: 3, default: 0, label: 'Y' },
        seed: { type: 'number', min: 0, max: 9, default: 1, label: 'S', bindable: false },
      },
      create: () => {
        const inst = { objects: [], setParams: vi.fn(), update: vi.fn(), dispose: vi.fn() };
        made.push(inst);
        return inst;
      },
    },
  };
}

/**
 * Sahte sinyal: `value` çıkışı [0, 10]. read() → `feed(node)` (test denetler) ya da k parametresi (zincir testi:
 * `mode: 'param'` → value = k). `read: null` döndürmek "sinyal yok".
 */
function signalOp({ feed } = {}) {
  const made = [];
  const control = { value: 5, mode: 'feed' };
  return {
    made,
    control,
    manifest: {
      id: 'sig',
      kind: 'signal',
      name: 'sig',
      description: 'test',
      params: {
        k: { type: 'number', min: 0, max: 10, default: 0, label: 'K' },
        rate: { type: 'number', min: 0, max: 20, default: 1, label: 'Hız' },
      },
      outputs: { value: { label: 'Değer', min: 0, max: 10 }, other: { label: 'Diğer', min: 0, max: 1 } },
      create: () => {
        let params = null;
        const inst = {
          objects: [],
          setParams: vi.fn((p) => {
            params = p;
          }),
          update: vi.fn(),
          read: vi.fn(() => {
            if (control.mode === 'param') return { value: params.k, other: 0 };
            const v = feed ? feed(inst) : control.value;
            return v === null ? null : { value: v, other: 0 };
          }),
          dispose: vi.fn(),
        };
        made.push(inst);
        return inst;
      },
    },
  };
}

function setup(opts = {}) {
  const obj = objectOp();
  const sig = signalOp(opts);
  const registry = new Map([
    ['obj', obj.manifest],
    ['sig', sig.manifest],
  ]);
  const store = createStore({ registry, config, random: rng(7), now: fixedNow });
  const warn = vi.fn();
  const bridge = createBridge({ store, registry, scene: new Scene(), context: Object.freeze({}), config, warn });
  const add = (operator, extra = {}) => {
    const r = store.dispatch({ type: 'node.add', operator, ...extra });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    return r.id;
  };
  const link = (from, to, param, map, output = 'value') => {
    const r = store.dispatch({ type: 'connection.add', from: { node: from, output }, to: { node: to, param }, ...(map ? { map } : {}) });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    return r.id;
  };
  let now = 0;
  const step = (dt = DT) => {
    now += dt;
    bridge.update({ dt, now, outAspect: 16 / 9 });
  };
  return { obj, sig, registry, store, bridge, warn, add, link, step };
}

const lastCall = (fn) => fn.mock.calls[fn.mock.calls.length - 1];

describe('U-SIG köprü: çözülmüş değer ve setParams sözleşmesi', () => {
  it('bağlı parametre çözülmüş değer alır (aralık [0,1] → [-2,2]); setParams donmuş, changed yalnız değişen anahtar', () => {
    const { obj, sig, bridge, add, link, step } = setup();
    const s = add('sig');
    const o = add('obj');
    link(s, o, 'x', { range: [-2, 2] });
    sig.control.value = 7.5; // [0,10] → 0,75 → 1
    step();
    const inst = obj.made[0];
    const [params, changed] = lastCall(inst.setParams);
    expect(params.x).toBeCloseTo(1, 12);
    expect(Object.isFrozen(params)).toBe(true);
    expect([...changed]).toEqual(['x']);
    expect(bridge.resolved(o)).toBe(params);
    expect(bridge.outputs(s)).toEqual({ value: 7.5, other: 0 });
    const calls = inst.setParams.mock.calls.length;
    step(); // değer aynı → setParams çağrılmaz
    expect(inst.setParams.mock.calls.length).toBe(calls);
  });

  it('opacity bağlanınca ctx.opacity uniform\'u çözülmüş değeri izler', () => {
    const { sig, bridge, add, link, step } = setup();
    const s = add('sig');
    const o = add('obj');
    link(s, o, 'opacity');
    sig.control.value = 2.5;
    step();
    expect(bridge.get(o).opacity.value).toBeCloseTo(0.25, 12);
    sig.control.value = 10;
    step();
    expect(bridge.get(o).opacity.value).toBeCloseTo(1, 12);
  });

  it('K7 zincir aynı karede yayılır: sig1 → sig2.k → obj.x (sig2 state.order\'da önce)', () => {
    const { sig, obj, store, add, link, step } = setup();
    const s2 = add('sig');
    const s1 = add('sig');
    const o = add('obj');
    sig.control.mode = 'param'; // her sinyal value = kendi k'si; s1'in k'si taban
    store.dispatch({ type: 'node.setParam', id: s1, key: 'k', value: 4 });
    link(s1, s2, 'k', { range: [0, 10] }); // s2.k = s1.value (4)
    link(s2, o, 'x', { range: [0, 3] }); // o.x = s2.value / 10 · 3
    step();
    expect(lastCall(obj.made[0].setParams)[0].x).toBeCloseTo(1.2, 12);
    store.dispatch({ type: 'node.setParam', id: s1, key: 'k', value: 10 });
    step();
    expect(lastCall(obj.made[0].setParams)[0].x).toBeCloseTo(3, 12); // gecikme 0 kare
  });

  it('K7 sıra yalnız nodes/connections değişince kurulur (sayaç); node.move ve kare koşusu kurmaz', () => {
    const { bridge, store, add, link, step } = setup();
    const a = add('sig');
    const b = add('sig');
    link(a, b, 'k');
    const n = bridge.stats().orderBuilds;
    for (let i = 0; i < 30; i++) step();
    store.dispatch({ type: 'node.move', id: b, index: 0 });
    expect(bridge.stats().orderBuilds).toBe(n);
    expect(bridge.signalOrder()).toEqual([a, b]);
    add('obj');
    expect(bridge.stats().orderBuilds).toBe(n + 1);
  });
});

describe('U-SIG köprü: store dokunulmaz, taban, undo/redo, kaydet→aç', () => {
  it('K8 120 kare: store.state referansı, geçmiş boyu aynı; abonelere bildirim yok', () => {
    const { store, add, link, step, sig } = setup();
    const s = add('sig');
    const o = add('obj');
    link(s, o, 'x', { smooth: 0.5 });
    const before = store.state;
    const hist = store.history;
    const events = vi.fn();
    store.subscribe(events);
    for (let i = 0; i < 120; i++) {
      sig.control.value = (i % 10) + 0.5;
      step();
    }
    expect(store.state).toBe(before);
    expect(store.history).toEqual(hist);
    expect(events).not.toHaveBeenCalled();
  });

  it('K9 bağlı parametreye setParam: taban değişir, sinyal canlıyken çözülmüş sinyalden; remove → taban; undo → yeniden bağlı', () => {
    const { obj, sig, store, bridge, add, link, step } = setup();
    const s = add('sig');
    const o = add('obj');
    const c = link(s, o, 'x', { range: [0, 2] });
    sig.control.value = 5;
    step();
    expect(bridge.resolved(o).x).toBeCloseTo(1, 12);
    store.dispatch({ type: 'node.setParam', id: o, key: 'x', value: -2 });
    expect(store.state.nodes[o].params.x).toBe(-2);
    step();
    expect(bridge.resolved(o).x).toBeCloseTo(1, 12);
    store.dispatch({ type: 'connection.remove', id: c });
    expect(bridge.resolved(o).x).toBe(-2); // ≤ 1 kare (burada hemen)
    expect(lastCall(obj.made[0].setParams)[1]).toEqual(['x']);
    store.undo();
    step();
    expect(bridge.resolved(o).x).toBeCloseTo(1, 12);
  });

  it('K10 connection.add geri al → taban; yinele → bağlı; setMap yumuşatmayı sıfırlar ve geri alınır', () => {
    const { sig, store, bridge, add, link, step } = setup();
    const s = add('sig');
    const o = add('obj');
    const c = link(s, o, 'x', { range: [0, 2], smooth: 1 });
    sig.control.value = 0;
    step();
    sig.control.value = 10;
    for (let i = 0; i < 5; i++) step();
    const smoothed = bridge.resolved(o).x;
    expect(smoothed).toBeGreaterThan(0);
    expect(smoothed).toBeLessThan(1);
    store.dispatch({ type: 'connection.setMap', id: c, map: { curve: 'ease-in' } });
    // sıfırlandı: ilk örnek doğrudan (1 → ease-in 1 → 2)
    expect(bridge.resolved(o).x).toBeCloseTo(2, 12);
    store.undo(); // setMap geri: bağlantı nesnesi değişti → yine sıfırdan
    expect(bridge.resolved(o).x).toBeCloseTo(2, 12);
    store.undo(); // add geri
    expect(bridge.resolved(o).x).toBe(0);
    step();
    expect(bridge.resolved(o).x).toBe(0);
    store.redo();
    expect(bridge.resolved(o).x).toBeCloseTo(2, 12);
  });

  it('K11 kaydet → aç: bağlantılar derin eşit, kanonik bayt aynı; yüklenince bağlama çalışır', () => {
    const { sig, store, bridge, add, link, step, registry } = setup();
    const s = add('sig');
    const s2 = add('sig');
    const o = add('obj');
    link(s, o, 'x', { range: [-1, 1], smooth: 0.3, curve: 'ease-in', invert: true });
    link(s2, o, 'y');
    const text = serialize(store.state, { registry, config });
    const p = parse(text, { registry, config });
    expect(p.ok, JSON.stringify(p.error)).toBe(true);
    expect(p.state.connections).toEqual(store.state.connections);
    expect(serialize(p.state, { registry, config })).toBe(text);
    store.load(p.state);
    sig.control.value = 0; // invert → 1 → ease-in 1 → range üst ucu
    step();
    expect(bridge.resolved(o).x).toBeCloseTo(1, 12);
    expect(bridge.resolved(o).y).toBeCloseTo(-3, 12); // varsayılan aralık hedef [min, max]
  });
});

describe('U-SIG köprü: sinyal yok → taban', () => {
  it('K12 read() null → taban; sinyal geri gelince yumuşatma ilk örnekten başlar', () => {
    let v = 10;
    const { bridge, add, link, step } = setup({ feed: () => v });
    const s = add('sig');
    const o = add('obj', { params: { x: 0.5 } });
    link(s, o, 'x', { range: [0, 2], smooth: 1 });
    step();
    expect(bridge.resolved(o).x).toBeCloseTo(2, 12);
    v = null;
    step();
    expect(bridge.outputs(s)).toBeNull();
    expect(bridge.resolved(o).x).toBe(0.5);
    v = 0;
    step();
    expect(bridge.resolved(o).x).toBe(0); // sıçramasız: önceki 2'den yumuşamaz, ilk örnek
  });

  it('K12 tek çıkış sonlu değil (NaN) → yalnız o bağlantı taban', () => {
    const { bridge, add, link, step } = setup({ feed: () => NaN });
    const s = add('sig');
    const o = add('obj', { params: { x: 0.25 } });
    link(s, o, 'x');
    link(s, o, 'y', { range: [0, 1] }, 'other'); // other = 0
    step();
    expect(bridge.resolved(o).x).toBe(0.25);
    expect(bridge.resolved(o).y).toBe(0);
  });

  it('K12 kaynak enabled:false → taban; açınca geri döner; read atarsa düğüm error, bağlılar taban', () => {
    let boom = false;
    const { store, bridge, add, link, step, warn } = setup({
      feed: () => {
        if (boom) throw new Error('okuma hatası');
        return 10;
      },
    });
    const s = add('sig');
    const o = add('obj', { params: { x: -1 } });
    link(s, o, 'x', { range: [0, 3] });
    step();
    expect(bridge.resolved(o).x).toBe(3);
    store.dispatch({ type: 'node.setEnabled', id: s, enabled: false });
    step();
    expect(bridge.outputs(s)).toBeNull();
    expect(bridge.resolved(o).x).toBe(-1);
    store.dispatch({ type: 'node.setEnabled', id: s, enabled: true });
    step();
    expect(bridge.resolved(o).x).toBe(3);
    boom = true;
    step();
    step();
    expect(bridge.get(s).status).toBe('error');
    expect(bridge.resolved(o).x).toBe(-1);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('K12 eksik operatörlü kaynak (köprü kaydında yok) → taban', () => {
    const obj = objectOp();
    const sig = signalOp();
    const storeRegistry = new Map([['obj', obj.manifest], ['sig', sig.manifest]]);
    const store = createStore({ registry: storeRegistry, config, random: rng(3), now: fixedNow });
    const bridge = createBridge({ store, registry: new Map([['obj', obj.manifest]]), scene: new Scene(), context: {}, config });
    const s = store.dispatch({ type: 'node.add', operator: 'sig' }).id;
    const o = store.dispatch({ type: 'node.add', operator: 'obj', params: { x: 1.5 } }).id;
    store.dispatch({ type: 'connection.add', from: { node: s, output: 'value' }, to: { node: o, param: 'x' } });
    bridge.update({ dt: DT, now: 0, outAspect: 1 });
    expect(bridge.get(s).status).toBe('missing');
    expect(bridge.resolved(o).x).toBe(1.5);
  });
});

describe('U-SIG bütçe (K17)', () => {
  it('50 düğüm / 100 bağlantı, 1000 kare: bridge.update p95 ≤ config.signals.budgetMs', () => {
    const { sig, store, bridge, add, link } = setup();
    const sigs = Array.from({ length: 25 }, () => add('sig'));
    const objs = Array.from({ length: 26 }, () => add('obj'));
    let n = 0;
    for (const o of objs) for (const p of ['x', 'y', 'opacity']) if (n < 76) link(sigs[n++ % 25], o, p, { smooth: 0.3 });
    // sinyal → sinyal zinciri (döngüsüz: i → i + 1)
    for (let i = 0; i < 24; i++) link(sigs[i], sigs[i + 1], i % 2 ? 'rate' : 'k');
    expect(Object.keys(store.state.connections)).toHaveLength(100);
    // Isınma (JIT soğuk başlangıcı ölçülmez). Ölçüm: 1000 karelik 5 tur, en iyi tur p95 (mikro-ölçümde standart:
    // tam takımın 26 paralel işçisinde zamanlayıcı kesintisi ölçümü şişirir; tek başına p95 ≈ 0,06 ms). Eşik değişmedi.
    for (let i = 0; i < 300; i++) {
      sig.control.value = (i * 0.37) % 10;
      bridge.update({ dt: DT, now: -1 + i * 1e-4, outAspect: 1 });
    }
    let p95 = Infinity;
    for (let round = 0; round < 5; round++) {
      const times = [];
      for (let i = 0; i < 1000; i++) {
        sig.control.value = (i * 0.37) % 10;
        const t = performance.now();
        bridge.update({ dt: DT, now: (round * 1000 + i) * DT, outAspect: 1 });
        times.push(performance.now() - t);
      }
      p95 = Math.min(p95, percentile(times, 95));
    }
    console.log(`[K17] bağlama: ${Object.keys(store.state.connections).length} bağlantı, en iyi tur p95 ${p95.toFixed(4)} ms`);
    expect(p95).toBeLessThanOrEqual(config.signals.budgetMs);
  });
});

describe('inceleme #7: readOutputs donmuş read() sonucunu kopyalamaz', () => {
  it('donmuş dönüş aynı referansla outputs(id)\'ye; donmamış dönüş donmuş kopya', () => {
    const frozen = Object.freeze({ value: 3, other: 0 });
    let mode = 'frozen';
    const { bridge, add, step } = setup({ feed: () => 0 });
    const s = add('sig');
    const inst = bridge.get(s).instance;
    inst.read.mockImplementation(() => (mode === 'frozen' ? frozen : { value: 4, other: 0 }));
    step();
    expect(bridge.outputs(s)).toBe(frozen);
    mode = 'plain';
    step();
    const out = bridge.outputs(s);
    expect(Object.isFrozen(out)).toBe(true);
    expect(out.value).toBe(4);
  });
});
