// project-v2.test.js: proje dosyası sürüm 2 (varlık tablosu; ADR-0020 §8) ve migrations[1] (U-FILE-v2-1..6; K26, K27, K28).
// Gerçek store + file.js; sahte operatörler (asset parametreli) + gerçek operatör kaydı (eski-v1 / eksik-varlik fikstürleri).
import { describe, it, expect } from 'vitest';
import { createStore, createEmptyState, getModel } from '../../../src/core/graph/index.js';
import { serialize, parse, validateFile, toFile } from '../../../src/core/project/file.js';
import { migrate, migrations } from '../../../src/core/project/migrate.js';
import { createDirtyTracker, contentFingerprint } from '../../../src/core/project/dirty.js';
import { operators } from '../../../src/operators/registry.js';
import { registry as baseRegistry, config, rng, fixedNow } from './fixtures.js';
import { generated, sha256 } from '../support/asset-fixtures.js';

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
const withGhost = new Map([...registry, ['ghost', ghost]]);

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
  it('K26 U-FILE-v2-1 assets her zaman yazılır: boş projede "assets": [] ve kök anahtar sırası sabit', () => {
    const store = newStore();
    const text = serialize(store.state, { registry });
    const f = JSON.parse(text);
    expect(f.assets).toEqual([]);
    expect(Object.keys(f)).toEqual(['format', 'version', 'meta', 'nodes', 'connections', 'assets']);
    expect(f.version).toBe(2);
    expect(text).toContain('"assets": []');
  });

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

  it('K26 U-FILE-v2-1 aynı durum aynı bayt; ekleme sırası (sil → geri al) baytı değiştirmez', () => {
    const a = sample();
    const text = serialize(a.store.state, { registry });
    expect(serialize(a.store.state, { registry })).toBe(text);
    // aynı durum başka ekleme sırasıyla
    const b = newStore();
    b.dispatch(reg(idC, { name: 'kullanilmayan.png' }));
    b.dispatch(regVid(idB, { name: 'dalga.mp4', bytes: 2_000_000 }));
    b.dispatch(reg(idA, { name: 'kumsal.png', bytes: 482113 }));
    must(b.dispatch({ type: 'node.add', operator: 'pic', id: a.p, params: { src: idA } }));
    must(b.dispatch({ type: 'node.add', operator: 'vid', id: a.v, params: { src: idB } }));
    expect(serialize(b.state, { registry })).toBe(text);
    // sil → geri al: düğüm sırası ve tablo aynı baytı verir
    a.store.dispatch({ type: 'node.remove', id: a.p });
    expect(JSON.parse(serialize(a.store.state, { registry })).assets.map((x) => x.id)).toEqual([idB]);
    a.store.undo();
    expect(serialize(a.store.state, { registry })).toBe(text);
  });

  it('aynı varlığa iki düğüm başvurursa tek girdi yazılır', () => {
    const { store } = sample();
    must(store.dispatch({ type: 'node.add', operator: 'pic', params: { src: idA } }));
    expect(JSON.parse(serialize(store.state, { registry })).assets.map((x) => x.id)).toEqual(sortedIds([idA, idB]));
  });

  it('düğüm başvurusunu "" yapınca künye dosyadan düşer (tabloda kalsa da)', () => {
    const { store, p } = sample();
    store.dispatch({ type: 'node.setParam', id: p, key: 'src', value: '' });
    expect(Object.hasOwn(store.state.assets, idA)).toBe(true);
    expect(JSON.parse(serialize(store.state, { registry })).assets.map((x) => x.id)).toEqual([idB]);
  });

  it('toFile: durum nesnesi değil kanonik dosya (assets dizi); durum `assets` sözlüğü', () => {
    const { store } = sample();
    expect(Array.isArray(toFile(store.state, { registry }).assets)).toBe(true);
    expect(Array.isArray(store.state.assets)).toBe(false);
    expect(createEmptyState({ config, now: fixedNow }).assets).toEqual({});
  });
});

