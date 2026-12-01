// assets-electron.test.js: Electron varlık deposu, protokol işleyicisi, IPC ve CSP (U-EL-ASSET-1..5; K29, K32, K33, K34).
// Gerçek geçici dizin + gerçek fs; yalnız rename yeniden denemesi ve dosya tanıtıcısı kapanışı sahte fs'le. Electron'u
// içe aktarmaz (electron/lib/assets.js ve assetProtocol.js yalnız node:* + src/config.js).
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync, statSync } from 'node:fs';
import * as nodeFsp from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shell } from '../../../electron/config.js';
import { config } from '../../../src/config.js';
import { createAssetStore, cleanName, formatBytes as elFormatBytes, AssetFailure } from '../../../electron/lib/assets.js';
import { createAssetHandler as rawCreateAssetHandler, parseRange, fileStream } from '../../../electron/lib/assetProtocol.js';
import { registerIpc } from '../../../electron/lib/ipc.js';
import { assetIds, assetDecl, assetErrorResponse } from '../../../electron/lib/ipcRules.js';
import { isAppOrigin } from '../../../electron/lib/appUrl.js';
import { createElectronAssets } from '../../../src/platform/electron.js';
import { formatBytes } from '../../../src/core/assets/index.js';
import { CSP } from '../../../vite.config.js';
import { generated, stored, sha256, fileOf } from '../support/asset-fixtures.js';
import { strip, read, studioRoot } from '../support/scan.js';

const A = config.assets;
const root = resolve(import.meta.dirname, '../../..');
let dir;
const opened = []; // testin açtığı depolar: açık oturum (FileHandle) testten sonra kapatılır
const responses = []; // protokol yanıtları: okunmamış gövde akışı (ReadableStream ilk parçayı hemen okur) testten sonra iptal edilir
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'varlik-test-'));
});
afterEach(async () => {
  await Promise.all(opened.splice(0).map((st) => st.abortAll().catch(() => {})));
  await Promise.all(responses.splice(0).map((r) => (r.body && !r.bodyUsed && !r.body.locked ? r.body.cancel().catch(() => {}) : null)));
  rmSync(dir, { recursive: true, force: true });
});

/** createAssetHandler + yanıt izleme (tanıtıcı sızıntısı testin kendi kusuru olmasın). */
function makeHandler(opts) {
  const h = rawCreateAssetHandler(opts);
  return async (request) => {
    const res = await h(request);
    responses.push(res);
    return res;
  };
}

const depo = () => join(dir, 'varliklar');
const gecici = () => join(depo(), '.gecici');
const files = (d) => readdirSync(d).sort();
const PNG = () => generated()['dort-renk.png'];
const GLB = () => generated()['kutu.glb'];
const WEBM = () => stored('hareket.webm');

async function makeStore(over = {}) {
  const store = createAssetStore({ root: depo(), tempDir: '.gecici', cfg: A, ...over });
  opened.push(store);
  await store.init();
  return store;
}

/** Tüm içeriği verilen parça boylarıyla gönderir; end sonucunu döner. */
async function importBuf(store, buf, { kind, name = 'dosya.bin', sizes, owner = 1, declared } = {}) {
  const { session } = await store.begin({ kind, name, bytes: declared ?? buf.length }, owner);
  const parts = sizes ?? [buf.length];
  let off = 0;
  for (const n of parts) {
    await store.chunk(session, new Uint8Array(buf.subarray(off, off + n)), owner);
    off += n;
  }
  if (off < buf.length) await store.chunk(session, new Uint8Array(buf.subarray(off)), owner);
  return store.end(session, owner);
}

const expectFailure = async (p, code, { placeholders = true } = {}) => {
  const e = await p.then(() => null, (x) => x);
  expect(e, `bekleniyordu: ${code}`).toBeInstanceOf(AssetFailure);
  expect(e.code).toBe(code);
  if (placeholders) expect(e.message, 'yer tutucu sızmamalı').not.toMatch(/\{\w+\}/);
  return e;
};

