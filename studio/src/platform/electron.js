// platform/electron.js — Electron adaptörü (ADR-0016 §3). Native yetenekler preload'un açtığı window.studioHost
// üzerinden ana süreçtedir: otomatik kayıt userData/projeler/ altında atomik yazım, aç/kaydet native diyalog.
// Renderer dosya yolu görmez/göndermez. studioHost yanıtları { ok, value } | { ok: false, error } → burada açılır.
// Kullanıcı ayarları renderer'ın localStorage'ıdır (studio://app origin'i kalıcı), ana sürece gitmez.
// Varlıklar (ADR-0020 §2–§3): File parçalar halinde (config.assets.chunkBytes) ana sürece akar; ana süreç
// userData/varliklar/<sha256>.<uzantı>'ya yazar, renderer varlik://depo/<sha256> ile okur (yol yok).
import { config } from '../config.js';
import { assetError, checkId } from '../core/assets/index.js';
import { asAssetError, measureImage, prepareImport } from './assets-idb.js';
import { createSettings } from './settings.js';

/** Ana sürecin kapanışta gönderdiği komut (electron/config.js close.flushCommand ile aynı). */
export const FLUSH_COMMAND = 'flush';

/** studioHost yanıtını açar: başarı → değer, hata → Error (Türkçe mesaj). */
export function unwrap(res) {
  if (res && res.ok === true) return res.value;
  throw new Error(res?.error || 'Masaüstü kabuğu yanıt vermedi.');
}

/**
 * Varlık yanıtını açar: başarı → değer; hata → AssetError (ana sürecin kodu, metin renderer'da config'ten).
 * @param {{ ok: boolean, value?: any, code?: string, error?: string }} res
 * @param {{ kind?: string, name?: string }} params ileti yer tutucuları
 */
export function unwrapAsset(res, params = {}, assets = config.assets) {
  if (res && res.ok === true) return res.value;
  const code = ['unsupported', 'too-large', 'busy', 'io', 'dimension'].includes(res?.code) ? res.code : 'io';
  throw assetError(code, params, assets);
}

/**
 * Electron adaptörünün `assets` yüzü.
 * @param {object} host window.studioHost
 * @param {{ assets?: object, measure?: (f: Blob) => Promise<{ width, height } | null> }} [opts]
 */
export function createElectronAssets(host, { assets = config.assets, measure = measureImage } = {}) {
  const { scheme, host: storeHost } = assets.protocol;
  const has = async (ids) => {
    const list = [...new Set(Array.isArray(ids) ? ids : [])].filter((id) => checkId(id, assets));
    if (list.length === 0 || typeof host.assetHas !== 'function') return [];
    const res = await host.assetHas(list);
    return res && res.ok === true && Array.isArray(res.value) ? res.value : [];
  };
  return {
    /**
     * @param {Blob & { name?: string }} file
     * @param {{ accept?: string, onProgress?: (f: number) => void }} [opts]
     * @returns {Promise<{ id, kind, name, mime, bytes }>} ret: AssetError { code, message }
     */
    import: async function importAsset(file, { accept, onProgress } = {}) {
      const p = await prepareImport(file, { accept, browser: false, assets, measure });
      const params = { kind: p.kind, name: p.name };
      const progress = (f) => {
        try {
          onProgress?.(f);
        } catch {
          /* ilerleme geri çağrısı içe aktarmayı bozmaz */
        }
      };
      let session = null;
      try {
        ({ session } = unwrapAsset(await host.assetImportBegin({ kind: p.kind, name: p.name, bytes: p.bytes }), params, assets));
        progress(0);
        const step = assets.chunkBytes;
        for (let off = 0; off < p.bytes; off += step) {
          const part = new Uint8Array(await file.slice(off, Math.min(off + step, p.bytes)).arrayBuffer());
          if (part.byteLength === 0) throw assetError('io', params, assets); // dosya içe aktarma sırasında küçüldü
          unwrapAsset(await host.assetImportChunk(session, part), params, assets);
          progress(Math.min(1, (off + part.byteLength) / p.bytes));
        }
        const meta = unwrapAsset(await host.assetImportEnd(session), params, assets);
        session = null;
        return { id: meta.id, kind: meta.kind, name: meta.name, mime: meta.mime, bytes: meta.bytes };
      } catch (e) {
        if (session !== null) Promise.resolve(host.assetImportAbort?.(session)).catch(() => {});
        throw asAssetError(e, params, assets);
      }
    },
    /** Depoda bulunan kimlikler. */
    has,
    /** varlik://depo/<id> (yalnız depoda varsa; yoksa null). */
    async url(id) {
      if (!checkId(id, assets)) return null;
      const found = await has([id]).catch(() => []);
      return found.includes(id) ? `${scheme}://${storeHost}/${id}` : null;
    },
    /** Electron'da bırakılacak kaynak yok (protokol akışı). */
    release() {},
    releaseAll() {},
  };
}

