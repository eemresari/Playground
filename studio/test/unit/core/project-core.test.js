// project-core.test.js: core/project (T3 kendi doğrulaması; T8 genişletir). K13–K16, K18 (şema kısmı).
import { describe, it, expect, vi } from 'vitest';
import { createStore } from '../../../src/core/graph/index.js';
import { serialize, parse, validateFile, toFile } from '../../../src/core/project/file.js';
import { createAutosave } from '../../../src/core/project/autosave.js';
import { registry, manifests, config, rng, fixedNow, randomCommand } from './fixtures.js';

const ghost = { id: 'ghost', kind: 'signal', name: 'Hayalet', description: 't', params: { gain: { type: 'number', min: 0, max: 4, default: 1, label: 'G' } }, outputs: { value: { label: 'V', min: 0, max: 1 } }, create: () => ({}) };
const fullRegistry = new Map([...registry, ['ghost', ghost]]);

/** Tohumlu rastgele graph (eksik operatörlü düğüm için ghost türü de kullanılır). */
function randomGraph(seed, steps = 150) {
  const store = createStore({ registry: fullRegistry, config, random: rng(seed), now: fixedNow });
  const rand = rng(seed * 31 + 1);
  for (let i = 0; i < steps; i++) store.dispatch(randomCommand(store, rand, { types: ['box', 'lfo', 'ghost'], maxNodes: 40 }));
  return store.state;
}

function validText() {
  const store = createStore({ registry, config, random: rng(3), now: fixedNow });
  const box = store.dispatch({ type: 'node.add', operator: 'box' }).id;
  const lfo = store.dispatch({ type: 'node.add', operator: 'lfo' }).id;
  const lfo2 = store.dispatch({ type: 'node.add', operator: 'lfo' }).id;
  // Bağlantılar dosyaya kimlik sırasıyla yazılır: dizinler (connections.0/1) ekleme sırasıyla aynı kalsın diye sabit kimlik
  store.dispatch({ type: 'connection.add', id: 'c_a', from: { node: lfo, output: 'value' }, to: { node: box, param: 'x' } });
  store.dispatch({ type: 'connection.add', id: 'c_b', from: { node: lfo, output: 'value' }, to: { node: lfo2, param: 'rate' } });
  return { text: serialize(store.state, { registry }), state: store.state, box, lfo, lfo2 };
}

describe('U-FILE-RT (K13) kaydet → aç eşitliği', () => {
  it('50 tohumlu graph: parse(serialize(s)).state toStrictEqual s; iki serialize aynı bayt', () => {
    let missingSeen = 0;
    for (let seed = 1; seed <= 50; seed++) {
      // ghost'u bilmeyen kayıtla aç → eksik operatörlü düğümler
      const first = parse(serialize(randomGraph(seed), { registry: fullRegistry }), { registry });
      expect(first.ok).toBe(true);
      missingSeen += first.warnings.filter((w) => w.code === 'missing-operator').length;
      const s = first.state;
      const text = serialize(s, { registry });
      expect(serialize(s, { registry })).toBe(text);
      const r = parse(text, { registry });
      expect(r.ok).toBe(true);
      expect(r.state).toStrictEqual(s);
      expect(serialize(r.state, { registry })).toBe(text);
      expect(text.endsWith('}\n')).toBe(true);
    }
    expect(missingSeen).toBeGreaterThan(0);
  });
});

