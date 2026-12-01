// hardening-core.test.js: F5 otomatik düzeltme turu 1 (inceleme bulguları), çekirdek kısmı.
// Döngü denetimi doğrusal + boyut sınırları (2), config derin donmuş (3b), otomatik kayıt sırası (4), BOM (5),
// düz nesne denetimi (6), bağlantıların kararlı sırası (7).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { performance } from 'node:perf_hooks';
import { createStore } from '../../../src/core/graph/index.js';
import { checkGraph, stronglyConnected } from '../../../src/core/graph/rules.js';
import { isPlainObject } from '../../../src/core/graph/schema.js';
import { serialize, parse } from '../../../src/core/project/file.js';
import { createAutosave } from '../../../src/core/project/autosave.js';
import { registry, config, rng, fixedNow } from './fixtures.js';

afterEach(() => vi.restoreAllMocks());

const MAP = { range: [0, 1], smooth: 0, curve: 'linear', invert: false };
const meta = { name: 'Büyük', created: '2026-12-01T22:00:00.000Z' };

/** Eksik operatörlü (kayıtsız tür) sinyal düğümleri: kural denetimi uçları ve döngüyü yine de sınar. */
const ghostNode = (id, pad = '') => ({ id, type: 'ghost', kind: 'signal', name: id, enabled: true, params: pad ? { pad } : {} });
const link = (id, from, to, param) => ({ id, kind: 'signal', from: { node: from, output: 'value' }, to: { node: to, param }, map: MAP });

/**
 * maxNodes düğüm, ~maxConnections bağlantı (zincir + atlamalı zincir; ters sırada: artımlı DFS için en kötü durum),
 * düğüm başı dolgu ile toplam ~targetBytes.
 */
function bigFile({ targetBytes = 19_500_000, cycle = false } = {}) {
  const n = config.project.maxNodes;
  const ids = Array.from({ length: n }, (_, i) => `n${String(i).padStart(5, '0')}`);
  const connections = [];
  for (let j = n - 1; j >= 1; j--) {
    connections.push(link(`a${j}`, ids[j - 1], ids[j], 'a'));
    if (j >= 2) connections.push(link(`b${j}`, ids[j - 2], ids[j], 'b'));
  }
  if (cycle) connections.push(link('geri', ids[n - 1], ids[0], 'c'));
  const shell = { format: config.project.format, version: config.project.version, meta, nodes: ids.map((id) => ghostNode(id)), connections, assets: [] };
  const base = JSON.stringify(shell).length;
  const pad = 'x'.repeat(Math.max(0, Math.floor((targetBytes - base) / n) - 12));
  shell.nodes = ids.map((id) => ghostNode(id, pad));
  return JSON.stringify(shell);
}

