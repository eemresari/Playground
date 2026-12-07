// assets-electron.test.js: Electron varlık deposu, protokol işleyicisi, IPC ve CSP (U-EL-ASSET-1..5; K29, K32, K33, K34).
// Gerçek geçici dizin + gerçek fs; yalnız rename yeniden denemesi ve dosya tanıtıcısı kapanışı sahte fs'le. Electron'u
// içe aktarmaz (electron/lib/assets.js ve assetProtocol.js yalnız node:* + src/config.js).
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import * as nodeFsp from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shell } from '../../../electron/config.js';
import { config } from '../../../src/config.js';
import { createAssetStore, AssetFailure } from '../../../electron/lib/assets.js';
import { createAssetHandler as rawCreateAssetHandler, parseRange } from '../../../electron/lib/assetProtocol.js';
import { registerIpc } from '../../../electron/lib/ipc.js';
import { isAppOrigin } from '../../../electron/lib/appUrl.js';
import { createElectronAssets } from '../../../src/platform/electron.js';
import { formatBytes } from '../../../src/core/assets/index.js';
import { CSP } from '../../../vite.config.js';
import { generated, stored, sha256, fileOf } from '../support/asset-fixtures.js';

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

  describe('parseRange (saf)', () => {
    const cases = [
      ['bytes=0-9,20-29', 1000, 'multi'],
    ];
    for (const [h, size, want] of cases) it(`parseRange(${JSON.stringify(h)}, ${size}) → ${JSON.stringify(want)}`, () => expect(parseRange(h, size)).toEqual(want));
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

  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('U-EL-ASSET-5 CSP ve özel şema kaydı (K32)', () => {
  const directives = Object.fromEntries(CSP.split(';').map((d) => d.trim()).filter(Boolean).map((d) => { const [name, ...tokens] = d.split(/\s+/); return [name, tokens]; }));

  it('K32 U-EL-ASSET-5 varlik: img-src, media-src, connect-src\'te (tam üç yönerge); script/style/font/worker/default\'ta YOK', () => {
    const withVarlik = Object.entries(directives).filter(([, t]) => t.includes('varlik:')).map(([n]) => n).sort();
    expect(withVarlik).toEqual(['connect-src', 'img-src', 'media-src']);
    expect(directives['script-src']).not.toContain('varlik:');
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

});
