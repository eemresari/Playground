// graph-core.test.js: core/graph (T3 kendi doğrulaması; T8 genişletir). K5–K11.
import { describe, it, expect, vi } from 'vitest';
import { createStore, createRegistry } from '../../../src/core/graph/index.js';
import { registry, config, rng, fixedNow, randomCommand } from './fixtures.js';

const make = (opts = {}) => createStore({ registry, config, random: rng(7), now: fixedNow, ...opts });

function seeded() {
  const store = make();
  const box = store.dispatch({ type: 'node.add', operator: 'box' }).id;
  const lfo = store.dispatch({ type: 'node.add', operator: 'lfo' }).id;
  const lfo2 = store.dispatch({ type: 'node.add', operator: 'lfo' }).id;
  const conn = store.dispatch({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: box, param: 'x' } }).id;
  return { store, box, lfo, lfo2, conn };
}

/** Geçersiz komut: ok:false, durum aynı referans, geçmiş boyu aynı (K5). */
function expectRejected(store, cmd, code) {
  const before = store.state;
  const hist = store.history;
  const r = store.dispatch(cmd);
  expect(r.ok).toBe(false);
  if (code) expect(r.error.code).toBe(code);
  expect(typeof r.error.message).toBe('string');
  expect(store.state).toBe(before);
  expect(store.history).toEqual(hist);
  return r.error;
}

describe('U-GRAPH-OPS (K5)', () => {
  it('her komutun olumlu yolu', () => {
    const { store, box, lfo, lfo2, conn } = seeded();
    expect(store.state.nodes[box]).toMatchObject({ type: 'box', kind: 'object', name: 'Kutu 1', enabled: true });
    expect(store.state.nodes[box].params).toMatchObject({ x: 0, opacity: 1, form: 'rect' });
    expect(store.state.order).toEqual([box, lfo, lfo2]);
    expect(store.state.nodes[lfo2].name).toBe('LFO 2');
    expect(store.state.connections[conn].map).toEqual({ range: [-3, 3], smooth: 0, curve: 'linear', invert: false });

    expect(store.dispatch({ type: 'node.rename', id: box, name: 'Ğ kutu' }).ok).toBe(true);
    expect(store.dispatch({ type: 'node.setParam', id: box, key: 'y', value: 1.5 }).ok).toBe(true);
    expect(store.dispatch({ type: 'node.setParams', id: box, values: { form: 'ellipse', color: '#00ff00', visible: false, label: 'ş' } }).ok).toBe(true);
    expect(store.dispatch({ type: 'node.setEnabled', id: box, enabled: false }).ok).toBe(true);
    expect(store.dispatch({ type: 'node.move', id: box, index: 2 }).ok).toBe(true);
    expect(store.state.order).toEqual([lfo, lfo2, box]);
    expect(store.dispatch({ type: 'connection.setMap', id: conn, map: { range: [-1, 1], invert: true } }).ok).toBe(true);
    expect(store.dispatch({ type: 'project.rename', name: 'Gösteri' }).ok).toBe(true);
    const n = store.state.nodes[box];
    expect(n).toMatchObject({ name: 'Ğ kutu', enabled: false, params: { y: 1.5, form: 'ellipse', color: '#00ff00', visible: false, label: 'ş' } });
    expect(store.state.connections[conn].map).toEqual({ range: [-1, 1], smooth: 0, curve: 'linear', invert: true });
    expect(store.state.meta.name).toBe('Gösteri');
    expect(store.dispatch({ type: 'connection.remove', id: conn }).ok).toBe(true);
    expect(store.dispatch({ type: 'node.add', operator: 'box', index: 0, params: { x: -3 } }).ok).toBe(true);
    expect(store.state.nodes[store.state.order[0]].params.x).toBe(-3);
    expect(store.dispatch({ type: 'node.remove', id: lfo }).ok).toBe(true);
    expect(Object.hasOwn(store.state.nodes, lfo)).toBe(false);
  });

  it('geçersiz komutlar durumu ve geçmişi değiştirmez', () => {
    const { store, box, lfo } = seeded();
    expectRejected(store, { type: 'node.nope' }, 'invalid-command');
    expectRejected(store, null, 'invalid-command');
    expectRejected(store, { type: 'node.add', operator: 'yok' }, 'unknown-operator');
    expectRejected(store, { type: 'node.add', operator: 'box', params: { x: 9 } }, 'invalid-value');
    expectRejected(store, { type: 'node.add', operator: 'box', index: 99 }, 'out-of-range');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'x', value: Number.NaN }, 'invalid-value');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'x', value: Infinity }, 'invalid-value');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'x', value: '1' }, 'invalid-value');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'form', value: 'tri' }, 'invalid-value');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'color', value: 'red' }, 'invalid-value');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'label', value: 'x'.repeat(41) }, 'invalid-value');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'nope', value: 1 }, 'unknown-param');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'x', value: undefined }, 'invalid-command');
    expectRejected(store, { type: 'node.rename', id: box, name: '' }, 'invalid-command');
    expectRejected(store, { type: 'node.move', id: box, index: 3 }, 'out-of-range');
    expectRejected(store, { type: 'node.remove', id: 'n_yok' }, 'not-found');
    expectRejected(store, { type: 'connection.remove', id: 'c_yok' }, 'not-found');
    expectRejected(store, { type: 'project.rename', name: 'x'.repeat(121) }, 'invalid-command');
    expectRejected(store, { type: 'node.add', operator: 'box', id: lfo }, 'duplicate-id');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'x', value: () => 1 }, 'invalid-command');
  });

  it('boş işlem geçmişe girmez ve bildirim yapmaz', () => {
    const { store, box } = seeded();
    const fn = vi.fn();
    store.subscribe(fn);
    const h = store.history;
    expect(store.dispatch({ type: 'node.setParam', id: box, key: 'x', value: 0 }).ok).toBe(true);
    expect(store.history).toEqual(h);
    expect(fn).not.toHaveBeenCalled();
  });
});