describe('U-FILE-SCHEMA (K14) her geçersiz örnek tam bir hata ve doğru yol', () => {
  const { text, box } = validText();
  const base = () => JSON.parse(text);
  const cases = [
    ['format', (f) => { f.format = 'baska'; }, 'format'],
    ['version büyük', (f) => { f.version = 99; }, 'version'],
    ['yinelenen düğüm kimliği', (f) => { f.nodes.push({ ...f.nodes[0] }); }, 'nodes.3.id'],
    ['bilinmeyen kök anahtar', (f) => { f.safety = { face: false }; }, 'safety'],
    ['kök face', (f) => { f.face = 0; }, 'face'],
    ['aralık dışı', (f) => { f.nodes[0].params.opacity = 2; }, 'nodes.0.params.opacity'],
    ['sayı yerine metin', (f) => { f.nodes[0].params.x = '1'; }, 'nodes.0.params.x'],
    ['olmayan uç', (f) => { f.connections[0].to.node = 'n_yok'; }, 'connections.0.to.node'],
    ['döngü', (f) => { f.connections.push({ ...structuredClone(f.connections[1]), id: 'c_geri', from: { node: f.nodes[2].id, output: 'value' }, to: { node: f.nodes[1].id, param: 'rate' }, map: { range: [0.01, 20], smooth: 0, curve: 'linear', invert: false } }); }, 'connections.2.to'],
    ['çift bağlama', (f) => { f.connections.push({ ...structuredClone(f.connections[0]), id: 'c_iki', from: { node: f.nodes[2].id, output: 'phase' } }); }, 'connections.2.to'],
    ['eksik alan', (f) => { delete f.nodes[1].enabled; }, 'nodes.1.enabled'],
    ['geçersiz kimlik', (f) => { f.nodes[1].id = '1abc'; }, 'nodes.1.id'],
    ['kendine bağlantı', (f) => { f.connections[1].to.node = f.connections[1].from.node; }, 'connections.1.to.node'],
    ['sinyal olmayan kaynak', (f) => { f.connections[1].from.node = f.nodes[0].id; }, 'connections.1.from.node'],
  ];
  it.each(cases)('%s', (_n, mutate, path) => {
    const f = base();
    mutate(f);
    const r = parse(JSON.stringify(f), { registry });
    expect(r.ok).toBe(false);
    expect(r.errors).toHaveLength(1);
    expect(r.error.path).toBe(path);
    expect(r.error.message).not.toMatch(/Invalid|Expected|received/);
  });

  it('__proto__ parametre anahtarı ve kimliği', () => {
    const t1 = text.replace('"x": 0,', '"__proto__": 1, "x": 0,');
    const r1 = parse(t1, { registry });
    expect(r1.errors).toHaveLength(1);
    expect(r1.error.path).toBe('nodes.0.params.__proto__');
    const t2 = text.replaceAll(box, '__proto__');
    const r2 = parse(t2, { registry });
    expect(r2.ok).toBe(false);
    expect(r2.error.path).toBe('nodes.0.id');
    expect({}.x).toBeUndefined();
  });

  it('NaN (nesne doğrulaması), boyut sınırı, bozuk JSON', () => {
    const f = toFile(validText().state, { registry });
    f.nodes[0].params.x = Number.NaN;
    const r = validateFile(f, { registry });
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].path).toBe('nodes.0.params.x');
    const small = { ...config, project: { ...config.project, maxBytes: 100 } };
    expect(parse(text, { registry, config: small }).error.code).toBe('too-large');
    expect(parse('{', { registry }).error.code).toBe('invalid-json');
    const newer = text.replace(`"version": ${config.project.version}`, `"version": ${config.project.version + 1}`);
    expect(parse(newer, { registry }).error.message).toMatch(/daha yeni bir sürümle kaydedilmiş/);
  });
});

describe('U-FILE-MIGRATE (K15)', () => {
  // F6b: güncel sürüm 2 (ADR-0020 §8) → sahte taşıma bir üst sürüme (2→3) kaydırıldı; amaç aynı
  it('sahte v2→v3 taşıması uygulanır', () => {
    const cur = config.project.version;
    const next = { ...config, project: { ...config.project, version: cur + 1 } };
    const migrations = { [cur]: (f) => ({ ...f, meta: { ...f.meta, name: `${f.meta.name} (taşındı)` } }) };
    const r = parse(validText().text, { registry, config: next, migrations });
    expect(r.ok).toBe(true);
    expect(r.state.version).toBe(cur + 1);
    expect(r.state.meta.name).toBe('Adsız (taşındı)');
    expect(r.migratedFrom).toBe(cur);
    expect(parse(validText().text, { registry, config: next }).error.code).toBe('no-migration');
  });

  it('eksik parametre varsayılanla dolar, fazla parametre atılır + uyarı, eksik operatör korunur', () => {
    const f = JSON.parse(validText().text);
    delete f.nodes[0].params.color;
    f.nodes[0].params.eskiAnahtar = 3;
    f.nodes[1].params.constructor = 1;
    f.nodes[2].type = 'ghost';
    f.nodes[2].params = { gain: 2, 'a.b': 'ş', on: true };
    const r = parse(JSON.stringify(f), { registry });
    expect(r.ok).toBe(true);
    const [n0, n1, n2] = r.state.order.map((id) => r.state.nodes[id]);
    expect(n0.params.color).toBe('#ffffff');
    expect(Object.hasOwn(n0.params, 'eskiAnahtar')).toBe(false);
    expect(Object.hasOwn(n1.params, 'constructor')).toBe(false);
    expect(r.warnings.map((w) => w.code).sort()).toEqual(['dropped-param', 'dropped-param', 'missing-operator']);
    expect(n2).toEqual({ ...f.nodes[2] });
    // değişmeden yazılır
    const out = JSON.parse(serialize(r.state, { registry }));
    expect(out.nodes[2]).toEqual(f.nodes[2]);
    expect(out.connections).toEqual(f.connections);
    // store'a yüklenir; eksik düğüm düzenlenemez ama silinebilir
    const store = createStore({ registry, config });
    expect(store.load(r.state).ok).toBe(true);
    expect(store.dispatch({ type: 'node.setParam', id: n2.id, key: 'gain', value: 1 }).error.code).toBe('unknown-operator');
    expect(store.dispatch({ type: 'node.rename', id: n2.id, name: 'b' }).ok).toBe(true);
  });
});

