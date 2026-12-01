// assets-ui.test.js: varlık arayüzünün saf mantığı ve içe aktarma akışı (U-UI-ASSET-1..3; K25, K28, K29, K37).
// DOM yok: assets-model.js saf; import.js sahte platform (gerçek tarayıcı adaptörü + sahte IDB) ve gerçek store ile sınanır.
// Gerçek <input type=file>, sürükle-bırak olayları, ilerleme çubuğu çizimi ve görsel durumlar e2e'dedir (E72, E78, E79, E84).
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ASSET_OPERATORS, operatorForKind, assetParamKey, formatMessage, messageFor, assetCoalesceKey, kindFromBytes, classifyDrop, limitDropFiles,
  showsProgress, percent, assetRowModel, outlinerWarning, formatsLine, dropAccept,
} from '../../../src/ui/assets-model.js';
import { createImportController } from '../../../src/ui/import.js';
import { createStore } from '../../../src/core/graph/index.js';
import { createBrowserAssets } from '../../../src/platform/assets-idb.js';
import { operators } from '../../../src/operators/registry.js';
import { config, rng, fixedNow } from '../core/fixtures.js';
import { e2e } from '../../e2e/e2e.config.js';
import { generated, stored, sha256, fileOf } from '../support/asset-fixtures.js';
import { createFakeIdb } from '../support/fake-idb.js';
import { strip, read, studioRoot } from '../support/scan.js';
import { webcrypto } from 'node:crypto';

const A = config.assets;
const UI = config.ui.assets;
const PNG = () => generated()['dort-renk.png'];
const GLB = () => generated()['kutu.glb'];
const WEBM = () => stored('hareket.webm');
const idOf = (c) => c.repeat(64);