describe('U-GRAPH-IMM (K6) değişmez alanlar yazılamaz', () => {
  it.each([
    ['node.setParam id', (c) => ({ type: 'node.setParam', id: c.box, key: 'id', value: 'n_x' })],
    ['node.setParam type', (c) => ({ type: 'node.setParam', id: c.box, key: 'type', value: 'lfo' })],
    ['node.setParam kind', (c) => ({ type: 'node.setParam', id: c.box, key: 'kind', value: 'signal' })],
    ['node.setParams id', (c) => ({ type: 'node.setParams', id: c.box, values: { id: 'n_x' } })],
    ['node.rename + type', (c) => ({ type: 'node.rename', id: c.box, name: 'a', kind: 'signal' })],
    ['node.setEnabled + id', (c) => ({ type: 'node.setEnabled', id: c.box, enabled: true, newId: 'x' })],
    ['node.move + type', (c) => ({ type: 'node.move', id: c.box, index: 0, operator: 'lfo' })],
    ['connection.setMap from', (c) => ({ type: 'connection.setMap', id: c.conn, map: { from: { node: c.lfo2, output: 'value' } } })],
    ['connection.setMap to', (c) => ({ type: 'connection.setMap', id: c.conn, map: { to: { node: c.lfo2, param: 'rate' } } })],
    ['connection.setMap kind', (c) => ({ type: 'connection.setMap', id: c.conn, map: {}, kind: 'x' })],
    ['connection.setMap id', (c) => ({ type: 'connection.setMap', id: c.conn, map: { id: 'c_x' } })],
  ])('%s', (_name, build) => {
    const ctx = seeded();
    expectRejected(ctx.store, build(ctx));
  });
});