describe('(2) döngü denetimi tek geçişli, boyut sınırları', () => {
  it('stronglyConnected: döngü bileşenleri, döngüsüz kenarlar ayrı bileşen', () => {
    const adj = new Map([
      ['a', ['b']],
      ['b', ['c']],
      ['c', ['a', 'd']],
      ['d', ['e']],
    ]);
    const comp = stronglyConnected(adj);
    expect(comp.get('a')).toBe(comp.get('b'));
    expect(comp.get('b')).toBe(comp.get('c'));
    expect(comp.get('d')).not.toBe(comp.get('c'));
    expect(comp.get('e')).not.toBe(comp.get('d'));
  });

  it('checkGraph: iki ayrı döngü → iki hata, her biri döngüyü kapatan (dosya sırasıyla son) bağlantıda', () => {
    const nodes = ['p', 'q', 'r', 's', 't'].map((id) => ghostNode(id));
    const connections = [
      link('c0', 'p', 'q', 'a'),
      link('c1', 'r', 's', 'a'),
      link('c2', 'q', 'p', 'a'), // p ↔ q kapanır
      link('c3', 's', 't', 'a'),
      link('c4', 't', 'r', 'a'), // r → s → t → r kapanır
    ];
    const errors = checkGraph({ nodes, connections }, () => undefined);
    expect(errors.map((e) => [e.code, e.path.join('.')])).toEqual([
      ['cycle', 'connections.2.to'],
      ['cycle', 'connections.4.to'],
    ]);
    expect(checkGraph({ nodes, connections: connections.filter((c) => c.id !== 'c2' && c.id !== 'c4') }, () => undefined)).toEqual([]);
  });

  it('~20 MB dosya (maxNodes düğüm, ~maxConnections ters sıralı zincir) 1 s içinde ayrıştırılır; döngülüsü 1 s içinde reddedilir', () => {
    const text = bigFile();
    expect(text.length).toBeGreaterThan(18_000_000);
    expect(text.length).toBeLessThanOrEqual(config.project.maxBytes);
    let t = performance.now();
    const r = parse(text);
    const okMs = performance.now() - t;
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    expect(r.state.order).toHaveLength(config.project.maxNodes);

    const bad = bigFile({ cycle: true });
    t = performance.now();
    const rc = parse(bad);
    const cycleMs = performance.now() - t;
    expect(rc.ok).toBe(false);
    expect(rc.error.code).toBe('cycle');
    console.log(`[(2)] ${(text.length / 1e6).toFixed(1)} MB: geçerli ${okMs.toFixed(0)} ms, döngülü ${cycleMs.toFixed(0)} ms`);
    expect(okMs).toBeLessThan(1000);
    expect(cycleMs).toBeLessThan(1000);
  });

  it('sınır aşımı: dosya, store.load ve ekleme komutları reddeder (too-many)', () => {
    const n = config.project.maxNodes + 1;
    const nodes = Array.from({ length: n }, (_, i) => ghostNode(`n${i}`));
    const file = { format: config.project.format, version: config.project.version, meta, nodes, connections: [] };
    const t = performance.now();
    const r = parse(JSON.stringify(file));
    expect(performance.now() - t).toBeLessThan(500);
    expect(r.ok).toBe(false);
    expect(r.error).toMatchObject({ code: 'too-many', path: 'nodes' });

    const small = { ...config, project: { ...config.project, maxNodes: 2, maxConnections: 1 } };
    const store = createStore({ registry, config: small, random: rng(1), now: fixedNow });
    const box = store.dispatch({ type: 'node.add', operator: 'box' }).id;
    const lfo = store.dispatch({ type: 'node.add', operator: 'lfo' }).id;
    expect(store.dispatch({ type: 'node.add', operator: 'box' }).error.code).toBe('too-many');
    expect(store.dispatch({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: box, param: 'x' } }).ok).toBe(true);
    expect(store.dispatch({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: box, param: 'y' } }).error.code).toBe('too-many');

    const big = createStore({ registry, config, random: rng(2), now: fixedNow });
    const state = structuredClone(big.state);
    for (let i = 0; i < 3; i++) {
      const id = `n${i}`;
      state.nodes[id] = { id, type: 'box', kind: 'object', name: id, enabled: true, params: {} };
      state.order.push(id);
    }
    const s2 = createStore({ registry, config: small, now: fixedNow });
    expect(s2.load(state).error.code).toBe('too-many');
  });
});

describe('(3b) config derin donmuş', () => {
  it('safety.face.dim/dimMin ve diğer alt nesneler çalışma anında yazılamaz', () => {
    const before = { ...config.safety.face };
    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.safety)).toBe(true);
    expect(Object.isFrozen(config.safety.face)).toBe(true);
    expect(Object.isFrozen(config.output.windowed)).toBe(true);
    expect(Object.isFrozen(config.connection.curves)).toBe(true);
    expect(() => {
      config.safety.face.dim = 0;
    }).toThrow(TypeError);
    expect(() => {
      config.safety.face.dimMin = 0;
    }).toThrow(TypeError);
    expect(() => {
      config.safety = {};
    }).toThrow(TypeError);
    expect(config.safety.face).toEqual(before);
  });
});