// ---------------------------------------------------------------------------------------------------------------------
describe('U-UI-ASSET-1 assets-model (saf): tür → operatör, coalesce anahtarı, satır metinleri, maxDropFiles', () => {
  it('K37 U-UI-ASSET-1 tür → operatör: image/video/model → aynı kimlikli operatör; bilinmeyen/prototip anahtarı → null; her operatör kayıtlı', () => {
    expect(ASSET_OPERATORS).toEqual({ image: 'image', video: 'video', model: 'model' });
    expect(Object.isFrozen(ASSET_OPERATORS)).toBe(true);
    for (const k of A.kinds) {
      expect(operatorForKind(k)).toBe(k);
      expect(operators.has(operatorForKind(k)), k).toBe(true);
    }
    for (const bad of ['ses', 'toString', '__proto__', 'constructor', '', undefined, null]) expect(operatorForKind(bad), String(bad)).toBeNull();
  });

  it('K37 U-UI-ASSET-1 assetParamKey: accept === tür olan ilk asset parametresi (gerçek operatör belirtimleri); yoksa/boşsa null', () => {
    for (const k of A.kinds) expect(assetParamKey(operators.get(k).params, k), k).toBe('src');
    expect(assetParamKey(operators.get('image').params, 'video')).toBeNull();
    expect(assetParamKey({ x: { type: 'number' }, a: { type: 'asset', accept: 'image' }, b: { type: 'asset', accept: 'image' } }, 'image')).toBe('a');
    expect(assetParamKey({}, 'image')).toBeNull();
    expect(assetParamKey(undefined, 'image')).toBeNull();
    expect(assetParamKey({ a: null }, 'image')).toBeNull();
  });

  it('K25 U-UI-ASSET-1 coalesce anahtarı: asset:<düğüm|drop>:<oturum>; aynı girdi aynı anahtar, farklı oturum farklı', () => {
    expect(assetCoalesceKey('n_ab12cd34', 7)).toBe('asset:n_ab12cd34:7');
    expect(assetCoalesceKey('drop', 3)).toBe('asset:drop:3');
    expect(assetCoalesceKey('drop', 3)).toBe(assetCoalesceKey('drop', 3));
    expect(assetCoalesceKey('drop', 3)).not.toBe(assetCoalesceKey('drop', 4));
  });

  it('K29 U-UI-ASSET-1 kindFromBytes: imzaya göre tür (uzantıya bakılmaz); tanınmayan/boş → null', () => {
    const head = (b) => new Uint8Array(b.subarray(0, A.sniffBytes));
    expect(kindFromBytes(head(PNG()), config)).toBe('image');
    expect(kindFromBytes(head(WEBM()), config)).toBe('video');
    expect(kindFromBytes(head(stored('hareket.mp4')), config)).toBe('video');
    expect(kindFromBytes(head(GLB()), config)).toBe('model');
    expect(kindFromBytes(head(stored('kare.jpg')), config)).toBe('image');
    for (const n of ['sahte.gif', 'sahte-svg.png', 'avif.mp4', 'kutu.gltf', 'v1.glb']) expect(kindFromBytes(head(generated()[n]), config), n).toBeNull();
    expect(kindFromBytes(new Uint8Array(0), config)).toBeNull();
  });

  it('K29 K37 U-UI-ASSET-1 classifyDrop: tür varsa ok; .gltf (büyük/küçük) → "GLB olarak dışa aktarın" iletisi; diğerleri genel ileti (ad dolu)', () => {
    expect(classifyDrop('a.png', 'image', config)).toEqual({ ok: true, kind: 'image' });
    expect(classifyDrop('kutu.gltf', null, config)).toEqual({ ok: false, message: A.messages['gltf-separate'].replace('{name}', 'kutu.gltf') });
    expect(classifyDrop('KUTU.GLTF', null, config).message).toMatch(/GLB olarak dışa aktarın/);
    const gif = classifyDrop('sahte.gif', null, config);
    expect(gif.ok).toBe(false);
    expect(gif.message).toBe('Desteklenmeyen dosya: sahte.gif');
    expect(classifyDrop('a.gltf.png', null, config).message).toBe('Desteklenmeyen dosya: a.gltf.png'); // yalnız son uzantı
  });

  it('K37 U-UI-ASSET-1 limitDropFiles: ≤ max → olduğu gibi; üstü ilk N korunur, atlanan sayısı ve Türkçe ileti; geçersiz max kırpmaz; FileList benzeri girdi', () => {
    const max = UI.maxDropFiles;
    expect(max).toBe(8);
    const files = Array.from({ length: 11 }, (_, i) => ({ name: `f${i}` }));
    expect(limitDropFiles(files.slice(0, max), max)).toEqual({ accepted: files.slice(0, max), skipped: 0, message: null });
    const r = limitDropFiles(files, max);
    expect(r.accepted.map((f) => f.name)).toEqual(files.slice(0, 8).map((f) => f.name));
    expect(r.skipped).toBe(3);
    expect(r.message).toBe('En çok 8 dosya bırakılabilir; 3 dosya atlandı');
    expect(limitDropFiles(files, 0).accepted).toHaveLength(11);
    expect(limitDropFiles(files, undefined).skipped).toBe(0);
    expect(limitDropFiles(null, max)).toEqual({ accepted: [], skipped: 0, message: null });
    expect(limitDropFiles({ length: 2, 0: 'a', 1: 'b' }, max).accepted).toEqual(['a', 'b']);
    expect(limitDropFiles(files, 1).skipped).toBe(10);
  });

  it('K37 U-UI-ASSET-1 formatsLine imza tablosundan, tür sırasıyla; dropAccept tüm türlerin uzantıları (config.assets.accept)', () => {
    expect(formatsLine(config)).toBe('.png .jpg .webp · .mp4 .webm · .glb');
    expect(dropAccept(config)).toBe([A.accept.image, A.accept.video, A.accept.model].join(','));
    expect(dropAccept(config)).toContain('.glb');
    const extra = { ...config, assets: { ...A, signatures: [...A.signatures, { kind: 'image', mime: 'image/x', ext: 'tga', match: [] }] } };
    expect(formatsLine(extra)).toBe('.png .jpg .webp .tga · .mp4 .webm · .glb');
  });

  it('K21 U-UI-ASSET-1 formatMessage/messageFor: yer tutucu dolar, bilinmeyen kalır; anahtar yoksa yedek metin', () => {
    expect(formatMessage('Eksik: {name} ({size})', { name: 'a.png', size: '1 KB' })).toBe('Eksik: a.png (1 KB)');
    expect(formatMessage('{x}', {})).toBe('{x}');
    expect(formatMessage('{n}', { n: 0 })).toBe('0');
    expect(messageFor(config, 'missing', { name: 'kumsal.png' })).toBe('Eksik: kumsal.png');
    expect(messageFor(config, 'yok-anahtar', {}, 'yedek')).toBe('yedek');
    expect(messageFor(config, 'decode', { kind: 'Görsel', name: 'a.png' })).toBe('Görsel açılamadı: a.png');
  });

  it('K29 U-UI-ASSET-1 showsProgress yalnız progressMinBytes (16 MB) ve üstünde; percent 0..1 → tamsayı 0..100 kıstırılmış', () => {
    expect(UI.progressMinBytes).toBe(16_000_000);
    expect(showsProgress(UI.progressMinBytes - 1, config)).toBe(false);
    expect(showsProgress(UI.progressMinBytes, config)).toBe(true);
    expect(showsProgress(0, config)).toBe(false);
    expect(showsProgress(NaN, config)).toBe(false);
    expect(percent(0)).toBe(0);
    expect(percent(0.5)).toBe(50);
    expect(percent(0.999)).toBe(100);
    expect(percent(1)).toBe(100);
    expect(percent(2)).toBe(100);
    expect(percent(-1)).toBe(0);
    expect(percent(NaN)).toBe(0);
    expect(percent(undefined)).toBe(0);
    expect(percent(0.333)).toBe(33);
  });

  describe('assetRowModel: Inspector satır durumu ve metinleri (data-asset-state eşlemesi)', () => {
    const table = { [idOf('a')]: { kind: 'image', name: 'kumsal.png', mime: 'image/png', bytes: 482113 } };
    const row = (o) => assetRowModel({ config, table, ...o });

    it('K21 empty: değer "" → "Dosya yok", meta/durum boş', () => {
      expect(row({ value: '' })).toEqual({ state: 'empty', name: 'Dosya yok', meta: '', status: '', progress: null });
    });
    it('K21 ok: künyeden ad ve Türkçe boyut metni; görünüm yoksa tabloda olması yeter', () => {
      expect(row({ value: idOf('a') })).toEqual({ state: 'ok', name: 'kumsal.png', meta: '482 KB', status: '', progress: null });
      expect(row({ value: idOf('a'), status: { state: 'ok' } }).state).toBe('ok');
    });
    it('K28 missing: durum görünümü missing → "Eksik: kumsal.png"; künye yoksa (görünüm yok) da missing', () => {
      const m = row({ value: idOf('a'), status: { state: 'missing' } });
      expect(m).toEqual({ state: 'missing', name: 'kumsal.png', meta: '482 KB', status: 'Eksik: kumsal.png', progress: null });
      const noEntry = row({ value: idOf('b'), table: {} });
      expect(noEntry.state).toBe('missing');
      expect(noEntry.name).toBe('bilinmeyen varlık');
      expect(noEntry.meta).toBe('');
    });
    it('K30 error: render ileti verirse o, yoksa "<Tür> açılamadı: ad"', () => {
      expect(row({ value: idOf('a'), status: { state: 'error', message: 'Görsel açılamadı: kumsal.png' } }).status).toBe('Görsel açılamadı: kumsal.png');
      expect(row({ value: idOf('a'), status: { state: 'error' } })).toMatchObject({ state: 'error', status: 'Görsel açılamadı: kumsal.png' });
    });
    it('K21 loading: render yükleniyor → "Yükleniyor…", ilerleme yok', () => {
      expect(row({ value: idOf('a'), status: { state: 'loading' } })).toMatchObject({ state: 'loading', status: 'Yükleniyor…', progress: null });
    });
    it('K29 pending (içe aktarma sürüyor): state loading; küçük dosyada yüzde YOK (metin sabit), ≥ 16 MB\'ta yüzde ve aria-valuenow için tamsayı', () => {
      const small = row({ value: '', pending: { name: 'a.png', bytes: 1_000_000, progress: 0.5 } });
      expect(small).toEqual({ state: 'loading', name: 'a.png', meta: '1 MB', status: 'İçe aktarılıyor…', progress: null });
      const big = row({ value: '', pending: { name: 'v.mp4', bytes: 128 * 1024 * 1024, progress: 0.25 } });
      expect(big).toMatchObject({ state: 'loading', name: 'v.mp4', status: 'İçe aktarılıyor… %25', progress: 25 });
      expect(row({ value: '', pending: { name: 'v.mp4', bytes: 20_000_000, progress: null } }).progress).toBe(0);
      // pending her şeyi geçer (varolan değer olsa bile)
      expect(row({ value: idOf('a'), status: { state: 'ok' }, pending: { name: 'y.png', bytes: 5, progress: 0 } }).state).toBe('loading');
    });
    it('U-UI-ASSET-3 durum kümesi e2e sözleşmesiyle aynı: empty|loading|ok|missing|error; hepsi üretilebilir', () => {
      const seen = new Set([
        row({ value: '' }).state, row({ value: idOf('a'), status: { state: 'loading' } }).state, row({ value: idOf('a') }).state,
        row({ value: idOf('a'), status: { state: 'missing' } }).state, row({ value: idOf('a'), status: { state: 'error' } }).state,
      ]);
      expect([...seen].sort()).toEqual(['empty', 'error', 'loading', 'missing', 'ok']);
      expect(e2e.assets.ui.stateAttr).toBe('data-asset-state');
    });
    it('K28 e2e metin sözleşmesi: e2e.assets.ui.missingText / notifyMissing ile model/config iletileri aynı', () => {
      expect(row({ value: idOf('a'), status: { state: 'missing' } }).status).toBe(e2e.assets.ui.missingText('kumsal.png'));
      expect(messageFor(config, 'missing-load', { name: 'kumsal.png', size: '482 KB' })).toBe(e2e.assets.ui.notifyMissing('kumsal.png', '482 KB'));
    });
  });

  describe('outlinerWarning', () => {
    it('K28 K30 eksik → warn / hata → danger; ok/loading/null → null; iletiler korunur', () => {
      expect(outlinerWarning({ state: 'missing', message: 'Eksik: kumsal.png' }, config)).toEqual({ level: 'warn', state: 'missing', message: 'Eksik: kumsal.png' });
      expect(outlinerWarning({ state: 'error', message: 'Görsel açılamadı: x' }, config)).toEqual({ level: 'danger', state: 'error', message: 'Görsel açılamadı: x' });
      for (const s of [{ state: 'ok' }, { state: 'loading' }, null, undefined]) expect(outlinerWarning(s, config), JSON.stringify(s)).toBeNull();
    });
    it('K30 iletisiz durumda yedek metinler (missing: config "Eksik: {name}" boş adla, sondaki ": " atılır → "Eksik"; error: "Varlık açılamadı")', () => {
      expect(outlinerWarning({ state: 'missing' }, config).message).toBe('Eksik');
      expect(outlinerWarning({ state: 'error' }, config).message).toBe('Varlık açılamadı');
    });
  });
});

