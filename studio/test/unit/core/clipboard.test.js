// clipboard.test.js: F19c K29-K35 (ADR-0043): pano yükü (copyNodes) ve yapıştırma planı (planPaste) + nodes.paste ile uçtan uca. Saf; Node'da çalışır.
import { describe, it, expect } from 'vitest';
import { createStore, copyNodes, planPaste, pasteOffset } from '../../../src/core/graph/index.js';
import { config, rng, fixedNow, fxManifest } from './fixtures.js';

const noop = () => ({ setParams() {}, dispose() {} });
const num = (min, max, extra = {}) => ({ type: 'number', min, max, default: 0, label: 'S', ...extra });
const shape = {
  id: 'shp', kind: 'object', name: 'Şekil', description: 't',
  params: { x: num(-2, 2), y: num(-1, 1), size: num(0, 3, { default: 1 }), tint: { type: 'color', default: '#ffffff', label: 'R' } },
  edit: { pos: ['x', 'y'] },
  create: noop,
};
const plain = { id: 'plain', kind: 'object', name: 'Düz', description: 't', params: { x: num(-2, 2) }, create: noop };
const img = { id: 'img', kind: 'object', name: 'Görsel', description: 't', params: { src: { type: 'asset', accept: 'image', label: 'D' }, x: num(-2, 2) }, maskSource: { asset: 'src' }, create: noop };
const mask = { id: 'mask', kind: 'object', name: 'Maske', description: 't', params: { source: { type: 'node', accept: 'maskSource', label: 'K' } }, create: noop };
const lfo = { id: 'lfo', kind: 'signal', name: 'LFO', description: 't', params: { rate: num(0.01, 20, { default: 1 }) }, outputs: { value: { label: 'D', min: 0, max: 1 } }, create: noop };
const pal = { id: 'palet', kind: 'fx', name: 'Palet', description: 't', single: true, fx: { black: 'lifts' }, params: { c1: { type: 'color', default: '#010000', label: 'P', bindable: false } }, create: noop };
const registry = new Map([shape, plain, img, mask, lfo, pal, fxManifest('blur')].map((m) => [m.id, m]));

const ASSET = 'a'.repeat(64);
const make = () => createStore({ registry, config, random: rng(11), now: fixedNow });
const add = (store, operator, extra = {}) => {
  const r = store.dispatch({ type: 'node.add', operator, ...extra });
  expect(r.ok, JSON.stringify(r.error)).toBe(true);
  return r.id;
};
const link = (store, from, to, param, map) => {
  const r = store.dispatch({ type: 'connection.add', from: { node: from, output: 'value' }, to: { node: to, param }, ...(map ? { map } : {}) });
  expect(r.ok, JSON.stringify(r.error)).toBe(true);
  return r.id;
};
const copy = (store, ids) => copyNodes(store.state, ids, store.registry);
const paste = (store, items, extra = {}) => {
  const r = store.dispatch({ type: 'nodes.paste', items, ...extra });
  expect(r.ok, JSON.stringify(r.error)).toBe(true);
  return r;
};

describe('K29 copyNodes', () => {
  it('düz JSON, structuredClone eşit, düğüm kimliği yok, state ile paylaşım yok', () => {
    const store = make();
    const a = add(store, 'shp', { params: { x: 1 } });
    const b = add(store, 'plain');
    const payload = copy(store, [b, a]);
    expect(payload.v).toBe(config.clipboard.version);
    expect(payload.nodes.map((n) => n.ref)).toEqual(['n0', 'n1']); // state.order sırası
    expect(payload.nodes[0]).toMatchObject({ type: 'shp', name: 'Şekil 1', enabled: true, params: { x: 1 } });
    expect(structuredClone(payload)).toStrictEqual(payload);
    expect(JSON.parse(JSON.stringify(payload))).toStrictEqual(payload);
    const text = JSON.stringify(payload);
    expect(text).not.toContain(a);
    expect(text).not.toContain(b);
    expect(payload.nodes[0].params).not.toBe(store.state.nodes[a].params);
    expect(Object.isFrozen(payload.nodes[0].params)).toBe(false);
  });

  it('≤ maxNodes; aşımı, boş seçim ve eksik operatör', () => {
    const store = make();
    const ids = Array.from({ length: config.clipboard.maxNodes + 1 }, () => add(store, 'plain'));
    expect(copy(store, ids.slice(0, config.clipboard.maxNodes)).nodes).toHaveLength(config.clipboard.maxNodes);
    expect(copy(store, ids)).toBeNull();
    expect(copy(store, [])).toBeNull();
    expect(copy(store, ['yok'])).toBeNull();
    const small = { ...store.state, nodes: { ...store.state.nodes, [ids[0]]: { ...store.state.nodes[ids[0]], type: 'bilinmeyen' } } };
    expect(copyNodes(small, [ids[0]], store.registry)).toBeNull();
  });
});

