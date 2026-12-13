// bridge-signals.test.js: köprüde bağlama motoru (ADR-0019 §1; F7 K7–K12, K17). Gerçek store, sahte operatörler,
// sahte sinyaller (`read()` testten denetlenir; null dönebilir). Node'da WebGPU'suz.
import { describe, it, expect, vi } from 'vitest';
import { Scene } from 'three';
import { createStore } from '../../../src/core/graph/index.js';
import { createBridge } from '../../../src/core/render/bridge.js';
import { lerpHex } from '../../../src/core/signals/color.js';
import { config, rng, fixedNow } from '../core/fixtures.js';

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



});

describe('U-SIG sinyal kesilmesi (K12)', () => {
  it('K12 kaynak enabled:false → parametre tabana döner; açınca geri', () => {
    const { store, bridge, add, link, step } = setup({ feed: () => 10 });
    const s = add('sig');
    const o = add('obj', { params: { x: -1 } });
    link(s, o, 'x', { range: [0, 3] });
    step();
    expect(bridge.resolved(o).x).toBe(3);
    store.dispatch({ type: 'node.setEnabled', id: s, enabled: false });
    step();
    expect(bridge.resolved(o).x).toBe(-1);
    store.dispatch({ type: 'node.setEnabled', id: s, enabled: true });
    step();
    expect(bridge.resolved(o).x).toBe(3);
  });

  it('K12 read() NaN → yalnız o bağlantı tabana döner', () => {
    const { bridge, add, link, step } = setup({ feed: () => NaN });
    const s = add('sig');
    const o = add('obj', { params: { x: 0.25 } });
    link(s, o, 'x');
    step();
    expect(bridge.resolved(o).x).toBe(0.25);
  });

  it('K12 read() null → parametre tabana döner', () => {
    const { bridge, add, link, step } = setup({ feed: () => null });
    const s = add('sig');
    const o = add('obj', { params: { x: 0.5 } });
    link(s, o, 'x');
    step();
    expect(bridge.resolved(o).x).toBe(0.5);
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

});


// ADR-0037 "Sinyal → renk": renk hedefte eşleme t üretir, map.colors ile OKLab karışır.
describe('U-SIG renk bağı (ADR-0037)', () => {
  const made = [];
  const colorOp = () => ({
    made,
    manifest: {
      id: 'col',
      kind: 'object',
      name: 'col',
      description: 'test',
      params: { tint: { type: 'color', default: '#112233', label: 'Renk' }, x: { type: 'number', min: -3, max: 3, default: 0, label: 'X' } },
      create: () => {
        const inst = { objects: [], setParams: vi.fn(), update: vi.fn(), dispose: vi.fn() };
        made.push(inst);
        return inst;
      },
    },
  });
  function csetup() {
    const s = setup();
    const col = colorOp();
    s.registry.set('col', col.manifest);
    const ids = {};
    ids.sig = s.add('sig');
    ids.col = s.add('col');
    const inst = () => s.bridge.resolved(ids.col);
    return { ...s, ids, inst };
  }
  const A = '#ff0000';
  const B = '#0000ff';

  it('t=0 ve t=1 uçları birebir; ara değer lerpHex', () => {
    const { sig, link, step, ids, inst } = csetup();
    link(ids.sig, ids.col, 'tint', { colors: [A, B] });
    sig.control.value = 0;
    step();
    expect(inst().tint).toBe(A);
    sig.control.value = 10;
    step();
    expect(inst().tint).toBe(B);
    sig.control.value = 5;
    step();
    expect(inst().tint).toBe(lerpHex(A, B, 0.5));
  });

  it('büyük harfli taban ile aynı renk: değişmiş sayılmaz (setParams çağrılmaz)', () => {
    const { sig, link, step, ids, s: _unused, ...rest } = csetup();
    rest.store.dispatch({ type: 'node.setParam', id: ids.col, key: 'tint', value: '#FF00AA' });
    link(ids.sig, ids.col, 'tint', { colors: ['#ff00aa', B] });
    sig.control.value = 0;
    step();
    const inst = made.at(-1);
    const calls = inst.setParams.mock.calls.length;
    step();
    step();
    expect(inst.setParams.mock.calls.length).toBe(calls);
  });

  it('invert, range dilimi ve eğri sayı yoluyla tutarlı', () => {
    const { sig, link, step, ids, inst } = csetup();
    link(ids.sig, ids.col, 'tint', { colors: [A, B], invert: true, range: [0.25, 0.75], curve: 'ease-in' });
    sig.control.value = 5; // t=0,5 → ease-in 0,25 → ters 0,75 → 0,25+0,5·0,75
    step();
    expect(inst().tint).toBe(lerpHex(A, B, 0.25 + 0.5 * 0.75));
    sig.control.value = 0; // 0 → ters 1 → 0,75
    step();
    expect(inst().tint).toBe(lerpHex(A, B, 0.75));
  });

  it('sinyal yok → taban renk; yumuşatma sıfırlanır', () => {
    const { sig, link, step, ids, inst } = csetup();
    link(ids.sig, ids.col, 'tint', { colors: [A, B], smooth: 0.5 });
    sig.control.value = 10;
    step();
    expect(inst().tint).toBe(B);
    sig.control.value = null;
    step();
    expect(inst().tint).toBe('#112233');
    sig.control.value = 0; // yumuşatma sıfırlandı: ilk örnek doğrudan
    step();
    expect(inst().tint).toBe(A);
  });

  it('aynı çözülmüş metin → setParams çağrılmaz', () => {
    const { sig, link, step, ids } = csetup();
    link(ids.sig, ids.col, 'tint', { colors: [A, B] });
    sig.control.value = 5;
    step();
    const fn = made[made.length - 1].setParams;
    const calls = fn.mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    step();
    step();
    expect(fn.mock.calls.length).toBe(calls);
  });
});