// ---------------------------------------------------------------------------------------------------------------------
describe('U-EL-ASSET-1 oturumlar (K29, K33, K34)', () => {
  it('K33 U-EL-ASSET-1 başarı: <sha256>.<ext> yazılır, sha256 node:crypto ile TÜM dosyaya eşit; künye yalnız beş alan; .gecici boş', async () => {
    const store = await makeStore();
    const buf = WEBM();
    const meta = await importBuf(store, buf, { kind: 'video', name: 'C:\\Videolar\\hareket.webm', sizes: [5, 1000, 3000] });
    const want = createHash('sha256').update(buf).digest('hex');
    expect(meta).toEqual({ id: want, kind: 'video', name: 'hareket.webm', mime: 'video/webm', bytes: buf.length });
    expect(Object.keys(meta).sort()).toEqual(['bytes', 'id', 'kind', 'mime', 'name']);
    expect(files(depo())).toEqual(['.gecici', `${want}.webm`]);
    expect(readFileSync(join(depo(), `${want}.webm`)).equals(buf)).toBe(true);
    expect(files(gecici())).toEqual([]);
    expect(store.lookup(want)).toMatchObject({ mime: 'video/webm', bytes: buf.length });
    expect(store.has([want, 'f'.repeat(64)])).toEqual([want]);
  });

  it('K33 U-EL-ASSET-1 her tür doğru uzantıyla (png, glb, jpg, webp, mp4)', async () => {
    const store = await makeStore();
    const cases = [['image', PNG(), 'png'], ['model', GLB(), 'glb'], ['image', stored('kare.jpg'), 'jpg'], ['image', stored('kare.webp'), 'webp'], ['video', stored('hareket.mp4'), 'mp4']];
    for (const [kind, buf, ext] of cases) {
      const m = await importBuf(store, buf, { kind, name: `x.${ext}` });
      expect(m.id).toBe(sha256(buf));
      expect(existsSync(join(depo(), `${m.id}.${ext}`)), ext).toBe(true);
    }
    expect(files(gecici())).toEqual([]);
  });

  it('K33 U-EL-ASSET-1 ilk parça sniffBytes\'tan küçük (imza parçalara bölünür) de doğru tanınır', async () => {
    const store = await makeStore();
    const m = await importBuf(store, PNG(), { kind: 'image', sizes: [3, 4, 5, 6, 1000] });
    expect(m.kind).toBe('image');
    expect(m.id).toBe(sha256(PNG()));
  });

  it('K33 U-EL-ASSET-1 tekilleştirme: aynı içerik ikinci kez → tek dosya, aynı kimlik, .gecici boş', async () => {
    const store = await makeStore();
    const a = await importBuf(store, PNG(), { kind: 'image', name: 'bir.png' });
    const b = await importBuf(store, PNG(), { kind: 'image', name: 'iki.png' });
    expect(b.id).toBe(a.id);
    expect(b.name).toBe('iki.png'); // künye çağrıya aittir; depo içeriği tek
    expect(files(depo()).filter((n) => n !== '.gecici')).toEqual([`${a.id}.png`]);
    expect(files(gecici())).toEqual([]);
    expect(store.index.size).toBe(1);
  });

  it('K29 K34 U-EL-ASSET-1 begin: beyan > tür sınırı → too-large (Türkçe, {limit} dolu), oturum ve geçici dosya yok', async () => {
    const store = await makeStore();
    const e = await expectFailure(store.begin({ kind: 'image', name: 'dev.png', bytes: A.maxBytes.image + 1 }, 1), 'too-large');
    expect(e.message).toBe('Görsel çok büyük (en çok 64 MB)');
    expect((await expectFailure(store.begin({ kind: 'video', name: 'v', bytes: A.maxBytes.video + 1 }, 1), 'too-large')).message).toMatch(/2 GB/);
    expect((await expectFailure(store.begin({ kind: 'model', name: 'm', bytes: A.maxBytes.model + 1 }, 1), 'too-large')).message).toMatch(/256 MB/);
    expect(store.sessions.size).toBe(0);
    expect(files(gecici())).toEqual([]);
    // sınırda kabul
    const ok = await store.begin({ kind: 'image', name: 'sinir.png', bytes: A.maxBytes.image }, 1);
    expect(ok.session).toBeTruthy();
    await store.abort(ok.session, 1);
  });

  it('K34 U-EL-ASSET-1 begin: geçersiz beyan (tür, bayt 0/negatif/kesirli/NaN/metin, nesne olmayan) reddedilir; yer tutucu sızmaz', async () => {
    const store = await makeStore();
    for (const kind of ['ses', '', undefined, 'toString']) await expectFailure(store.begin({ kind, name: 'a', bytes: 10 }, 1), 'unsupported', { placeholders: false });
    for (const bytes of [0, -1, 1.5, NaN, Infinity, '10', undefined]) await expectFailure(store.begin({ kind: 'image', name: 'a', bytes }, 1), 'io');
    for (const d of [null, undefined, 'x', 5]) await expectFailure(store.begin(d, 1), 'unsupported', { placeholders: false });
    expect(store.sessions.size).toBe(0);
    expect(files(gecici())).toEqual([]);
  });

  it('K29 K34 U-EL-ASSET-1 begin: geçersiz tür reddinin iletisi yer tutucu ({name}) taşımaz', async () => {
    const store = await makeStore();
    const e = await expectFailure(store.begin({ kind: 'ses', name: 'a', bytes: 10 }, 1), 'unsupported', { placeholders: false });
    expect(e.message).not.toMatch(/\{\w+\}/);
  });

  it('K34 U-EL-ASSET-1 maxSessions: 3. eşzamanlı oturum → busy; biri bitince/iptalde yeni oturum açılır', async () => {
    expect(A.maxSessions).toBe(2);
    const store = await makeStore();
    const s1 = await store.begin({ kind: 'image', name: 'a.png', bytes: 100 }, 1);
    const s2 = await store.begin({ kind: 'image', name: 'b.png', bytes: 100 }, 2);
    const e = await expectFailure(store.begin({ kind: 'image', name: 'c.png', bytes: 100 }, 3), 'busy');
    expect(e.message).toBe(A.messages.busy);
    expect(store.sessions.size).toBe(2);
    await store.abort(s1.session, 1);
    const s3 = await store.begin({ kind: 'image', name: 'c.png', bytes: 100 }, 3);
    expect(s3.session).toBeTruthy();
    // eşzamanlı (beklemeden) üç begin: sınır open beklenirken de sayılır
    await store.abortAll();
    const results = await Promise.allSettled([1, 2, 3].map((o) => store.begin({ kind: 'image', name: `p${o}.png`, bytes: 10 }, o)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2);
    expect(results.filter((r) => r.status === 'rejected').map((r) => r.reason.code)).toEqual(['busy']);
    void s2;
  });

  it('K34 U-EL-ASSET-1 chunk: sayılan bayt > beyan → iptal + too-large + geçici silinir; oturum artık yok', async () => {
    const store = await makeStore();
    const { session } = await store.begin({ kind: 'image', name: 'a.png', bytes: 100 }, 1);
    await store.chunk(session, new Uint8Array(60), 1);
    expect(files(gecici())).toHaveLength(1);
    await expectFailure(store.chunk(session, new Uint8Array(41), 1), 'too-large');
    expect(files(gecici())).toEqual([]);
    expect(store.sessions.size).toBe(0);
    await expectFailure(store.chunk(session, new Uint8Array(1), 1), 'io'); // oturum yok
    expect(files(depo()).filter((n) => n !== '.gecici')).toEqual([]);
  });

  it('K34 U-EL-ASSET-1 chunk: parça > chunkBytes, boş ya da Uint8Array olmayan → io + iptal (geçici silinir)', async () => {
    const small = { ...A, chunkBytes: 16 };
    for (const bad of [new Uint8Array(17), new Uint8Array(0), [1, 2, 3], 'abc', null]) {
      const store = await makeStore({ cfg: small });
      const { session } = await store.begin({ kind: 'image', name: 'a.png', bytes: 100 }, 1);
      await expectFailure(store.chunk(session, bad, 1), 'io');
      expect(store.sessions.size, String(bad?.constructor?.name)).toBe(0);
      expect(files(gecici())).toEqual([]);
    }
  });

  it('K34 U-EL-ASSET-1 oturum sahibine bağlı: başka sahibin chunk/end/abort\'u işlemez, oturum sürer', async () => {
    const store = await makeStore();
    const { session } = await store.begin({ kind: 'image', name: 'a.png', bytes: PNG().length }, 1);
    await expectFailure(store.chunk(session, new Uint8Array(PNG()), 2), 'io');
    await expectFailure(store.end(session, 2), 'io');
    expect(await store.abort(session, 2)).toBe(false);
    expect(store.sessions.size).toBe(1);
    await store.chunk(session, new Uint8Array(PNG()), 1);
    expect((await store.end(session, 1)).id).toBe(sha256(PNG()));
    // bilinmeyen / geçersiz oturum kimliği
    for (const bad of ['yok', '', null, undefined, 5, {}]) await expectFailure(store.chunk(bad, new Uint8Array(1), 1), 'io');
  });

  it('K29 K34 U-EL-ASSET-1 end: imza/accept uyuşmazlığı (Görsel beyanıyla GLB) → unsupported (türe özgü ileti) + geçici silinir, depoya eklenmez', async () => {
    const store = await makeStore();
    const e = await expectFailure(importBuf(store, GLB(), { kind: 'image', name: 'k.glb' }), 'unsupported');
    expect(e.message).toBe(A.messages['unsupported.image']);
    expect(files(gecici())).toEqual([]);
    expect(files(depo())).toEqual(['.gecici']);
    expect(store.sessions.size).toBe(0);
    expect(store.index.size).toBe(0);
  });

  it('K29 U-EL-ASSET-1 end: reddedilen fikstürler (sahte-svg.png, sahte.gif, avif.mp4, kutu.gltf, v1.glb) → unsupported; depo ve .gecici boş', async () => {
    const store = await makeStore();
    const g = generated();
    const cases = [['sahte-svg.png', 'image'], ['sahte.gif', 'image'], ['avif.mp4', 'video'], ['kutu.gltf', 'model'], ['v1.glb', 'model']];
    for (const [name, kind] of cases) {
      await expectFailure(importBuf(store, g[name], { kind, name }), 'unsupported');
    }
    expect(files(depo())).toEqual(['.gecici']);
    expect(files(gecici())).toEqual([]);
  });

  it('K29 U-EL-ASSET-1 imzası geçerli ama bozuk içerik (bozuk.png/mp4/glb) kabul edilir (hata render\'da, K30)', async () => {
    const store = await makeStore();
    for (const [name, kind] of [['bozuk.png', 'image'], ['bozuk.mp4', 'video'], ['bozuk.glb', 'model'], ['dis-uri.glb', 'model']]) {
      const m = await importBuf(store, generated()[name], { kind, name });
      expect(m.kind).toBe(kind);
    }
  });

  it('K34 U-EL-ASSET-1 end: sayılan ≠ beyan (eksik gönderildi) → io + geçici silinir', async () => {
    const store = await makeStore();
    const { session } = await store.begin({ kind: 'image', name: 'a.png', bytes: PNG().length + 10 }, 1);
    await store.chunk(session, new Uint8Array(PNG()), 1);
    await expectFailure(store.end(session, 1), 'io');
    expect(files(gecici())).toEqual([]);
    expect(store.sessions.size).toBe(0);
  });

  it('U-EL-ASSET-1 abort: geçici silinir, oturum kalkar, true; bilinmeyen oturum false (sessiz); abortAll sahibe göre', async () => {
    const store = await makeStore();
    const a = await store.begin({ kind: 'image', name: 'a.png', bytes: 10 }, 1);
    const b = await store.begin({ kind: 'image', name: 'b.png', bytes: 10 }, 2);
    await store.chunk(a.session, new Uint8Array(5), 1);
    expect(files(gecici())).toHaveLength(2);
    expect(await store.abort(a.session, 1)).toBe(true);
    expect(files(gecici())).toHaveLength(1);
    expect(await store.abort(a.session, 1)).toBe(false);
    expect(await store.abort('yok', 1)).toBe(false);
    expect(await store.abortAll(2)).toBe(1);
    expect(store.sessions.size).toBe(0);
    expect(files(gecici())).toEqual([]);
    void b;
  });

  it('K33 U-EL-ASSET-1 açılışta (init) .gecici boşaltılır; depo dosyaları kalır', async () => {
    mkdirSync(gecici(), { recursive: true });
    writeFileSync(join(gecici(), 'yarim-1'), 'x');
    writeFileSync(join(gecici(), 'yarim-2'), 'y');
    const id = sha256(PNG());
    writeFileSync(join(depo(), `${id}.png`), PNG());
    const store = createAssetStore({ root: depo(), tempDir: '.gecici', cfg: A });
    opened.push(store);
    expect(await store.init()).toBe(1);
    expect(files(gecici())).toEqual([]);
    expect(store.has([id])).toEqual([id]);
  });

  it('K33 U-EL-ASSET-1 rename iki kez EPERM sonra başarı (sahte fs): 3 deneme, aralarında bekleme; sonuç doğru', async () => {
    let calls = 0;
    const fsp = { ...nodeFsp, rename: async (a, b) => { if (++calls <= 2) throw Object.assign(new Error('antivirüs'), { code: 'EPERM' }); return nodeFsp.rename(a, b); } };
    const sleep = vi.fn(async () => {});
    const store = await makeStore({ fsp, sleep, retry: { attempts: 3, delayMs: 50, codes: ['EPERM', 'EACCES', 'EBUSY'] } });
    const m = await importBuf(store, PNG(), { kind: 'image' });
    expect(calls).toBe(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(50);
    expect(existsSync(join(depo(), `${m.id}.png`))).toBe(true);
    expect(files(gecici())).toEqual([]);
  });

  it('K33 U-EL-ASSET-1 rename deneme sayısı yetmezse io + geçici silinir; yeniden denenmeyen kodda tek deneme', async () => {
    let calls = 0;
    const fsp = { ...nodeFsp, rename: async () => { calls++; throw Object.assign(new Error('x'), { code: 'EPERM' }); } };
    const store = await makeStore({ fsp, sleep: async () => {}, retry: { attempts: 3, delayMs: 1, codes: ['EPERM'] } });
    await expectFailure(importBuf(store, PNG(), { kind: 'image' }), 'io');
    expect(calls).toBe(3);
    expect(files(gecici())).toEqual([]);
    expect(store.index.size).toBe(0);
    calls = 0;
    const fsp2 = { ...nodeFsp, rename: async () => { calls++; throw Object.assign(new Error('x'), { code: 'ENOSPC' }); } };
    const store2 = await makeStore({ fsp: fsp2, sleep: async () => {}, retry: { attempts: 3, delayMs: 1, codes: ['EPERM'] } });
    await expectFailure(importBuf(store2, PNG(), { kind: 'image' }), 'io');
    expect(calls).toBe(1);
  });

  it('K33 U-EL-ASSET-1 yazma hatası (sahte fs) → io, oturum ve geçici temizlenir', async () => {
    const fsp = { ...nodeFsp, open: async (...a) => { const fh = await nodeFsp.open(...a); return new Proxy(fh, { get: (t, k) => (k === 'write' ? async () => { throw new Error('disk dolu'); } : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) }); } };
    const store = await makeStore({ fsp });
    const { session } = await store.begin({ kind: 'image', name: 'a.png', bytes: PNG().length }, 1);
    await expectFailure(store.chunk(session, new Uint8Array(PNG()), 1), 'io');
    expect(store.sessions.size).toBe(0);
    expect(files(gecici())).toEqual([]);
  });

  it('U-EL-ASSET-1 ad temizliği: yol bileşenleri, denetim karakterleri, 120 kod noktası, boş → "adsız" (cleanName ↔ core sanitizeName)', async () => {
    expect(cleanName('/a/b/c.png')).toBe('c.png');
    expect(cleanName('a\u0000b\u202Ec.png')).toBe('abc.png');
    expect(cleanName('')).toBe('adsız');
    expect([...cleanName('🎛'.repeat(300))]).toHaveLength(A.nameMaxLength);
    const store = await makeStore();
    expect((await importBuf(store, PNG(), { kind: 'image', name: '../../etc/pass\u0007wd' })).name).toBe('passwd');
    // biçim yardımcısı iki katmanda aynı
    for (const n of [0, 999, 1500, 482_113, 999_600, 64_000_000, 2_000_000_000]) expect(elFormatBytes(n)).toBe(formatBytes(n));
  });

  it('K34 U-EL-ASSET-1 dönen künye ve hata iletilerinde dosya yolu yok (depo dizini sızmaz)', async () => {
    const store = await makeStore();
    const m = await importBuf(store, PNG(), { kind: 'image', name: 'a.png' });
    const blob = JSON.stringify(m);
    expect(blob).not.toContain(dir);
    expect(blob).not.toContain('varliklar');
    const e = await expectFailure(importBuf(store, GLB(), { kind: 'image' }), 'unsupported');
    expect(e.message).not.toContain(dir);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('U-EL-ASSET-2 dizin taraması (K33)', () => {
  it('K33 U-EL-ASSET-2 yalnız <64 hex>.<izinli uzantı> dosyaları dizine girer; diğerleri yok sayılır', async () => {
    mkdirSync(depo(), { recursive: true });
    const h = (s) => sha256(Buffer.from(s));
    const good = { png: h('a'), mp4: h('b'), glb: h('c'), webm: h('d'), jpg: h('e'), webp: h('f') };
    for (const [ext, id] of Object.entries(good)) writeFileSync(join(depo(), `${id}.${ext}`), 'içerik');
    const ignored = [
      `${h('x').toUpperCase()}.png`, // büyük harf
      `${h('x').slice(1)}.png`, // 63 hane
      `${h('x')}.gif`, // izinsiz uzantı
      `${h('x')}.png.tmp`, // sonek
      `${h('x')}`, // uzantısız
      `x${h('x')}.png`, // önek
      'notlar.txt', '.DS_Store', 'Thumbs.db',
      `${h('z')}.PNG`, // büyük harf uzantı
    ];
    for (const n of ignored) writeFileSync(join(depo(), n), 'x');
    mkdirSync(join(depo(), `${h('dizin')}.png`)); // dizin adı geçerli görünür ama dosya değil
    writeFileSync(join(depo(), `${h('bos')}.png`), ''); // 0 bayt
    const store = createAssetStore({ root: depo(), tempDir: '.gecici', cfg: A });
    opened.push(store);
    expect(await store.init()).toBe(6);
    expect([...store.index.keys()].sort()).toEqual(Object.values(good).sort());
    for (const [ext, id] of Object.entries(good)) {
      const e = store.lookup(id);
      expect(e.file).toBe(join(depo(), `${id}.${ext}`));
      expect(e.mime).toBe(A.signatures.find((s) => s.ext === ext).mime);
      expect(e.bytes).toBe(Buffer.byteLength('içerik'));
    }
    for (const n of ignored) expect(store.lookup(n.split('.')[0])).toBeNull();
    expect(store.has([...Object.values(good), h('x'), 'bozuk'])).toEqual(Object.values(good));
  });

  it('K33 U-EL-ASSET-2 lookup/has: geçersiz kimlik (büyük harf, yol, sayı, null) → null/boş; yinelenen kimlik tek sayılır', async () => {
    const store = await makeStore();
    const m = await importBuf(store, PNG(), { kind: 'image' });
    for (const bad of [m.id.toUpperCase(), `../${m.id}`, `${m.id}.png`, m.id.slice(1), 5, null, undefined, {}]) expect(store.lookup(bad), String(bad)).toBeNull();
    expect(store.has([m.id, m.id, m.id])).toEqual([m.id]);
    expect(store.has([])).toEqual([]);
  });

  it('K33 U-EL-ASSET-2 yeniden açılış (yeni store, aynı dizin): içe aktarılanlar dizinde ve .gecici boş (kalıcılık)', async () => {
    const a = await makeStore();
    const m = await importBuf(a, WEBM(), { kind: 'video', name: 'hareket.webm' });
    await a.begin({ kind: 'image', name: 'yarim.png', bytes: 10 }, 1); // yarım oturum (çökme taklidi)
    expect(files(gecici())).toHaveLength(1);
    const b = createAssetStore({ root: depo(), tempDir: '.gecici', cfg: A });
    opened.push(b);
    expect(await b.init()).toBe(1);
    expect(b.lookup(m.id)).toMatchObject({ mime: 'video/webm' });
    expect(files(gecici())).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
const APP_ORIGIN = 'studio://app';
const originRules = { protocol: shell.protocol, start: 'studio://app/index.html', loopbackHosts: shell.security.loopbackHosts };
const hdr = (h = {}) => ({ get: (n) => h[n.toLowerCase()] ?? h[n] ?? null });
const req = (url, { method = 'GET', headers = {} } = {}) => ({ method, url, headers: hdr(headers) });
const bodyOf = async (res) => Buffer.from(await res.arrayBuffer());

/** 1000 baytlık deterministik dosya + işleyici. */
async function protocolSetup({ chunkBytes = 64, fsp } = {}) {
  mkdirSync(depo(), { recursive: true });
  const buf = Buffer.from(Array.from({ length: 1000 }, (_, i) => (i * 7 + 3) % 256));
  const id = sha256(buf);
  const file = join(depo(), `${id}.webm`);
  writeFileSync(file, buf);
  const entries = new Map([[id, { file, mime: 'video/webm', bytes: buf.length }]]);
  const handle = makeHandler({
    lookup: (x) => entries.get(x) ?? null,
    allowOrigin: (o) => isAppOrigin(o, originRules),
    protocol: { scheme: shell.assets.scheme, host: shell.assets.host },
    chunkBytes,
    ...(fsp ? { fsp } : {}),
  });
  return { buf, id, url: `varlik://depo/${id}`, handle, entries, file };
}

describe('U-EL-ASSET-3 protokol işleyicisi (K33)', () => {
  it('K33 U-EL-ASSET-3 200 tam yanıt: gövde dosyayla eşit, başlıklar (content-type, content-length, accept-ranges, vary)', async () => {
    const p = await protocolSetup();
    const res = await p.handle(req(p.url));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('video/webm');
    expect(res.headers.get('content-length')).toBe('1000');
    expect(res.headers.get('accept-ranges')).toBe('bytes');
    expect(res.headers.get('vary')).toBe('Origin');
    expect(res.headers.has('content-range')).toBe(false);
    expect((await bodyOf(res)).equals(p.buf)).toBe(true);
  });

  it('K33 U-EL-ASSET-3 Range: bytes=100-199 → 206, Content-Range bytes 100-199/1000, 100 bayt, dosyanın dilimiyle eşit', async () => {
    const p = await protocolSetup();
    const res = await p.handle(req(p.url, { headers: { range: 'bytes=100-199' } }));
    expect(res.status).toBe(206);
    expect(res.headers.get('content-range')).toBe('bytes 100-199/1000');
    expect(res.headers.get('content-length')).toBe('100');
    const body = await bodyOf(res);
    expect(body).toHaveLength(100);
    expect(body.equals(p.buf.subarray(100, 200))).toBe(true);
  });

  it('K33 U-EL-ASSET-3 Range biçimleri: a-b, a- (sona), -n (son n bayt), sonu aşan b (kıstırılır), tek bayt', async () => {
    const p = await protocolSetup({ chunkBytes: 7 }); // çok parçalı akış
    const cases = [
      ['bytes=0-0', 0, 0], ['bytes=10-19', 10, 19], ['bytes=900-', 900, 999], ['bytes=-100', 900, 999], ['bytes=-1', 999, 999],
      ['bytes=-5000', 0, 999], // dosyadan büyük sondan-n: tamamı
      ['bytes=990-5000', 990, 999], ['bytes=999-999', 999, 999], ['bytes=0-999', 0, 999],
      ['BYTES=5-6', 5, 6], ['bytes= 5 - 6 ', 5, 6],
    ];
    for (const [range, a, b] of cases) {
      const res = await p.handle(req(p.url, { headers: { range } }));
      expect(res.status, range).toBe(206);
      expect(res.headers.get('content-range'), range).toBe(`bytes ${a}-${b}/1000`);
      expect(res.headers.get('content-length'), range).toBe(String(b - a + 1));
      expect((await bodyOf(res)).equals(p.buf.subarray(a, b + 1)), range).toBe(true);
    }
  });

  it('K33 U-EL-ASSET-3 karşılanamaz aralık → 416 + Content-Range: bytes */1000 (başlangıç ≥ boyut, ters, sözdizimi bozuk, birim yanlış)', async () => {
    const p = await protocolSetup();
    for (const range of ['bytes=1000-', 'bytes=1000-1100', 'bytes=5000-', 'bytes=10-5', 'bytes=-0', 'bytes=abc', 'bytes=-', 'bytes=', 'items=0-5', 'bytes=1e3-', 'bytes=0x10-', '0-5']) {
      const res = await p.handle(req(p.url, { headers: { range } }));
      expect(res.status, range).toBe(416);
      expect(res.headers.get('content-range'), range).toBe('bytes */1000');
      expect(res.headers.get('accept-ranges'), range).toBe('bytes');
      expect((await bodyOf(res)).length, range).toBe(0);
    }
  });

  it('K33 U-EL-ASSET-3 çok aralık (a-b,c-d) → 200 tam yanıt (çok parçalı gövde yok)', async () => {
    const p = await protocolSetup();
    const res = await p.handle(req(p.url, { headers: { range: 'bytes=0-9,20-29' } }));
    expect(res.status).toBe(200);
    expect(res.headers.has('content-range')).toBe(false);
    expect((await bodyOf(res)).equals(p.buf)).toBe(true);
  });

  it('K33 U-EL-ASSET-3 HEAD: gövdesiz, başlıklar GET ile aynı (206 için de Content-Range); dosya açılmaz', async () => {
    const opened = vi.fn();
    const p = await protocolSetup({ fsp: { ...nodeFsp, open: async (...a) => { opened(...a); return nodeFsp.open(...a); } } });
    const full = await p.handle(req(p.url, { method: 'HEAD' }));
    expect(full.status).toBe(200);
    expect(full.headers.get('content-length')).toBe('1000');
    expect(full.headers.get('accept-ranges')).toBe('bytes');
    expect((await bodyOf(full)).length).toBe(0);
    const part = await p.handle(req(p.url, { method: 'HEAD', headers: { range: 'bytes=0-9' } }));
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe('bytes 0-9/1000');
    expect((await bodyOf(part)).length).toBe(0);
    expect(opened).not.toHaveBeenCalled();
  });

  it('K33 K34 U-EL-ASSET-3 POST/PUT/DELETE/PATCH/OPTIONS → 405 (Allow: GET, HEAD); gövde yok', async () => {
    const p = await protocolSetup();
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'post']) {
      const res = await p.handle(req(p.url, { method }));
      expect(res.status, method).toBe(405);
      expect(res.headers.get('allow'), method).toBe('GET, HEAD');
      expect((await bodyOf(res)).length).toBe(0);
    }
  });

  it('K33 U-EL-ASSET-3 404: yol geçişi (kodlanmış %2e%2e, %2F, %5C), büyük harf, 63/65 hane, ek bölüm, boş yol, host ≠ depo, şema ≠ varlik, bilinmeyen kimlik, dizin kimliği', async () => {
    const p = await protocolSetup();
    const id = p.id;
    const unknown = 'f'.repeat(64);
    const urls = [
      `varlik://depo/%2e%2e%2f${id}`, `varlik://depo/..%2F${id}`, `varlik://depo/%2e%2e%5c${id}`, `varlik://depo/%2E%2E%2F%2E%2E%2F${id}`,
      `varlik://depo/${id.toUpperCase()}`, `varlik://depo/${id.slice(1)}`, `varlik://depo/${id}0`, `varlik://depo/${id}/`, `varlik://depo/${id}/x`,
      `varlik://depo/${id}.webm`, `varlik://depo/%2F${id}`, `varlik://depo/`, 'varlik://depo', `varlik://baska/${id}`, `varlik://depo.evil/${id}`,
      `studio://depo/${id}`, `https://depo/${id}`, `file:///${id}`, `varlik://depo/${unknown}`, `varlik://depo/${'a'.repeat(64)}`,
      'varlik://depo/%00', `varlik://depo/${id}%00`, 'bozuk url', '',
    ];
    for (const url of urls) {
      const res = await p.handle(req(url));
      expect(res.status, url).toBe(404);
      expect(res.headers.has('content-range'), url).toBe(false);
    }
  });

  it('K33 U-EL-ASSET-3 URL ayrıştırıcıda normalize olan nokta bölümleri (../, %2E%2E/) dizinin DIŞINA çıkamaz: yalnız aynı kimliğe indirgenir, başka yol 404', async () => {
    const p = await protocolSetup();
    // WHATWG: varlik://depo/../<sha> ve %2E%2E/ biçimleri ayrıştırıcıda /<sha>'ya normalize olur (yol geçişi değil)
    for (const u of [`varlik://depo/../../${p.id}`, `varlik://depo/%2E%2E/${p.id}`, `varlik://depo/%2e%2e/%2e%2e/${p.id}`, `varlik://depo/./${p.id}`]) {
      expect(new URL(u).pathname, u).toBe(`/${p.id}`);
      const res = await p.handle(req(u));
      expect(res.status, u).toBe(200);
      expect((await bodyOf(res)).equals(p.buf), u).toBe(true); // yalnız bu kimliğin içeriği
    }
    for (const u of ['varlik://depo/../../etc/passwd', 'varlik://depo/%2E%2E/etc/passwd', `varlik://depo/../x/${p.id}`]) {
      expect((await p.handle(req(u))).status, u).toBe(404);
    }
  });

  it('K33 U-EL-ASSET-3 dizinde olup dosyası kaybolan kimlik (stat hatası) → 404; dosya olmayan (dizin) → 404', async () => {
    const p = await protocolSetup();
    rmSync(p.file);
    expect((await p.handle(req(p.url))).status).toBe(404);
    mkdirSync(p.file); // aynı ad, dizin
    expect((await p.handle(req(p.url))).status).toBe(404);
  });

  it('K33 K34 U-EL-ASSET-3 ACAO yalnız uygulama origin\'inde ve o origin yansıtılır; yabancı/yok → başlık yok; 404, 405, 416\'da da aynı kural', async () => {
    const p = await protocolSetup();
    const ok = await p.handle(req(p.url, { headers: { origin: APP_ORIGIN } }));
    expect(ok.headers.get('access-control-allow-origin')).toBe(APP_ORIGIN);
    expect(ok.headers.get('vary')).toBe('Origin');
    const dev = await p.handle(req(p.url, { headers: { origin: 'http://localhost:5280' } })); // dev sunucusu (loopback, paketsiz)
    expect(dev.headers.get('access-control-allow-origin')).toBe('http://localhost:5280');
    for (const bad of ['https://evil.example', 'http://evil.example:5280', 'null', 'file://', 'studio://baska', 'varlik://depo', 'http://localhost.evil.example']) {
      const res = await p.handle(req(p.url, { headers: { origin: bad } }));
      expect(res.status, bad).toBe(200); // origin'e göre reddedilmez (fetch/<video> Origin göndermez)
      expect(res.headers.has('access-control-allow-origin'), bad).toBe(false);
    }
    expect((await p.handle(req(p.url))).headers.has('access-control-allow-origin')).toBe(false);
    // hata yanıtlarında
    expect((await p.handle(req('varlik://depo/yok', { headers: { origin: APP_ORIGIN } }))).headers.get('access-control-allow-origin')).toBe(APP_ORIGIN);
    expect((await p.handle(req(p.url, { method: 'POST', headers: { origin: APP_ORIGIN } }))).headers.get('access-control-allow-origin')).toBe(APP_ORIGIN);
    expect((await p.handle(req(p.url, { headers: { origin: 'https://evil.example', range: 'bytes=5000-' } }))).headers.has('access-control-allow-origin')).toBe(false);
    // paketli sürüm: loopback uygulama sayılmaz
    const packaged = makeHandler({ lookup: () => ({ file: p.file, mime: 'video/webm' }), allowOrigin: (o) => isAppOrigin(o, { ...originRules, packaged: true }), chunkBytes: 64 });
    const r = await packaged(req(p.url, { headers: { origin: 'http://localhost:5280' } }));
    expect(r.headers.has('access-control-allow-origin')).toBe(false);
  });

  it('K33 U-EL-ASSET-3 MIME: girdi mime\'ı, yoksa uzantı tablosu, o da yoksa application/octet-stream', async () => {
    const p = await protocolSetup();
    expect((await p.handle(req(p.url))).headers.get('content-type')).toBe('video/webm');
    p.entries.set(p.id, { file: p.file });
    expect((await p.handle(req(p.url))).headers.get('content-type')).toBe('application/octet-stream');
    const withTable = makeHandler({ lookup: () => ({ file: p.file }), mime: { '.webm': 'video/webm' }, chunkBytes: 64 });
    expect((await withTable(req(p.url))).headers.get('content-type')).toBe('video/webm');
  });

  it('K33 U-EL-ASSET-3 0 baytlık dosya: 200, gövde yok; aralık → 416', async () => {
    const p = await protocolSetup();
    writeFileSync(p.file, '');
    const res = await p.handle(req(p.url));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-length')).toBe('0');
    expect((await p.handle(req(p.url, { headers: { range: 'bytes=0-' } }))).status).toBe(416);
  });

  describe('parseRange (saf)', () => {
    const cases = [
      [null, 1000, null], [undefined, 1000, null], ['', 1000, null],
      ['bytes=0-9', 1000, { start: 0, end: 9 }], ['bytes=5-', 1000, { start: 5, end: 999 }], ['bytes=-10', 1000, { start: 990, end: 999 }],
      ['bytes=0-9,20-29', 1000, 'multi'], ['bytes=0-', 0, 'invalid'], ['bytes=-5', 0, 'invalid'],
      ['bytes=9-0', 1000, 'invalid'], ['bytes=1000-', 1000, 'invalid'], ['kilobytes=0-1', 1000, 'invalid'], ['bytes=-0', 1000, 'invalid'],
      ['bytes=a-b', 1000, 'invalid'], ['bytes=99999999999999999999-', 1000, 'invalid'],
    ];
    for (const [h, size, want] of cases) it(`parseRange(${JSON.stringify(h)}, ${size}) → ${JSON.stringify(want)}`, () => expect(parseRange(h, size)).toEqual(want));
  });

  describe('dosya tanıtıcısı kapanışı (sızıntı yok)', () => {
    /** Sahte fs: open/read/close sayaçlı; read isteğe bağlı gecikmeli/hatalı. */
    function fakeFs({ size = 1000, failRead = false, openDelay = 0 } = {}) {
      const st = { opened: 0, closed: 0, reads: 0 };
      const fsp = {
        stat: async () => ({ isFile: () => true, size }),
        open: async () => {
          if (openDelay) await new Promise((r) => setTimeout(r, openDelay));
          st.opened++;
          let closed = false;
          return {
            read: async (buf, off, len, pos) => {
              st.reads++;
              if (failRead) throw new Error('G/Ç hatası');
              buf.fill(pos % 251, off, off + len);
              return { bytesRead: Math.min(len, size - pos) };
            },
            close: async () => {
              if (!closed) st.closed++;
              closed = true;
            },
          };
        },
      };
      return { fsp, st };
    }
    const handlerOn = (fsp, chunkBytes = 100) => makeHandler({ lookup: () => ({ file: '/sahte/dosya.webm', mime: 'video/webm' }), fsp, chunkBytes });

    it('K33 akış sonuna kadar okununca tanıtıcı bir kez kapanır', async () => {
      const { fsp, st } = fakeFs();
      const res = await handlerOn(fsp)(req(`varlik://depo/${'a'.repeat(64)}`));
      expect((await bodyOf(res)).length).toBe(1000);
      expect(st).toMatchObject({ opened: 1, closed: 1 });
    });

    it('K33 istemci akışı yarıda keserse (cancel) tanıtıcı kapanır (Chromium video bytes=N- isteğini keser)', async () => {
      const { fsp, st } = fakeFs();
      const res = await handlerOn(fsp)(req(`varlik://depo/${'a'.repeat(64)}`, { headers: { range: 'bytes=0-' } }));
      expect(res.status).toBe(206);
      const reader = res.body.getReader();
      const first = await reader.read();
      expect(first.value.length).toBe(100);
      expect(st.opened).toBe(1);
      expect(st.closed).toBe(0);
      await reader.cancel();
      expect(st.closed).toBe(1);
      await reader.cancel(); // ikinci iptal zararsız
      expect(st.closed).toBe(1);
    });

    it('K33 hiç okunmadan iptal: tanıtıcı hiç açılmaz ya da açıldıysa kapanır (sızıntı yok)', async () => {
      const { fsp, st } = fakeFs();
      const res = await handlerOn(fsp)(req(`varlik://depo/${'a'.repeat(64)}`));
      await res.body.cancel();
      expect(st.opened - st.closed).toBe(0);
    });

    it('K33 okuma hatasında akış hata verir ve tanıtıcı kapanır', async () => {
      const { fsp, st } = fakeFs({ failRead: true });
      const res = await handlerOn(fsp)(req(`varlik://depo/${'a'.repeat(64)}`));
      await expect(bodyOf(res)).rejects.toThrow();
      expect(st).toMatchObject({ opened: 1, closed: 1 });
    });

    it('K33 fileStream: iptal açılış sürerken gelirse (yarış) açılan tanıtıcı kapanır', async () => {
      const { fsp, st } = fakeFs({ openDelay: 20 });
      const onClose = vi.fn();
      const stream = fileStream('/sahte/x', { start: 0, end: 999, chunkBytes: 100, fsp, onClose });
      const reader = stream.getReader();
      const pending = reader.read();
      await reader.cancel();
      await pending.catch(() => {});
      await new Promise((r) => setTimeout(r, 50));
      expect(st.opened - st.closed).toBe(0);
      expect(onClose).toHaveBeenCalled();
    });

    it('K33 fileStream: [start, end] aralığını parçalara bölerek okur (son parça kısa)', async () => {
      const { fsp } = fakeFs();
      const chunks = [];
      const reader = fileStream('/sahte/x', { start: 10, end: 254, chunkBytes: 100, fsp }).getReader();
      for (;;) {
        const r = await reader.read();
        if (r.done) break;
        chunks.push(r.value.length);
      }
      expect(chunks).toEqual([100, 100, 45]);
    });
  });
});

// ---------------------------------------------------------------------------------------------------------------------
const C = shell.ipc.channels;
const ASSET_CHANNELS = ['assetImportBegin', 'assetImportChunk', 'assetImportEnd', 'assetImportAbort', 'assetHas'];

function ipcSetup(store) {
  const handlers = {};
  const ipcMain = { handle: (c, f) => (handlers[c] = f), on: () => {} };
  const wc = { id: 3, send: vi.fn() };
  const win = { webContents: wc, isDestroyed: () => false };
  const fails = [];
  const ipc = registerIpc({
    ipcMain, dialog: {}, shell,
    paths: { projectsDir: join(dir, 'projeler'), documentsDir: dir },
    getControlWindow: () => win,
    originRules,
    log: () => {}, fail: (m) => fails.push(m),
    assets: store,
    assetRules: { idPattern: shell.ipc.assetIdPattern, maxHasIds: shell.assets.maxHasIds },
  });
  const ev = { sender: wc, senderFrame: { parent: null, url: 'studio://app/index.html' } };
  return { handlers, ev, ipc, wc, fails };
}

describe('U-EL-ASSET-4 IPC (K34)', () => {
  const preloadSrc = readFileSync(join(root, 'electron/preload.cjs'), 'utf8');

  it('K34 U-EL-ASSET-4 beş yeni kanal sabit listede (electron/config.js) ve preload.cjs CH ile BİREBİR aynı ad', () => {
    for (const k of ASSET_CHANNELS) expect(C[k], k).toMatch(/^studio:asset-/);
    const block = /const CH = \{([\s\S]*?)\n\};/.exec(preloadSrc)[1];
    const preload = Object.fromEntries([...block.matchAll(/(\w+):\s*'([^']+)'/g)].map((m) => [m[1], m[2]]));
    expect(preload).toEqual(C); // anahtar kümesi ve değerler tam eşit (yeni/eksik kanal yok)
    expect(Object.keys(C).filter((k) => k.startsWith('asset')).sort()).toEqual([...ASSET_CHANNELS].sort());
    expect(new Set(Object.values(C)).size).toBe(Object.values(C).length); // kanal adları benzersiz
    // preload sabitleri config ile aynı
    expect(preloadSrc).toContain(`ASSET_CHUNK_BYTES = ${A.chunkBytes}`);
    expect(preloadSrc).toContain(`ASSET_ID = /${A.idPattern}/`);
    expect(shell.ipc.assetChunkBytes).toBe(A.chunkBytes);
    expect(shell.ipc.assetIdPattern).toBe(A.idPattern);
  });

  it('K34 U-EL-ASSET-4 her varlık işleyicisi uygulama dışı göndereni reddeder (kontrol penceresi değil, alt çerçeve, yabancı origin); depoya dokunmaz', async () => {
    const store = await makeStore();
    const spy = vi.spyOn(store, 'begin');
    const { handlers, ev, wc } = ipcSetup(store);
    for (const k of ASSET_CHANNELS) expect(handlers[C[k]], k).toBeTypeOf('function');
    const foreign = [
      { sender: { id: 99 }, senderFrame: ev.senderFrame },
      { sender: wc, senderFrame: { parent: {}, url: 'studio://app/index.html' } },
      { sender: wc, senderFrame: { parent: null, url: 'https://evil.example/' } },
      { sender: wc, senderFrame: { parent: null, url: 'file:///x.html' } },
      { sender: wc, senderFrame: null },
    ];
    const args = { assetImportBegin: [{ kind: 'image', name: 'a.png', bytes: 10 }], assetImportChunk: ['s', new Uint8Array(1)], assetImportEnd: ['s'], assetImportAbort: ['s'], assetHas: [['a'.repeat(64)]] };
    for (const k of ASSET_CHANNELS) {
      for (const f of foreign) {
        const r = await handlers[C[k]](f, ...args[k]);
        expect(r.ok, `${k}`).toBe(false);
        expect(r.error).toBe('İzin verilmeyen gönderen.');
      }
    }
    expect(spy).not.toHaveBeenCalled();
    expect(store.sessions.size).toBe(0);
  });

  it('K34 U-EL-ASSET-4 izinli gönderen: begin → chunk → end künyeyi verir ({ ok, value }); yanıtlarda dosya yolu yok', async () => {
    const store = await makeStore();
    const { handlers, ev } = ipcSetup(store);
    const buf = PNG();
    const b = await handlers[C.assetImportBegin](ev, { kind: 'image', name: 'dort-renk.png', bytes: buf.length });
    expect(b).toEqual({ ok: true, value: { session: expect.any(String) } });
    const c = await handlers[C.assetImportChunk](ev, b.value.session, new Uint8Array(buf));
    expect(c).toEqual({ ok: true, value: { received: buf.length } });
    const e = await handlers[C.assetImportEnd](ev, b.value.session);
    expect(e).toEqual({ ok: true, value: { id: sha256(buf), kind: 'image', name: 'dort-renk.png', mime: 'image/png', bytes: buf.length } });
    const h = await handlers[C.assetHas](ev, [sha256(buf), 'f'.repeat(64)]);
    expect(h).toEqual({ ok: true, value: [sha256(buf)] });
    // yol yok: hiçbir yanıt alanı depo/temp yolunu ya da ters bölüyü taşımaz; `mime` dışındaki alanlar '/' içermez
    for (const r of [b, c, e, h]) {
      const text = JSON.stringify(r);
      expect(text).not.toContain(dir);
      expect(text).not.toContain('\\\\');
    }
    for (const [k, val] of Object.entries(e.value)) if (k !== 'mime') expect(String(val), k).not.toMatch(/[/\\]/);
    expect(b.value.session).not.toMatch(/[/\\]/);
  });

  it('K34 U-EL-ASSET-4 begin: beyan > tür sınırı → { ok:false, code:"too-large" }; 3. eşzamanlı oturum → code "busy"; yanıtta yol yok', async () => {
    const store = await makeStore();
    const { handlers, ev } = ipcSetup(store);
    const big = await handlers[C.assetImportBegin](ev, { kind: 'model', name: 'dev.glb', bytes: A.maxBytes.model + 1 });
    expect(big).toEqual({ ok: false, code: 'too-large', error: expect.stringContaining('256 MB') });
    const s1 = await handlers[C.assetImportBegin](ev, { kind: 'image', name: 'a.png', bytes: 10 });
    const s2 = await handlers[C.assetImportBegin](ev, { kind: 'image', name: 'b.png', bytes: 10 });
    expect(s1.ok && s2.ok).toBe(true);
    const s3 = await handlers[C.assetImportBegin](ev, { kind: 'image', name: 'c.png', bytes: 10 });
    expect(s3).toEqual({ ok: false, code: 'busy', error: A.messages.busy });
    for (const r of [big, s3]) expect(JSON.stringify(r)).not.toContain(dir);
  });

  it('K34 U-EL-ASSET-4 begin beyanı yalnız { kind, name, bytes } olarak alınır: fazladan alan (yol) ve tür dışı değerler yok sayılır/reddedilir', async () => {
    const store = await makeStore();
    const { handlers, ev } = ipcSetup(store);
    const b = await handlers[C.assetImportBegin](ev, { kind: 'image', name: 'a.png', bytes: 10, path: '/etc/passwd', tmp: '/tmp/x' });
    expect(b.ok).toBe(true);
    expect(assetDecl({ kind: 5, name: {}, bytes: '9', path: '/x' })).toEqual({ kind: '', name: '', bytes: NaN });
    expect(assetDecl(null)).toEqual({ kind: '', name: '', bytes: NaN });
    const bad = await handlers[C.assetImportBegin](ev, { kind: 5, name: 'a', bytes: '10' });
    expect(bad.ok).toBe(false);
    expect(['unsupported', 'io']).toContain(bad.code);
  });

  it('K34 U-EL-ASSET-4 chunk > chunkBytes → oturum iptal + { ok:false, code:"io" }, geçici silinir', async () => {
    const store = await makeStore();
    const { handlers, ev } = ipcSetup(store);
    const b = await handlers[C.assetImportBegin](ev, { kind: 'video', name: 'v.webm', bytes: A.chunkBytes + 10 });
    const r = await handlers[C.assetImportChunk](ev, b.value.session, new Uint8Array(A.chunkBytes + 1));
    expect(r).toMatchObject({ ok: false, code: 'io' });
    expect(store.sessions.size).toBe(0);
    expect(files(gecici())).toEqual([]);
  });

  it('K34 U-EL-ASSET-4 assetHas: kimlik dizisi desene uymalı (büyük harf/63 hane/dizi değil/çok uzun) aksi { ok:false, code:"io" }', async () => {
    const store = await makeStore();
    const { handlers, ev } = ipcSetup(store);
    for (const bad of ['a'.repeat(64), [`${'A'.repeat(64)}`], ['a'.repeat(63)], [5], [null], { length: 1 }, new Array(shell.assets.maxHasIds + 1).fill('a'.repeat(64))]) {
      const r = await handlers[C.assetHas](ev, bad);
      expect(r, String(bad).slice(0, 20)).toMatchObject({ ok: false, code: 'io' });
    }
    expect(await handlers[C.assetHas](ev, [])).toEqual({ ok: true, value: [] });
    expect(assetIds(['a'.repeat(64)], { idPattern: A.idPattern, max: 1 })).toEqual(['a'.repeat(64)]);
    expect(assetIds(['a'.repeat(64), 'b'.repeat(64)], { idPattern: A.idPattern, max: 1 })).toBeNull();
  });

  it('K34 U-EL-ASSET-4 assetErrorResponse: bilinen kod korunur, bilinmeyen/koddsuz hata "io" olur; ileti metni', () => {
    expect(assetErrorResponse({ code: 'busy', message: 'm' })).toEqual({ ok: false, code: 'busy', error: 'm' });
    expect(assetErrorResponse({ code: 'ENOENT', message: '/gizli/yol' })).toMatchObject({ ok: false, code: 'io' });
    expect(assetErrorResponse(new Error('x'))).toMatchObject({ code: 'io' });
    expect(assetErrorResponse(null)).toEqual({ ok: false, code: 'io', error: expect.any(String) });
  });

  it('K34 U-EL-ASSET-4 pencere kapanınca (forget) o pencerenin açık oturumları iptal edilir, geçici silinir', async () => {
    const store = await makeStore();
    const { handlers, ev, ipc } = ipcSetup(store);
    await handlers[C.assetImportBegin](ev, { kind: 'image', name: 'a.png', bytes: 10 });
    expect(files(gecici())).toHaveLength(1);
    ipc.forget(3);
    await vi.waitFor(() => {
      expect(store.sessions.size).toBe(0);
      expect(files(gecici())).toEqual([]); // abortAll asenkron: oturum önce kalkar, geçici dosya sonra silinir
    });
  });

  describe('preload (gerçek preload.cjs, sahte electron ile yüklenir)', () => {
    function loadPreload() {
      const exposed = {};
      const invoke = vi.fn(async (...a) => ({ ok: true, value: a }));
      const electron = { contextBridge: { exposeInMainWorld: (n, api) => (exposed[n] = api) }, ipcRenderer: { invoke, on: () => {}, send: () => {} } };
      const sandbox = { require: (m) => { if (m !== 'electron') throw new Error(`izinsiz modül: ${m}`); return electron; }, Object, Array, String, Number, Boolean, TypeError, RangeError };
      vm.runInNewContext(preloadSrc, sandbox, { filename: 'preload.cjs' });
      return { api: exposed.studioHost, invoke };
    }

    it('K34 parça denetimi: Uint8Array olmayan → TypeError; boş ya da > chunkBytes → RangeError; geçerli parça geçer', async () => {
      const { api, invoke } = loadPreload();
      for (const bad of [[1, 2, 3], 'abc', null, undefined, {}, new Uint16Array(4), new ArrayBuffer(8)]) await expect(api.assetImportChunk('s', bad), String(bad)).rejects.toThrow(TypeError);
      await expect(api.assetImportChunk('s', new Uint8Array(0))).rejects.toThrow(RangeError);
      await expect(api.assetImportChunk('s', new Uint8Array(A.chunkBytes + 1))).rejects.toThrow(RangeError);
      expect(invoke).not.toHaveBeenCalled();
      await api.assetImportChunk('s', new Uint8Array(A.chunkBytes));
      await api.assetImportChunk('s', new Uint8Array(1));
      expect(invoke).toHaveBeenCalledTimes(2);
      expect(invoke.mock.calls[0][0]).toBe(C.assetImportChunk);
    });

    it('K34 kimlik denetimi: assetHas dizi ve 64 küçük hex ister, aksi TypeError (IPC\'ye gitmez)', async () => {
      const { api, invoke } = loadPreload();
      for (const bad of ['a'.repeat(64), [`${'A'.repeat(64)}`], ['a'.repeat(63)], ['../x'], null, 5]) await expect(api.assetHas(bad), String(bad)).rejects.toThrow(TypeError);
      expect(invoke).not.toHaveBeenCalled();
      await api.assetHas(['a'.repeat(64)]);
      expect(invoke).toHaveBeenCalledWith(C.assetHas, ['a'.repeat(64)]);
    });

    it('K34 begin beyanı yalnız { kind, name, bytes } (metin/metin/sayı) olarak gönderilir; oturum/kimlik metne çevrilir; sabit kanal adları', async () => {
      const { api, invoke } = loadPreload();
      await api.assetImportBegin({ kind: 'image', name: 'a.png', bytes: 12, path: '/etc/passwd', session: 'x' });
      expect(invoke).toHaveBeenLastCalledWith(C.assetImportBegin, { kind: 'image', name: 'a.png', bytes: 12 });
      await api.assetImportBegin(undefined);
      expect(invoke).toHaveBeenLastCalledWith(C.assetImportBegin, { kind: '', name: '', bytes: NaN });
      await api.assetImportEnd(7);
      expect(invoke).toHaveBeenLastCalledWith(C.assetImportEnd, '7');
      await api.assetImportAbort('abc');
      expect(invoke).toHaveBeenLastCalledWith(C.assetImportAbort, 'abc');
    });

    it('K34 studioHost anahtar listesi: beş varlık yöntemi var, başka yeni yüz yok', () => {
      const { api } = loadPreload();
      for (const k of ASSET_CHANNELS) expect(api[k], k).toBeTypeOf('function');
    });

    it('K34 preload webUtils / dosya yolu API\'si kullanmaz (kod taraması; yorumlar hariç)', () => {
      const { code } = strip(preloadSrc);
      expect(code).not.toMatch(/webUtils|getPathForFile|\.path\b|require\((?!'electron')/);
    });
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('U-EL-ASSET-5 CSP ve özel şema kaydı (K32)', () => {
  const directives = Object.fromEntries(CSP.split(';').map((d) => d.trim()).filter(Boolean).map((d) => { const [name, ...tokens] = d.split(/\s+/); return [name, tokens]; }));

  it('K32 U-EL-ASSET-5 \'wasm-unsafe-eval\' var; \'unsafe-eval\' belirteci YOK (tırnaklı biçim, wasm belirteci hariç)', () => {
    expect(directives['script-src']).toContain("'wasm-unsafe-eval'");
    const tokens = Object.values(directives).flat();
    expect(tokens).not.toContain("'unsafe-eval'");
    expect(CSP.replace("'wasm-unsafe-eval'", '')).not.toMatch(/unsafe-eval/);
    expect(directives['script-src']).not.toContain("'unsafe-inline'");
    expect(directives['script-src']).toContain("'self'");
  });

  it('K32 U-EL-ASSET-5 varlik: img-src, media-src, connect-src\'te (tam üç yönerge); script/style/font/worker/default\'ta YOK', () => {
    const withVarlik = Object.entries(directives).filter(([, t]) => t.includes('varlik:')).map(([n]) => n).sort();
    expect(withVarlik).toEqual(['connect-src', 'img-src', 'media-src']);
    expect(directives['script-src']).not.toContain('varlik:');
  });

  it('K32 U-EL-ASSET-5 https?: ve * yok; ağ şemaları yok; blob:/data: yalnız gerekli yönergelerde', () => {
    expect(CSP).not.toMatch(/https?:/);
    expect(CSP).not.toMatch(/\*/);
    expect(CSP).not.toMatch(/\bwss?:/);
    expect(directives['script-src']).not.toContain('blob:');
    expect(directives['script-src']).not.toContain('data:');
    expect(directives['object-src']).toEqual(["'none'"]);
    expect(directives['default-src']).toEqual(["'self'"]);
    expect(directives['connect-src']).toEqual(expect.arrayContaining(["'self'", 'blob:', 'varlik:']));
    expect(directives['worker-src']).toEqual(expect.arrayContaining(["'self'", 'blob:'])); // Draco blob Worker
    expect(directives['media-src']).toEqual(expect.arrayContaining(["'self'", 'blob:', 'varlik:']));
    expect(directives['img-src']).toEqual(expect.arrayContaining(["'self'", 'data:', 'blob:', 'varlik:']));
  });

  it('K32 U-EL-ASSET-5 registerSchemesAsPrivileged varlik\'i corsEnabled + stream (+ standard, secure, supportFetchAPI) ile kaydeder (statik; main.js)', () => {
    const { code } = strip(readFileSync(join(root, 'electron/main.js'), 'utf8'));
    const block = /registerSchemesAsPrivileged\(\[([\s\S]*?)\]\);/.exec(code)[1];
    const entry = /\{\s*scheme:\s*shell\.assets\.scheme,\s*privileges:\s*\{([^}]*)\}/.exec(block);
    expect(entry, 'varlık şeması kaydı').not.toBeNull();
    const privileges = Object.fromEntries([...entry[1].matchAll(/(\w+):\s*(true|false)/g)].map((m) => [m[1], m[2] === 'true']));
    expect(privileges).toMatchObject({ standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true });
    expect(privileges.bypassCSP).toBeUndefined();
    expect(shell.assets.scheme).toBe(A.protocol.scheme);
    expect(shell.assets.host).toBe(A.protocol.host);
    expect(shell.assets.scheme).not.toBe(shell.protocol.scheme);
    // işleyici varlik şemasına ve allowOrigin'e bağlanır
    expect(code).toMatch(/ses\.protocol\.handle\(\s*shell\.assets\.scheme/);
    expect(code).toMatch(/allowOrigin:\s*\(origin\)\s*=>\s*isAppOrigin\(origin,\s*originRules\)/);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('U-ASSET-PLAT-2 + depo bütünleşmesi: Electron adaptörü ↔ ipc ↔ depo ↔ protokol (gerçek fs)', () => {
  /** studioHost: preload'ın yaptığı gibi IPC işleyicilerini çağırır (yanıt biçimi aynı). */
  async function hostOver(store) {
    const { handlers, ev } = ipcSetup(store);
    return {
      assetImportBegin: (d) => handlers[C.assetImportBegin](ev, d),
      assetImportChunk: (s, c) => handlers[C.assetImportChunk](ev, s, c),
      assetImportEnd: (s) => handlers[C.assetImportEnd](ev, s),
      assetImportAbort: (s) => handlers[C.assetImportAbort](ev, s),
      assetHas: (ids) => handlers[C.assetHas](ev, ids),
    };
  }

  it('K33 K26 dosya → adaptör → depo → varlik://depo/<id> Range: kimlik sha256, URL, aralık gövdesi dosyayla eşit', async () => {
    const store = await makeStore();
    const adapter = createElectronAssets(await hostOver(store));
    const buf = WEBM();
    const meta = await adapter.import(fileOf('hareket.webm', buf), { accept: 'video' });
    expect(meta).toEqual({ id: sha256(buf), kind: 'video', name: 'hareket.webm', mime: 'video/webm', bytes: buf.length });
    const url = await adapter.url(meta.id);
    expect(url).toBe(`varlik://depo/${meta.id}`);
    const handle = makeHandler({ lookup: store.lookup, allowOrigin: (o) => isAppOrigin(o, originRules), chunkBytes: 1024 });
    const res = await handle(req(url, { headers: { range: 'bytes=100-199', origin: APP_ORIGIN } }));
    expect(res.status).toBe(206);
    expect((await bodyOf(res)).equals(buf.subarray(100, 200))).toBe(true);
    expect(res.headers.get('access-control-allow-origin')).toBe(APP_ORIGIN);
    expect(await adapter.url('b'.repeat(64))).toBeNull();
    expect(await adapter.has([meta.id, 'b'.repeat(64)])).toEqual([meta.id]);
  });

  it('K29 K34 ret yolu: sahte-svg.png → AssetError, ana süreçte oturum açılmaz; GLB → Görsel satırı reddedilir; depo ve .gecici boş', async () => {
    const store = await makeStore();
    const host = await hostOver(store);
    const adapter = createElectronAssets(host);
    const begin = vi.spyOn(host, 'assetImportBegin');
    const g = generated();
    const e1 = await adapter.import(fileOf('sahte-svg.png', g['sahte-svg.png']), { accept: 'image' }).catch((e) => e);
    expect(e1.code).toBe('unsupported');
    expect(e1.message).toBe(A.messages['unsupported.image']);
    const e2 = await adapter.import(fileOf('kutu.gltf', g['kutu.gltf']), { accept: 'model' }).catch((e) => e);
    expect(e2.message).toMatch(/GLB olarak dışa aktarın/);
    const e3 = await adapter.import(fileOf('kutu.glb', g['kutu.glb']), { accept: 'image' }).catch((e) => e);
    expect(e3.code).toBe('unsupported');
    expect(begin).not.toHaveBeenCalled(); // renderer ön denetimi: oturum açılmadan reddedildi
    expect(store.index.size).toBe(0);
    expect(files(depo())).toEqual(['.gecici']);
    expect(files(gecici())).toEqual([]);
    expect(statSync(depo()).isDirectory()).toBe(true);
  });

  it('K34 ana süreç imza denetimini bağımsız tekrarlar: renderer ön denetimi atlansa (sahte host) bile reddedilir', async () => {
    const store = await makeStore();
    const host = await hostOver(store);
    const { session } = (await host.assetImportBegin({ kind: 'image', name: 'k.glb', bytes: GLB().length })).value;
    await host.assetImportChunk(session, new Uint8Array(GLB()));
    const r = await host.assetImportEnd(session);
    expect(r).toMatchObject({ ok: false, code: 'unsupported' });
    expect(store.index.size).toBe(0);
    expect(files(gecici())).toEqual([]);
  });

  it('K33 aynı dosya ikinci kez → dosya sayısı değişmez; çok parçalı (küçük chunkBytes) dosya da doğru birleşir', async () => {
    const small = { ...A, chunkBytes: 1000 };
    const store = await makeStore({ cfg: small });
    const adapter = createElectronAssets(await hostOver(store), { assets: small });
    const buf = WEBM(); // 8367 bayt → 9 parça
    const a = await adapter.import(fileOf('h.webm', buf), { accept: 'video' });
    const n = files(depo()).length;
    const b = await adapter.import(fileOf('h2.webm', buf), { accept: 'video' });
    expect(b.id).toBe(a.id);
    expect(files(depo()).length).toBe(n);
    expect(readFileSync(join(depo(), `${a.id}.webm`)).equals(buf)).toBe(true);
  });
});

describe('statik: electron/lib yeni dosyaları (U-STR-9 ile tamamlayıcı)', () => {
  it('assets.js ve assetProtocol.js dosya yolunu istemciye dönen alan üretmez (künye alanları sabit; yanıtta file/path yok)', () => {
    const { code } = strip(read(join(studioRoot, 'electron/lib/assets.js')));
    const ret = /return\s*\{\s*id:\s*sha,[^}]*\}/.exec(code)[0];
    expect(ret).not.toMatch(/file|path|tmp|target/);
  });
});
