// node-param.test.js: F9b-4a T76: `node` parametre türü (K152-K155). Saf graph/proje/manifest mantığı; Node'da çalışır.
import { describe, it, expect } from 'vitest';
import * as v from 'valibot';
import { createStore, paramSchema, specDefault } from '../../../src/core/graph/index.js';
import { checkNodeParams } from '../../../src/core/graph/rules.js';
import { serialize, parse } from '../../../src/core/project/file.js';
import { validateManifest, paramDefaults } from '../../../src/operators/validate.js';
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

describe('K152 validateManifest ve paramSchema: node türü, maskSource', () => {
  const base = (params, extra = {}) => ({ id: 'fx', kind: 'object', name: 'E', description: 'd', params, create: noop, ...extra });
  const errs = (m) => validateManifest(m, { folder: m.id });

  it('geçerli node belirtimi hatasız; default yazılırsa hata; accept eksik/yanlış hata; bindable yok sayılır', () => {
    expect(errs(base({ s: { type: 'node', accept: 'maskSource', label: 'K' } }))).toEqual([]);
    expect(errs(base({ s: { type: 'node', accept: 'maskSource', label: 'K', default: '' } })).join()).toMatch(/default yazılmaz/);
    expect(errs(base({ s: { type: 'node', label: 'K' } })).join()).toMatch(/accept/);
    expect(errs(base({ s: { type: 'node', accept: 'image', label: 'K' } })).join()).toMatch(/accept/);
    expect(errs(base({ s: { type: 'node', accept: 'maskSource', label: 'K', bindable: true } }))).toEqual([]);
  });

  it('paramDefaults/specDefault node için ""; şema "" ve geçerli kimlik kabul eder, sayı/boşluk/null reddeder', () => {
    const spec = { type: 'node', accept: 'maskSource', label: 'K' };
    expect(specDefault(spec)).toBe('');
    expect(paramDefaults(effectManifest)).toEqual({ source: '', amount: 0.5 });
    const ok = (x) => v.safeParse(paramSchema(spec, config), x).success;
    expect(ok('')).toBe(true);
    expect(ok('n_1')).toBe(true);
    for (const bad of [0, null, true, undefined, ' n_1', '1abc', 'a'.repeat(65)]) expect(ok(bad), String(bad)).toBe(false);
  });

  it('maskSource: geçerli image; maskSource olmayan manifest geçerli (geri uyum); hatalı beyanlar', () => {
    expect(errs(imageManifest)).toEqual([]);
    expect(errs(shapeManifest)).toEqual([]);
    const bad = (patch) => errs({ ...imageManifest, ...patch }).join(' | ');
    expect(bad({ maskSource: { asset: 'yok' } })).toMatch(/maskSource\.asset/);
    expect(bad({ maskSource: { asset: 'x' } })).toMatch(/maskSource\.asset/); // number parametre
    expect(bad({ maskSource: { asset: 'src', fazla: 1 } })).toMatch(/bilinmeyen alan/);
    expect(bad({ maskSource: 'src' })).toMatch(/maskSource nesne/);
    expect(bad({ maskSource: {} })).toMatch(/maskSource\.asset/);
    expect(bad({ edit: undefined })).toMatch(/maskSource için edit/);
    expect(bad({ edit: { pos: ['x', 'y'], rotation: null, size: { w: 'height' } } })).toMatch(/size\.h/);
    const video = { ...imageManifest, params: { ...imageManifest.params, src: { type: 'asset', accept: 'video', label: 'F' } } };
    expect(errs(video).join()).toMatch(/maskSource\.asset/);
  });
});

