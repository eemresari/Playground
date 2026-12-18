// project-core.test.js: core/project (T3 kendi doğrulaması; T8 genişletir). K13–K16, K18 (şema kısmı).
import { describe, it, expect, vi } from 'vitest';
import { createStore } from '../../../src/core/graph/index.js';
import { serialize, parse } from '../../../src/core/project/file.js';
import { createAutosave } from '../../../src/core/project/autosave.js';
import { registry, fxRegistry, config, rng, fixedNow, randomCommand } from './fixtures.js';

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
    ['yinelenen düğüm kimliği', (f) => { f.nodes.push({ ...f.nodes[0] }); }, 'nodes.3.id'],
    ['aralık dışı', (f) => { f.nodes[0].params.opacity = 2; }, 'nodes.0.params.opacity'],
    ['olmayan uç', (f) => { f.connections[0].to.node = 'n_yok'; }, 'connections.0.to.node'],
    ['döngü', (f) => { f.connections.push({ ...structuredClone(f.connections[1]), id: 'c_geri', from: { node: f.nodes[2].id, output: 'value' }, to: { node: f.nodes[1].id, param: 'rate' }, map: { range: [0.01, 20], smooth: 0, curve: 'linear', invert: false } }); }, 'connections.2.to'],
    ['eksik alan', (f) => { delete f.nodes[1].enabled; }, 'nodes.1.enabled'],
    ['kendine bağlantı', (f) => { f.connections[1].to.node = f.connections[1].from.node; }, 'connections.1.to.node'],
  ];
  it('her geçersiz örnek tam bir hata ve doğru yol', () => {
    for (const [, mutate, path] of cases) {
      const f = base();
      mutate(f);
      const r = parse(JSON.stringify(f), { registry });
      expect(r.ok).toBe(false);
      expect(r.errors).toHaveLength(1);
      expect(r.error.path).toBe(path);
    }
  });


});

describe('U-FILE-PARSE bozuk JSON (K13)', () => {
  it('bozuk JSON çökmeden invalid-json hatası döner', () => {
    expect(parse('{', { registry }).error.code).toBe('invalid-json');
  });
});

describe('U-FILE-MIGRATE (K15)', () => {
  // F6b: güncel sürüm 2 (ADR-0020 §8) → sahte taşıma bir üst sürüme (2→3) kaydırıldı; amaç aynı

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

});


describe('U-FILE-GAIN (ADR-0040 K4)', () => {
  it('gain\'siz eski dosya bayt bayt aynı, version aynı; gain: 2 gidiş-dönüş korunur', () => {
    const { text } = validText();
    const old = parse(text, { registry });
    expect(old.ok).toBe(true);
    expect(serialize(old.state, { registry })).toBe(text);
    expect(text).not.toContain('"gain"');
    const f = JSON.parse(text);
    f.connections[0].map.gain = 2;
    const withGain = JSON.stringify(f, null, 2) + '\n';
    const r = parse(withGain, { registry });
    expect(r.ok, JSON.stringify(r.errors)).toBe(true);
    expect(Object.values(r.state.connections).find((c) => c.id === 'c_a').map.gain).toBe(2);
    const out = serialize(r.state, { registry });
    expect(JSON.parse(out).version).toBe(f.version);
    expect(JSON.parse(out).connections.find((c) => c.id === 'c_a').map.gain).toBe(2);
    expect(parse(out, { registry }).state).toStrictEqual(r.state);
  });
});

describe('U-FILE-ROT (F19a K6)', () => {
  it('rotation alanı olmayan eski dosya yükle-kaydet bayt bayt aynı, version artmaz', () => {
    const { text } = validText();
    expect(text).not.toContain('"rotation"');
    const r = parse(text, { registry });
    expect(r.ok).toBe(true);
    expect(r.warnings).toEqual([]);
    const out = serialize(r.state, { registry });
    expect(out).toBe(text);
    expect(JSON.parse(out).version).toBe(JSON.parse(text).version);
  });

  it('rotation param\'ı sonradan eklenen operatörde eski dosya uyarısız açılır (varsayılan 0), version aynı', () => {
    const { text } = validText();
    const withRot = { ...registry.get('box'), params: { ...registry.get('box').params, rotation: { type: 'number', min: -180, max: 180, default: 0, label: 'R' } } };
    const reg2 = new Map([...registry, ['box', withRot]]);
    const r = parse(text, { registry: reg2 });
    expect(r.ok).toBe(true);
    expect(r.warnings).toEqual([]);
    expect(r.state.nodes[r.state.order[0]].params.rotation).toBe(0);
    expect(JSON.parse(serialize(r.state, { registry: reg2 })).version).toBe(JSON.parse(text).version);
  });
});

