// assets-core.test.js: F6b varlık çekirdeği ve graph varlık kuralları (U-ASSET-1..7; K29, K33 kısmı, K39 kısmı, K40).
// Saf mantık: core/assets (sniff, validate), asset ParamSpec, asset.register, kural 9, bağlanamazlık. Node'da çalışır.
// Fikstürler support/asset-fixtures.js (üretilenler bellekte, depodakiler test/fixtures/assets/).
import { describe, it, expect } from 'vitest';
import * as v from 'valibot';
import { sniff, sanitizeName } from '../../../src/core/assets/index.js';
import { sniff as electronSniff } from '../../../electron/lib/assets.js';
import { createStore } from '../../../src/core/graph/index.js';
import { config, rng, fixedNow } from './fixtures.js';
import { generated, stored, sha256 } from '../support/asset-fixtures.js';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { checkStored, readKaynak, storedDir } from '../../../scripts/make-asset-fixtures.mjs';
import { e2e } from '../../e2e/e2e.config.js';

const A = config.assets;
const S = A.signatures;
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
/** Bayt dizisi → Uint8Array; sayı, metin (ASCII) ve bayt dizisi karışık verilebilir. */
const B = (...parts) => Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? ascii(p) : Array.isArray(p) ? p : [p])));
const u32le = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const u32be = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const PNG = B(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 'IHDR');

// ---------------------------------------------------------------------------------------------------------------------
describe('U-ASSET-1 sniff (K29: içerik imzası, uzantıya bakılmaz)', () => {
  const positives = [
    ['PNG', PNG, { kind: 'image', mime: 'image/png', ext: 'png' }],
    ['WebM', B(0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86), { kind: 'video', mime: 'video/webm', ext: 'webm' }],
    ['GLB v2', B('glTF', u32le(2), u32le(1000)), { kind: 'model', mime: 'model/gltf-binary', ext: 'glb' }],
  ];
  for (const [name, bytes, want] of positives) {
    it(`K29 U-ASSET-1 olumlu: ${name} → ${want.mime}`, () => {
      expect(sniff(bytes, S)).toEqual(want);
    });
  }

  const negatives = [
    ['SVG metni', B('<svg xmlns="http://www.w3.org/2000/svg"/>')],
    ['GIF89a', B('GIF89a', 1, 0, 1, 0)],
    ['GLB sürüm 1', B('glTF', u32le(1), u32le(100))],
  ];
  for (const [name, bytes] of negatives) {
    it(`K29 U-ASSET-1 olumsuz: ${name} → null`, () => {
      expect(sniff(bytes, S)).toBeNull();
    });
  }

  it('gerçek fikstürler: depodakiler beklenen türe, sahte/ret fikstürleri null, bozuk-ama-imzalı olanlar kabul', () => {
    const kind = (buf) => sniff(buf.subarray(0, A.sniffBytes), S);
    expect(kind(stored('kare.jpg'))?.mime).toBe('image/jpeg');
    expect(kind(stored('kare.webp'))?.mime).toBe('image/webp');
    expect(kind(stored('hareket.webm'))?.mime).toBe('video/webm');
    expect(kind(stored('hareket-720p.webm'))?.mime).toBe('video/webm');
    expect(kind(stored('hareket.mp4'))?.mime).toBe('video/mp4');
    expect(kind(stored('kutu-draco.glb'))?.mime).toBe('model/gltf-binary');
    expect(kind(stored('kutu-meshopt.glb'))?.mime).toBe('model/gltf-binary');
    const g = generated();
    expect(kind(g['dort-renk.png'])?.mime).toBe('image/png');
    expect(kind(g['kutu.glb'])?.mime).toBe('model/gltf-binary');
    // reddedilecekler
    for (const n of ['sahte-svg.png', 'sahte.gif', 'avif.mp4', 'kutu.gltf', 'v1.glb']) expect(kind(g[n]), n).toBeNull();
    // imzası geçerli, içeriği bozuk: içe aktarılır, hata render'da (K30)
    expect(kind(g['bozuk.png'])?.kind).toBe('image');
    expect(kind(g['bozuk.mp4'])?.kind).toBe('video');
    expect(kind(g['bozuk.glb'])?.kind).toBe('model');
    expect(kind(g['dis-uri.glb'])?.kind).toBe('model');
  });

});

// ---------------------------------------------------------------------------------------------------------------------
describe('U-ASSET-2 validate (K29, K33 kimlik, K39)', () => {
  describe('sanitizeName', () => {
    it('yol bileşenleri: yalnız son bileşen (/ ve \\)', () => {
      expect(sanitizeName('C:\\Users\\emre\\kumsal.png')).toBe('kumsal.png');
      expect(sanitizeName('/etc/passwd')).toBe('passwd');
      expect(sanitizeName('../../x/y.glb')).toBe('y.glb');
      expect(sanitizeName('a/b\\c.mp4')).toBe('c.mp4');
    });
  });

});

