// node-control.test.js: F9b-4b T84 `node` parametre kontrolü (K168, K169). Saf model (aday listesi, ipucu/durum) Node'da;
// kontrol, jsdom'suz küçük sahte DOM ile (mevcut ui testleriyle aynı yaklaşım). Gerçek panel çizimi e2e'dedir.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createStore } from '../../../src/core/graph/index.js';
import { nodeCandidates, nodeRefModel, createNodeRef, groupParamKeys, CAMERA_LABEL, NO_CANDIDATE_HINT, MISSING_HINT } from '../../../src/ui/controls/noderef.js';
import { isBindable } from '../../../src/ui/bind/model.js';
import { config, rng, fixedNow } from '../core/fixtures.js';

const noop = () => ({ setParams() {}, dispose() {} });
const imageManifest = {
  id: 'img', kind: 'object', name: 'Görsel', description: 't',
  params: { src: { type: 'asset', accept: 'image', label: 'Dosya' }, x: { type: 'number', min: -2, max: 2, default: 0, label: 'X' }, y: { type: 'number', min: -2, max: 2, default: 0, label: 'Y' } },
  maskSource: { asset: 'src' },
  edit: { pos: ['x', 'y'] },
  create: noop,
};
const shapeManifest = { id: 'shp', kind: 'object', name: 'Şekil', description: 't', params: { x: imageManifest.params.x }, create: noop };
const specNode = { type: 'node', accept: 'maskSource', label: 'Kaynak', group: 'temel' };
const effectManifest = { id: 'fx', kind: 'object', name: 'Efekt', description: 't', params: { source: specNode }, create: noop };
const registry = new Map([imageManifest, shapeManifest, effectManifest].map((m) => [m.id, m]));
const newStore = () => createStore({ registry, config, random: rng(7), now: fixedNow });
const add = (store, operator, name) => {
  const r = store.dispatch({ type: 'node.add', operator, ...(name ? { name } : {}) });
  expect(r.ok, JSON.stringify(r.error)).toBe(true);
  return r.id;
};
const entryOf = (store) => (t) => store.registry.entry(t);

describe('K168 nodeCandidates / nodeRefModel (saf)', () => {
  it('yalnız maskSource taşıyanlar, şekil ve kendisi yok, graph sırası', () => {
    const store = newStore();
    const a = add(store, 'img');
    add(store, 'shp');
    const fx = add(store, 'fx');
    const b = add(store, 'img');
    const list = nodeCandidates(store.state, entryOf(store), fx, 'maskSource');
    expect(list.map((c) => c.id)).toEqual([a, b]);
    expect(list.map((c) => c.name)).toEqual([store.state.nodes[a].name, store.state.nodes[b].name]);
    // seçili düğüm görsel ise kendisi çıkar
    expect(nodeCandidates(store.state, entryOf(store), a, 'maskSource').map((c) => c.id)).toEqual([b]);
  });

  it('boş durum: aday yok → "Sahnede görsel yok"; aday varsa ipucu yok', () => {
    const store = newStore();
    add(store, 'shp');
    const fx = add(store, 'fx');
    const m = nodeRefModel({ state: store.state, entryOf: entryOf(store), selfId: fx, accept: 'maskSource', value: '', status: 'camera' });
    expect(m.candidates).toEqual([]);
    expect(m.hint).toBe(NO_CANDIDATE_HINT);
    expect(m.status).toBe('camera');
    add(store, 'img');
    expect(nodeRefModel({ state: store.state, entryOf: entryOf(store), selfId: fx, accept: 'maskSource', value: '', status: null }).hint).toBe('');
  });

  it('K169 eksik durumu: status "missing" → MISSING_HINT ve status korunur; yoksa null', () => {
    const store = newStore();
    const img = add(store, 'img');
    const fx = add(store, 'fx');
    const base = { state: store.state, entryOf: entryOf(store), selfId: fx, accept: 'maskSource', value: img };
    expect(nodeRefModel({ ...base, status: 'missing' })).toMatchObject({ hint: MISSING_HINT, status: 'missing' });
    expect(nodeRefModel({ ...base, status: 'ready' })).toMatchObject({ hint: '', status: 'ready' });
    expect(nodeRefModel({ ...base, status: undefined })).toMatchObject({ hint: '', status: null });
  });

  it('adayda olmayan geçerli değer listede kendi adıyla kalır (seçim yanlış gösterilmez)', () => {
    const store = newStore();
    const fx = add(store, 'fx');
    const m = nodeRefModel({ state: store.state, entryOf: entryOf(store), selfId: fx, accept: 'maskSource', value: 'n_yok', status: null });
    expect(m.candidates).toEqual([{ id: 'n_yok', name: 'n_yok' }]);
  });

  it('node türü bağlanamaz (isBindable false)', () => {
    expect(isBindable(specNode)).toBe(false);
  });

  it('seçim node.setParam ile yazılır, tek geri al; uygunsuz hedef reddedilir', () => {
    const store = newStore();
    const img = add(store, 'img');
    const shp = add(store, 'shp');
    const fx = add(store, 'fx');
    const set = (value) => store.dispatch({ type: 'node.setParam', id: fx, key: 'source', value });
    expect(set(img).ok).toBe(true);
    expect(store.state.nodes[fx].params.source).toBe(img);
    expect(set(shp).ok).toBe(false);
    expect(set('').ok).toBe(true);
    expect(store.state.nodes[fx].params.source).toBe('');
    store.undo?.();
    expect(store.state.nodes[fx].params.source).toBe(img);
  });
});

