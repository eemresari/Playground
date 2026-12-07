// node-param.test.js: F9b-4a T76: `node` parametre türü (K152-K155). Saf graph/proje/manifest mantığı; Node'da çalışır.
import { describe, it, expect } from 'vitest';
import * as v from 'valibot';
import { createStore } from '../../../src/core/graph/index.js';
import { serialize, parse } from '../../../src/core/project/file.js';
import { config, rng, fixedNow } from './fixtures.js';

const noop = () => ({ setParams() {}, dispose() {} });
const imageManifest = {
  id: 'img', kind: 'object', name: 'Görsel', description: 't',
  params: {
    src: { type: 'asset', accept: 'image', label: 'Dosya' },
    x: { type: 'number', min: -2, max: 2, default: 0, label: 'X' },
    y: { type: 'number', min: -2, max: 2, default: 0, label: 'Y' },
    rotation: { type: 'number', min: -180, max: 180, default: 0, label: 'Dönüş' },
    height: { type: 'number', min: 0.1, max: 4, default: 1, label: 'Boy' },
  },
  maskSource: { asset: 'src' },
  edit: { pos: ['x', 'y'], rotation: 'rotation', size: { h: 'height' } },
  create: noop,
};
const shapeManifest = { id: 'shp', kind: 'object', name: 'Şekil', description: 't', params: { x: imageManifest.params.x }, create: noop };
const effectManifest = {
  id: 'fx', kind: 'object', name: 'Efekt', description: 't',
  params: { source: { type: 'node', accept: 'maskSource', label: 'Kaynak', group: 'temel' }, amount: { type: 'number', min: 0, max: 1, default: 0.5, label: 'Miktar' } },
  create: noop,
};
const registry = new Map([imageManifest, shapeManifest, effectManifest].map((m) => [m.id, m]));
const newStore = () => createStore({ registry, config, random: rng(7), now: fixedNow });
const add = (store, operator, extra = {}) => {
  const r = store.dispatch({ type: 'node.add', operator, ...extra });
  expect(r.ok, JSON.stringify(r.error)).toBe(true);
  return r.id;
};

describe('K153 kural 10: node-unknown / node-kind / node-self', () => {

  it('olmayan kimlik, maskSource taşımayan düğüm, kendisi: GraphError; durum değişmez; setParams da', () => {
    const store = newStore();
    const shp = add(store, 'shp');
    const fx = add(store, 'fx');
    const before = store.state;
    const cases = [['n_yok', 'node-unknown'], [shp, 'node-kind'], [fx, 'node-self']];
    for (const [value, code] of cases) {
      const r = store.dispatch({ type: 'node.setParam', id: fx, key: 'source', value });
      expect(r.ok).toBe(false);
      expect(r.error.code).toBe(code);
      expect(r.error.path).toBe(`nodes.${fx}.params.source`);
      const rs = store.dispatch({ type: 'node.setParams', id: fx, values: { amount: 0.9, source: value } });
      expect(rs.error.code).toBe(code);
      expect(store.state).toBe(before); // kısmi uygulama yok
    }
  });



});

describe('K154 node.remove cascade', () => {
  it('kaynak silinince başvuran tüm source "" olur; tek geri al adımı; undo ikisini, redo yine temizler', () => {
    const store = newStore();
    const img = add(store, 'img');
    const fxA = add(store, 'fx', { params: { source: img } });
    const fxB = add(store, 'fx', { params: { source: img } });
    const fxC = add(store, 'fx');
    const base = store.history.undo;
    expect(store.dispatch({ type: 'node.remove', id: img }).ok).toBe(true);
    expect(store.history.undo).toBe(base + 1);
    for (const id of [fxA, fxB, fxC]) expect(store.state.nodes[id].params.source).toBe('');
    expect(store.state.nodes[img]).toBeUndefined();
    expect(store.undo()).toBe(true);
    expect(store.state.nodes[img]).toBeDefined();
    expect(store.state.nodes[fxA].params.source).toBe(img);
    expect(store.state.nodes[fxB].params.source).toBe(img);
    expect(store.state.order).toEqual([img, fxA, fxB, fxC]);
    expect(store.redo()).toBe(true);
    expect(store.state.nodes[fxA].params.source).toBe('');
    expect(store.state.nodes[img]).toBeUndefined();
  });

});

describe('K155 proje dosyası: dangling-ref, geri uyum, gidiş-dönüş', () => {
  const opts = { registry };
  const sample = () => {
    const store = newStore();
    const img = add(store, 'img');
    const fx = add(store, 'fx', { params: { source: img } });
    return { store, img, fx };
  };



  it('olmayan / maskSource taşımayan / kendisi: "" + tek dangling-ref; açılır', () => {
    const { store, fx } = sample();
    const shp = add(store, 'shp');
    const f = JSON.parse(serialize(store.state, opts));
    const node = f.nodes.find((n) => n.id === fx);
    for (const bad of ['n_yok', shp, fx]) {
      node.params.source = bad;
      const r = parse(JSON.stringify(f), opts);
      expect(r.ok, JSON.stringify(r.error)).toBe(true);
      expect(r.state.nodes[fx].params.source).toBe('');
      expect(r.warnings.map((w) => w.code)).toEqual(['dangling-ref']);
      expect(r.warnings[0].path).toMatch(/params\.source$/);
      expect(r.migratedFrom).toBeUndefined();
    }
  });


});
