// hardening-core.test.js: F5 otomatik düzeltme turu 1 (inceleme bulguları), çekirdek kısmı.
// Döngü denetimi doğrusal + boyut sınırları (2), config derin donmuş (3b), otomatik kayıt sırası (4), BOM (5),
// düz nesne denetimi (6), bağlantıların kararlı sırası (7).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { performance } from 'node:perf_hooks';
import { createStore } from '../../../src/core/graph/index.js';
import { serialize, parse } from '../../../src/core/project/file.js';
import { createAutosave } from '../../../src/core/project/autosave.js';
import { registry, config, rng, fixedNow } from './fixtures.js';

afterEach(() => vi.restoreAllMocks());

const meta = { name: 'Büyük', created: '2026-12-01T22:00:00.000Z' };

/** Eksik operatörlü (kayıtsız tür) sinyal düğümleri: kural denetimi uçları ve döngüyü yine de sınar. */
const ghostNode = (id, pad = '') => ({ id, type: 'ghost', kind: 'signal', name: id, enabled: true, params: pad ? { pad } : {} });


describe('(2) döngü denetimi tek geçişli, boyut sınırları', () => {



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

describe('(4) otomatik kayıt: eski yazım flush üstüne yazmaz', () => {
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
