// platform/assets-idb.js — varlık adaptörlerinin ortak parçaları (ADR-0020 §2, §6) ve tarayıcı deposu (IndexedDB).
// (1) `prepareImport`: iki adaptörün içe aktarma ön denetimi — içerik imzası + `accept` (core/assets checkKind), tür
//     sınırı (checkSize), görselde boyut ölçümü (createImageBitmap; ölçüm başarısızsa boyut bilinmiyor sayılır ve
//     içe aktarılır: imzası geçerli ama çözülemeyen dosya render'da `decode` + yer tutucu olur, F6b K30).
// (2) `openAssetDb`: IndexedDB üstünde küçük söz tabanlı sarmalayıcı; kayıt { id, kind, name, mime, bytes, blob }.
// (3) `createBrowserAssets`: tarayıcı adaptörünün `assets` yüzü (sha256 crypto.subtle, blob: URL önbelleği).
// Ortam nesneleri (indexedDB, subtle, URL, ölçüm) parametreyle değiştirilebilir: Vitest'te sahteleriyle sınanır.
import { config } from '../config.js';
import { assetError, AssetError, checkId, checkKind, checkSize, sanitizeName } from '../core/assets/index.js';

/**
 * Görselin piksel boyutu. Ölçülemezse (createImageBitmap yok ya da çözülemedi) null: içe aktarma sürer.
 * @param {Blob} file
 * @param {(b: Blob) => Promise<{ width: number, height: number, close?: () => void }>} [create]
 * @returns {Promise<{ width: number, height: number } | null>}
 */
export async function measureImage(file, create = globalThis.createImageBitmap?.bind(globalThis)) {
  if (typeof create !== 'function') return null;
  try {
    const bmp = await create(file);
    const out = { width: bmp.width, height: bmp.height };
    bmp.close?.();
    return out;
  } catch {
    return null;
  }
}

/** Bilinmeyen hatayı AssetError('io')'ya çevirir; AssetError olduğu gibi geçer. */
export function asAssetError(e, params = {}, assets = config.assets) {
  if (e instanceof AssetError) return e;
  return assetError('io', params, assets);
}

/**
 * İçe aktarma ön denetimi (iki adaptör de çağırır; Electron'da ana süreç imzayı ve boyutu yeniden denetler).
 * @param {Blob & { name?: string }} file
 * @param {{ accept?: string, browser?: boolean, assets?: object, measure?: (f: Blob) => Promise<{ width, height } | null> }} opts
 *   `accept` verilmezse (bırakma alanı) desteklenen her tür kabul edilir.
 * @returns {Promise<{ kind: string, mime: string, ext: string, name: string, bytes: number }>} ret: AssetError
 */
export async function prepareImport(file, { accept, browser = false, assets = config.assets, measure = measureImage } = {}) {
  const name = sanitizeName(file?.name, assets);
  if (!file || typeof file.slice !== 'function' || !Number.isFinite(file.size)) throw assetError('io', { name }, assets);
  if (accept !== undefined && !assets.kinds.includes(accept)) throw assetError('unsupported', { name }, assets);
  let head;
  try {
    head = new Uint8Array(await file.slice(0, assets.sniffBytes).arrayBuffer());
  } catch {
    throw assetError('io', { kind: accept, name }, assets);
  }
  const k = checkKind(head, { accept, name, assets });
  if (!k.ok) throw k.error;
  const tooBig = checkSize(k.kind, file.size, { browser, name, assets });
  if (tooBig) throw tooBig;
  if (k.kind === 'image') {
    const dim = await measure(file);
    const max = assets.image.maxDimension;
    if (dim && (dim.width > max || dim.height > max)) throw assetError('dimension', { kind: 'image', name, limit: max }, assets);
  }
  return { kind: k.kind, mime: k.mime, ext: k.ext, name, bytes: file.size };
}

/** Tarayıcı depolama kotası doldu mu (IndexedDB put / işlem hatası). */
export const isQuotaError = (e) => e?.name === 'QuotaExceededError' || e?.code === 22;

/** ArrayBuffer → küçük harf onaltılık. */
export function toHex(buf) {
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, '0');
  return s;
}

const req = (r) =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

/**
 * IndexedDB deposu: { get(id), has(id), put(record) }. Bağlantı ilk kullanımda açılır.
 * @param {{ idb?: IDBFactory, name: string, store: string, version: number }} opts config.assets.idb
 */