describe('K153 kural 10: node-unknown / node-kind / node-self', () => {
  it('"" geçerli; geçerli görsel geçer; yol nodes.<id>.params.source', () => {
    const store = newStore();
    const img = add(store, 'img');
    const fx = add(store, 'fx');
    expect(store.dispatch({ type: 'node.setParam', id: fx, key: 'source', value: '' }).ok).toBe(true);
    expect(store.dispatch({ type: 'node.setParam', id: fx, key: 'source', value: img }).ok).toBe(true);
    expect(store.state.nodes[fx].params.source).toBe(img);
  });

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

  it('node.add params: olmayan/uygunsuz/kendisi reddedilir (yol nodes.<id>.params.source); geçerli görsel kabul', () => {
    const store = newStore();
    const shp = add(store, 'shp');
    const img = add(store, 'img');
    const bad = (source, code) => {
      const r = store.dispatch({ type: 'node.add', operator: 'fx', id: 'n_fx', params: { source } });
      expect(r.ok).toBe(false);
      expect(r.error.code).toBe(code);
      expect(r.error.path).toBe('nodes.n_fx.params.source');
    };
    bad('n_yok', 'node-unknown');
    bad(shp, 'node-kind');
    bad('n_fx', 'node-self');
    expect(store.state.order).toEqual([shp, img]);
    const ok = store.dispatch({ type: 'node.add', operator: 'fx', params: { source: img } });
    expect(ok.ok).toBe(true);
  });

  it('bağlanamaz: connection.add node parametresine reddedilir', () => {
    const lfo = new Map([...registry, ['lfo', { id: 'lfo', kind: 'signal', name: 'L', description: 't', params: { r: { type: 'number', min: 0, max: 1, default: 0, label: 'r' } }, outputs: { value: { label: 'v', min: 0, max: 1 } }, create: noop }]]);
    const s2 = createStore({ registry: lfo, config, random: rng(7), now: fixedNow });
    const f2 = s2.dispatch({ type: 'node.add', operator: 'fx' }).id;
    const l2 = s2.dispatch({ type: 'node.add', operator: 'lfo' }).id;
    const r = s2.dispatch({ type: 'connection.add', from: { node: l2, output: 'value' }, to: { node: f2, param: 'source' } });
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('not-bindable');
  });

  it('checkNodeParams saf işlev: tür/biçim hatası (sayı) şemaya bırakılır', () => {
    const nodeOf = () => undefined;
    expect(checkNodeParams({ s: 5 }, { s: 'maskSource' }, 'a', nodeOf, () => undefined)).toEqual([]);
    expect(checkNodeParams({ s: 'b' }, { s: 'maskSource' }, 'a', nodeOf, () => undefined)[0].code).toBe('node-unknown');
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

  it('başvurmayan düğüm silinince başvurular değişmez; bağlantı silme (kural 7) bozulmaz', () => {
    const store = newStore();
    const img = add(store, 'img');
    const shp = add(store, 'shp');
    const fx = add(store, 'fx', { params: { source: img } });
    store.dispatch({ type: 'node.remove', id: shp });
    expect(store.state.nodes[fx].params.source).toBe(img);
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

  it('serialize → parse gidiş-dönüş eşit, uyarı yok', () => {
    const { store, fx, img } = sample();
    const text = serialize(store.state, opts);
    const r = parse(text, opts);
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    expect(r.warnings).toEqual([]);
    expect(r.state.nodes[fx].params.source).toBe(img);
    expect(serialize(r.state, opts)).toBe(text);
  });

  it('source\'suz eski dosya: "" , uyarı yok, sürüm aynı', () => {
    const { store, fx } = sample();
    const f = JSON.parse(serialize(store.state, opts));
    delete f.nodes.find((n) => n.id === fx).params.source;
    const r = parse(JSON.stringify(f), opts);
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    expect(r.state.nodes[fx].params.source).toBe('');
    expect(r.warnings).toEqual([]);
    expect(r.migratedFrom).toBeUndefined();
    expect(r.state.version).toBe(f.version);
  });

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

  it('hedef düğümün operatörü kayıtlı değilse başvuru korunur: uyarı yok, gidiş-dönüş eşit; kayıtlı yanlış tür dangling-ref', () => {
    const { store, fx, img } = sample();
    const text = serialize(store.state, opts);
    const withoutImg = new Map([...registry].filter(([id]) => id !== 'img'));
    const r = parse(text, { registry: withoutImg });
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    expect(r.warnings.map((w) => w.code)).toEqual(['missing-operator']);
    expect(r.state.nodes[fx].params.source).toBe(img);
    expect(serialize(r.state, { registry: withoutImg })).toBe(text);
    // kayıtlı ama maskSource taşımayan tür hâlâ reddedilir
    const f = JSON.parse(text);
    f.nodes.find((n) => n.id === img).type = 'shp';
    f.nodes.find((n) => n.id === img).params = { x: 0, opacity: 1 };
    const r2 = parse(JSON.stringify(f), opts);
    expect(r2.ok, JSON.stringify(r2.error)).toBe(true);
    expect(r2.warnings.map((w) => w.code)).toEqual(['dangling-ref']);
    expect(r2.state.nodes[fx].params.source).toBe('');
  });

  it('başvuru dosyada sonradan tanımlı düğüme de geçerli (sıra bağımsız)', () => {
    const { store, fx, img } = sample();
    const f = JSON.parse(serialize(store.state, opts));
    f.nodes.reverse();
    const r = parse(JSON.stringify(f), opts);
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    expect(r.warnings).toEqual([]);
    expect(r.state.nodes[fx].params.source).toBe(img);
  });
});
