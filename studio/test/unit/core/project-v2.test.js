// project-v2.test.js: proje dosyası sürüm 2 (varlık tablosu; ADR-0020 §8) ve migrations[1] (U-FILE-v2-1..6; K26, K27, K28).
// Gerçek store + file.js; sahte operatörler (asset parametreli) + gerçek operatör kaydı (eski-v1 / eksik-varlik fikstürleri).
import { describe, it, expect } from 'vitest';
import { createStore } from '../../../src/core/graph/index.js';
import { serialize, parse } from '../../../src/core/project/file.js';
import { migrate, migrations } from '../../../src/core/project/migrate.js';
import { createDirtyTracker, contentFingerprint } from '../../../src/core/project/dirty.js';
import { operators } from '../../../src/operators/registry.js';
import { registry as baseRegistry, config, rng, fixedNow } from './fixtures.js';
import { PROJECT_TYPES, STARTER_ITEMS, buildStarterState, derivedInputs, isMixed, libraryOrderFor } from '../../../src/core/project/templates.js';
import { CATEGORIES } from '../../../src/operators/validate.js';
import { sha256 } from '../support/asset-fixtures.js';

const A = config.assets;
const noop = () => ({ setParams() {}, dispose() {} });
const pic = {
  id: 'pic', kind: 'object', name: 'Resim', description: 't',
  params: { src: { type: 'asset', accept: 'image', label: 'Dosya' }, x: { type: 'number', min: -2, max: 2, default: 0, label: 'X' } },
  create: noop,
};
const vid = { ...pic, id: 'vid', name: 'Film', params: { src: { type: 'asset', accept: 'video', label: 'Dosya' }, x: pic.params.x } };
const ghost = { id: 'ghost', kind: 'object', name: 'Hayalet', description: 't', params: { foto: { type: 'asset', accept: 'image', label: 'F' } }, create: noop };
const registry = new Map([...baseRegistry, ['pic', pic], ['vid', vid]]);