export function openAssetDb({ idb = globalThis.indexedDB, name, store, version }) {
  let dbp = null;
  const db = () => {
    if (!dbp) {
      if (!idb) return Promise.reject(new Error('IndexedDB yok'));
      const open = idb.open(name, version);
      open.onupgradeneeded = () => {
        const d = open.result;
        if (!d.objectStoreNames.contains(store)) d.createObjectStore(store, { keyPath: 'id' });
      };
      dbp = req(open).catch((e) => {
        dbp = null;
        throw e;
      });
    }
    return dbp;
  };
  const tx = async (mode, fn) => {
    const d = await db();
    return req(fn(d.transaction(store, mode).objectStore(store)));
  };
  return {
    get: (id) => tx('readonly', (s) => s.get(id)).then((r) => r ?? null),
    has: (id) => tx('readonly', (s) => s.getKey(id)).then((k) => k !== undefined),
    put: (record) => tx('readwrite', (s) => s.put(record)),
  };
}

/**
 * Tarayıcı adaptörünün `assets` yüzü (ADR-0020 §2–§3). Depo projeden bağımsız; çöp toplama yok.
 * @param {object} [env]
 * @param {{ get, has, put }} [env.db] depo (varsayılan IndexedDB, config.assets.idb)
 * @param {IDBFactory} [env.idb]
 * @param {SubtleCrypto} [env.subtle]
 * @param {typeof URL} [env.url] createObjectURL / revokeObjectURL
 * @param {(f: Blob) => Promise<{ width, height } | null>} [env.measure]
 * @param {object} [env.assets] config.assets
 */
export function createBrowserAssets({
  db = null,
  idb = globalThis.indexedDB,
  subtle = globalThis.crypto?.subtle,
  url = globalThis.URL,
  measure = measureImage,
  assets = config.assets,
} = {}) {
  const store = db ?? openAssetDb({ idb, ...assets.idb });
  /** @type {Map<string, Promise<string|null>>} kimlik → blob: URL sözü */
  const urls = new Map();

  function release(id) {
    const p = urls.get(id);
    if (!p) return;
    urls.delete(id);
    p.then((u) => {
      if (u) url.revokeObjectURL(u);
    });
  }

  return {
    /**
     * @param {Blob & { name?: string }} file
     * @param {{ accept?: string, onProgress?: (f: number) => void }} [opts]
     * @returns {Promise<{ id, kind, name, mime, bytes }>} ret: AssetError { code, message }
     */
    import: async function importAsset(file, { accept, onProgress } = {}) {
      const p = await prepareImport(file, { accept, browser: true, assets, measure });
      const progress = (f) => {
        try {
          onProgress?.(f);
        } catch {
          /* ilerleme geri çağrısı içe aktarmayı bozmaz */
        }
      };
      progress(0);
      try {
        // Karma için tampon tek kopya; saklanan blob dosyanın dilimi (yeniden kopyalanmaz: tepe bellek ~1×)
        let buf = await file.arrayBuffer();
        if (buf.byteLength !== p.bytes) throw new Error('boyut değişti');
        progress(0.5);
        const id = toHex(await subtle.digest('SHA-256', buf));
        buf = null;
        if (!(await store.has(id))) {
          const blob = file.slice(0, p.bytes, p.mime);
          try {
            await store.put({ id, kind: p.kind, name: p.name, mime: p.mime, bytes: p.bytes, blob });
          } catch (e) {
            if (isQuotaError(e)) throw assetError('io', { kind: p.kind, name: p.name, key: 'quota' }, assets);
            throw e;
          }
        }
        progress(1);
        return { id, kind: p.kind, name: p.name, mime: p.mime, bytes: p.bytes };
      } catch (e) {
        throw asAssetError(e, { kind: p.kind, name: p.name }, assets);
      }
    },

    /** Depoda bulunan kimlikler (geçersiz kimlik yok sayılır). */
    async has(ids) {
      const list = [...new Set(Array.isArray(ids) ? ids : [])].filter((id) => checkId(id, assets));
      const found = await Promise.all(list.map((id) => store.has(id).catch(() => false)));
      return list.filter((_, i) => found[i]);
    },

    /** blob: URL (önbellekli); depoda yoksa null. */
    url(id) {
      if (!checkId(id, assets)) return Promise.resolve(null);
      let p = urls.get(id);
      if (!p) {
        p = store
          .get(id)
          .then((rec) => (rec?.blob ? url.createObjectURL(rec.blob) : null))
          .catch(() => null);
        urls.set(id, p);
        // Bulunamayanı önbellekte tutma: sonradan içe aktarılınca çözülsün
        p.then((u) => {
          if (u === null && urls.get(id) === p) urls.delete(id);
        });
      }
      return p;
    },

    /** blob: URL'yi bırakır (sonraki url() yenisini üretir). */
    release,

    /** Tüm blob: URL'leri bırakır (proje yüklemesinde; T16 çağırır). */
    releaseAll() {
      for (const id of [...urls.keys()]) release(id);
    },
  };
}