describe('U-FILE-FXTARGETS (F19b1 K11)', () => {
  it('targets alanı olmayan eski dosya yükle-kaydet bayt bayt aynı, version artmaz; fx\'li dosya da', () => {
    const { text } = validText();
    expect(text).not.toContain('"targets"');
    const r = parse(text, { registry: fxRegistry });
    expect(r.ok).toBe(true);
    expect(r.warnings).toEqual([]);
    expect(serialize(r.state, { registry: fxRegistry })).toBe(text);
    const store = createStore({ registry: fxRegistry, config, random: rng(3), now: fixedNow });
    store.dispatch({ type: 'node.add', operator: 'box' });
    store.dispatch({ type: 'node.add', operator: 'blur' });
    const withFx = serialize(store.state, { registry: fxRegistry });
    expect(withFx).not.toContain('"targets"');
    const r2 = parse(withFx, { registry: fxRegistry });
    expect(serialize(r2.state, { registry: fxRegistry })).toBe(withFx);
    expect(JSON.parse(withFx).version).toBe(JSON.parse(text).version);
  });

  it('targets\'lı dosyayı fx operatörü olmayan kayıt eksik operatör olarak korur (alan kaybolmaz)', () => {
    const store = createStore({ registry: fxRegistry, config, random: rng(3), now: fixedNow });
    const a = store.dispatch({ type: 'node.add', operator: 'box' }).id;
    store.dispatch({ type: 'node.add', operator: 'blur', targets: [a] });
    const text = serialize(store.state, { registry: fxRegistry });
    const r = parse(text, { registry });
    expect(r.ok, JSON.stringify(r.errors)).toBe(true);
    expect(serialize(r.state, { registry })).toBe(text);
  });

  it('F19 dosyada sarkık / uygunsuz / örtüşen fx hedefleri projeyi reddetmez: onarılır + uyarı (boşalan [] atıl kalır)', () => {
    const store = createStore({ registry: fxRegistry, config, random: rng(3), now: fixedNow });
    const a = store.dispatch({ type: 'node.add', operator: 'box' }).id;
    const b = store.dispatch({ type: 'node.add', operator: 'box' }).id;
    const body = store.dispatch({ type: 'node.add', operator: 'bodyfx' }).id;
    const f1 = store.dispatch({ type: 'node.add', operator: 'blur', targets: [a] }).id;
    const f2 = store.dispatch({ type: 'node.add', operator: 'blur', targets: [a] }).id;
    const f3 = store.dispatch({ type: 'node.add', operator: 'blur', targets: [b] }).id;
    const file = JSON.parse(serialize(store.state, { registry: fxRegistry }));
    const node = (id) => file.nodes.find((n) => n.id === id);
    node(f1).targets = ['yok_1', a, body]; // sarkık + beden efekti + geçerli
    node(f2).targets = ['yok_2']; // tümü geçersiz → [] (tüm çıktıya dönmez)
    node(f3).targets = [b, a]; // f1'in {a} kümesiyle kısmi örtüşme → []
    const r = parse(JSON.stringify(file), { registry: fxRegistry });
    expect(r.ok, JSON.stringify(r.errors)).toBe(true);
    expect(r.state.nodes[f1].targets).toEqual([a]);
    expect(r.state.nodes[f2].targets).toEqual([]);
    expect(r.state.nodes[f3].targets).toEqual([]);
    expect(r.warnings.filter((w) => w.code === 'dangling-ref').map((w) => w.path)).toEqual([`nodes.${file.nodes.findIndex((n) => n.id === f1)}.targets`, `nodes.${file.nodes.findIndex((n) => n.id === f2)}.targets`, `nodes.${file.nodes.findIndex((n) => n.id === f3)}.targets`]);
    // sağlam dosyada uyarı yok
    expect(parse(serialize(store.state, { registry: fxRegistry }), { registry: fxRegistry }).warnings).toEqual([]);
  });
});