describe('U-FILE-v2-2 başvurulan küme eksik operatörlü düğümün metin değerlerini kapsar (K26, K28)', () => {
  function ghostText() {
    const store = newStore(withGhost);
    store.dispatch(reg(idA, { name: 'hayalet-foto.png' }));
    must(store.dispatch({ type: 'node.add', operator: 'ghost', params: { foto: idA } }));
    return serialize(store.state, { registry: withGhost });
  }

  it('K26 operatörü yüklü olmayan düğüm tablodaki künyeyi tutar: parse → serialize künyeyi korur', () => {
    const text = ghostText();
    expect(JSON.parse(text).assets.map((a) => a.id)).toEqual([idA]);
    const r = parse(text, { registry }); // ghost kayıtta yok
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    expect(r.warnings.map((w) => w.code)).toEqual(['missing-operator']);
    expect(Object.keys(r.state.assets)).toEqual([idA]);
    expect(serialize(r.state, { registry })).toBe(text);
  });

  it('K26 eksik operatörlü düğümün tabloda olmayan metin değeri künye üretmez; sayı/bool yok sayılır; kural 9 uygulanmaz', () => {
    const f = JSON.parse(ghostText());
    f.nodes[0].params = { foto: sha256(Buffer.from('tabloda-yok')), baska: 'merhaba', sayi: 4, acik: true };
    f.assets = [];
    const r = parse(JSON.stringify(f), { registry });
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    expect(r.state.assets).toEqual({});
    const out = JSON.parse(serialize(r.state, { registry }));
    expect(out.assets).toEqual([]);
    expect(out.nodes[0].params).toEqual(f.nodes[0].params);
  });

  it('K26 operatör sonradan yüklenirse (kayıtta ghost var) aynı dosya tabloyu korur', () => {
    const text = ghostText();
    const r = parse(text, { registry: withGhost });
    expect(r.ok).toBe(true);
    expect(r.warnings).toEqual([]);
    expect(serialize(r.state, { registry: withGhost })).toBe(text);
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
    ['id 63 hane', (f) => { f.assets[0].id = f.assets[0].id.slice(1); }, 'assets.0.id'],
    ['kind bilinmiyor', (f) => { f.assets[0].kind = 'ses'; }, 'assets.0.kind'],
    ['mime tabloda yok', (f) => { f.assets[0].mime = 'image/gif'; }, 'assets.0.mime'],
    ['mime türle uyumsuz', (f) => { f.assets[0].mime = 'video/mp4'; }, 'assets.0.mime'],
    ['bytes 0', (f) => { f.assets[0].bytes = 0; }, 'assets.0.bytes'],
    ['bytes negatif', (f) => { f.assets[0].bytes = -3; }, 'assets.0.bytes'],
    ['bytes kesirli', (f) => { f.assets[0].bytes = 10.5; }, 'assets.0.bytes'],
    ['bytes metin', (f) => { f.assets[0].bytes = '482113'; }, 'assets.0.bytes'],
    ['bytes tür sınırını aşar', (f) => { f.assets[0].bytes = A.maxBytes.image + 1; }, 'assets.0.bytes'],
    ['ad boş', (f) => { f.assets[0].name = ''; }, 'assets.0.name'],
    ['ad 121 kod noktası', (f) => { f.assets[0].name = 'a'.repeat(121); }, 'assets.0.name'],
    ['ad metin değil', (f) => { f.assets[0].name = 7; }, 'assets.0.name'],
    ['bilinmeyen alan (yol)', (f) => { f.assets[0].path = '/tmp/x.png'; }, 'assets.0.path'],
    ['alan eksik (mime)', (f) => { delete f.assets[0].mime; }, 'assets.0.mime'],
    ['yinelenen kimlik', (f) => { f.assets.push({ ...f.assets[0] }); }, 'assets.1.id'],
    ['assets dizi değil', (f) => { f.assets = {}; }, 'assets'],
    ['assets yok (sürüm 2)', (f) => { delete f.assets; }, 'assets'],
  ];
  for (const [name, mutate, path] of bad) {
    it(`K27 U-FILE-v2-3 ret: ${name} → yol ${path}`, () => {
      const r = run(mutate);
      expect(r.ok).toBe(false);
      expect(r.error.path).toBe(path);
      expect(r.error.message).not.toMatch(/Invalid|Expected|received/);
    });
  }

  it('K27 U-FILE-v2-3 bilinen operatörün tabloda olmayan değeri → hata yolu nodes.N.params.src, kod asset-unknown', () => {
    const r = run((f) => { f.assets = []; });
    expect(r.ok).toBe(false);
    expect(r.error.path).toBe('nodes.0.params.src');
    expect(r.error.code).toBe('asset-unknown');
  });

  it('K27 yanlış türde başvuru (Görsel düğümü video künyesine) → asset-kind, yol nodes.N.params.src', () => {
    const r = run((f) => { f.assets[0] = { id: idA, kind: 'video', name: 'v.mp4', mime: 'video/mp4', bytes: 5 }; });
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('asset-kind');
    expect(r.error.path).toBe('nodes.0.params.src');
  });

  it('K27 asset değeri "" olan düğüm tablo gerektirmez; değer büyük harf kimlik → şema hatası (kural 9\'a gelmeden)', () => {
    const f = baseFile();
    f.nodes[0].params.src = '';
    f.assets = [];
    expect(parse(JSON.stringify(f), { registry }).ok).toBe(true);
    f.nodes[0].params.src = idA.toUpperCase();
    const r = parse(JSON.stringify(f), { registry });
    expect(r.ok).toBe(false);
    expect(r.error.path).toBe('nodes.0.params.src');
  });

  it('K28 başvurulmayan girdi SESSİZCE atılır: uyarı yok, durumda yok, yeniden yazımda yok', () => {
    const f = baseFile();
    f.assets.push({ id: idD, kind: 'video', name: 'yetim.mp4', mime: 'video/mp4', bytes: 9 });
    const r = parse(JSON.stringify(f), { registry });
    expect(r.ok).toBe(true);
    expect(r.warnings).toEqual([]);
    expect(Object.keys(r.state.assets)).toEqual([idA]);
    expect(JSON.parse(serialize(r.state, { registry })).assets.map((a) => a.id)).toEqual([idA]);
  });

  it('K28 başvurulan künye durumda: { kind, name, mime, bytes } (kimlik anahtardır, alan değil)', () => {
    const r = parse(JSON.stringify(baseFile()), { registry });
    expect(r.state.assets[idA]).toEqual({ kind: 'image', name: 'kumsal.png', mime: 'image/png', bytes: 482113 });
  });

  it('validateFile: güncel sürüm dosya nesnesi doğrulanır, assets hatası tek hata', () => {
    const f = baseFile();
    expect(validateFile(f, { registry }).ok).toBe(true);
    f.assets[0].bytes = 0;
    const r = validateFile(f, { registry });
    expect(r.ok).toBe(false);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].path).toBe('assets.0.bytes');
  });
});

