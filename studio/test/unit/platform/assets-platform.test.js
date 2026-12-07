// assets-platform.test.js: platform varlık yüzü (U-ASSET-PLAT-1 tarayıcı, U-ASSET-PLAT-2 Electron; K29, K33, K34, K39).
// Sahte IndexedDB (support/fake-idb.js), sahte SubtleCrypto/URL (Node'un crypto.subtle'ı gerçek: sha256 doğrulanır) ve sahte
// studioHost (support/fake-host.js). Gerçek File/Blob Node'dadır. Gerçek IndexedDB ve createImageBitmap e2e'dedir (E72-E85).
import { describe, it, expect, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { createBrowserAssets, prepareImport } from '../../../src/platform/assets-idb.js';
import { AssetError } from '../../../src/core/assets/index.js';
import { config } from '../../../src/config.js';
import { generated, stored, sha256, fileOf } from '../support/asset-fixtures.js';
import { createFakeIdb } from '../support/fake-idb.js';

const A = config.assets;
const PNG = () => generated()['dort-renk.png'];
const GLB = () => generated()['kutu.glb'];
const WEBM = () => stored('hareket.webm');
const subtle = webcrypto.subtle;
const id = (c) => c.repeat(64);

/** Sahte URL: createObjectURL/revokeObjectURL sayaçlı. */
function fakeUrl() {
  let n = 0;
  const live = new Map();
  return {
    live,
    createObjectURL: vi.fn((blob) => {
      const u = `blob:fake/${++n}`;
      live.set(u, blob);
      return u;
    }),
    revokeObjectURL: vi.fn((u) => live.delete(u)),
  };
}
const dims = (w, h) => async () => ({ width: w, height: h });

function browser({ measure = dims(256, 128), idb = createFakeIdb(), url = fakeUrl(), assets = A } = {}) {
  const api = createBrowserAssets({ idb: idb.factory, subtle, url, measure, assets });
  return { api, idb, url };
}

const rejected = async (p) => p.then(() => { throw new Error('reddedilmedi'); }, (e) => e);

// ---------------------------------------------------------------------------------------------------------------------
describe('U-ASSET-PLAT-1 tarayıcı adaptörü (sahte IDB, sahte URL, gerçek subtle)', () => {
  it('K39 U-ASSET-PLAT-1 içe aktar → künye (id = sha256), depoya { id, kind, name, mime, bytes, blob } yazılır; ilerleme 0 → 1 artan', async () => {
    const { api, idb } = browser();
    const buf = PNG();
    const progress = [];
    const meta = await api.import(fileOf('C:\\resimler\\dort-renk.png', buf), { accept: 'image', onProgress: (f) => progress.push(f) });
    expect(meta).toEqual({ id: sha256(buf), kind: 'image', name: 'dort-renk.png', mime: 'image/png', bytes: buf.length });
    expect(idb.puts).toHaveLength(1);
    const rec = idb.puts[0];
    expect(Object.keys(rec).sort()).toEqual(['blob', 'bytes', 'id', 'kind', 'mime', 'name']);
    expect(rec.blob.type).toBe('image/png');
    expect(rec.blob.size).toBe(buf.length);
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(1);
    expect([...progress].sort((a, b) => a - b)).toEqual(progress);
    expect(idb.rows(A.idb.name, A.idb.store).has(meta.id)).toBe(true);
  });

  it('K29 U-ASSET-PLAT-1 imza ret: sahte-svg.png → unsupported (Görsel iletisi); GIF → unsupported; GLB → Görsel satırı; depoya yazılmaz', async () => {
    const { api, idb } = browser();
    const g = generated();
    for (const [name, accept] of [['sahte-svg.png', 'image'], ['sahte.gif', 'image'], ['kutu.glb', 'image'], ['avif.mp4', 'video'], ['v1.glb', 'model']]) {
      const e = await rejected(api.import(fileOf(name, g[name]), { accept }));
      expect(e, name).toBeInstanceOf(AssetError);
      expect(e.code, name).toBe('unsupported');
      expect(e.message, name).toBe(A.messages[`unsupported.${accept}`]);
    }
    const gltf = await rejected(api.import(fileOf('kutu.gltf', g['kutu.gltf']), { accept: 'model' }));
    expect(gltf.message).toMatch(/GLB olarak dışa aktarın/);
    expect(idb.puts).toHaveLength(0);
  });

  it('K29 U-ASSET-PLAT-1 tarayıcı video sınırı 256 MB: sınırı aşan video too-large (256 MB), Görsel sınırı 64 MB; sınırda kabul', async () => {
    const { api, idb } = browser();
    const bigVideo = { name: 'dev.mp4', size: A.maxBytesBrowser.video + 1, slice: () => new Blob([WEBM().subarray(0, A.sniffBytes)]), arrayBuffer: async () => { throw new Error('okunmamalı'); } };
    const e = await rejected(api.import(bigVideo, { accept: 'video' }));
    expect(e.code).toBe('too-large');
    expect(e.message).toBe('Video çok büyük (en çok 256 MB)');
    const bigImage = { name: 'dev.png', size: A.maxBytes.image + 1, slice: () => new Blob([PNG().subarray(0, A.sniffBytes)]), arrayBuffer: async () => { throw new Error('okunmamalı'); } };
    expect((await rejected(api.import(bigImage, { accept: 'image' }))).message).toBe('Görsel çok büyük (en çok 64 MB)');
    expect(idb.puts).toHaveLength(0);
    // sınır = kabul (ön denetim geçer; gövde okunur)
    const exact = await prepareImport({ name: 'v.webm', size: A.maxBytesBrowser.video, slice: () => new Blob([WEBM().subarray(0, A.sniffBytes)]) }, { accept: 'video', browser: true });
    expect(exact.bytes).toBe(A.maxBytesBrowser.video);
    // Electron modunda aynı boyut kabul (2 GB sınır)
    const el = await prepareImport({ name: 'v.webm', size: A.maxBytesBrowser.video + 1, slice: () => new Blob([WEBM().subarray(0, A.sniffBytes)]) }, { accept: 'video', browser: false });
    expect(el.bytes).toBe(A.maxBytesBrowser.video + 1);
  });

  it('K29 U-ASSET-PLAT-1 boyut ölçümü reddi: 8193 px → dimension (Görsel çok büyük, 8192 piksel); 8192 kabul; ölçülemezse (null) içe aktarılır', async () => {
    const wide = browser({ measure: dims(8193, 2) });
    const e = await rejected(wide.api.import(fileOf('genis.png', generated()['genis.png']), { accept: 'image' }));
    expect(e.code).toBe('dimension');
    expect(e.message).toBe('Görsel çok büyük (en çok 8192 piksel)');
    expect(wide.idb.puts).toHaveLength(0);
    expect((await rejected(browser({ measure: dims(100, 8193) }).api.import(fileOf('a.png', PNG()), { accept: 'image' }))).code).toBe('dimension');
    expect((await browser({ measure: dims(8192, 8192) }).api.import(fileOf('a.png', PNG()), { accept: 'image' })).kind).toBe('image');
    expect((await browser({ measure: async () => null }).api.import(fileOf('bozuk.png', generated()['bozuk.png']), { accept: 'image' })).kind).toBe('image');
    // yalnız görselde ölçülür: video/model için ölçüm çağrılmaz
    const measure = vi.fn(dims(99999, 99999));
    await browser({ measure }).api.import(fileOf('h.webm', WEBM()), { accept: 'video' });
    expect(measure).not.toHaveBeenCalled();
  });

  it('K39 U-ASSET-PLAT-1 release(id) → revokeObjectURL; sonraki url() yeni URL üretir; bilinmeyen/yinelenen release zararsız', async () => {
    const { api, url } = browser();
    const m = await api.import(fileOf('a.png', PNG()), { accept: 'image' });
    const u1 = await api.url(m.id);
    api.release(m.id);
    await vi.waitFor(() => expect(url.revokeObjectURL).toHaveBeenCalledWith(u1));
    expect(url.live.has(u1)).toBe(false);
    api.release(m.id); // ikinci: işlem yok
    api.release(id('0'));
    expect(url.revokeObjectURL).toHaveBeenCalledTimes(1);
    const u2 = await api.url(m.id);
    expect(u2).not.toBe(u1);
    expect(url.createObjectURL).toHaveBeenCalledTimes(2);
  });

});

// ---------------------------------------------------------------------------------------------------------------------