// ---------------------------------------------------------------------------------------------------------------------
describe('U-ASSET-3 iki eşleştirici eşitliği (K40): core/assets/sniff.js ↔ electron/lib/assets.js', () => {
  /** ≥ 20 elle seçilmiş örnek + tohumlu rastgele bozulmalar. */
  const handmade = [
    PNG, B(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0b),
    B(0xff, 0xd8, 0xff, 0xdb), B(0xff, 0xd8, 0xfe),
    B('RIFF', u32le(9), 'WEBP'), B('RIFF', u32le(9), 'WAVE'), B('RIFF', u32le(9), 'AVI '), B('RIFF'),
    B(u32be(20), 'ftyp', 'isom'), B(u32be(20), 'ftyp', 'avif'), B(u32be(20), 'ftyp', 'heic'), B(u32be(20), 'ftyp', 'mif1'),
    B(u32be(20), 'ftyp', 'M4V '), B(u32be(20), 'ftyp', 'iso'), B(u32be(20), 'ftyp'),
    B(0x1a, 0x45, 0xdf, 0xa3), B(0x1a, 0x45, 0xdf),
    B('glTF', u32le(2)), B('glTF', u32le(1)), B('glTF', 0, 0, 0, 2), B('glTF'),
    B('GIF89a'), B('<svg/>'), B('{"a":1}'), B(), B(0), B(1, 2, 3),
  ];
  const fixtureFiles = [
    ...['kare.jpg', 'kare.webp', 'hareket.webm', 'hareket.mp4', 'kutu-draco.glb', 'kutu-meshopt.glb'].map((n) => stored(n)),
    ...Object.values(generated()).filter((b) => b.length > 0),
  ].map((b) => new Uint8Array(b.subarray(0, A.sniffBytes)));

  it('K40 U-ASSET-3 elle seçilmiş ≥ 20 örnek ve tüm fikstür başlıkları: iki eşleştirici aynı sonucu verir', () => {
    const samples = [...handmade, ...fixtureFiles];
    expect(samples.length).toBeGreaterThanOrEqual(20);
    const diffs = samples.map((s, i) => [i, sniff(s, S), electronSniff(s, S)]).filter(([, a, b]) => JSON.stringify(a) !== JSON.stringify(b));
    expect(diffs).toEqual([]);
    // karşılaştırma boşa geçmesin: örneklerin hem eşleşen hem eşleşmeyen kümesi var
    const hits = samples.filter((s) => sniff(s, S) !== null).length;
    expect(hits).toBeGreaterThan(8);
    expect(samples.length - hits).toBeGreaterThan(8);
  });

});

// ---------------------------------------------------------------------------------------------------------------------
/** asset parametreli sahte operatörler: Görsel, Video, Model ve (olumsuz denetim için) bağlanabilir sayı + sinyal. */
const noop = () => ({ setParams() {}, dispose() {} });
const picManifest = {
  id: 'pic', kind: 'object', name: 'Resim', description: 't',
  params: {
    src: { type: 'asset', accept: 'image', label: 'Dosya' },
    x: { type: 'number', min: -2, max: 2, default: 0, label: 'X' },
  },
  create: noop,
};
const vidManifest = { ...picManifest, id: 'vid', name: 'Film', params: { src: { type: 'asset', accept: 'video', label: 'Dosya' }, x: picManifest.params.x } };
const twoManifest = {
  id: 'two', kind: 'object', name: 'İkili', description: 't',
  params: { a: { type: 'asset', accept: 'image', label: 'A' }, b: { type: 'asset', accept: 'model', label: 'B' } },
  create: noop,
};
const lfoManifest = {
  id: 'lfo', kind: 'signal', name: 'LFO', description: 't',
  params: { rate: { type: 'number', min: 0.01, max: 20, default: 1, label: 'Hız' } },
  outputs: { value: { label: 'Değer', min: 0, max: 1 } },
  create: noop,
};
const registry = new Map([picManifest, vidManifest, twoManifest, lfoManifest].map((m) => [m.id, m]));
const newStore = () => createStore({ registry, config, random: rng(5), now: fixedNow });

const id1 = sha256(Buffer.from('bir'));
const id2 = sha256(Buffer.from('iki'));
const png = (id = id1, over = {}) => ({ type: 'asset.register', id, kind: 'image', name: 'kumsal.png', mime: 'image/png', bytes: 1234, ...over });
const mp4 = (id = id2, over = {}) => ({ type: 'asset.register', id, kind: 'video', name: 'dalga.mp4', mime: 'video/mp4', bytes: 99, ...over });

