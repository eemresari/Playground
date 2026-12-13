// bridge-signals.test.js: köprüde bağlama motoru (ADR-0019 §1; F7 K7–K12, K17). Gerçek store, sahte operatörler,
// sahte sinyaller (`read()` testten denetlenir; null dönebilir). Node'da WebGPU'suz.
import { describe, it, expect, vi } from 'vitest';
import { Scene } from 'three';
import { createStore } from '../../../src/core/graph/index.js';
import { createBridge } from '../../../src/core/render/bridge.js';
import { createEvaluator } from '../../../src/core/signals/evaluate.js';
import { lerpHex } from '../../../src/core/signals/color.js';
import lirik from '../../../src/operators/lirik/index.js';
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


  it('K10 connection.add geri al → taban; yinele → bağlı; setMap yumuşatmayı korur (ADR-0040), add geri/yinele sıfırlar', () => {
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
    // korundu (aynı kimlik + kaynak): yumuşatılmış değer sıçramaz; ease-in aynı normalize değerden küçük çıktı verir
    const eased = bridge.resolved(o).x;
    expect(eased).toBeGreaterThan(0);
    expect(eased).toBeLessThan(smoothed);
    store.undo(); // setMap geri: durum yine korunur, doğrusal eğriye dönüş aynı yumuşatılmış değer
    expect(bridge.resolved(o).x).toBeCloseTo(smoothed, 12);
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

// ADR-0037 §2-3 (K10/K11): palet boyunca gezinme ve palette bağı. Sahte palet manifesti (gerçeği operators/palet).
describe('U-SIG palet (ADR-0037)', () => {
  const made = [];
  const colorManifest = {
    id: 'col',
    kind: 'object',
    name: 'col',
    description: 'test',
    params: { tint: { type: 'color', default: '#112233', label: 'Renk' } },
    create: () => {
      const inst = { objects: [], setParams: vi.fn(), update: vi.fn(), dispose: vi.fn() };
      made.push(inst);
      return inst;
    },
  };
  const paletManifest = {
    id: 'palet',
    kind: 'fx',
    name: 'Palet',
    description: 'test',
    single: true,
    fx: { black: 'lifts' },
    params: {
      count: { type: 'number', min: 2, max: 8, default: 3, label: 'Sayı', bindable: false },
      ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`c${i + 1}`, { type: 'color', default: '#000000', label: `P${i + 1}`, bindable: false }])),
    },
    create: () => ({ build: (x) => x, setParams() {}, dispose() {} }),
  };
  const R = '#ff0000';
  const G = '#00ff00';
  const B = '#0000ff';
  const Y = '#ffff00';

  function psetup() {
    const s = setup();
    s.registry.set('col', colorManifest);
    s.registry.set('palet', paletManifest);
    const ids = { sig: s.add('sig'), col: s.add('col'), pal: s.add('palet') };
    s.store.dispatch({ type: 'node.setParams', id: ids.pal, values: { count: 3, c1: R, c2: G, c3: B, c4: Y } });
    const inst = () => s.bridge.resolved(ids.col);
    const sigLink = (map) => s.link(ids.sig, ids.col, 'tint', { colors: ['#000000', '#ffffff'], ...map });
    const palLink = (output) => {
      const r = s.store.dispatch({ type: 'connection.add', kind: 'palette', from: { node: ids.pal, output }, to: { node: ids.col, param: 'tint' } });
      expect(r.ok, JSON.stringify(r)).toBe(true);
      return r.id;
    };
    return { ...s, ids, inst, sigLink, palLink };
  }

  it('K11: palet varken sinyal → renk palet boyunca gezer (t=0 c1, 0,5 c2, 1 c3)', () => {
    const { sig, step, ids, inst, sigLink } = psetup();
    sigLink();
    for (const [v, want] of [[0, R], [5, G], [10, B]]) {
      sig.control.value = v;
      step();
      expect(inst().tint, `v=${v}`).toBe(want);
    }
    sig.control.value = 2.5; // t=0,25 → c1→c2 yarısı
    step();
    expect(inst().tint).toBe(lerpHex(R, G, 0.5));
  });

  it('K11: range dilimi paletin ikinci yarısı (c2 → c3)', () => {
    const { sig, step, ids, inst, sigLink } = psetup();
    sigLink({ range: [0.5, 1] });
    sig.control.value = 0;
    step();
    expect(inst().tint).toBe(G);
    sig.control.value = 10;
    step();
    expect(inst().tint).toBe(B);
  });

  it('K11: palet yok (silinmiş) ya da enabled:false → A→B', () => {
    const { store, sig, step, ids, inst, sigLink } = psetup();
    sigLink({ colors: ['#000000', '#ffffff'] });
    sig.control.value = 5;
    step();
    expect(inst().tint).toBe(G);
    store.dispatch({ type: 'node.setEnabled', id: ids.pal, enabled: false });
    step();
    expect(inst().tint).toBe(lerpHex('#000000', '#ffffff', 0.5));
    store.dispatch({ type: 'node.setEnabled', id: ids.pal, enabled: true });
    step();
    expect(inst().tint).toBe(G);
    store.dispatch({ type: 'node.remove', id: ids.pal });
    step();
    expect(inst().tint).toBe(lerpHex('#000000', '#ffffff', 0.5));
  });

  it('palette bağı: yuvanın rengi; palet rengi değişince izler; enabled:false → taban; bağ kalkınca taban', () => {
    const { store, step, ids, inst, palLink } = psetup();
    const cid = palLink('c2');
    step();
    expect(inst().tint).toBe(G);
    store.dispatch({ type: 'node.setParam', id: ids.pal, key: 'c2', value: '#ABCDEF' });
    step();
    expect(inst().tint).toBe('#abcdef');
    store.dispatch({ type: 'node.setEnabled', id: ids.pal, enabled: false });
    step();
    expect(inst().tint).toBe('#112233');
    store.dispatch({ type: 'node.setEnabled', id: ids.pal, enabled: true });
    step();
    expect(inst().tint).toBe('#abcdef');
    store.dispatch({ type: 'connection.remove', id: cid });
    step();
    expect(inst().tint).toBe('#112233');
  });

  it('K10: count küçülünce yuva son geçerli renge kırpılır (veri silinmez); büyüyünce geri', () => {
    const { store, step, ids, inst, palLink } = psetup();
    palLink('c4');
    step();
    expect(inst().tint).toBe(B); // count 3: c4 yuvası c3'e kırpılır
    store.dispatch({ type: 'node.setParam', id: ids.pal, key: 'count', value: 4 });
    step();
    expect(inst().tint).toBe(Y);
    store.dispatch({ type: 'node.setParam', id: ids.pal, key: 'count', value: 2 });
    step();
    expect(inst().tint).toBe(G); // c2
    expect(store.state.nodes[ids.pal].params.c4).toBe(Y); // veri silinmedi
    store.dispatch({ type: 'node.setParam', id: ids.pal, key: 'count', value: 4 });
    step();
    expect(inst().tint).toBe(Y);
  });

  it('K10: palet silinince palette bağları gider, nesne tabana döner', () => {
    const { store, step, ids, inst, palLink } = psetup();
    palLink('c1');
    step();
    expect(inst().tint).toBe(R);
    store.dispatch({ type: 'node.remove', id: ids.pal });
    expect(Object.keys(store.state.connections)).toHaveLength(0);
    step();
    expect(inst().tint).toBe('#112233');
  });

  it('K12: palet operatörü kayıtlı değilse palette bağı tabana döner, hata yok', () => {
    const p = psetup();
    p.palLink('c1');
    const ev = createEvaluator({ entryOf: (t) => (t === 'palet' ? undefined : p.store.registry.entry(t)), config });
    ev.sync(p.store.state);
    const node = p.store.state.nodes[p.ids.col];
    const { params } = ev.resolve(node, () => null, 0);
    expect(params.tint).toBe('#112233');
  });
});