describe('(4) otomatik kayıt: eski yazım flush üstüne yazmaz; hatadan sonra flush yazar', () => {
  function manualTimers() {
    const q = new Map();
    let seq = 0;
    return {
      setTimeout: (fn) => (q.set(++seq, fn), seq),
      clearTimeout: (id) => q.delete(id),
      fire() {
        const all = [...q.values()];
        q.clear();
        for (const fn of all) fn();
      },
    };
  }

  it('kuyrukta bekleyen eski eşzamansız yazım flush\'tan sonra atlanır', async () => {
    const store = createStore({ registry, config, random: rng(1), now: fixedNow });
    const timers = manualTimers();
    let release;
    const gate = new Promise((r) => (release = r));
    const disk = { text: null, writes: [], flushes: [] };
    const platform = {
      autosave: {
        read: async () => null,
        // Yazım çağrı anında diske iner (localStorage / ana süreçte sıralı IPC); yanıt geç gelir → sonraki yazım
        // kuyrukta bekler.
        async write(t) {
          disk.writes.push(t);
          disk.text = t;
          if (disk.writes.length === 1) await gate;
        },
        flush(t) {
          disk.flushes.push(t);
          disk.text = t;
        },
        keepCorrupt: async () => {},
      },
    };
    const auto = createAutosave({ store, platform, config, timers });
    const id = store.dispatch({ type: 'node.add', operator: 'box' }).id;
    timers.fire(); // yazım 1 başlar (bekler)
    await Promise.resolve();
    store.dispatch({ type: 'node.setParam', id, key: 'x', value: 0.5 });
    timers.fire(); // yazım 2 kuyrukta
    store.dispatch({ type: 'node.setParam', id, key: 'x', value: 0.9 });
    expect(auto.flush()).toBe(true); // son durum eşzamanlı
    const last = serialize(store.state, { registry, config });
    expect(disk.text).toBe(last);
    release();
    await auto.idle;
    expect(disk.writes).toHaveLength(1); // yazım 2 atlandı
    expect(disk.text, 'eski metin flush üstüne yazılmamalı').toBe(last);
    auto.dispose();
  });

  it('eşzamansız yazım hatasından sonra (zamanlayıcı yok) flush son durumu yazar', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store = createStore({ registry, config, random: rng(2), now: fixedNow });
    const timers = manualTimers();
    const flushes = [];
    const notes = [];
    const platform = {
      autosave: {
        read: async () => null,
        write: async () => {
          throw new Error('Disk dolu');
        },
        flush: (t) => flushes.push(t),
        keepCorrupt: async () => {},
      },
      notify: (l, m) => notes.push([l, m]),
    };
    const auto = createAutosave({ store, platform, config, timers });
    expect(auto.flush()).toBe(false); // değişiklik yok, hata yok → yazmaz
    store.dispatch({ type: 'node.add', operator: 'box' });
    timers.fire();
    await auto.idle;
    expect(notes).toHaveLength(1);
    expect(auto.pending).toBe(false);
    expect(auto.flush()).toBe(true);
    expect(flushes).toEqual([serialize(store.state, { registry, config })]);
    expect(auto.flush()).toBe(false); // artık başarılı: yeniden yazmaz
    auto.dispose();
  });
});

describe('(5) UTF-8 BOM', () => {
  it('baştaki BOM atılır, dosya açılır', () => {
    const store = createStore({ registry, config, random: rng(3), now: fixedNow });
    store.dispatch({ type: 'node.add', operator: 'box' });
    const text = serialize(store.state, { registry });
    const r = parse(`﻿${text}`, { registry });
    expect(r.ok).toBe(true);
    expect(r.state).toStrictEqual(store.state);
  });
});

describe('(6) düz nesne denetimi (prototip)', () => {
  it('isPlainObject: yalnız Object.prototype ya da null prototip', () => {
    expect(isPlainObject({})).toBe(true);
    expect(isPlainObject(Object.create(null))).toBe(true);
    expect(isPlainObject(new Map())).toBe(false);
    expect(isPlainObject(new Date())).toBe(false);
    expect(isPlainObject([])).toBe(false);
    expect(isPlainObject(null)).toBe(false);
    expect(isPlainObject(new (class X {})())).toBe(false);
  });

  it('store.load(Map) ve Map sözlüklü durum reddedilir', () => {
    const store = createStore({ registry, config, now: fixedNow });
    expect(store.load(new Map()).ok).toBe(false);
    const state = { ...structuredClone(store.state), nodes: new Map() };
    const r = store.load(state);
    expect(r.ok).toBe(false);
    expect(r.error.path).toBe('nodes');
  });
});

describe('(7) bağlantılar kimliğe göre kararlı sırada', () => {
  it('kaydet → bağlantı sil → geri al → kaydet aynı bayt; düğüm sil → geri al da aynı', () => {
    const store = createStore({ registry, config, random: rng(7), now: fixedNow });
    const box = store.dispatch({ type: 'node.add', operator: 'box' }).id;
    const lfo = store.dispatch({ type: 'node.add', operator: 'lfo' }).id;
    const lfo2 = store.dispatch({ type: 'node.add', operator: 'lfo' }).id;
    const c1 = store.dispatch({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: box, param: 'x' } }).id;
    store.dispatch({ type: 'connection.add', from: { node: lfo2, output: 'value' }, to: { node: box, param: 'y' } });
    store.dispatch({ type: 'connection.add', from: { node: lfo, output: 'phase' }, to: { node: lfo2, param: 'rate' } });
    const text = serialize(store.state, { registry });
    const keys = Object.keys(store.state.connections);

    expect(store.dispatch({ type: 'connection.remove', id: c1 }).ok).toBe(true);
    expect(store.undo()).toBe(true);
    expect(Object.keys(store.state.connections), 'senaryo: ekleme sırası değişmiş olmalı').not.toEqual(keys);
    expect(serialize(store.state, { registry })).toBe(text);

    expect(store.dispatch({ type: 'node.remove', id: lfo }).ok).toBe(true);
    expect(store.undo()).toBe(true);
    expect(serialize(store.state, { registry })).toBe(text);

    const ids = JSON.parse(text).connections.map((c) => c.id);
    expect(ids).toEqual([...ids].sort());
  });
});
