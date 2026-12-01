// assets-platform.test.js: platform varlık yüzü (U-ASSET-PLAT-1 tarayıcı, U-ASSET-PLAT-2 Electron; K29, K33, K34, K39).
// Sahte IndexedDB (support/fake-idb.js), sahte SubtleCrypto/URL (Node'un crypto.subtle'ı gerçek: sha256 doğrulanır) ve sahte
// studioHost (support/fake-host.js). Gerçek File/Blob Node'dadır. Gerçek IndexedDB ve createImageBitmap e2e'dedir (E72-E85).
import { describe, it, expect, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { createBrowserAssets, openAssetDb, prepareImport, measureImage, toHex, asAssetError } from '../../../src/platform/assets-idb.js';
import { createBrowserPlatform } from '../../../src/platform/browser.js';
import { createElectronAssets, unwrapAsset } from '../../../src/platform/electron.js';
import { AssetError } from '../../../src/core/assets/index.js';
import { config } from '../../../src/config.js';
import { generated, stored, sha256, fileOf } from '../support/asset-fixtures.js';
import { createFakeIdb } from '../support/fake-idb.js';
import { createFakeHost } from '../support/fake-host.js';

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

  it('K39 U-ASSET-PLAT-1 aynı içerik ikinci kez: depoya yeniden yazılmaz (has), künye aynı kimlik', async () => {
    const { api, idb } = browser();
    const a = await api.import(fileOf('a.png', PNG()), { accept: 'image' });
    const b = await api.import(fileOf('b.png', PNG()), { accept: 'image' });
    expect(b.id).toBe(a.id);
    expect(b.name).toBe('b.png');
    expect(idb.puts).toHaveLength(1);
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

  it('K29 U-ASSET-PLAT-1 accept verilmezse (bırakma alanı) her desteklenen tür kabul; desteklenmeyen genel ileti ({name} dolu)', async () => {
    const { api } = browser();
    expect((await api.import(fileOf('k.glb', GLB()))).kind).toBe('model');
    expect((await api.import(fileOf('h.webm', WEBM()))).kind).toBe('video');
    const e = await rejected(api.import(fileOf('sahte.gif', generated()['sahte.gif'])));
    expect(e.message).toMatch(/^Desteklenmeyen dosya: sahte\.gif/);
    expect((await rejected(api.import(fileOf('a.png', PNG()), { accept: 'ses' }))).code).toBe('unsupported');
  });

  it('K29 U-ASSET-PLAT-1 imzası geçerli bozuk dosya (bozuk.png/mp4/glb) KABUL edilir (hata render\'da, K30)', async () => {
    const { api } = browser();
    for (const [n, accept] of [['bozuk.png', 'image'], ['bozuk.mp4', 'video'], ['bozuk.glb', 'model'], ['dis-uri.glb', 'model']]) {
      expect((await api.import(fileOf(n, generated()[n]), { accept })).kind, n).toBe(accept);
    }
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

  it('U-ASSET-PLAT-1 measureImage: createImageBitmap yok/atarsa null; bitmap.close çağrılır; boyut döner', async () => {
    const close = vi.fn();
    expect(await measureImage(new Blob([1]), async () => ({ width: 3, height: 4, close }))).toEqual({ width: 3, height: 4 });
    expect(close).toHaveBeenCalledOnce();
    expect(await measureImage(new Blob([1]), async () => { throw new Error('çözülemedi'); })).toBeNull();
    expect(await measureImage(new Blob([1]), undefined)).toBeNull();
  });

  it('U-ASSET-PLAT-1 depo yazma hatası → AssetError(io) (Türkçe); bilinmeyen hata io\'ya çevrilir; AssetError olduğu gibi geçer', async () => {
    const { api } = browser({ idb: createFakeIdb({ failPut: true }) });
    const e = await rejected(api.import(fileOf('a.png', PNG()), { accept: 'image' }));
    expect(e).toBeInstanceOf(AssetError);
    expect(e.code).toBe('io');
    expect(e.message).toBe(A.messages.io);
    const own = new AssetError('busy', 'x');
    expect(asAssetError(own)).toBe(own);
    expect(asAssetError(new Error('?')).code).toBe('io');
    expect((await rejected(browser({ idb: createFakeIdb({ failOpen: true }) }).api.import(fileOf('a.png', PNG()), { accept: 'image' }))).code).toBe('io');
  });

  it('U-ASSET-PLAT-1 File olmayan/boyutsuz girdi → io; ilerleme geri çağrısı atarsa içe aktarma bozulmaz', async () => {
    const { api } = browser();
    for (const bad of [null, undefined, {}, { slice: () => {}, size: NaN }, 'x']) expect((await rejected(api.import(bad, { accept: 'image' }))).code, String(bad)).toBe('io');
    const meta = await api.import(fileOf('a.png', PNG()), { accept: 'image', onProgress: () => { throw new Error('arayüz hatası'); } });
    expect(meta.kind).toBe('image');
  });

  it('K39 U-ASSET-PLAT-1 has: depoda olanlar (girdi sırası, yinelenensiz); geçersiz kimlik (büyük harf, 63 hane, sayı) yok sayılır; dizi değil → []', async () => {
    const { api } = browser();
    const a = await api.import(fileOf('a.png', PNG()), { accept: 'image' });
    const b = await api.import(fileOf('k.glb', GLB()), { accept: 'model' });
    expect(await api.has([b.id, a.id, id('f'), a.id])).toEqual([b.id, a.id]);
    expect(await api.has([a.id.toUpperCase(), 'a'.repeat(63), 5, null, '../x'])).toEqual([]);
    expect(await api.has('x')).toEqual([]);
    expect(await api.has(undefined)).toEqual([]);
    expect(await api.has([])).toEqual([]);
  });

  it('K39 U-ASSET-PLAT-1 url: blob: URL üretir; ikinci çağrı ÖNBELLEKTEN (createObjectURL bir kez); aynı anda iki çağrı tek URL', async () => {
    const { api, url } = browser();
    const m = await api.import(fileOf('a.png', PNG()), { accept: 'image' });
    const [u1, u2] = await Promise.all([api.url(m.id), api.url(m.id)]);
    expect(u1).toMatch(/^blob:/);
    expect(u2).toBe(u1);
    expect(await api.url(m.id)).toBe(u1);
    expect(url.createObjectURL).toHaveBeenCalledTimes(1);
    const blob = url.createObjectURL.mock.calls[0][0];
    expect(blob.type).toBe('image/png');
    expect(blob.size).toBe(PNG().length);
  });

  it('K39 U-ASSET-PLAT-1 url: depoda yok / geçersiz kimlik → null (URL üretilmez); bulunamayan önbelleğe girmez (sonradan içe aktarılınca çözülür)', async () => {
    const { api, url } = browser();
    expect(await api.url(id('e'))).toBeNull();
    for (const bad of ['A'.repeat(64), 'a'.repeat(63), '../x', 5, null, undefined]) expect(await api.url(bad), String(bad)).toBeNull();
    expect(url.createObjectURL).not.toHaveBeenCalled();
    const m = await api.import(fileOf('a.png', PNG()), { accept: 'image' });
    expect(await api.url(m.id)).toMatch(/^blob:/);
    expect(url.createObjectURL).toHaveBeenCalledTimes(1); // yalnız bulunan için üretildi
  });

  it('K39 U-ASSET-PLAT-1 eksik varlık sonradan içe aktarılınca url() ilk çağrıdaki null\'a takılmaz', async () => {
    const { api } = browser();
    const want = sha256(PNG());
    expect(await api.url(want)).toBeNull();
    await api.import(fileOf('a.png', PNG()), { accept: 'image' });
    expect(await api.url(want)).toMatch(/^blob:/);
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

  it('K39 U-ASSET-PLAT-1 releaseAll (proje yüklemesi) tüm açık blob URL\'lerini bırakır; sonra url() yeniden üretir', async () => {
    const { api, url } = browser();
    const a = await api.import(fileOf('a.png', PNG()), { accept: 'image' });
    const b = await api.import(fileOf('k.glb', GLB()), { accept: 'model' });
    const c = await api.import(fileOf('h.webm', WEBM()), { accept: 'video' });
    const urls = await Promise.all([a, b, c].map((m) => api.url(m.id)));
    expect(url.live.size).toBe(3);
    api.releaseAll();
    await vi.waitFor(() => expect(url.live.size).toBe(0));
    expect(url.revokeObjectURL).toHaveBeenCalledTimes(3);
    for (const u of urls) expect(url.revokeObjectURL).toHaveBeenCalledWith(u);
    expect(await api.url(a.id)).toMatch(/^blob:/);
    api.releaseAll();
    api.releaseAll(); // boşta zararsız
    await vi.waitFor(() => expect(url.live.size).toBe(0));
  });

  it('K39 U-ASSET-PLAT-1 url çözülürken release: çözülünce URL hemen bırakılır (sızıntı yok)', async () => {
    const { api, url } = browser();
    const m = await api.import(fileOf('a.png', PNG()), { accept: 'image' });
    const pending = api.url(m.id);
    api.release(m.id);
    await pending;
    await vi.waitFor(() => expect(url.live.size).toBe(0));
  });

  it('U-ASSET-PLAT-1 toHex ve openAssetDb: küçük harf onaltılık; IDB açılış hatasında sonraki çağrı yeniden dener', async () => {
    expect(toHex(Uint8Array.of(0, 1, 171, 255).buffer)).toBe('0001abff');
    const idb = createFakeIdb({ failOpen: true });
    const db = openAssetDb({ idb: idb.factory, ...A.idb });
    await expect(db.get(id('a'))).rejects.toThrow();
    idb.opts.failOpen = false;
    expect(await db.get(id('a'))).toBeNull();
    expect(await db.has(id('a'))).toBe(false);
    await db.put({ id: id('a'), kind: 'image', name: 'x', mime: 'image/png', bytes: 1, blob: new Blob([1]) });
    expect(await db.has(id('a'))).toBe(true);
    expect((await db.get(id('a'))).name).toBe('x');
    expect(idb.opens).toBe(2); // başarısız açılış + bir başarılı (sonrası önbellekte)
  });

  it('K39 U-ASSET-PLAT-1 createBrowserPlatform: platform.assets varsayılan olarak kurulur (enjekte `assets` verilirse o kullanılır)', () => {
    const injected = { import: () => {}, has: () => {}, url: () => {}, release: () => {}, releaseAll: () => {} };
    const mk = (extra = {}) => createBrowserPlatform({ storage: { getItem: () => null, setItem() {} }, document: {}, URL: fakeUrl(), console: { warn() {}, error() {}, info() {} }, target: { addEventListener() {}, removeEventListener() {} }, ...extra });
    expect(mk({ assets: injected }).assets).toBe(injected);
    expect(Object.keys(mk().assets).sort()).toEqual(['has', 'import', 'release', 'releaseAll', 'url']);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('U-ASSET-PLAT-2 Electron adaptörü (sahte studioHost)', () => {
  const adapterOf = (host, over = {}) => createElectronAssets(host, { measure: dims(256, 128), ...over });

  it('K34 U-ASSET-PLAT-2 parça sayısı = ⌈boyut / chunkBytes⌉; parça boyları toplamı dosya; son parça kısa; begin beyanı { kind, name, bytes }', async () => {
    const small = { ...A, chunkBytes: 1000 };
    const host = createFakeHost();
    const buf = WEBM(); // 8367 bayt
    const meta = await adapterOf(host, { assets: small }).import(fileOf('hareket.webm', buf), { accept: 'video' });
    const chunks = host.calls.filter((c) => c[0] === 'chunk').map((c) => c[2]);
    expect(chunks).toHaveLength(Math.ceil(buf.length / 1000));
    expect(chunks).toEqual([1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 367]);
    expect(chunks.reduce((a, b) => a + b, 0)).toBe(buf.length);
    expect(host.calls[0]).toEqual(['begin', { kind: 'video', name: 'hareket.webm', bytes: buf.length }]);
    expect(host.calls.at(-1)[0]).toBe('end');
    expect(meta).toEqual({ id: sha256(buf), kind: 'video', name: 'hareket.webm', mime: 'video/webm', bytes: buf.length });
  });

  it('K34 U-ASSET-PLAT-2 varsayılan chunkBytes 8 MB: küçük dosya TEK parça; tam sınırda tek, sınır+1 iki parça', async () => {
    const host = createFakeHost();
    await adapterOf(host).import(fileOf('a.png', PNG()), { accept: 'image' });
    expect(host.calls.filter((c) => c[0] === 'chunk')).toHaveLength(1);
    const tiny = { ...A, chunkBytes: PNG().length };
    const h2 = createFakeHost();
    await adapterOf(h2, { assets: tiny }).import(fileOf('a.png', PNG()), { accept: 'image' });
    expect(h2.calls.filter((c) => c[0] === 'chunk')).toHaveLength(1);
    const tiny2 = { ...A, chunkBytes: PNG().length - 1 };
    const h3 = createFakeHost();
    await adapterOf(h3, { assets: tiny2 }).import(fileOf('a.png', PNG()), { accept: 'image' });
    expect(h3.calls.filter((c) => c[0] === 'chunk').map((c) => c[2])).toEqual([PNG().length - 1, 1]);
  });

  it('K34 U-ASSET-PLAT-2 onProgress artan (0 → ... → 1), her parçadan sonra; sonuncusu 1', async () => {
    const small = { ...A, chunkBytes: 1000 };
    const seen = [];
    await adapterOf(createFakeHost(), { assets: small }).import(fileOf('h.webm', WEBM()), { accept: 'video', onProgress: (f) => seen.push(f) });
    expect(seen[0]).toBe(0);
    expect(seen.at(-1)).toBe(1);
    expect(seen).toHaveLength(1 + Math.ceil(WEBM().length / 1000));
    for (let i = 1; i < seen.length; i++) expect(seen[i], `adım ${i}`).toBeGreaterThan(seen[i - 1]);
    for (const f of seen) {
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThanOrEqual(1);
    }
    expect(seen[1]).toBeCloseTo(1000 / WEBM().length, 6);
  });

  it('K34 U-ASSET-PLAT-2 ilerleme geri çağrısı atarsa içe aktarma yine tamamlanır', async () => {
    const meta = await adapterOf(createFakeHost()).import(fileOf('a.png', PNG()), { accept: 'image', onProgress: () => { throw new Error('x'); } });
    expect(meta.kind).toBe('image');
  });

  it('K34 U-ASSET-PLAT-2 parça hatası → AssetError(io) + abort(oturum) çağrılır; end çağrılmaz; sonraki parçalar gönderilmez', async () => {
    const small = { ...A, chunkBytes: 1000 };
    const host = createFakeHost({ failChunkAt: 2 });
    const e = await rejected(adapterOf(host, { assets: small }).import(fileOf('h.webm', WEBM()), { accept: 'video' }));
    expect(e).toBeInstanceOf(AssetError);
    expect(e.code).toBe('io');
    expect(e.message).toBe(A.messages.io);
    const kinds = host.calls.map((c) => c[0]);
    expect(kinds.filter((k) => k === 'chunk')).toHaveLength(3); // 0, 1 geçti; 2'de hata
    expect(kinds).toContain('abort');
    expect(kinds).not.toContain('end');
    expect(host.calls.find((c) => c[0] === 'abort')[1]).toBe(host.calls.find((c) => c[0] === 'chunk')[1]); // aynı oturum
  });

  it('K34 U-ASSET-PLAT-2 begin hatası (busy / too-large) → kod korunur, ileti RENDERER config\'inden (ana süreç metni değil); abort çağrılmaz', async () => {
    for (const code of ['busy', 'too-large', 'unsupported', 'io']) {
      const host = createFakeHost({ failBegin: { code } });
      const e = await rejected(adapterOf(host).import(fileOf('a.png', PNG()), { accept: 'image' }));
      expect(e.code).toBe(code);
      expect(e.message).not.toBe('sahte ana süreç hatası');
      expect(e.message).not.toMatch(/\{\w+\}/);
      expect(host.calls.map((c) => c[0])).toEqual(['begin']);
    }
    const busy = await rejected(adapterOf(createFakeHost({ failBegin: { code: 'busy' } })).import(fileOf('a.png', PNG()), { accept: 'image' }));
    expect(busy.message).toBe(A.messages.busy);
    const big = await rejected(adapterOf(createFakeHost({ failBegin: { code: 'too-large' } })).import(fileOf('a.png', PNG()), { accept: 'image' }));
    expect(big.message).toBe('Görsel çok büyük (en çok 64 MB)');
  });

  it('K34 U-ASSET-PLAT-2 bilinmeyen hata kodu → io; ok:false ve code yok → io; unwrapAsset başarıda değeri açar', () => {
    expect(() => unwrapAsset({ ok: false, code: 'ENOENT', error: '/gizli/yol' })).toThrow(AssetError);
    try {
      unwrapAsset({ ok: false, code: 'ENOENT', error: '/gizli/yol' });
    } catch (e) {
      expect(e.code).toBe('io');
      expect(e.message).not.toContain('/gizli');
    }
    expect(() => unwrapAsset(undefined)).toThrow(AssetError);
    expect(unwrapAsset({ ok: true, value: { a: 1 } })).toEqual({ a: 1 });
    expect(unwrapAsset({ ok: true, value: 0 })).toBe(0);
  });

  it('K29 U-ASSET-PLAT-2 ön denetim: imza/boyut/ölçüm reddinde ana sürece HİÇBİR çağrı gitmez (begin yok)', async () => {
    const host = createFakeHost();
    const api = adapterOf(host);
    const e1 = await rejected(api.import(fileOf('sahte.gif', generated()['sahte.gif']), { accept: 'image' }));
    expect(e1.code).toBe('unsupported');
    const e2 = await rejected(adapterOf(host, { measure: dims(8193, 2) }).import(fileOf('genis.png', generated()['genis.png']), { accept: 'image' }));
    expect(e2.code).toBe('dimension');
    const e3 = await rejected(api.import({ name: 'dev.mp4', size: A.maxBytes.video + 1, slice: () => new Blob([stored('hareket.mp4').subarray(0, A.sniffBytes)]) }, { accept: 'video' }));
    expect(e3.code).toBe('too-large');
    expect(e3.message).toBe('Video çok büyük (en çok 2 GB)');
    expect(host.calls).toEqual([]);
  });

  it('K29 U-ASSET-PLAT-2 Electron\'da tarayıcının 256 MB video sınırı UYGULANMAZ (2 GB sınırı): 300 MB beyanlı video begin\'e gider', async () => {
    const host = createFakeHost();
    const head = WEBM().subarray(0, A.sniffBytes);
    const fake = { name: 'uzun.webm', size: 300_000_000, slice: (a, b) => (a === 0 && b === A.sniffBytes ? new Blob([head]) : new Blob([new Uint8Array(Math.max(0, b - a))])) };
    // gövde okumaya girmeden begin beyanını doğrula: ilk chunk'ta durdur
    host.assetImportChunk = async () => ({ ok: false, code: 'io', error: 'dur' });
    const e = await rejected(adapterOf(host).import(fake, { accept: 'video' }));
    expect(e.code).toBe('io');
    expect(host.calls[0]).toEqual(['begin', { kind: 'video', name: 'uzun.webm', bytes: 300_000_000 }]);
  });

  it('K34 U-ASSET-PLAT-2 dosya içe aktarma sırasında küçülürse (boş parça) io + abort', async () => {
    const host = createFakeHost();
    const shrinking = { name: 'a.png', size: PNG().length + 500, slice: (a, b) => (b <= A.sniffBytes ? new Blob([PNG().subarray(0, A.sniffBytes)]) : new Blob([PNG().subarray(a, Math.min(b, PNG().length))])) };
    const e = await rejected(adapterOf(host, { assets: { ...A, chunkBytes: PNG().length } }).import(shrinking, { accept: 'image' }));
    expect(e.code).toBe('io');
    expect(host.calls.some((c) => c[0] === 'abort')).toBe(true);
    expect(host.calls.some((c) => c[0] === 'end')).toBe(false);
  });

  it('K33 U-ASSET-PLAT-2 url → varlik://depo/<id> yalnız depoda varsa; yoksa null; geçersiz kimlik IPC\'ye gitmez', async () => {
    const host = createFakeHost();
    const api = adapterOf(host);
    const m = await api.import(fileOf('a.png', PNG()), { accept: 'image' });
    expect(await api.url(m.id)).toBe(`${A.protocol.scheme}://${A.protocol.host}/${m.id}`);
    expect(await api.url(id('e'))).toBeNull();
    const before = host.calls.length;
    for (const bad of ['A'.repeat(64), 'a'.repeat(63), '../x', 5, null, undefined]) expect(await api.url(bad), String(bad)).toBeNull();
    expect(host.calls.length).toBe(before);
  });

  it('K33 U-ASSET-PLAT-2 has: kimlik süzülür, yinelenen tek; boş liste IPC\'ye gitmez; yanıt hatası/yok → []', async () => {
    const host = createFakeHost();
    const api = adapterOf(host);
    const m = await api.import(fileOf('a.png', PNG()), { accept: 'image' });
    expect(await api.has([m.id, m.id, id('e'), 'BOZUK'])).toEqual([m.id]);
    expect(host.calls.at(-1)).toEqual(['has', [m.id, id('e')]]);
    const n = host.calls.length;
    expect(await api.has([])).toEqual([]);
    expect(await api.has(['bozuk'])).toEqual([]);
    expect(await api.has('x')).toEqual([]);
    expect(host.calls.length).toBe(n);
    host.assetHas = async () => ({ ok: false, error: 'x' });
    expect(await api.has([m.id])).toEqual([]);
    expect(await adapterOf({}).has([m.id])).toEqual([]); // eski studioHost (assetHas yok)
  });

  it('U-ASSET-PLAT-2 release ve releaseAll işlemsiz (bırakılacak kaynak yok); ikisi de fonksiyon', () => {
    const api = adapterOf(createFakeHost());
    expect(api.release(id('a'))).toBeUndefined();
    expect(api.releaseAll()).toBeUndefined();
    expect(Object.keys(api).sort()).toEqual(['has', 'import', 'release', 'releaseAll', 'url']);
  });
});