describe('U-SIG kazanç (ADR-0040 K3)', () => {
  it('gain 2: sayı bağı çıkışı min(1, 2t) karşılığı; renk bağında t ölçeklenir', () => {
    const s = setup();
    const made = [];
    s.registry.set('col', {
      id: 'col', kind: 'object', name: 'col', description: 'test',
      params: { tint: { type: 'color', default: '#112233', label: 'Renk' } },
      create: () => {
        const inst = { objects: [], setParams: vi.fn(), update: vi.fn(), dispose: vi.fn() };
        made.push(inst);
        return inst;
      },
    });
    const sg = s.add('sig');
    const ob = s.add('obj');
    const col = s.add('col');
    s.link(sg, ob, 'x', { range: [0, 1], gain: 2 });
    s.link(sg, col, 'tint', { colors: ['#ff0000', '#0000ff'], gain: 2 });
    for (const [v, t] of [[2, 0.4], [3, 0.6], [7, 1]]) {
      s.sig.control.value = v;
      s.step();
      expect(s.bridge.resolved(ob).x).toBeCloseTo(Math.min(1, 2 * (v / 10)), 9);
      expect(s.bridge.resolved(col).tint).toBe(lerpHex('#ff0000', '#0000ff', Math.min(1, 2 * (v / 10))));
    }
  });
});

describe('U-SIG lirik bağı (F18 K12)', () => {
  it('K12 lirik.satir → sayı parametresi: tetikte aralık ucu, sinyal yokken taban', () => {
    const obj = objectOp();
    const registry = new Map([
      ['obj', obj.manifest],
      ['lirik', lirik],
    ]);
    const frame = { cur: { lineIndex: 0, sinceLine: 0, sinceWord: Infinity, lineProgress: 0, songProgress: 0, playing: true } };
    const inputs = { lyrics: { frame: () => frame.cur, use: vi.fn() } };
    const store = createStore({ registry, config, random: rng(7), now: fixedNow });
    const bridge = createBridge({ store, registry, scene: new Scene(), context: Object.freeze({}), config, warn: vi.fn(), inputs });
    const s = store.dispatch({ type: 'node.add', operator: 'lirik' });
    const o = store.dispatch({ type: 'node.add', operator: 'obj', params: { x: -1 } });
    const c = store.dispatch({ type: 'connection.add', from: { node: s.id, output: 'satir' }, to: { node: o.id, param: 'x' }, map: { range: [0, 3] } });
    expect(c.ok, JSON.stringify(c)).toBe(true);
    bridge.update({ dt: DT, now: DT, outAspect: 16 / 9 });
    expect(bridge.resolved(o.id).x).toBeCloseTo(3, 9);
    frame.cur = null;
    bridge.update({ dt: DT, now: 2 * DT, outAspect: 16 / 9 });
    expect(bridge.resolved(o.id).x).toBe(-1);
  });
});