describe('U-FILE-v2-4 taşıma: migrations[1] (K27)', () => {
  it('K27 U-FILE-v2-4 migrations[1] saf: girdi değişmez (derin donmuş girdi), version 2 + assets []', () => {
    const v1 = { format: 'playground', version: 1, meta: { name: 'A', created: fixedNow().toISOString() }, nodes: [{ id: 'n_a', params: { x: 1 } }], connections: [] };
    const frozen = structuredClone(v1);
    const deepFreeze = (o) => {
      Object.freeze(o);
      for (const v of Object.values(o)) if (v && typeof v === 'object' && !Object.isFrozen(v)) deepFreeze(v);
      return o;
    };
    deepFreeze(frozen);
    const out = migrations[1](frozen, { warn() {} });
    expect(out.version).toBe(2);
    expect(out.assets).toEqual([]);
    expect(out.nodes).toEqual(v1.nodes);
    expect(frozen).toEqual(v1); // değişmedi
    expect(Object.hasOwn(frozen, 'assets')).toBe(false);
    // iki çağrı bağımsız dizi verir
    expect(migrations[1](v1).assets).not.toBe(migrations[1](v1).assets);
    expect(Object.isFrozen(migrations)).toBe(true);
  });

  it('K27 U-FILE-v2-4 migrate(): v1 → { from: 1 } uyarısız; migrate girdiyi değiştirmez', () => {
    const v1 = { format: 'playground', version: 1, meta: {}, nodes: [], connections: [] };
    const snapshot = structuredClone(v1);
    const r = migrate(v1, { current: 2 });
    expect(r.ok).toBe(true);
    expect(r.from).toBe(1);
    expect(r.warnings).toEqual([]);
    expect(r.file.version).toBe(2);
    expect(r.file.assets).toEqual([]);
    expect(v1).toEqual(snapshot);
    expect(migrate({ ...v1, version: 2, assets: [] }, { current: 2 }).from).toBe(2);
  });

  it('K27 U-FILE-v2-4 sürüm 3 reddedilir: "daha yeni bir sürümle kaydedilmiş"; geçersiz sürümler ayrı kod', () => {
    const f = { format: 'playground', version: 3, meta: {}, nodes: [], connections: [], assets: [] };
    const r = migrate(f, { current: 2 });
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('newer-version');
    expect(r.error.message).toMatch(/daha yeni bir sürümle kaydedilmiş/);
    const text = JSON.stringify({ ...JSON.parse(serialize(newStore().state, { registry })), version: 3 });
    const p = parse(text, { registry });
    expect(p.ok).toBe(false);
    expect(p.error.message).toMatch(/daha yeni bir sürümle kaydedilmiş/);
    expect(p.error.path).toBe('version');
    for (const bad of [0, -1, 1.5, '2', null]) expect(migrate({ ...f, version: bad }, { current: 2 }).error.code, String(bad)).toBe('invalid-version');
  });

  it('K27 F5/F6a birim fikstürleri (sürüm 1, assets alanı yok) açılır: migratedFrom 1, düğümler/bağlantılar aynı, assets {}', () => {
    // F5/F6a biçimi: bir v2 yazımından assets silinip sürüm 1'e indirilir (box/lfo/ghost fikstürleri)
    const store = newStore(withGhost, 9);
    const b = must(store.dispatch({ type: 'node.add', operator: 'box', name: 'Şekil ığüşöç' }));
    const l = must(store.dispatch({ type: 'node.add', operator: 'lfo' }));
    must(store.dispatch({ type: 'node.add', operator: 'ghost' }));
    must(store.dispatch({ type: 'connection.add', id: 'c_a', from: { node: l, output: 'value' }, to: { node: b, param: 'x' } }));
    const v2 = JSON.parse(serialize(store.state, { registry: withGhost }));
    const v1 = { ...v2, version: 1 };
    delete v1.assets;
    const r = parse(JSON.stringify(v1), { registry: withGhost });
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    expect(r.migratedFrom).toBe(1);
    expect(r.warnings).toEqual([]);
    expect(r.state.version).toBe(2);
    expect(r.state.assets).toEqual({});
    expect(r.state.order).toEqual(store.state.order);
    expect(r.state.connections).toEqual(store.state.connections);
    expect(JSON.parse(serialize(r.state, { registry: withGhost }))).toEqual(v2);
  });

  it('K27 eski-v1.studyo (üretilen fikstür) gerçek operatör kaydıyla açılır: uyarı 0, migratedFrom 1, kaydedilince "version": 2 ve "assets": []', () => {
    const text = generated()['eski-v1.studyo'].toString('utf8');
    expect(JSON.parse(text).version).toBe(1);
    expect(Object.hasOwn(JSON.parse(text), 'assets')).toBe(false);
    const r = parse(text, { registry: operators });
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    expect(r.warnings).toEqual([]);
    expect(r.migratedFrom).toBe(1);
    expect(r.state.order).toEqual(['n_shape001', 'n_text0001', 'n_lfo00001']);
    expect(Object.keys(r.state.connections)).toEqual(['c_conn0001']);
    expect(r.state.connections.c_conn0001.to).toEqual({ node: 'n_shape001', param: 'x' });
    const out = serialize(r.state, { registry: operators });
    expect(out).toContain('"version": 2');
    expect(out).toContain('"assets": []');
    // düğüm içeriği korunur
    const f1 = JSON.parse(text);
    const f2 = JSON.parse(out);
    expect(f2.nodes).toEqual(f1.nodes);
    expect(f2.connections).toEqual(f1.connections);
  });

  it('K28 eksik-varlik.studyo (üretilen fikstür) açılır; künye durumda (kumsal.png), depoda olmayan içerik yükleme hatası değil', () => {
    const text = generated()['eksik-varlik.studyo'].toString('utf8');
    const r = parse(text, { registry: operators });
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    expect(r.warnings).toEqual([]);
    expect(r.migratedFrom).toBeUndefined();
    const png = sha256(generated()['dort-renk.png']);
    expect(r.state.nodes.n_image001.params.src).toBe(png);
    expect(r.state.assets[png]).toEqual({ kind: 'image', name: 'kumsal.png', mime: 'image/png', bytes: generated()['dort-renk.png'].length });
    // kaydedilen dosyada künye korunur (K28)
    expect(JSON.parse(serialize(r.state, { registry: operators })).assets.map((a) => a.name)).toEqual(['kumsal.png']);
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

  it('K26 U-FILE-v2-5 20 tohumlu rastgele varlıklı graph: iki gidiş-dönüş aynı bayt, ikinci durum toStrictEqual', () => {
    let withAssets = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const rand = rng(seed * 7919);
      const store = newStore(registry, seed);
      for (const id of ID) store.dispatch(rand() < 0.5 ? reg(id, { name: `r${seed}-${id.slice(0, 3)}ğ.png`, bytes: 1 + Math.floor(rand() * 1e6) }) : regVid(id, { bytes: 1 + Math.floor(rand() * 1e6) }));
      for (let i = 0; i < 12; i++) {
        const t = rand();
        const nodes = store.state.order;
        if (t < 0.45 || nodes.length === 0) {
          const op = rand() < 0.5 ? 'pic' : 'vid';
          const ok = ID.filter((id) => store.state.assets[id]?.kind === (op === 'pic' ? 'image' : 'video'));
          store.dispatch({ type: 'node.add', operator: op, ...(ok.length && rand() < 0.8 ? { params: { src: ok[Math.floor(rand() * ok.length)] } } : {}) });
        } else if (t < 0.65) {
          store.dispatch({ type: 'node.remove', id: nodes[Math.floor(rand() * nodes.length)] });
        } else if (t < 0.8) {
          store.undo();
        } else {
          const id = nodes[Math.floor(rand() * nodes.length)];
          store.dispatch({ type: 'node.setParam', id, key: 'src', value: '' });
        }
      }
      const text = serialize(store.state, { registry });
      const r1 = parse(text, { registry });
      expect(r1.ok, `tohum ${seed}: ${JSON.stringify(r1.error)}`).toBe(true);
      const text2 = serialize(r1.state, { registry });
      expect(text2).toBe(text);
      expect(parse(text2, { registry }).state).toStrictEqual(r1.state);
      if (r1.state.order.some((id) => r1.state.nodes[id].params.src)) withAssets++;
    }
    expect(withAssets).toBeGreaterThan(5); // gidiş-dönüş gerçekten varlık taşıdı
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

describe('U-FILE-v2-6 store.load / validateState (K27)', () => {
  it('K27 U-FILE-v2-6 assets anahtarı zorunlu: v1 biçimli durum (assets yok) reddedilir, yol "assets"', () => {
    const store = newStore();
    const s = structuredClone(store.state);
    delete s.assets;
    const r = store.load(s);
    expect(r.ok).toBe(false);
    expect(r.error.path).toBe('assets');
    expect(r.error.message).toMatch(/assets/);
  });

  it('K27 U-FILE-v2-6 bilinmeyen kök anahtar hâlâ ret (safety, face); geçerli durum yüklenir', () => {
    const store = newStore();
    for (const key of ['safety', 'face', 'asset']) {
      const s = { ...structuredClone(store.state), [key]: {} };
      const r = newStore().load(s);
      expect(r.ok, key).toBe(false);
      expect(r.error.path).toBe(key);
    }
    expect(newStore().load(structuredClone(store.state)).ok).toBe(true);
    expect(store.load(store.emptyState()).ok).toBe(true);
  });

  it('K27 assets nesne olmalı; künyede id alanı yok (anahtar kimliktir); künye alan hataları kimlikle yollanır', () => {
    const base = () => structuredClone(sample().store.state);
    let s = base();
    s.assets = [];
    expect(newStore().load(s).error.path).toBe('assets');
    s = base();
    s.assets[idA] = { id: idA, ...s.assets[idA] };
    expect(newStore().load(s).error.path).toBe(`assets.${idA}`);
    s = base();
    s.assets[idA].bytes = 0;
    const r = newStore().load(s);
    expect(r.ok).toBe(false);
    expect(r.error.path).toBe(`assets.${idA}.bytes`);
    s = base();
    s.assets['kimlik-degil'] = { kind: 'image', name: 'x', mime: 'image/png', bytes: 1 };
    expect(newStore().load(s).error.path).toBe('assets.kimlik-degil.id');
  });

  it('K27 yükleme geçmişi sıfırlar ve varlıklı durumu aynen kabul eder (tablo + başvurular)', () => {
    const { store } = sample();
    const s = structuredClone(store.state);
    const fresh = newStore();
    fresh.dispatch({ type: 'project.rename', name: 'önce' });
    expect(fresh.load(s).ok).toBe(true);
    expect(fresh.state.assets).toEqual(s.assets);
    expect(fresh.history.undo).toBe(0);
    expect(getModel(registry, config).fileSchema).toBeTruthy();
  });
});
