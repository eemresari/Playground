// fake-idb.js: platform/assets-idb.js için en küçük sahte IndexedDB (açık, upgradeneeded, get/getKey/put). Bellekte;
// istekler asenkron (mikro görev) tamamlanır, gerçek IDBRequest gibi `onsuccess`/`onerror` sonradan atanabilir.
// Yeni bağımlılık yok (fake-indexeddb kullanılmaz).

/**
 * @param {{ failPut?: boolean, failOpen?: boolean }} [opts]
 * @returns {{ factory: object, stores: Map<string, Map<string, object>>, opens: number, puts: object[], opts: object }}
 */
export function createFakeIdb(opts = {}) {
  const dbs = new Map(); // ad → { version, stores: Map<ad, { keyPath, rows: Map }> }
  const state = { opens: 0, puts: [], opts };
  const later = (req, fn) => {
    queueMicrotask(() => {
      try {
        req.result = fn();
        req.onsuccess?.({ target: req });
      } catch (e) {
        req.error = e;
        req.onerror?.({ target: req });
      }
    });
    return req;
  };
  const makeStore = (def) => ({
    get: (id) => later({}, () => (def.rows.has(id) ? structuredCloneKeepBlob(def.rows.get(id)) : undefined)),
    getKey: (id) => later({}, () => (def.rows.has(id) ? id : undefined)),
    put: (rec) =>
      later({}, () => {
        if (state.opts.failPut) throw new Error('QuotaExceededError');
        state.puts.push(rec);
        def.rows.set(rec[def.keyPath], rec);
        return rec[def.keyPath];
      }),
  });
  const factory = {
    open(name, version) {
      state.opens += 1;
      const req = {};
      queueMicrotask(() => {
        if (state.opts.failOpen) {
          req.error = new Error('açılamadı');
          req.onerror?.({ target: req });
          return;
        }
        let rec = dbs.get(name);
        const fresh = !rec;
        if (fresh) dbs.set(name, (rec = { version, stores: new Map() }));
        const db = {
          objectStoreNames: { contains: (s) => rec.stores.has(s) },
          createObjectStore: (s, { keyPath }) => rec.stores.set(s, { keyPath, rows: new Map() }),
          transaction: (s) => ({ objectStore: () => makeStore(rec.stores.get(s)) }),
        };
        req.result = db;
        if (fresh) req.onupgradeneeded?.({ target: req });
        req.onsuccess?.({ target: req });
      });
      return req;
    },
  };
  return {
    factory,
    get opens() {
      return state.opens;
    },
    puts: state.puts,
    rows: (name, store) => dbs.get(name)?.stores.get(store)?.rows ?? new Map(),
    opts: state.opts,
  };
}

// Blob alanı yapısal kopyada korunur (Node'da Blob structuredClone'lanabilir; yine de kayıt aynen döner)
const structuredCloneKeepBlob = (rec) => ({ ...rec });