function fakePlatform(stored = null) {
  return {
    stored,
    writes: [],
    flushes: [],
    corrupt: [],
    notes: [],
    autosave: {
      read: async function () { return this.owner.stored; },
      write: async function (t) { this.owner.writes.push(t); this.owner.stored = t; },
      flush: function (t) { this.owner.flushes.push(t); this.owner.stored = t; },
      keepCorrupt: async function (t) { this.owner.corrupt.push(t); this.owner.stored = null; },
    },
    notify(level, message) { this.notes.push([level, message]); },
  };
}
const platformOf = (stored) => {
  const p = fakePlatform(stored);
  p.autosave.owner = p;
  return p;
};

describe('U-AUTO (K16)', () => {
  it('art arda 10 değişiklik = delayMs sonra 1 yazım; flush hemen yazar', async () => {
    vi.useFakeTimers();
    try {
      const store = createStore({ registry, config, now: fixedNow });
      const p = platformOf(null);
      const auto = createAutosave({ store, platform: p, config });
      const id = store.dispatch({ type: 'node.add', operator: 'box' }).id;
      for (let i = 0; i < 9; i++) store.dispatch({ type: 'node.setParam', id, key: 'x', value: i / 10 });
      vi.advanceTimersByTime(config.autosave.delayMs - 1);
      expect(p.writes).toHaveLength(0);
      vi.advanceTimersByTime(1);
      await auto.idle;
      expect(p.writes).toHaveLength(1);
      expect(parse(p.writes[0], { registry }).state).toStrictEqual(store.state);
      store.dispatch({ type: 'node.setParam', id, key: 'y', value: 1 });
      expect(auto.pending).toBe(true);
      expect(auto.flush()).toBe(true);
      expect(p.flushes).toHaveLength(1);
      vi.advanceTimersByTime(config.autosave.delayMs * 2);
      await auto.idle;
      expect(p.writes).toHaveLength(1);
      auto.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('açılış geri yüklemesi yazma tetiklemez; bozuk metin → keepCorrupt + boş proje + uyarı', async () => {
    vi.useFakeTimers();
    try {
      const { text, state } = validText();
      const store = createStore({ registry, config, now: fixedNow });
      const p = platformOf(text);
      const auto = createAutosave({ store, platform: p, config });
      const r = await auto.restore();
      expect(r.restored).toBe(true);
      expect(store.state).toStrictEqual(state);
      expect(store.canUndo).toBe(false);
      vi.advanceTimersByTime(config.autosave.delayMs * 4);
      await auto.idle;
      expect(p.writes).toHaveLength(0);

      const store2 = createStore({ registry, config, now: fixedNow });
      const p2 = platformOf('{ bozuk');
      const auto2 = createAutosave({ store: store2, platform: p2, config });
      const r2 = await auto2.restore();
      expect(r2).toMatchObject({ restored: false, corrupt: true });
      expect(p2.corrupt).toEqual(['{ bozuk']);
      expect(store2.state.order).toEqual([]);
      expect(p2.notes[0][0]).toBe('warn');
      vi.advanceTimersByTime(config.autosave.delayMs * 4);
      await auto2.idle;
      expect(p2.writes).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

it('manifest fikstürü sabit', () => {
  expect(manifests.map((m) => m.id)).toEqual(['box', 'lfo']);
});