describe('U-GRAPH-PROTO (K7) prototip güvenliği', () => {
  it('constructor/toString/hasOwnProperty kimlikleri eklenir, bulunur, silinir', () => {
    const store = make();
    for (const id of ['constructor', 'toString', 'hasOwnProperty']) {
      expect(store.dispatch({ type: 'node.add', operator: 'lfo', id })).toEqual({ ok: true, id });
    }
    expect(store.dispatch({ type: 'node.add', operator: 'box', id: 'valueOf' }).ok).toBe(true);
    const c = store.dispatch({ type: 'connection.add', id: 'toString', from: { node: 'constructor', output: 'value' }, to: { node: 'toString', param: 'rate' } });
    expect(c).toEqual({ ok: true, id: 'toString' });
    expect(store.dispatch({ type: 'connection.add', id: 'constructor', from: { node: 'hasOwnProperty', output: 'value' }, to: { node: 'valueOf', param: 'x' } }).ok).toBe(true);
    // döngü: toString → constructor kapatır
    expect(store.dispatch({ type: 'connection.add', from: { node: 'toString', output: 'value' }, to: { node: 'constructor', param: 'rate' } }).error.code).toBe('cycle');
    expect(store.dispatch({ type: 'node.setParam', id: 'constructor', key: 'rate', value: 5 }).ok).toBe(true);
    expect(store.undo()).toBe(true); // immer applyPatches 'constructor' yolunu reddederdi
    expect(store.state.nodes.constructor.params.rate).toBe(1);
    expect(store.redo()).toBe(true);
    expect(store.dispatch({ type: 'node.remove', id: 'constructor' }).ok).toBe(true);
    expect(Object.hasOwn(store.state.nodes, 'constructor')).toBe(false);
    expect(Object.hasOwn(store.state.connections, 'toString')).toBe(false);
    expect(store.undo()).toBe(true);
    expect(store.state.nodes.constructor.id).toBe('constructor');
    expect(store.state.connections.toString.id).toBe('toString');
  });

  it('olmayan constructor "yok"; __proto__ kimliği ve parametre anahtarı reddedilir', () => {
    const store = make();
    expectRejected(store, { type: 'node.remove', id: 'constructor' }, 'not-found');
    expectRejected(store, { type: 'node.rename', id: 'toString', name: 'a' }, 'not-found');
    expectRejected(store, { type: 'connection.remove', id: 'hasOwnProperty' }, 'not-found');
    expectRejected(store, { type: 'node.add', operator: 'box', id: '__proto__' }, 'invalid-command');
    expectRejected(store, { type: 'node.add', operator: 'constructor' }, 'unknown-operator');
    const box = store.dispatch({ type: 'node.add', operator: 'box' }).id;
    expectRejected(store, { type: 'node.setParam', id: box, key: '__proto__', value: 1 }, 'invalid-command');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'constructor', value: 1 }, 'unknown-param');
    expectRejected(store, { type: 'node.setParams', id: box, values: JSON.parse('{"__proto__": {"x": 1}}') }, 'unknown-param');
    expectRejected(store, { type: 'node.add', operator: 'box', params: JSON.parse('{"__proto__": 1}') }, 'unknown-param');
    expect({}.x).toBeUndefined();
  });
});