describe('U-FILE-SURFACES (F20 K1-K2, ADR-0046 §1-2): dosya sürümü 3', () => {
  const surf = (id, over = {}) => ({ id, name: id, enabled: true, opacity: 1, corners: [0.2, 0.2, 0.8, 0.2, 0.8, 0.8, 0.2, 0.8], mask: null, aspect: 0, quality: 1, ...over });
  /** box + blur + bodyfx içeren geçerli sürüm 3 dosya nesnesi (s_a, s_b yüzeyleri; box s_a'da). */
  function v3() {
    const store = createStore({ registry: fxRegistry, config, random: rng(3), now: fixedNow });
    const box = store.dispatch({ type: 'node.add', operator: 'box' }).id;
    const blur = store.dispatch({ type: 'node.add', operator: 'blur' }).id;
    const body = store.dispatch({ type: 'node.add', operator: 'bodyfx' }).id;
    const file = JSON.parse(serialize(store.state, { registry: fxRegistry }));
    file.surfaces = [surf('s_a'), surf('s_b', { mask: [0, 0, 1, 0, 1, 1], aspect: 1.5, quality: 0.5, opacity: 0.4 })];
    file.nodes.find((n) => n.id === box).surface = 's_a';
    return { file, box, blur, body, node: (id) => file.nodes.find((n) => n.id === id) };
  }
  const open = (file) => parse(JSON.stringify(file), { registry: fxRegistry });

  it('K1 sürüm 2 dosya açılır: surfaces [] eklenir, düğümler aynı, yeniden kayıt sürüm 3 ve kararlı; sürüm 4 reddedilir', () => {
    expect(config.project.version).toBe(3);
    const { text } = validText();
    const old = JSON.parse(text);
    delete old.surfaces;
    old.version = 2;
    const r = parse(JSON.stringify(old), { registry });
    expect(r.ok, JSON.stringify(r.errors)).toBe(true);
    expect(r.migratedFrom).toBe(2);
    expect(r.state.surfaces).toEqual([]);
    const out = serialize(r.state, { registry });
    expect(JSON.parse(out)).toEqual({ ...old, version: 3, surfaces: [] });
    expect(serialize(parse(out, { registry }).state, { registry })).toBe(out);
    expect(out).toBe(text); // yeni dosya = göçmüş dosya
    expect(parse(JSON.stringify({ ...old, version: 4 }), { registry }).error.code).toBe('newer-version');
  });

  it('K1 yüzeyli dosya: kaydet → aç → kaydet aynı bayt, surface alanı korunur', () => {
    const { file, box } = v3();
    const r = open(file);
    expect(r.ok, JSON.stringify(r.errors)).toBe(true);
    expect(r.warnings).toEqual([]);
    expect(r.state.nodes[box].surface).toBe('s_a');
    expect(r.state.surfaces.map((s) => s.id)).toEqual(['s_a', 's_b']);
    const text = serialize(r.state, { registry: fxRegistry });
    expect(JSON.parse(text)).toEqual(file);
    expect(serialize(open(JSON.parse(text)).state, { registry: fxRegistry })).toBe(text);
  });

  it.each([
    ['köşe aralık dışı', (f) => { f.surfaces[0].corners[0] = -0.6; }, 'surface-corners-range', 'surfaces.0'],
    ['içbükey köşeler', (f) => { f.surfaces[0].corners = [0.2, 0.2, 0.8, 0.2, 0.5, 0.4, 0.2, 0.8]; }, 'surface-corners-concave', 'surfaces.0'],
    ['alan çok küçük', (f) => { f.surfaces[1].corners = [0.5, 0.5, 0.51, 0.5, 0.51, 0.51, 0.5, 0.51]; }, 'surface-corners-area', 'surfaces.1'],
    ['2 noktalı maske', (f) => { f.surfaces[1].mask = [0, 0, 1, 1]; }, 'surface-mask-points', 'surfaces.1'],
    ['kendini kesen maske', (f) => { f.surfaces[1].mask = [0, 0, 1, 1, 1, 0, 0, 1]; }, 'surface-mask-self-intersect', 'surfaces.1'],
    ['aspect aralık dışı', (f) => { f.surfaces[0].aspect = 9; }, 'surface-aspect', 'surfaces.0'],
    ['quality aralık dışı', (f) => { f.surfaces[0].quality = 0.1; }, 'surface-quality', 'surfaces.0'],
    ['opacity > 1', (f) => { f.surfaces[0].opacity = 1.5; }, 'surface-opacity', 'surfaces.0'],
    ['yinelenen yüzey kimliği', (f) => { f.surfaces[1].id = 's_a'; }, 'duplicate-id', 'surfaces.1.id'],
    ['9. yüzey (sınır aşımı)', (f) => { for (let i = 0; i < config.surface.maxSurfaces - 1; i++) f.surfaces.push(surf(`s_x${i}`)); }, 'surface-limit', `surfaces.${config.surface.maxSurfaces}`],
    ['bilinmeyen alan', (f) => { f.surfaces[0].projector = 1; }, 'invalid', 'surfaces.0.projector'],
    ['köşe 8 sayı değil', (f) => { f.surfaces[0].corners = [0, 0, 1, 1]; }, 'invalid', 'surfaces.0.corners'],
    ['surfaces yok (sürüm 3)', (f) => { delete f.surfaces; }, 'invalid', 'surfaces'],
  ])('K2 ret: %s', (_n, mutate, code, path) => {
    const { file } = v3();
    mutate(file);
    const r = open(file);
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe(code);
    expect(r.error.path).toBe(path);
  });

  it('K2 düğüm atamaları dosyada onarılır (surface düşer, ana katman) + dangling-ref; kind signal ise reddedilir', () => {
    const { file, box, blur, body, node } = v3();
    node(box).surface = 's_yok'; // surface-unknown
    node(body).surface = 's_a'; // surface-body
    node(blur).surface = 's_b'; // surface-targets
    node(blur).targets = [box];
    const r = open(file);
    expect(r.ok, JSON.stringify(r.errors)).toBe(true);
    expect(r.warnings.filter((w) => w.code === 'dangling-ref')).toHaveLength(3);
    for (const id of [box, body, blur]) expect(r.state.nodes[id].surface, id).toBeUndefined();
    expect(r.state.nodes[blur].targets).toEqual([box]);
    const bad = v3();
    bad.file.nodes.push({ id: 'n_lfo', type: 'lfo', kind: 'signal', name: 'L', enabled: true, params: { rate: 1, depth: 1 }, surface: 's_a' });
    expect(open(bad.file).ok).toBe(false);
  });

  it('K2 store.load aynı kuralları kodla uygular (surface-unknown/body/targets/limit); geçerli yüzeyli durum yüklenir', () => {
    const { file, box, blur, body } = v3();
    const load = (mutate) => {
      const r = open(JSON.parse(JSON.stringify(file)));
      const st = structuredClone(r.state);
      mutate(st);
      return createStore({ registry: fxRegistry, config, random: rng(3), now: fixedNow }).load(st);
    };
    expect(load(() => {}).ok).toBe(true);
    const unknown = load((st) => { st.nodes[box].surface = 's_yok'; });
    expect([unknown.ok, unknown.error?.code ?? unknown.errors?.[0]?.code]).toEqual([false, 'surface-unknown']);
    const bodyErr = load((st) => { st.nodes[body].surface = 's_a'; });
    expect(bodyErr.error?.code ?? bodyErr.errors?.[0]?.code).toBe('surface-body');
    const tgt = load((st) => { st.nodes[blur].surface = 's_a'; st.nodes[blur].targets = [box]; });
    expect(tgt.error?.code ?? tgt.errors?.[0]?.code).toBe('surface-targets');
    const many = load((st) => { for (let i = 0; i < config.surface.maxSurfaces; i++) st.surfaces.push(surf(`s_y${i}`)); });
    expect(many.error?.code ?? many.errors?.[0]?.code).toBe('surface-limit');
    const missing = load((st) => { delete st.surfaces; });
    expect(missing.ok).toBe(false);
  });
});