describe('K30 planPaste: kimlik, ad, enabled', () => {
  it('yeni benzersiz kimlik; Ad kopya / Ad kopya 2 / kopyanın kopyası; enabled korunur', () => {
    const store = make();
    const a = add(store, 'shp');
    store.dispatch({ type: 'node.setEnabled', id: a, enabled: false });
    const payload = copy(store, [a]);
    const p1 = planPaste(store.state, store.registry, payload);
    expect(p1.ok).toBe(true);
    expect(p1.nodes[0].id).not.toBe(a);
    expect(p1.nodes[0].name).toBe('Şekil 1 kopya');
    expect(p1.nodes[0].enabled).toBe(false);
    const r1 = paste(store, payload);
    const r2 = paste(store, payload);
    expect(store.state.nodes[r1.ids[0]].name).toBe('Şekil 1 kopya');
    expect(store.state.nodes[r2.ids[0]].name).toBe('Şekil 1 kopya 2');
    expect(new Set([a, ...r1.ids, ...r2.ids]).size).toBe(3);
    expect(store.state.nodes[r2.ids[0]].enabled).toBe(false);
    const r3 = paste(store, copy(store, [r2.ids[0]]));
    expect(store.state.nodes[r3.ids[0]].name).toBe('Şekil 1 kopya 3');
    // iki düğümlü paket: adlar kendi içinde de çakışmaz
    const dup = { ...payload, nodes: [payload.nodes[0], { ...payload.nodes[0], ref: 'n1' }] };
    const names = planPaste(store.state, store.registry, dup).nodes.map((n) => n.name);
    expect(new Set(names).size).toBe(2);
  });

  it('120 karakter sınırı aşılmaz', () => {
    const store = make();
    const a = add(store, 'plain', { name: 'x'.repeat(120) });
    const r = paste(store, copy(store, [a]));
    expect([...store.state.nodes[r.ids[0]].name].length).toBeLessThanOrEqual(120);
    expect(store.state.nodes[r.ids[0]].name.endsWith(' kopya')).toBe(true);
  });
});