describe('U-GRAPH-RULES (K8)', () => {
  it('bağlantı kuralları', () => {
    const { store, box, lfo, lfo2 } = seeded();
    const add = (from, output, to, param) => ({ type: 'connection.add', from: { node: from, output }, to: { node: to, param } });
    expect(expectRejected(store, add(lfo, 'value', lfo, 'rate')).code).toBe('self-connection');
    expect(expectRejected(store, add(box, 'value', lfo, 'rate')).code).toBe('not-signal');
    expect(expectRejected(store, add(lfo, 'nope', lfo2, 'rate')).code).toBe('unknown-output');
    expect(expectRejected(store, add(lfo, 'value', box, 'form')).code).toBe('not-bindable');
    expect(expectRejected(store, add(lfo, 'value', box, 'seed')).code).toBe('not-bindable');
    expect(expectRejected(store, add(lfo, 'value', box, 'nope')).code).toBe('unknown-param');
    expect(expectRejected(store, add(lfo2, 'phase', box, 'x')).code).toBe('double-binding');
    expect(expectRejected(store, add(lfo, 'value', 'n_yok', 'x')).code).toBe('missing-node');
    expect(expectRejected(store, { ...add(lfo, 'value', box, 'y'), map: { range: [-9, 1] } }).code).toBe('out-of-range');
    expect(expectRejected(store, { ...add(lfo, 'value', box, 'y'), map: { curve: 'zigzag' } }).code).toBe('invalid-value');
    // 2 düğümlü döngü
    expect(store.dispatch(add(lfo, 'value', lfo2, 'rate')).ok).toBe(true);
    expect(expectRejected(store, add(lfo2, 'value', lfo, 'rate')).code).toBe('cycle');
    // 3 düğümlü döngü
    const lfo3 = store.dispatch({ type: 'node.add', operator: 'lfo' }).id;
    expect(store.dispatch(add(lfo2, 'value', lfo3, 'rate')).ok).toBe(true);
    expect(expectRejected(store, add(lfo3, 'value', lfo, 'depth')).code).toBe('cycle');
    // döngü olmayan elmas
    expect(store.dispatch(add(lfo, 'phase', lfo3, 'depth')).ok).toBe(true);
  });

  it('düğüm silme bağlantılarını aynı geri al adımında siler', () => {
    const { store, box, lfo, lfo2, conn } = seeded();
    const c2 = store.dispatch({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: lfo2, param: 'rate' } }).id;
    const before = store.state;
    const undoBefore = store.history.undo;
    expect(store.dispatch({ type: 'node.remove', id: lfo }).ok).toBe(true);
    expect(store.history.undo).toBe(undoBefore + 1);
    expect(Object.keys(store.state.connections)).toEqual([]);
    expect(store.state.order).toEqual([box, lfo2]);
    store.undo();
    expect(store.state).toStrictEqual(before);
    expect(Object.keys(store.state.connections).sort()).toEqual([conn, c2].sort());
  });
});

describe('U-HIST (K9)', () => {
  it('tohumlu 1000 rastgele komut: her geri al önceki, her yinele sonraki anlık görüntü', () => {
    const store = make({ random: rng(20261201) });
    const rand = rng(42);
    const snaps = [store.state];
    let applied = 0;
    for (let i = 0; i < 1000; i++) {
      const before = store.state;
      const r = store.dispatch(randomCommand(store, rand, { maxNodes: 200 }));
      if (r.ok && store.state !== before) {
        snaps.push(store.state);
        applied++;
      }
    }
    expect(applied).toBeGreaterThan(600);
    expect(store.history.undo).toBe(Math.min(applied, config.history.limit));
    for (let k = snaps.length - 1; k > 0; k--) {
      expect(store.undo()).toBe(true);
      expect(store.state).toStrictEqual(snaps[k - 1]);
    }
    expect(store.undo()).toBe(false);
    for (let k = 1; k < snaps.length; k++) {
      expect(store.redo()).toBe(true);
      expect(store.state).toStrictEqual(snaps[k]);
    }
    expect(store.redo()).toBe(false);
  });

  it('coalesceKey: 100 setParam = 1 adım; geri al zinciri keser', () => {
    const { store, box } = seeded();
    const before = store.state;
    const n = store.history.undo;
    for (let i = 1; i <= 100; i++) store.dispatch({ type: 'node.setParam', id: box, key: 'y', value: i / 100 }, { coalesceKey: 'drag' });
    expect(store.history.undo).toBe(n + 1);
    expect(store.state.nodes[box].params.y).toBe(1);
    store.undo();
    expect(store.state).toStrictEqual(before);
    store.redo();
    store.dispatch({ type: 'node.setParam', id: box, key: 'y', value: 0.5 }, { coalesceKey: 'drag' });
    expect(store.history.undo).toBe(n + 2); // yinele sonrası yeni zincir
  });

  it('sınır history.limit; yeni komut yinele yığınını boşaltır; load geçmişi sıfırlar', () => {
    const store = make({ config: { ...config, history: { limit: 5 } } });
    const id = store.dispatch({ type: 'node.add', operator: 'box' }).id;
    for (let i = 0; i < 10; i++) store.dispatch({ type: 'node.setParam', id, key: 'x', value: i / 10 });
    expect(store.history.undo).toBe(5);
    store.undo();
    store.undo();
    expect(store.history.redo).toBe(2);
    store.dispatch({ type: 'node.setParam', id, key: 'y', value: 1 });
    expect(store.history.redo).toBe(0);
    expect(store.canRedo).toBe(false);
    expect(store.load(store.state).ok).toBe(true);
    expect(store.history).toEqual({ undo: 0, redo: 0, limit: 5 });
    expect(store.canUndo).toBe(false);
  });
});

