// assets-ui.test.js: varlık arayüzünün saf mantığı ve içe aktarma akışı (U-UI-ASSET-1..3; K25, K28, K29, K37).
// DOM yok: assets-model.js saf; import.js sahte platform (gerçek tarayıcı adaptörü + sahte IDB) ve gerçek store ile sınanır.
// Gerçek <input type=file>, sürükle-bırak olayları, ilerleme çubuğu çizimi ve görsel durumlar e2e'dedir (E72, E78, E79, E84).
import { describe, it, expect, vi } from 'vitest';
import { classifyDrop, assetRowModel } from '../../../src/ui/assets-model.js';
import { createImportController } from '../../../src/ui/import.js';
import { createStore } from '../../../src/core/graph/index.js';
import { createBrowserAssets } from '../../../src/platform/assets-idb.js';
import { operators } from '../../../src/operators/registry.js';
import { config, rng, fixedNow } from '../core/fixtures.js';
import { e2e } from '../../e2e/e2e.config.js';
import { generated, stored, sha256, fileOf } from '../support/asset-fixtures.js';
import { createFakeIdb } from '../support/fake-idb.js';
import { webcrypto } from 'node:crypto';

const A = config.assets;
const UI = config.ui.assets;
const PNG = () => generated()['dort-renk.png'];
const GLB = () => generated()['kutu.glb'];
const WEBM = () => stored('hareket.webm');
const idOf = (c) => c.repeat(64);

// ---------------------------------------------------------------------------------------------------------------------
describe('U-UI-ASSET-1 assets-model (saf): tür → operatör, coalesce anahtarı, satır metinleri, maxDropFiles', () => {
  it('K29 K37 U-UI-ASSET-1 classifyDrop: tür varsa ok; .gltf (büyük/küçük) → "GLB olarak dışa aktarın" iletisi; diğerleri genel ileti (ad dolu)', () => {
    expect(classifyDrop('a.png', 'image', config)).toEqual({ ok: true, kind: 'image' });
    expect(classifyDrop('kutu.gltf', null, config)).toEqual({ ok: false, message: A.messages['gltf-separate'].replace('{name}', 'kutu.gltf') });
    expect(classifyDrop('KUTU.GLTF', null, config).message).toMatch(/GLB olarak dışa aktarın/);
    const gif = classifyDrop('sahte.gif', null, config);
    expect(gif.ok).toBe(false);
    expect(gif.message).toBe('Desteklenmeyen dosya: sahte.gif');
    expect(classifyDrop('a.gltf.png', null, config).message).toBe('Desteklenmeyen dosya: a.gltf.png'); // yalnız son uzantı
  });

  describe('assetRowModel: Inspector satır durumu ve metinleri (data-asset-state eşlemesi)', () => {
    const table = { [idOf('a')]: { kind: 'image', name: 'kumsal.png', mime: 'image/png', bytes: 482113 } };
    const row = (o) => assetRowModel({ config, table, ...o });

    it('K29 pending (içe aktarma sürüyor): state loading; küçük dosyada yüzde YOK (metin sabit), ≥ 16 MB\'ta yüzde ve aria-valuenow için tamsayı', () => {
      const small = row({ value: '', pending: { name: 'a.png', bytes: 1_000_000, progress: 0.5 } });
      expect(small).toEqual({ state: 'loading', name: 'a.png', meta: '1 MB', status: 'İçe aktarılıyor…', progress: null });
      const big = row({ value: '', pending: { name: 'v.mp4', bytes: 128 * 1024 * 1024, progress: 0.25 } });
      expect(big).toMatchObject({ state: 'loading', name: 'v.mp4', status: 'İçe aktarılıyor… %25', progress: 25 });
      expect(row({ value: '', pending: { name: 'v.mp4', bytes: 20_000_000, progress: null } }).progress).toBe(0);
      // pending her şeyi geçer (varolan değer olsa bile)
      expect(row({ value: idOf('a'), status: { state: 'ok' }, pending: { name: 'y.png', bytes: 5, progress: 0 } }).state).toBe('loading');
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

  describe('ret durumu değiştirmez (K29): durum, geçmiş ve künye tablosu aynı; notify warn "<ad>: <ileti>"', () => {
    const g = () => generated();
    const cases = [
      ['sahte-svg.png', () => g()['sahte-svg.png'], 'image', A.messages['unsupported.image']],
      ['yanlış tür: GLB → Görsel satırı', () => g()['kutu.glb'], 'image', A.messages['unsupported.image']],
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

});

// ---------------------------------------------------------------------------------------------------------------------