const ID = ['bir', 'iki', 'uc', 'dort', 'bes'].map((s) => sha256(Buffer.from(s)));
const [idA, idB, idC, idD] = ID;
const sortedIds = (ids) => [...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
const reg = (id, over = {}) => ({ type: 'asset.register', id, kind: 'image', name: `${id.slice(0, 4)}.png`, mime: 'image/png', bytes: 100, ...over });
const regVid = (id, over = {}) => reg(id, { kind: 'video', mime: 'video/mp4', name: `${id.slice(0, 4)}.mp4`, ...over });
const newStore = (reg_ = registry, seed = 3) => createStore({ registry: reg_, config, random: rng(seed), now: fixedNow });
const must = (r) => {
  expect(r.ok, JSON.stringify(r)).toBe(true);
  return r.id;
};

/** Görsel (idA) + Video (idB) + kullanılmayan künye (idC) içeren store. */
function sample() {
  const store = newStore();
  store.dispatch(reg(idA, { name: 'kumsal.png', bytes: 482113 }));
  store.dispatch(regVid(idB, { name: 'dalga.mp4', bytes: 2_000_000 }));
  store.dispatch(reg(idC, { name: 'kullanilmayan.png' }));
  const p = must(store.dispatch({ type: 'node.add', operator: 'pic', params: { src: idA } }));
  const v = must(store.dispatch({ type: 'node.add', operator: 'vid', params: { src: idB } }));
  return { store, p, v };
}

describe('U-FILE-v2-1 yazım (K26)', () => {

  it('K26 U-FILE-v2-1 yalnız BAŞVURULAN künyeler yazılır; kimliğe göre sıralı; alan sırası id, kind, name, mime, bytes', () => {
    const { store } = sample();
    expect(Object.keys(store.state.assets).sort()).toEqual(sortedIds([idA, idB, idC])); // tablo 3 girdi
    const text = serialize(store.state, { registry });
    const f = JSON.parse(text);
    expect(f.assets.map((a) => a.id)).toEqual(sortedIds([idA, idB]));
    for (const a of f.assets) expect(Object.keys(a)).toEqual(['id', 'kind', 'name', 'mime', 'bytes']);
    const byId = Object.fromEntries(f.assets.map((a) => [a.id, a]));
    expect(byId[idA]).toEqual({ id: idA, kind: 'image', name: 'kumsal.png', mime: 'image/png', bytes: 482113 });
    expect(byId[idB]).toEqual({ id: idB, kind: 'video', name: 'dalga.mp4', mime: 'video/mp4', bytes: 2_000_000 });
    expect(f.assets.find((a) => a.id === idC)).toBeUndefined();
    expect(text.endsWith('}\n')).toBe(true);
  });




});

describe('U-FILE-v2-3 okuma (K27, K28)', () => {
  function baseFile() {
    const store = newStore();
    store.dispatch(reg(idA, { name: 'kumsal.png', bytes: 482113 }));
    must(store.dispatch({ type: 'node.add', operator: 'pic', params: { src: idA } }));
    return JSON.parse(serialize(store.state, { registry }));
  }
  const run = (mutate) => {
    const f = baseFile();
    mutate(f);
    return parse(JSON.stringify(f), { registry });
  };

  const bad = [
    ['id büyük harf', (f) => { f.assets[0].id = f.assets[0].id.toUpperCase(); }, 'assets.0.id'],
    ['kind bilinmiyor', (f) => { f.assets[0].kind = 'ses'; }, 'assets.0.kind'],
    ['mime türle uyumsuz', (f) => { f.assets[0].mime = 'video/mp4'; }, 'assets.0.mime'],
    ['bytes 0', (f) => { f.assets[0].bytes = 0; }, 'assets.0.bytes'],
    ['bytes tür sınırını aşar', (f) => { f.assets[0].bytes = A.maxBytes.image + 1; }, 'assets.0.bytes'],
    ['ad boş', (f) => { f.assets[0].name = ''; }, 'assets.0.name'],
    ['bilinmeyen alan (yol)', (f) => { f.assets[0].path = '/tmp/x.png'; }, 'assets.0.path'],
    ['yinelenen kimlik', (f) => { f.assets.push({ ...f.assets[0] }); }, 'assets.1.id'],
    ['assets yok (sürüm 2)', (f) => { delete f.assets; }, 'assets'],
  ];
  it('K27 U-FILE-v2-3 ret: her bozuk künye doğru yolla reddedilir', () => {
    for (const [, mutate, path] of bad) {
      const r = run(mutate);
      expect(r.ok).toBe(false);
      expect(r.error.path).toBe(path);
    }
  });






});

describe('U-FILE-v2-4 taşıma: migrations[1] (K27)', () => {


  it('K27 U-FILE-v2-4 sürüm 3 reddedilir: "daha yeni bir sürümle kaydedilmiş"; geçersiz sürümler ayrı kod', () => {
    const f = { format: 'playground', version: 4, meta: {}, nodes: [], connections: [], assets: [], surfaces: [] };
    const r = migrate(f, { current: 3 });
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('newer-version');
    expect(r.error.message).toMatch(/daha yeni bir sürümle kaydedilmiş/);
    const text = JSON.stringify({ ...JSON.parse(serialize(newStore().state, { registry })), version: 4 });
    const p = parse(text, { registry });
    expect(p.ok).toBe(false);
    expect(p.error.message).toMatch(/daha yeni bir sürümle kaydedilmiş/);
    expect(p.error.path).toBe('version');
    for (const bad of [0, -1, 1.5, '2', null]) expect(migrate({ ...f, version: bad }, { current: 3 }).error.code, String(bad)).toBe('invalid-version');
  });



});

describe('U-FILE-v2-5 gidiş-dönüş ve dirty parmak izi (K26)', () => {
  it('K26 U-FILE-v2-5 v2 metin → parse → serialize baytça eşit; durum toStrictEqual', () => {
    const { store } = sample();
    const text = serialize(store.state, { registry });
    const r = parse(text, { registry });
    expect(r.ok).toBe(true);
    expect(serialize(r.state, { registry })).toBe(text);
    expect(parse(serialize(r.state, { registry }), { registry }).state).toStrictEqual(r.state);
    expect(r.migratedFrom).toBeUndefined();
    expect(r.warnings).toEqual([]);
    // başvurulmayan künye (idC) gidiş-dönüşte yok; başvurulanlar eşit
    expect(Object.keys(r.state.assets).sort()).toEqual(sortedIds([idA, idB]));
  });


  it('K26 U-FILE-v2-5 dirty parmak izi: başvurulmayan künye kirli saymaz; başvuru ekleyince kirli, geri alınca temiz', () => {
    const store = newStore();
    let t = 0;
    const timers = { setTimeout: () => ++t, clearTimeout() {} };
    const tracker = createDirtyTracker({ store, fingerprint: contentFingerprint((s) => serialize(s, { registry, config })), delayMs: 1, timers });
    expect(tracker.check()).toBe(false);
    store.dispatch(reg(idA)); // yalnız tablo: başvuru yok
    expect(tracker.check()).toBe(false);
    const n = must(store.dispatch({ type: 'node.add', operator: 'pic' }));
    tracker.markClean();
    expect(tracker.check()).toBe(false);
    store.dispatch({ type: 'node.setParam', id: n, key: 'src', value: idA });
    expect(tracker.check()).toBe(true);
    store.undo();
    expect(tracker.check()).toBe(false);
    store.redo();
    expect(tracker.check()).toBe(true);
    tracker.markClean();
    expect(tracker.check()).toBe(false);
    // künye adı aynı kimlikte değişemez ama başka kimliğe geçiş kirlidir
    store.dispatch(reg(idB, { name: 'ikinci.png' }));
    store.dispatch({ type: 'node.setParam', id: n, key: 'src', value: idB });
    expect(tracker.check()).toBe(true);
    tracker.dispose();
  });
});


describe('proje türleri ve şablonlar (ADR-0034, F12d)', () => {
  const realStore = () => createStore({ registry: operators, config, random: rng(5), now: fixedNow });
  const types = (state) => state.order.map((id) => state.nodes[id].type);
  const EXPECT = { beden: ['silhouetteGlow'], etkilesim: ['hand', 'izFx'], ses: ['audio', 'audioViz'], bos: [] };

  it.each(PROJECT_TYPES.map((t) => [t.id]))('buildStarterState(%s): beklenen operatörler, meta.tur, geçerli durum', (tur) => {
    const store = realStore();
    const r = buildStarterState({ store, tur });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(types(r.state)).toEqual(EXPECT[tur]);
    expect(r.state.meta.tur).toBe(tur);
    const live = realStore();
    expect(live.load(r.state).ok).toBe(true);
    expect(live.canUndo).toBe(false); // geçmiş temiz
    expect(store.state.order).toEqual([]); // canlı store'a dokunulmadı
  });

  it('items verilirse varsayılan yerine onlar eklenir; bilinmeyen öğe atlanır', () => {
    const r = buildStarterState({ store: realStore(), tur: 'ses', items: ['audioViz', 'yok'] });
    expect(types(r.state)).toEqual(['audioViz']);
    expect(r.state.meta.tur).toBe('ses');
  });

  it('name verilirse meta.name olur; verilmezse varsayılan ad', () => {
    expect(buildStarterState({ store: realStore(), tur: 'ses', name: 'Ses reaktif 2' }).state.meta.name).toBe('Ses reaktif 2');
    expect(buildStarterState({ store: realStore(), tur: 'ses' }).state.meta.name).toBe(config.project.defaultName);
  });

  it('meta.tur kaydet → yükle gidiş-dönüşü; tur\'suz eski dosya yüklenir ve tur alanı yazılmaz', () => {
    const store = realStore();
    const { state } = buildStarterState({ store, tur: 'etkilesim' });
    const p = parse(serialize(state, { registry: operators }), { registry: operators });
    expect(p.ok, JSON.stringify(p)).toBe(true);
    expect(p.state.meta.tur).toBe('etkilesim');
    const old = JSON.parse(serialize(realStore().state, { registry: operators }));
    expect(old.meta).not.toHaveProperty('tur');
    const q = parse(JSON.stringify(old), { registry: operators });
    expect(q.ok).toBe(true);
    expect(q.state.meta.tur ?? 'bos').toBe('bos');
    const bad = { ...old, meta: { ...old.meta, tur: 'yok' } };
    expect(parse(JSON.stringify(bad), { registry: operators }).ok).toBe(false);
  });

  it('derivedInputs ve isMixed', () => {
    expect(derivedInputs(['silhouetteGlow'], operators)).toEqual({ camera: true, segmentation: true, hand: false, audio: false });
    expect(derivedInputs(['hand', 'izFx'], operators)).toMatchObject({ camera: true, hand: true, audio: false });
    expect(derivedInputs(['audio', 'audioViz'], operators)).toEqual({ camera: false, segmentation: false, hand: false, audio: true });
    expect(derivedInputs([], operators)).toEqual({ camera: false, segmentation: false, hand: false, audio: false });
    expect(isMixed('ses', ['audioViz', 'audio'])).toBe(false);
    expect(isMixed('ses', ['audio'])).toBe(true);
    expect(isMixed('bos', [])).toBe(false);
    expect(isMixed('bos', ['hand'])).toBe(true);
  });

  it('starter operatörleri kayıtlı; libraryOrderFor tüm kategorileri kapsar', () => {
    for (const i of STARTER_ITEMS) expect(operators.has(i.operatorId), i.operatorId).toBe(true);
    for (const t of PROJECT_TYPES) {
      expect([...libraryOrderFor(t.id)].sort()).toEqual([...CATEGORIES].sort());
      for (const id of t.defaults) expect(STARTER_ITEMS.some((i) => i.id === id)).toBe(true);
    }
    expect(libraryOrderFor('beden')[0]).toBe('Beden');
    expect(libraryOrderFor('?')).toEqual(libraryOrderFor('bos'));
  });
});