describe('U-HIST-FREEZE (K10)', () => {
  it('çağıranın nesneleri dondurulmaz; store.state donmuş', () => {
    const store = make();
    expect(Object.isFrozen(store.state)).toBe(true);
    const params = { x: 1 };
    const cmd = { type: 'node.add', operator: 'box', params };
    const id = store.dispatch(cmd).id;
    expect(Object.isFrozen(cmd)).toBe(false);
    expect(Object.isFrozen(params)).toBe(false);
    const values = { y: 1 };
    store.dispatch({ type: 'node.setParams', id, values });
    expect(Object.isFrozen(values)).toBe(false);
    const input = structuredClone(store.state);
    expect(store.load(input).ok).toBe(true);
    expect(Object.isFrozen(input)).toBe(false);
    expect(Object.isFrozen(input.nodes[id].params)).toBe(false);
    expect(Object.isFrozen(store.state)).toBe(true);
    expect(Object.isFrozen(store.state.nodes[id].params)).toBe(true);
    expect(Object.isFrozen(store.state.order)).toBe(true);
    params.x = 2; // çağıran değiştirebilir, durum etkilenmez
    expect(store.state.nodes[id].params.x).toBe(1);
  });

  it('geçersiz load reddedilir, durum değişmez', () => {
    const { store, box } = seeded();
    const before = store.state;
    const bad = structuredClone(before);
    bad.nodes[box].params.x = 99;
    const r = store.load(bad);
    expect(r.ok).toBe(false);
    expect(r.error.path).toBe(`nodes.${box}.params.x`);
    expect(store.state).toBe(before);
    expect(store.load({ ...structuredClone(before), safety: { face: false } }).ok).toBe(false);
    const noOrder = structuredClone(before);
    noOrder.order.pop();
    expect(store.load(noOrder).ok).toBe(false);
  });
});

describe('U-STORE-SUB (K11)', () => {
  it('her dispatch/undo/redo/load bir kez, doğru origin; atan dinleyici diğerlerini durdurmaz; abonelikten çıkış', () => {
    const store = make();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const events = [];
    store.subscribe(() => {
      throw new Error('bilerek');
    });
    const off = store.subscribe((e) => events.push(e));
    const cmd = { type: 'node.add', operator: 'box' };
    store.dispatch(cmd);
    store.undo();
    store.redo();
    store.load(store.emptyState());
    expect(events.map((e) => e.origin)).toEqual(['dispatch', 'undo', 'redo', 'load']);
    expect(events[0].command).toEqual(cmd);
    expect(events[0].patches.length).toBeGreaterThan(0);
    expect(Array.isArray(events[1].patches) && events[1].patches.length > 0).toBe(true);
    expect(events[3].patches).toBeNull();
    expect(events[0].prev).not.toBe(events[0].state);
    expect(warn).toHaveBeenCalledTimes(4);
    off();
    store.dispatch(cmd);
    expect(events).toHaveLength(4);
    warn.mockRestore();
  });

  it('createRegistry: dizi, Map, düz nesne kaynakları; bozuk manifest eksik sayılır', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bad = { id: 'bad', kind: 'object', name: 'B', params: { opacity: { type: 'number', min: 0, max: 1, default: 1, label: 'o' } } };
    const reg = createRegistry([...registry.values(), bad], { config });
    expect(reg.has('box')).toBe(true);
    expect(reg.has('bad')).toBe(false);
    expect(reg.has('constructor')).toBe(false);
    expect(Object.keys(reg.specs('box')).at(-1)).toBe('opacity');
    expect(reg.specs('lfo').opacity).toBeUndefined();
    expect(createRegistry({ box: registry.get('box') }, { config }).has('toString')).toBe(false);
    warn.mockRestore();
  });
});