describe('K31 sinyal bağları', () => {
  it('gelen bağ aynı kaynağa, map (kazanç dahil) aynen, bağ kimliği yeni; giden bağ kopyalanmaz', () => {
    const store = make();
    const src = add(store, 'lfo');
    const a = add(store, 'shp');
    const c1 = link(store, src, a, 'x', { range: [-1, 1], smooth: 0.2, curve: 'linear', invert: true, gain: 1.5 });
    const payload = copy(store, [a]);
    expect(payload.connections).toHaveLength(1);
    paste(store, payload);
    const conns = Object.values(store.state.connections);
    expect(conns).toHaveLength(2);
    const added = conns.find((c) => c.id !== c1);
    expect(added.from).toEqual({ node: src, output: 'value' });
    expect(added.to.param).toBe('x');
    expect(added.to.node).not.toBe(a);
    expect(added.map).toStrictEqual(store.state.connections[c1].map);
    expect(added.map.gain).toBe(1.5);
    // kaynak kopyalanırsa onu kullananlar kopyalanmaz
    expect(copy(store, [src]).connections).toEqual([]);
    paste(store, copy(store, [src]));
    expect(Object.keys(store.state.connections)).toHaveLength(2);
  });

  it('kaynak da kopya kümesindeyse bağ yeni kaynağa kurulur', () => {
    const store = make();
    const src = add(store, 'lfo');
    const a = add(store, 'shp');
    link(store, src, a, 'x');
    const r = paste(store, copy(store, [src, a]));
    const [newSrc, newA] = r.ids;
    const added = Object.values(store.state.connections).find((c) => c.to.node === newA);
    expect(added.from.node).toBe(newSrc);
    expect(Object.values(store.state.connections)).toHaveLength(2);
  });

  it('kaynak hedef projede yok (ya da tür farklı): bağ atlanır ve sayılır; düğüm yine gelir', () => {
    const store = make();
    const src = add(store, 'lfo');
    const a = add(store, 'shp');
    link(store, src, a, 'x');
    const payload = copy(store, [a]);
    const other = make();
    const r = paste(other, payload);
    expect(r.ids).toHaveLength(1);
    expect(r.skippedConnections).toBe(1);
    expect(Object.keys(other.state.connections)).toHaveLength(0);
    // aynı kimlik, farklı tür
    const third = make();
    third.dispatch({ type: 'node.add', operator: 'plain', id: src });
    expect(paste(third, payload).skippedConnections).toBe(1);
  });

  it('döngü oluşturan (bozuk) pano bağı atlanır: dış kaynak kopyanın kendi sinyaline bağlı', () => {
    const store = make();
    const s1 = add(store, 'lfo');
    const s2 = add(store, 'lfo');
    link(store, s1, s2, 'rate'); // s1 → s2
    const payload = copy(store, [s1]);
    // s1' kopyasına s2'den bağ + s1' → s2 yok: döngü olmaz; ama kopya s2'ye dönüşen yol yok. Bozuk: kopya kendi kendine kaynak (ref)
    payload.connections = [{ kind: 'signal', from: { ref: 'n0' }, output: 'value', to: { ref: 'n0', param: 'rate' } }];
    const plan = planPaste(store.state, store.registry, payload);
    expect(plan.connections).toEqual([]);
    expect(plan.skipped.connections).toBe(1);
    // çift bağlama
    payload.connections = [
      { kind: 'signal', from: { node: s2, type: 'lfo' }, output: 'value', to: { ref: 'n0', param: 'rate' } },
      { kind: 'signal', from: { node: s2, type: 'lfo' }, output: 'value', to: { ref: 'n0', param: 'rate' } },
    ];
    const plan2 = planPaste(store.state, store.registry, payload);
    expect(plan2.connections).toHaveLength(1);
    expect(plan2.skipped.connections).toBe(1);
  });

  it('palet bağı: kopya aynı palete bağlanır; palet de kümedeyse palet single olduğundan mevcut palete eşlenir', () => {
    const store = make();
    const p = add(store, 'palet');
    const a = add(store, 'shp');
    const r0 = store.dispatch({ type: 'connection.add', kind: 'palette', from: { node: p, output: 'c1' }, to: { node: a, param: 'tint' } });
    expect(r0.ok, JSON.stringify(r0.error)).toBe(true);
    const r = paste(store, copy(store, [a]));
    const added = Object.values(store.state.connections).find((c) => c.to.node === r.ids[0]);
    expect(added).toMatchObject({ kind: 'palette', from: { node: p, output: 'c1' }, to: { param: 'tint' } });
    expect('map' in added).toBe(false);
    const r2 = paste(store, copy(store, [p, a]));
    expect(r2.skippedNodes).toBe(1);
    expect(r2.ids).toHaveLength(1);
    expect(Object.values(store.state.connections).find((c) => c.to.node === r2.ids[0]).from.node).toBe(p);
  });
});

describe('K32 konum ofseti', () => {
  it('edit.pos anahtarlarına eklenir, aralığa kırpılır; edit\'siz nesne ofsetsiz; bağlı parametreye yazılmaz', () => {
    const store = make();
    const a = add(store, 'shp', { params: { x: 0.5, y: 0.5 } });
    const edge = add(store, 'shp', { params: { x: 1.99, y: -0.99 } });
    const p = add(store, 'plain', { params: { x: 0.5 } });
    const sig = add(store, 'lfo');
    const bound = add(store, 'shp', { params: { x: 0.5, y: 0.5 } });
    link(store, sig, bound, 'x', { range: [-1, 1] });
    const offset = { dx: 0.1, dy: -0.2 };
    const r = paste(store, copy(store, [a, edge, p, bound]), { offset });
    const [na, nedge, np, nbound] = r.ids.map((id) => store.state.nodes[id].params);
    expect(na.x).toBeCloseTo(0.6, 6);
    expect(na.y).toBeCloseTo(0.3, 6);
    expect(nedge.x).toBe(2); // kırpıldı
    expect(nedge.y).toBe(-1);
    expect(np.x).toBe(0.5);
    expect(nbound.x).toBe(0.5); // bağlı: ofset yok
    expect(nbound.y).toBeCloseTo(0.3, 6);
    // kaynak değişmedi
    expect(store.state.nodes[a].params.x).toBe(0.5);
  });

  it('ofset yok ya da sıfır: konum aynı; pasteOffset n katı', () => {
    const store = make();
    const a = add(store, 'shp', { params: { x: 0.5 } });
    const r = paste(store, copy(store, [a]));
    expect(store.state.nodes[r.ids[0]].params.x).toBe(0.5);
    const o = pasteOffset(config, 3);
    expect(o.dx).toBeCloseTo(config.ui.edit.pasteOffset.dx * 3, 9);
    expect(o.dy).toBeCloseTo(config.ui.edit.pasteOffset.dy * 3, 9);
    expect(pasteOffset(config).dx).toBe(config.ui.edit.pasteOffset.dx);
  });
});