// --- küçük sahte DOM ---------------------------------------------------------------------------------------------
function fakeEl(tag) {
  const n = {
    tag, className: '', textContent: '', value: '', selectedIndex: 0, dataset: {}, attrs: {}, children: [], listeners: {}, replaces: 0,
    setAttribute(k, v) { this.attrs[k] = String(v); },
    append(...c) { this.children.push(...c); },
    replaceChildren(...c) { this.replaces++; this.children = c; },
    addEventListener(t, f) { this.listeners[t] = f; },
    fire(t) { this.listeners[t]?.(); },
  };
  return n;
}
let hadDoc;
beforeAll(() => {
  hadDoc = Object.getOwnPropertyDescriptor(globalThis, 'document');
  vi.stubGlobal('document', { createElement: fakeEl, activeElement: null });
});
afterAll(() => {
  vi.unstubAllGlobals();
  if (hadDoc) Object.defineProperty(globalThis, 'document', hadDoc);
});
const labels = (c) => c.element.children.map((o) => o.textContent);

describe('K168 createNodeRef (sahte DOM)', () => {
  it('seçenekler: Kamera bedeni + adaylar; başlangıç değeri seçili; .st-select', () => {
    const c = createNodeRef({ label: 'Kaynak', value: 'n2', candidates: [{ id: 'n1', name: 'A' }, { id: 'n2', name: 'B' }] });
    expect(c.element.className).toBe('st-select');
    expect(labels(c)).toEqual([CAMERA_LABEL, 'A', 'B']);
    expect(c.value).toBe('n2');
    expect(c.element.children[0].value).toBe('');
  });

  it('setOptions: imza değişmezse DOM aynı (false), değişince yenilenir ve seçim korunur', () => {
    const c = createNodeRef({ label: 'Kaynak', value: 'n2', candidates: [{ id: 'n1', name: 'A' }, { id: 'n2', name: 'B' }] });
    const first = c.element.children;
    const writes = c.element.replaces;
    expect(c.setOptions([{ id: 'n1', name: 'A' }, { id: 'n2', name: 'B' }])).toBe(false);
    expect(c.element.children).toBe(first);
    expect(c.element.replaces).toBe(writes);
    expect(c.setOptions([{ id: 'n0', name: 'Z' }, { id: 'n1', name: 'A' }, { id: 'n2', name: 'B' }])).toBe(true);
    expect(labels(c)).toEqual([CAMERA_LABEL, 'Z', 'A', 'B']);
    expect(c.value).toBe('n2');
    // ad değişikliği de imzayı değiştirir
    expect(c.setOptions([{ id: 'n0', name: 'Z' }, { id: 'n1', name: 'A2' }, { id: 'n2', name: 'B' }])).toBe(true);
    // seçili aday kalkarsa Kamera bedenine düşer
    c.setOptions([{ id: 'n0', name: 'Z' }]);
    expect(c.value).toBe('');
  });

  it('set: odaktayken seçim bozulmaz; odak dışında uygulanır', () => {
    const c = createNodeRef({ label: 'Kaynak', value: '', candidates: [{ id: 'n1', name: 'A' }] });
    document.activeElement = c.element;
    c.set('n1');
    expect(c.value).toBe('');
    document.activeElement = null;
    c.set('n1');
    expect(c.value).toBe('n1');
  });

  it('change olayı onCommit(değer) çağırır; Kamera bedeni → ""', () => {
    const got = [];
    const c = createNodeRef({ label: 'Kaynak', value: '', candidates: [{ id: 'n1', name: 'A' }], onCommit: (v) => got.push(v) });
    c.element.selectedIndex = 1;
    c.element.fire('change');
    c.element.selectedIndex = 0;
    c.element.fire('change');
    expect(got).toEqual(['n1', '']);
  });
});

describe('K168 groupParamKeys: Kaynak ilk satır', () => {
  const specs = { opacity: { type: 'number' }, amount: { type: 'number' }, source: { type: 'node', group: 'temel' }, adv: { type: 'number', group: 'gelismis' } };
  it('node türü opaklıktan önce; gelişmiş ayrı', () => {
    expect(groupParamKeys(['amount', 'opacity', 'source', 'adv'], specs)).toEqual({ basic: ['source', 'opacity', 'amount'], advanced: ['adv'] });
  });
  it('node yoksa sıra eskisi: opacity önce', () => {
    expect(groupParamKeys(['amount', 'opacity'], specs).basic).toEqual(['opacity', 'amount']);
  });
});

describe('K168 createNodeRef odak: setOptions vurgulu seçimi korur', () => {
  it('odaktayken imza değişse de vurgulu seçenek kalır', () => {
    const c = createNodeRef({ label: 'Kaynak', value: '', candidates: [{ id: 'n1', name: 'A' }, { id: 'n2', name: 'B' }] });
    document.activeElement = c.element;
    c.element.selectedIndex = 2; // klavye ile B'ye gelindi, henüz change yok
    c.setOptions([{ id: 'n0', name: 'Z' }, { id: 'n1', name: 'A' }, { id: 'n2', name: 'B' }]);
    expect(c.value).toBe('n2');
    document.activeElement = null;
  });
});