describe('U-ASSET-5 asset.register', () => {
  it('K39 U-ASSET-5 ekler: durumda { kind, name, mime, bytes }, geçmişe bir adım, bildirim', () => {
    const store = newStore();
    const events = [];
    store.subscribe((e) => events.push(e.origin));
    const r = store.dispatch(png());
    expect(r).toEqual({ ok: true, id: id1 });
    expect(store.state.assets).toEqual({ [id1]: { kind: 'image', name: 'kumsal.png', mime: 'image/png', bytes: 1234 } });
    expect(store.history.undo).toBe(1);
    expect(events).toEqual(['dispatch']);
    expect(Object.isFrozen(store.state.assets[id1])).toBe(true);
  });

  describe('alan doğrulaması (durum değişmez)', () => {
    const bad = [
      ['kimlik yol', png('../etc/passwd')],
      ['bayt 0', png(id1, { bytes: 0 })],
      ['bilinmeyen alan', { ...png(), yol: '/tmp/x' }],
    ];
    for (const [name, cmd] of bad) {
      it(`K39 U-ASSET-5 ret: ${name}`, () => {
        const store = newStore();
        const before = store.state;
        const r = store.dispatch(cmd);
        expect(r.ok, JSON.stringify(r)).toBe(false);
        expect(r.error.message.length).toBeGreaterThan(0);
        expect(store.state).toBe(before);
        expect(store.history.undo).toBe(0);
      });
    }
  });
});

describe('U-ASSET-6 kural 9 (asset-unknown, asset-kind) ve tek geri al adımı (K25)', () => {
  const addPic = (store, extra = {}) => store.dispatch({ type: 'node.add', operator: 'pic', ...extra });

  it('K25 K39 U-ASSET-6 "" geçerli (tablo boş olsa da); setParam tabloda olmayan kimlik → asset-unknown, yol nodes.<id>.params.src', () => {
    const store = newStore();
    const { id } = addPic(store);
    expect(store.dispatch({ type: 'node.setParam', id, key: 'src', value: '' }).ok).toBe(true);
    const before = store.state;
    const r = store.dispatch({ type: 'node.setParam', id, key: 'src', value: id1 });
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('asset-unknown');
    expect(r.error.path).toBe(`nodes.${id}.params.src`);
    expect(store.state).toBe(before);
  });

  it('K39 U-ASSET-6 yanlış tür (video varlığı Görsel parametresinde) → asset-kind', () => {
    const store = newStore();
    store.dispatch(mp4());
    const { id } = addPic(store);
    const r = store.dispatch({ type: 'node.setParam', id, key: 'src', value: id2 });
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('asset-kind');
    expect(r.error.path).toBe(`nodes.${id}.params.src`);
    expect(store.state.nodes[id].params.src).toBe('');
  });

  it('store.load: tabloda olmayan / yanlış türde başvuru reddedilir (kural 9 yüklemede de); kayıtlı olan yüklenir', () => {
    const store = newStore();
    store.dispatch(png());
    const { id } = addPic(store, { params: { src: id1 } });
    const good = structuredClone(store.state);
    const fresh = newStore();
    expect(fresh.load(good).ok).toBe(true);
    const dangling = structuredClone(good);
    dangling.assets = {};
    const r = newStore().load(dangling);
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('asset-unknown');
    expect(r.error.path).toBe(`nodes.${id}.params.src`);
    const wrongKind = structuredClone(good);
    wrongKind.assets[id1] = { kind: 'video', name: 'x.mp4', mime: 'video/mp4', bytes: 3 };
    expect(newStore().load(wrongKind).error.code).toBe('asset-kind');
  });
});

describe('U-ASSET-7 connection.add → asset parametresine ret (bağlanamaz)', () => {
  it('K40 U-ASSET-7 sinyal → asset parametresi: not-bindable; durum ve geçmiş değişmez; sayı parametresine bağlanır (karşılaştırma)', () => {
    const store = newStore();
    const { id: pic } = store.dispatch({ type: 'node.add', operator: 'pic' });
    const { id: lfo } = store.dispatch({ type: 'node.add', operator: 'lfo' });
    const before = store.state;
    const undoBefore = store.history.undo;
    const r = store.dispatch({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: pic, param: 'src' } });
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('not-bindable');
    expect(r.error.path).toMatch(/to\.param$/);
    expect(store.state).toBe(before);
    expect(store.history.undo).toBe(undoBefore);
    expect(store.dispatch({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: pic, param: 'x' } }).ok).toBe(true);
  });

});

describe('U-ASSET-FIX-1 fikstür bütünlüğü (K29-K33 fikstürleri)', () => {
  const sha = (b) => sha256(Buffer.isBuffer(b) ? b : Buffer.from(b, 'utf8'));

  it('U-ASSET-FIX-1 depodaki fikstürlerin sha256 ve baytı KAYNAK.md ile EŞİT; toplam ≤ 1,5 MB; hepsi mevcut ve boş değil', () => {
    const kaynak = readKaynak();
    expect(Object.keys(kaynak).sort()).toEqual(Object.keys(e2e.assets.stored).sort());
    let total = 0;
    for (const name of Object.keys(e2e.assets.stored)) {
      const buf = readFileSync(join(storedDir, name));
      total += buf.length;
      expect(buf.length, name).toBeGreaterThan(0);
      expect(sha256(buf), name).toBe(kaynak[name].sha256);
      expect(buf.length, name).toBe(kaynak[name].bytes);
    }
    expect(total).toBeLessThanOrEqual(e2e.assets.storedMaxBytes);
    const c = checkStored();
    expect(c.problems).toEqual([]);
    expect(c.ok).toBe(true);
    expect(c.total).toBe(total);
  });

});