describe('K34 fx hedefleri ve node parametresi', () => {
  it('hedef aynı kalır; kümedeyse yeniden eşlenir; projede yoksa []', () => {
    const store = make();
    const a = add(store, 'shp');
    const b = add(store, 'shp');
    const fx = add(store, 'blur', { targets: [a, b] });
    // yalnız fx kopyası: hedefler dışarıda, aynı kalır (aynı küme = aynı katman, çakışma yok)
    const r1 = paste(store, copy(store, [fx]));
    expect(store.state.nodes[r1.ids[0]].targets).toEqual([a, b]);
    expect(r1.targetsReset).toBe(0);
    // küme: a + fx → a' yeniden eşlenir, b dışarıda aynı; a' ile a farklı küme ama a katmanı çakışır → [] ve targetsReset
    const r2 = paste(store, copy(store, [a, fx]));
    const [newA, newFx] = r2.ids;
    expect(store.state.nodes[newFx].targets).toEqual([]);
    expect(r2.targetsReset).toBe(1); // [a', b] eski [a, b] ile b'de çakışır: kopya atıl gelir
    expect(newA).not.toBe(a);
    // başka proje: hedefler yok → []
    const other = make();
    const r3 = paste(other, copy(store, [fx]));
    expect(other.state.nodes[r3.ids[0]].targets).toEqual([]);
  });

  it('tüm çıktı fx (targets yok) alansız gelir; kümedeki tek hedef yeni kimliğe eşlenir', () => {
    const store = make();
    const a = add(store, 'shp');
    const global = add(store, 'blur');
    const r = paste(store, copy(store, [global]));
    expect('targets' in store.state.nodes[r.ids[0]]).toBe(false);
    const fx = add(store, 'blur', { targets: [a] });
    const r2 = paste(store, copy(store, [a, fx]));
    const [na, nfx] = r2.ids;
    expect(store.state.nodes[nfx].targets).toEqual([na]);
    expect(r2.targetsReset).toBe(0);
  });

  it('node parametresi: kümedeki kaynağa yeni kimlik, dışarıdaki aynen, projede yoksa boş', () => {
    const store = make();
    const im = add(store, 'img');
    const mk = add(store, 'mask', { params: { source: im } });
    const r1 = paste(store, copy(store, [mk]));
    expect(store.state.nodes[r1.ids[0]].params.source).toBe(im);
    const r2 = paste(store, copy(store, [im, mk]));
    expect(store.state.nodes[r2.ids[1]].params.source).toBe(r2.ids[0]);
    const other = make();
    const r3 = paste(other, copy(store, [mk]));
    expect(other.state.nodes[r3.ids[0]].params.source).toBe('');
  });
});

describe('K35 künye', () => {
  const assetCmd = { type: 'asset.register', id: ASSET, kind: 'image', name: 'k.png', mime: 'image/png', bytes: 10 };

  it('hedefte olmayan künye aynı komutla eklenir; varsa dokunulmaz', () => {
    const store = make();
    expect(store.dispatch(assetCmd).ok).toBe(true);
    const im = add(store, 'img', { params: { src: ASSET } });
    const payload = copy(store, [im]);
    expect(payload.assets[ASSET]).toMatchObject({ kind: 'image', name: 'k.png' });
    const other = make();
    const r = paste(other, payload);
    expect(other.state.assets[ASSET]).toEqual({ kind: 'image', name: 'k.png', mime: 'image/png', bytes: 10 });
    expect(other.state.nodes[r.ids[0]].params.src).toBe(ASSET);
    expect(other.history.undo).toBe(1);
    other.undo();
    expect(other.state.assets).toEqual({});
    // künye aynı projede zaten var: tablo aynı kalır
    const before = store.state.assets;
    paste(store, payload);
    expect(store.state.assets).toEqual(before);
  });

  it('künye ne hedefte ne panoda: parametre boş gelir', () => {
    const store = make();
    store.dispatch(assetCmd);
    const im = add(store, 'img', { params: { src: ASSET } });
    const payload = copy(store, [im]);
    payload.assets = {};
    const other = make();
    const r = paste(other, payload);
    expect(other.state.nodes[r.ids[0]].params.src).toBe('');
  });
});