// ---------------------------------------------------------------------------------------------------------------------
/** Gerçek store (gerçek operatör kaydı) + gerçek tarayıcı varlık adaptörü (sahte IDB) + sayaçlı bildirim. */
function setup({ measure = async () => ({ width: 256, height: 128 }), assetsOverride = null } = {}) {
  const store = createStore({ registry: operators, config, random: rng(7), now: fixedNow });
  const idb = createFakeIdb();
  const assets = assetsOverride ?? createBrowserAssets({ idb: idb.factory, subtle: webcrypto.subtle, url: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, measure });
  const notify = vi.fn();
  const platform = { assets, notify };
  const selection = { set: vi.fn() };
  const ctl = createImportController({ store, platform, selection, config });
  const add = (operator, extra = {}) => store.dispatch({ type: 'node.add', operator, ...extra }).id;
  return { store, ctl, platform, notify, selection, idb, add, undoCount: () => store.history.undo };
}

describe('U-UI-ASSET-2 içe aktarma akışı: Inspector satırı (importInto)', () => {
  it('K25 U-UI-ASSET-2 başarı: register + setParam TEK geri al adımı; künye durumda; geri al ikisini de kaldırır, yinele ikisini de getirir; bildirim yok', async () => {
    const t = setup();
    const n = t.add('image');
    const base = t.undoCount();
    const r = await t.ctl.importInto({ nodeId: n, key: 'src', file: fileOf('dort-renk.png', PNG(), 'image/png') });
    expect(r).toEqual({ ok: true, id: sha256(PNG()), kind: 'image' });
    expect(t.store.state.nodes[n].params.src).toBe(sha256(PNG()));
    expect(t.store.state.assets[sha256(PNG())]).toEqual({ kind: 'image', name: 'dort-renk.png', mime: 'image/png', bytes: PNG().length });
    expect(t.undoCount()).toBe(base + 1);
    expect(t.notify).not.toHaveBeenCalled();
    expect(t.store.undo()).toBe(true);
    expect(t.store.state.nodes[n].params.src).toBe('');
    expect(t.store.state.assets).toEqual({});
    expect(t.store.redo()).toBe(true);
    expect(t.store.state.nodes[n].params.src).toBe(sha256(PNG()));
    expect(Object.keys(t.store.state.assets)).toEqual([sha256(PNG())]);
  });

  it('K25 U-UI-ASSET-2 art arda iki içe aktarma iki ayrı geri al adımı (oturum anahtarı her seferinde yeni)', async () => {
    const t = setup();
    const n = t.add('image');
    const base = t.undoCount();
    await t.ctl.importInto({ nodeId: n, key: 'src', file: fileOf('a.png', PNG()) });
    await t.ctl.importInto({ nodeId: n, key: 'src', file: fileOf('k.jpg', stored('kare.jpg')) });
    expect(t.undoCount()).toBe(base + 2);
    t.store.undo();
    expect(t.store.state.nodes[n].params.src).toBe(sha256(PNG()));
  });

  it('K29 U-UI-ASSET-2 her tür kendi satırında kabul: video → Video düğümü, GLB → Model düğümü', async () => {
    const t = setup();
    const v = t.add('video');
    const m = t.add('model');
    expect((await t.ctl.importInto({ nodeId: v, key: 'src', file: fileOf('hareket.webm', WEBM()) })).kind).toBe('video');
    expect((await t.ctl.importInto({ nodeId: m, key: 'src', file: fileOf('kutu.glb', GLB()) })).kind).toBe('model');
    expect(t.store.state.nodes[v].params.src).toBe(sha256(WEBM()));
    expect(t.store.state.nodes[m].params.src).toBe(sha256(GLB()));
  });

  describe('ret durumu değiştirmez (K29): durum, geçmiş ve künye tablosu aynı; notify warn "<ad>: <ileti>"', () => {
    const g = () => generated();
    const cases = [
      ['sahte-svg.png', () => g()['sahte-svg.png'], 'image', A.messages['unsupported.image']],
      ['sahte.gif', () => g()['sahte.gif'], 'image', A.messages['unsupported.image']],
      ['avif.mp4 (Video satırı)', () => g()['avif.mp4'], 'video', A.messages['unsupported.video']],
      ['kutu.gltf', () => g()['kutu.gltf'], 'model', A.messages['gltf-separate']],
      ['v1.glb', () => g()['v1.glb'], 'model', A.messages['unsupported.model']],
      ['yanlış tür: GLB → Görsel satırı', () => g()['kutu.glb'], 'image', A.messages['unsupported.image']],
      ['yanlış tür: PNG → Model satırı', () => PNG(), 'model', A.messages['unsupported.model']],
    ];
    for (const [name, buf, op, msg] of cases) {
      it(`K29 U-UI-ASSET-2 ret: ${name}`, async () => {
        const t = setup();
        const n = t.add(op);
        const before = t.store.state;
        const undo = t.undoCount();
        const file = fileOf(name.split(' ')[0], buf());
        const r = await t.ctl.importInto({ nodeId: n, key: 'src', file });
        expect(r.ok).toBe(false);
        expect(r.message).toBe(msg);
        expect(t.store.state).toBe(before); // referans eşit: hiç yama yok
        expect(t.undoCount()).toBe(undo);
        expect(t.notify).toHaveBeenCalledTimes(1);
        expect(t.notify).toHaveBeenCalledWith('warn', `${file.name}: ${msg}`);
        expect(t.idb.puts).toHaveLength(0);
        expect(t.ctl.pending(n, 'src')).toBeNull();
      });
    }

    it('K29 U-UI-ASSET-2 ret: 8193 px görsel → dimension iletisi; 65 MB görsel başlıklı File → too-large iletisi; ikisinde de durum aynı', async () => {
      const wide = setup({ measure: async () => ({ width: 8193, height: 2 }) });
      const n = wide.add('image');
      const before = wide.store.state;
      const r = await wide.ctl.importInto({ nodeId: n, key: 'src', file: fileOf('genis.png', generated()['genis.png']) });
      expect(r.message).toBe('Görsel çok büyük (en çok 8192 piksel)');
      expect(wide.store.state).toBe(before);
      const big = setup();
      const m = big.add('image');
      const file = { name: 'dev.png', size: e2e.assets.thresholds.oversizeImageBytes, slice: () => new Blob([PNG().subarray(0, A.sniffBytes)]), arrayBuffer: async () => { throw new Error('okunmamalı'); } };
      const r2 = await big.ctl.importInto({ nodeId: m, key: 'src', file });
      expect(r2.ok).toBe(false);
      expect(r2.message).toBe('Görsel çok büyük (en çok 64 MB)');
      expect(big.undoCount()).toBe(1); // yalnız node.add
    });

    it('K29 U-UI-ASSET-2 platform ret iletisi yoksa genel "Dosya okunamadı…" metni (config.assets.messages.io)', async () => {
      const t = setup({ assetsOverride: { import: async () => { throw new Error(''); } } });
      const n = t.add('image');
      const r = await t.ctl.importInto({ nodeId: n, key: 'src', file: fileOf('a.png', PNG()) });
      expect(r).toEqual({ ok: false, message: A.messages.io });
      const t2 = setup({ assetsOverride: { import: async () => { throw { code: 'x' }; } } });
      expect((await t2.ctl.importInto({ nodeId: t2.add('image'), key: 'src', file: fileOf('a.png', PNG()) })).message).toBe(A.messages.io);
    });
  });

  it('K29 U-UI-ASSET-2 asset olmayan parametre / var olmayan düğüm / platformda varlık yüzü yok → ok:false, hiçbir yazım yok', async () => {
    const t = setup();
    const n = t.add('image');
    const before = t.store.state;
    expect((await t.ctl.importInto({ nodeId: n, key: 'x', file: fileOf('a.png', PNG()) })).ok).toBe(false);
    expect((await t.ctl.importInto({ nodeId: 'n_yok', key: 'src', file: fileOf('a.png', PNG()) })).ok).toBe(false);
    expect((await t.ctl.importInto({ nodeId: n, key: 'yok', file: fileOf('a.png', PNG()) })).ok).toBe(false);
    const bare = createImportController({ store: t.store, platform: { notify: t.notify }, config });
    const r = await bare.importInto({ nodeId: n, key: 'src', file: fileOf('a.png', PNG()) });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/varlık içe aktarma yok/);
    expect(t.store.state).toBe(before);
  });

  it('K28 U-UI-ASSET-2 aynı içerik yeniden içe aktarılınca (zaten bağlı düğüm): history uzunluğu DEĞİŞMEZ, künye korunur', async () => {
    const t = setup();
    const n = t.add('image');
    await t.ctl.importInto({ nodeId: n, key: 'src', file: fileOf('kumsal.png', PNG()) });
    const undo = t.undoCount();
    const r = await t.ctl.importInto({ nodeId: n, key: 'src', file: fileOf('baska-ad.png', PNG()) });
    expect(r.ok).toBe(true);
    expect(t.undoCount()).toBe(undo);
    expect(t.store.state.assets[sha256(PNG())].name).toBe('kumsal.png'); // künye ilk kayıtta kalır
    expect(t.idb.puts).toHaveLength(1); // depoya tekrar yazılmadı
  });

  it('K28 U-UI-ASSET-2 eksik varlıklı düğüme aynı içerik (künye tabloda, depo boş): içe aktarma depoyu doldurur, durum aynı kalır (history değişmez)', async () => {
    const t = setup();
    const id = sha256(PNG());
    t.store.dispatch({ type: 'asset.register', id, kind: 'image', name: 'kumsal.png', mime: 'image/png', bytes: PNG().length });
    const n = t.add('image', { params: { src: id } });
    const undo = t.undoCount();
    expect(t.idb.puts).toHaveLength(0); // depo boş: eksik
    const r = await t.ctl.importInto({ nodeId: n, key: 'src', file: fileOf('kumsal.png', PNG()) });
    expect(r.ok).toBe(true);
    expect(t.idb.puts).toHaveLength(1);
    expect(t.undoCount()).toBe(undo);
    expect(t.store.state.nodes[n].params.src).toBe(id);
  });

  it('K25 U-UI-ASSET-2 içe aktarma sürerken düğüm silinirse: yazım yok (künye tabloya girmez), ok:false; dispose sonrası da yazım yok', async () => {
    let release;
    const gate = new Promise((r) => { release = r; });
    const slow = { import: vi.fn(async () => { await gate; return { id: sha256(PNG()), kind: 'image', name: 'a.png', mime: 'image/png', bytes: PNG().length }; }) };
    const t = setup({ assetsOverride: slow });
    const n = t.add('image');
    const p = t.ctl.importInto({ nodeId: n, key: 'src', file: fileOf('a.png', PNG()) });
    t.store.dispatch({ type: 'node.remove', id: n });
    release();
    const r = await p;
    expect(r).toEqual({ ok: false, message: 'Nesne artık yok' });
    expect(t.store.state.assets).toEqual({});
    // dispose
    const g2 = new Promise((res) => { release = res; });
    const t2 = setup({ assetsOverride: { import: async () => { await g2; return { id: sha256(PNG()), kind: 'image', name: 'a.png', mime: 'image/png', bytes: PNG().length }; } } });
    const n2 = t2.add('image');
    const p2 = t2.ctl.importInto({ nodeId: n2, key: 'src', file: fileOf('a.png', PNG()) });
    t2.ctl.dispose();
    release();
    expect((await p2).ok).toBe(false);
    expect(t2.store.state.assets).toEqual({});
    expect((await t2.ctl.importInto({ nodeId: n2, key: 'src', file: fileOf('a.png', PNG()) })).message).toBe('Panel kapandı');
  });

  it('K29 U-UI-ASSET-2 ilerleme: pending(nodeId, key) içe aktarma boyunca { name, bytes, progress }, bitince null; revision her değişimde artar; subscribe bildirir; dispose abonelikleri bırakır', async () => {
    let onProgress;
    let finish;
    const gate = new Promise((r) => { finish = r; });
    const api = { import: vi.fn(async (file, opts) => { onProgress = opts.onProgress; await gate; return { id: sha256(PNG()), kind: 'image', name: 'a.png', mime: 'image/png', bytes: PNG().length }; }) };
    const t = setup({ assetsOverride: api });
    const n = t.add('image');
    const seen = [];
    const unsub = t.ctl.subscribe(() => seen.push(t.ctl.pending(n, 'src')?.progress ?? null));
    const rev0 = t.ctl.revision;
    const p = t.ctl.importInto({ nodeId: n, key: 'src', file: fileOf('a.png', PNG()) });
    expect(t.ctl.pending(n, 'src')).toEqual({ name: 'a.png', bytes: PNG().length, progress: 0 });
    expect(t.ctl.pending(n, 'baska')).toBeNull();
    expect(t.ctl.pending('n_yok', 'src')).toBeNull();
    expect(t.ctl.busy).toBe(false); // Inspector içe aktarması bırakma alanını meşgul etmez
    onProgress(0.4);
    expect(t.ctl.pending(n, 'src').progress).toBe(0.4);
    onProgress(1);
    finish();
    await p;
    expect(t.ctl.pending(n, 'src')).toBeNull();
    expect(t.ctl.revision).toBeGreaterThan(rev0);
    expect(seen[0]).toBe(0);
    expect(seen).toContain(0.4);
    expect(seen.at(-1)).toBeNull();
    const revNow = t.ctl.revision;
    unsub();
    onProgress(0.9); // bitmiş içe aktarmanın geç ilerleme çağrısı: etkisiz
    expect(t.ctl.revision).toBe(revNow);
    expect(api.import.mock.calls[0][1].accept).toBe('image');
  });
});