/**
 * @param {object} host window.studioHost
 * @param {object} [env]
 * @param {Console} [env.console]
 * @param {object} [env.target] pagehide dinleyicisinin bağlandığı pencere (yeniden yükleme)
 * @param {Storage} [env.storage] ayarlar için localStorage
 */
export function createElectronPlatform(
  host,
  { console: out = globalThis.console, target = globalThis.window, storage = globalThis.localStorage } = {},
) {
  const closeHandlers = new Set();
  const runClose = () => {
    for (const fn of closeHandlers) {
      try {
        fn();
      } catch (e) {
        out.error('[studio] kapanış işleyicisi:', e);
      }
    }
  };
  // Ana süreç pencereyi kapatmadan önce 'flush' gönderir ve bu işlev bitene dek (zaman aşımına kadar) bekler.
  host.onCommand((name) => {
    if (name === FLUSH_COMMAND) runClose();
  });

  return {
    kind: 'electron',
    /**
     * Varlık deposu (ADR-0020 §2): import(file, { accept, onProgress? }) → künye · has(ids) · url(id) →
     * varlik://depo/<id> · release(id) · releaseAll() (ikisi de işlemsiz).
     */
    assets: createElectronAssets(host),
    autosave: {
      read: async () => unwrap(await host.autosaveRead()),
      write: async (text) => {
        unwrap(await host.autosaveWrite(text));
      },
      /** Eşzamanlı (sendSync): dönüşte dosya yazılmıştır. Hata yutulur, konsola yazılır. */
      flush(text) {
        try {
          unwrap(host.autosaveFlush(text));
        } catch (e) {
          out.error('[studio] otomatik kayıt boşaltılamadı:', e);
        }
      },
      keepCorrupt: async (text) => {
        unwrap(await host.autosaveKeepCorrupt(text));
      },
    },
    project: {
      /**
       * Native aç diyaloğu. İptal → null. `token` opak: dosya yolu değildir; yükleme başarılıysa `opened(picked)`.
       * @returns {Promise<{ name, text, token } | null>}
       */
      open: async () => unwrap(await host.projectOpen()),
      /**
       * Açılan proje yüklendi: ana süreç dosyanın yolunu "mevcut proje" yapar (sonraki Kaydet diyalogsuz oraya).
       * Çağrılmazsa (ayrıştırma/yükleme hatası) önceki mevcut proje yolu değişmez.
       */
      opened: async (picked) => {
        if (picked && typeof picked.token === 'string') unwrap(await host.projectOpened(picked.token));
      },
      /**
       * Kaydet: dosyası olan projede aynı dosyaya, yoksa ya da `as` ise native diyalog. İptal → null.
       * @returns {Promise<{ name } | null>}
       */
      save: async (text, { as = false, suggestedName = '' } = {}) =>
        unwrap(await host.projectSave(text, { as, suggestedName })),
      /**
       * Son projeler (ADR-0034 §6): var olan dosyalar, en yeni başta.
       * @returns {Promise<Array<{ path: string, name: string, tur: string, at: number, current?: boolean }>>}
       */
      recent: async () => {
        if (typeof host.projectRecent !== 'function') return [];
        const v = unwrap(await host.projectRecent());
        return Array.isArray(v) ? v : [];
      },
      /**
       * Listedeki yolu açar; dönüş `open()` ile aynı ({ name, text, token }); yükleme sonrası `opened(picked)` çağrılır.
       * Listede olmayan yol → hata (Error).
       * @param {string} path
       * @returns {Promise<{ name, text, token }>}
       */
      openRecent: async (path) => unwrap(await host.projectOpenRecent(path)),
      /**
       * Açılışta otomatik kayıt bağı (ADR-0036): bağlı proje dosyası duruyorsa o dosya mevcut proje olur ve
       * `{ name, text, newer }` döner (yol dönmez; newer: dosya yuvadan yeni); bağ yok → null; bağ vardı ama dosya yok/okunamaz → `{ lost: true }` (yol yok). Eski preload'da işlev yoksa null.
       * @returns {Promise<{ name: string, text: string, newer: boolean } | { lost: true } | null>}
       */
      link: async () => {
        if (typeof host.projectLink !== 'function') return null;
        return unwrap(await host.projectLink()) ?? null;
      },
      /**
       * Mevcut proje dosyasına sessiz (diyalogsuz) yazım. Dönüş `{ status }`: 'written' · 'nofile' (mevcut dosya yok,
       * `skipped: true`) · 'lost' (dosya diskte yok, bağ düştü, yeniden yaratılmadı; `lost: true`). Hata → reddedilir.
       * @param {string} text
       * @returns {Promise<{ status: 'written'|'nofile'|'lost', skipped?: boolean, lost?: boolean }>}
       */
      autoWrite: async (text) => unwrap(await host.projectAutoWrite(text)),
      /**
       * Proje kütüphanesi (ADR-0039): kütüphanede çakışmayan en küçük boş "<base> N" adı. Yanıt `{ name }`; hata → Error.
       * Eski preload'da işlev yoksa `{ name: base }`.
       * @param {string} base
       * @returns {Promise<{ name: string }>}
       */
      nextName: async (base) => {
        if (typeof host.projectNextName !== 'function') return { name: String(base ?? '') };
        return unwrap(await host.projectNextName(base));
      },
      /**
       * Kütüphanede yeni proje dosyası yaratır ve mevcut proje yapar (ad çakışırsa sıra eki; yol dönmez). Hata → Error.
       * Eski preload'da işlev yoksa null.
       * @param {string} text
       * @param {{ suggestedName?: string }} [opts]
       * @returns {Promise<{ name: string } | null>}
       */
      create: async (text, { suggestedName = '' } = {}) => {
        if (typeof host.projectCreate !== 'function') return null;
        return unwrap(await host.projectCreate(text, { suggestedName }));
      },
      /**
       * Mevcut proje dosyası kütüphane klasöründeyse dosya adını `name`'e çevirir (çakışmada sıra eki). Klasör dışı
       * dosya ya da mevcut proje yoksa `{ renamed: false }`. Hata → Error.
       * @param {string} name
       * @returns {Promise<{ renamed: boolean, name?: string }>}
       */
      rename: async (name) => {
        if (typeof host.projectRename !== 'function') return { renamed: false };
        return unwrap(await host.projectRename(name));
      },
      /** Yeni proje: ana süreç son kaydedilen yolu unutur (sonraki Kaydet diyalog açar). */
      reset: async () => {
        unwrap(await host.projectReset());
      },
    },
    notify(level, message) {
      const fn = level === 'error' ? out.error : level === 'warn' ? out.warn : out.info;
      fn.call(out, `[studio] ${message}`);
      Promise.resolve(host.notify(level, message)).catch(() => {});
    },
    /** Kullanıcı ayarları (localStorage, JSON). Proje dosyası değil. */
    settings: createSettings({ storage, console: out }),
    /**
     * Projektör ekranı (F8b2 T25b): list() → [{ id, label, width, height, primary, active }] · select(id) → { ok }
     * (kimlik listede yoksa ya da hata → { ok: false }; fırlatmaz) · onChange(fn) → aboneliği kaldırır (ekran
     * eklendi/çıkarıldı/etkin ekran değişti; fn listeyi list() ile yeniden okur).
     */
    displays: {
      list: async () => {
        const v = unwrap(await host.displaysList());
        return Array.isArray(v) ? v : [];
      },
      select: async (id) => {
        try {
          unwrap(await host.projectorDisplaySet(id));
          return { ok: true };
        } catch {
          return { ok: false };
        }
      },
      onChange: (fn) => (typeof host.onDisplaysChanged === 'function' ? host.onDisplaysChanged(fn) : () => {}),
    },
    /**
     * Lirik (ADR-0041; yalnız Electron): ağ ve Spotify erişimi ana süreçte, yol yok. Hata → durum nesnesi (fırlatmaz).
     * nowPlaying() → { state: 'playing'|'paused'|'stopped'|'notRunning'|'denied'|'unsupported'|'error', track?, positionMs? } ·
     * get(track) → { status: 'ready'|'none'|'instrumental'|'offline'|'unsupported'|'error', synced?, plain? } (ham LRC) ·
     * cacheInfo() → { files, bytes } · cacheClear() → { files: 0, bytes: 0 }.
     */
    lyrics: {
      nowPlaying: async () => {
        try {
          return unwrap(await host.lyricsNowPlaying());
        } catch {
          return { state: 'error' };
        }
      },
      get: async (track) => {
        try {
          return unwrap(await host.lyricsGet(track));
        } catch {
          return { status: 'error' };
        }
      },
      cacheInfo: async () => {
        try {
          return unwrap(await host.lyricsCache());
        } catch {
          return { files: 0, bytes: 0 };
        }
      },
      cacheClear: async () => {
        try {
          return unwrap(await host.lyricsCacheClear());
        } catch {
          return { files: 0, bytes: 0 };
        }
      },
    },
    /**
     * Kaydedilmemiş değişiklik onayı: ana süreçte yerel diyalog (Kaydet / Kaydetme / Vazgeç). Hata → 'cancel'
     * (belirsizlikte çalışma kaybedilmez).
     * @returns {Promise<'save'|'discard'|'cancel'>}
     */
    async confirmUnsaved({ name } = {}) {
      try {
        const v = unwrap(await host.confirmUnsaved(String(name ?? '')));
        return v === 'save' || v === 'discard' ? v : 'cancel';
      } catch (e) {
        out.error('[studio] onay diyaloğu açılamadı:', e);
        return 'cancel';
      }
    },
    /** Belge "değişti" işareti (macOS pencere noktası). Hata yutulur. */
    setDirty(dirty) {
      Promise.resolve(host.setDocumentEdited?.(Boolean(dirty))).catch(() => {});
    },
    /**
     * Pencere kapanırken (ana süreç 'flush' komutu) ya da sayfa yeniden yüklenirken (pagehide) çağrılır.
     * @param {() => void} fn eşzamanlı olmalı (autosave.flush)
     * @returns {() => void} aboneliği kaldırır
     */
    onBeforeClose(fn) {
      closeHandlers.add(fn);
      const onHide = () => {
        try {
          fn();
        } catch (e) {
          out.error('[studio] kapanış işleyicisi:', e);
        }
      };
      target?.addEventListener('pagehide', onHide);
      return () => {
        closeHandlers.delete(fn);
        target?.removeEventListener('pagehide', onHide);
      };
    },
  };
}