describe('U-UI-ASSET-2 içe aktarma akışı: bırakma alanı (importDrop; K37)', () => {
  const drop = (name, buf) => fileOf(name, buf);

  it('K37 U-UI-ASSET-2 PNG + WebM + GLB: sırayla Görsel, Video, 3D model düğümleri; sonuncusu seçili; onAdded(son, "object"); TEK geri al üç düğümü ve üç künyeyi kaldırır', async () => {
    const t = setup();
    const base = t.undoCount();
    const onAdded = vi.fn();
    const r = await t.ctl.importDrop([drop('dort-renk.png', PNG()), drop('hareket.webm', WEBM()), drop('kutu.glb', GLB())], { onAdded });
    expect(r.rejected).toEqual([]);
    expect(r.skipped).toBe(0);
    expect(r.added).toHaveLength(3);
    expect(r.ids).toEqual([sha256(PNG()), sha256(WEBM()), sha256(GLB())]);
    const order = t.store.state.order;
    expect(order.map((id) => t.store.state.nodes[id].type)).toEqual(['image', 'video', 'model']);
    expect(order).toEqual(r.added);
    expect(order.map((id) => t.store.state.nodes[id].params.src)).toEqual(r.ids);
    expect(t.selection.set).toHaveBeenCalledTimes(1);
    expect(t.selection.set).toHaveBeenCalledWith(order[2]);
    expect(onAdded).toHaveBeenCalledWith(order[2], 'object');
    expect(Object.keys(t.store.state.assets).sort()).toEqual([...r.ids].sort());
    expect(t.undoCount()).toBe(base + 1);
    expect(t.store.undo()).toBe(true);
    expect(t.store.state.order).toEqual([]);
    expect(t.store.state.assets).toEqual({});
    expect(t.store.redo()).toBe(true);
    expect(t.store.state.order).toEqual(r.added);
  });

  it('K37 U-UI-ASSET-2 karışık başarı/ret: GIF mesajla ATLANIR, diğerleri eklenir, tek adım; notify warn yalnız reddedilen için', async () => {
    const t = setup();
    const base = t.undoCount();
    const r = await t.ctl.importDrop([drop('dort-renk.png', PNG()), drop('sahte.gif', generated()['sahte.gif']), drop('hareket.webm', WEBM())]);
    expect(r.added).toHaveLength(2);
    expect(r.rejected).toEqual([{ name: 'sahte.gif', message: 'Desteklenmeyen dosya: sahte.gif' }]);
    expect(t.notify).toHaveBeenCalledTimes(1);
    expect(t.notify).toHaveBeenCalledWith('warn', 'sahte.gif: Desteklenmeyen dosya: sahte.gif');
    expect(t.store.state.order.map((id) => t.store.state.nodes[id].type)).toEqual(['image', 'video']);
    expect(t.undoCount()).toBe(base + 1);
    t.store.undo();
    expect(t.store.state.order).toEqual([]);
  });

  it('K29 K37 U-UI-ASSET-2 .gltf ve sahte-svg.png bırakılınca atlanır (gltf için "GLB olarak dışa aktarın"); imzası geçen bozuk.png eklenir (hata render\'da)', async () => {
    const t = setup();
    const g = generated();
    const r = await t.ctl.importDrop([drop('kutu.gltf', g['kutu.gltf']), drop('sahte-svg.png', g['sahte-svg.png']), drop('bozuk.png', g['bozuk.png'])]);
    expect(r.rejected.map((x) => x.name)).toEqual(['kutu.gltf', 'sahte-svg.png']);
    expect(r.rejected[0].message).toMatch(/GLB olarak dışa aktarın/);
    expect(r.added).toHaveLength(1);
    expect(t.store.state.nodes[r.added[0]].type).toBe('image');
  });

  it('K37 U-UI-ASSET-2 tümü reddedilirse: durum, geçmiş ve seçim DEĞİŞMEZ; onAdded çağrılmaz', async () => {
    const t = setup();
    const before = t.store.state;
    const onAdded = vi.fn();
    const r = await t.ctl.importDrop([drop('sahte.gif', generated()['sahte.gif']), drop('kutu.gltf', generated()['kutu.gltf'])], { onAdded });
    expect(r.added).toEqual([]);
    expect(r.ids).toEqual([]);
    expect(t.store.state).toBe(before);
    expect(t.undoCount()).toBe(0);
    expect(t.selection.set).not.toHaveBeenCalled();
    expect(onAdded).not.toHaveBeenCalled();
    expect(t.notify).toHaveBeenCalledTimes(2);
  });

  it('K37 U-UI-ASSET-2 maxDropFiles (8) üstü KIRPILIR: ilk 8 işlenir, kalanı atlanır + "En çok 8 dosya bırakılabilir; N dosya atlandı" iletisi', async () => {
    const t = setup();
    const files = Array.from({ length: 10 }, (_, i) => drop(`r${i}.png`, Buffer.concat([PNG(), Buffer.from([i])]))); // her biri farklı içerik
    const r = await t.ctl.importDrop(files);
    expect(r.added).toHaveLength(UI.maxDropFiles);
    expect(r.skipped).toBe(2);
    expect(t.notify).toHaveBeenCalledWith('warn', 'En çok 8 dosya bırakılabilir; 2 dosya atlandı');
    expect(t.store.state.order).toHaveLength(8);
    expect(e2e.assets.thresholds.drop.maxDropFiles).toBe(UI.maxDropFiles);
  });

  it('K37 U-UI-ASSET-2 aynı içerikli iki dosya: iki düğüm, tek künye (kimlik aynı); geri al ikisini de kaldırır', async () => {
    const t = setup();
    const r = await t.ctl.importDrop([drop('a.png', PNG()), drop('b.png', PNG())]);
    expect(r.added).toHaveLength(2);
    expect(Object.keys(t.store.state.assets)).toEqual([sha256(PNG())]);
    t.store.undo();
    expect(t.store.state.order).toEqual([]);
  });

  it('K37 U-UI-ASSET-2 bırakmada platform ret eden dosya (8193 px) tek başına atlanır, diğerleri eklenir', async () => {
    const t = setup({ measure: async (f) => (f.name === 'genis.png' ? { width: 8193, height: 2 } : { width: 10, height: 10 }) });
    const r = await t.ctl.importDrop([drop('genis.png', generated()['genis.png']), drop('dort-renk.png', PNG())]);
    expect(r.rejected).toEqual([{ name: 'genis.png', message: 'Görsel çok büyük (en çok 8192 piksel)' }]);
    expect(r.added).toHaveLength(1);
  });

  it('K37 U-UI-ASSET-2 busy: bırakma içe aktarması sürerken true (drop-zone--busy kaynağı), bitince false; ilerleme "drop:" yuvalarında', async () => {
    let finish;
    const gate = new Promise((r) => { finish = r; });
    const t = setup({ assetsOverride: { import: async () => { await gate; return { id: sha256(PNG()), kind: 'image', name: 'a.png', mime: 'image/png', bytes: PNG().length }; } } });
    const p = t.ctl.importDrop([drop('a.png', PNG())]);
    await vi.waitFor(() => expect(t.ctl.busy).toBe(true));
    finish();
    await p;
    expect(t.ctl.busy).toBe(false);
  });

  it('K37 U-UI-ASSET-2 dispose sırasında sürüyorsa: düğüm eklenmez, seçim yok', async () => {
    let finish;
    const gate = new Promise((r) => { finish = r; });
    const t = setup({ assetsOverride: { import: async () => { await gate; return { id: sha256(PNG()), kind: 'image', name: 'a.png', mime: 'image/png', bytes: PNG().length }; } } });
    const p = t.ctl.importDrop([drop('a.png', PNG())]);
    await vi.waitFor(() => expect(t.ctl.busy).toBe(true));
    t.ctl.dispose();
    finish();
    const r = await p;
    expect(r.added).toEqual([]);
    expect(t.store.state.order).toEqual([]);
    expect((await t.ctl.importDrop([drop('a.png', PNG())])).added).toEqual([]);
  });

  it('K25 K37 U-UI-ASSET-2 bırakma oturumları ayrı geri al adımı: iki ayrı bırakma = iki adım; her biri tek geri alınır', async () => {
    const t = setup();
    await t.ctl.importDrop([drop('a.png', PNG()), drop('h.webm', WEBM())]);
    await t.ctl.importDrop([drop('k.glb', GLB())]);
    expect(t.undoCount()).toBe(2);
    t.store.undo();
    expect(t.store.state.order).toHaveLength(2);
    t.store.undo();
    expect(t.store.state.order).toHaveLength(0);
  });

  it('K37 U-UI-ASSET-2 boş liste: hiçbir şey yapmaz (bildirim, yazım yok)', async () => {
    const t = setup();
    expect(await t.ctl.importDrop([])).toEqual({ added: [], ids: [], rejected: [], skipped: 0 });
    expect(await t.ctl.importDrop(null)).toEqual({ added: [], ids: [], rejected: [], skipped: 0 });
    expect(t.notify).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('U-UI-ASSET-3 Inspector asset kontrolü (statik: DOM e2e\'de)', () => {
  const src = (f) => read(join(studioRoot, f));

  it('K21 U-UI-ASSET-3 controls/index.js: `asset` türü createAsset\'e yönlenir ve dışa aktarılır; inspector asset satırını sayı satırı gibi tam satır sayar', () => {
    const { code } = strip(src('src/ui/controls/index.js'));
    expect(code).toMatch(/case\s+'asset'\s*:\s*return\s+createAsset\(\{\s*\.\.\.o,\s*spec\s*\}\)/);
    expect(code).toMatch(/import\s*\{\s*createAsset\s*\}\s*from\s*'\.\/asset\.js'/);
    expect(code).toMatch(/export\s*\{[^}]*createAsset[^}]*\}/);
    const insp = strip(src('src/ui/panels/inspector.js')).code;
    expect(insp).toMatch(/spec\.type\s*===\s*'number'\s*\|\|\s*spec\.type\s*===\s*'asset'/);
    expect(insp).toMatch(/onPick:\s*\(file\)\s*=>\s*importer\?\.importInto\(\{\s*nodeId:\s*node\.id,\s*key,\s*file\s*\}\)/);
  });

  it('K21 U-UI-ASSET-3 controls/asset.js S6 sözleşmesi: satır sınıfları ve nitelikleri, düğme aria-label, gizli input[data-asset-input] ve accept config\'ten, durum role=status, ilerleme role=progressbar', () => {
    const s = src('src/ui/controls/asset.js');
    const { code } = strip(s);
    for (const cls of ['st-param asset-row', 'asset-row__name', 'asset-row__meta', 'asset-progress', 'asset-row--missing', 'asset-row--error']) expect(s, cls).toContain(cls);
    expect(code).toContain("'data-asset-state'");
    expect(code).toMatch(/dataset:\s*\{\s*param:\s*key/);
    expect(code).toMatch(/dataset:\s*\{\s*assetInput:\s*key\s*\}/);
    expect(s).toContain('`${label}: dosya seç`');
    expect(e2e.assets.ui.chooseLabel('Dosya')).toBe('Dosya: dosya seç');
    expect(s).toContain('Dosya seç…');
    expect(code).toMatch(/accept:\s*config\.assets\.accept\?\.\[spec\.accept\]/);
    expect(code).toMatch(/role:\s*'status'/);
    expect(code).toMatch(/role:\s*'progressbar'/);
    expect(code).toMatch(/'aria-valuenow'/);
    expect(code).toMatch(/assetRowModel\(/);
    // ilerleme çubuğu modelin progress'ine bağlı (null → çubuk yok)
    expect(code).toMatch(/m\.progress\s*===\s*null/);
  });

  it('K37 U-UI-ASSET-3 kütüphane bırakma alanı S6: region + aria-label, başlık, biçim satırı, çoklu giriş, config\'ten accept; sınıflar ve e2e sözleşmesi aynı', () => {
    const s = src('src/ui/panels/library.js');
    expect(s).toContain("role: 'region', 'aria-label': 'Dosya bırakma alanı'");
    expect(s).toContain(e2e.assets.ui.dropTitle);
    expect(s).toContain('drop-zone--over');
    expect(s).toContain('drop-zone--busy');
    expect(s).toMatch(/type:\s*'file',\s*hidden:\s*true,\s*multiple:\s*true,\s*accept:\s*dropAccept\(config\)/);
    expect(s).toContain('assetDropInput');
    expect(e2e.assets.ui.dropZone).toEqual({ role: 'region', name: 'Dosya bırakma alanı' });
    expect(e2e.assets.ui.dropInput).toBe('input[type=file][data-asset-drop-input]');
  });

  it('K28 U-UI-ASSET-3 Outliner uyarısı: data-asset-state + .outliner-warn, title ve aria-description iletiyle; assets.css sınıfları tanımlı', () => {
    const s = src('src/ui/panels/scene.js');
    expect(s).toContain("className: 'outliner-warn'");
    expect(s).toContain('row.dataset.assetState = w.state');
    expect(s).toContain("setAttribute('aria-description', w.message)");
    const css = src('src/ui/styles/assets.css');
    for (const sel of ['.asset-row', '.asset-row__name', '.asset-row__meta', '.asset-row--missing', '.asset-row--error', '.asset-progress', '.drop-zone', '.drop-zone--over', '.drop-zone--busy', '.outliner-warn']) {
      expect(css, sel).toContain(sel);
    }
    expect(css).toMatch(/\[data-asset-state="missing"\]/);
    expect(css).toMatch(/\[data-asset-state="error"\]/);
  });

  it('K29 U-UI-ASSET-3 UI katmanı sayı içermez: assets-model/import/controls/asset.js içinde sihirli sayı yok (config.ui.assets; styles-config testiyle tamamlayıcı)', () => {
    for (const f of ['src/ui/import.js', 'src/ui/controls/asset.js']) {
      const { bare } = strip(src(f));
      const nums = [...bare.matchAll(/(?<![\w.$'"-])\d+(?:\.\d+)?(?![\w'"])/g)].map((m) => m[0]).filter((n) => !['0', '1', '2', '1000'].includes(n));
      expect(nums, f).toEqual([]);
    }
  });
});
