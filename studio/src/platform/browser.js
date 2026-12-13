// platform/browser.js — tarayıcı adaptörü (ADR-0016 §3). Otomatik kayıt localStorage'da (tek anahtar, config);
// Aç = <input type=file>, Kaydet = indirme (Blob); notify konsola. Varlıklar IndexedDB + blob: (assets-idb.js, ADR-0020).
// Ortam nesneleri (storage, document, URL, console) parametreyle değiştirilebilir: Vitest'te sahteleriyle sınanır.
import { config } from '../config.js';
import { createBrowserAssets } from './assets-idb.js';
import { createSettings } from './settings.js';

/** Dosya adından görünen ad: `.studyo` uzantısı atılır. */
export function nameFromFile(fileName, ext) {
  const suffix = `.${ext}`;
  return fileName.toLowerCase().endsWith(suffix) ? fileName.slice(0, -suffix.length) : fileName;
}

/** İndirme adı: yol ayırıcıları ve yasak karakterler boşluk; boşsa varsayılan; uzantı eklenir. */
export function downloadName(name, { defaultName, extension, nameMaxLength }) {
  // eslint-disable-next-line no-control-regex
  let s = String(name ?? '').replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/^[. ]+/, '').replace(/[. ]+$/, '');
  s = [...s].slice(0, nameMaxLength).join('').trim() || defaultName;
  return `${s}.${extension}`;
}

/**
 * Kapanışta kaydedilmemiş değişiklik uyarısı (F9 T40, K72): kirliyse `beforeunload` iptal edilir, tarayıcı kendi
 * "Sayfadan ayrılınsın mı?" diyaloğunu gösterir (metin özelleştirilemez). Yalnız tarayıcıda bağlanır: Electron'da
 * kapanış onayı ana süreçte (`close` olayı); renderer'da beforeunload kapanışı sessizce engellerdi.
 * @param {{ addEventListener: Function, removeEventListener: Function } | null | undefined} target pencere
 * @param {() => boolean} isDirty eşzamanlı kirli denetimi (ör. tracker.check)
 * @returns {() => void} dinleyiciyi kaldırır
 */
export function bindUnloadGuard(target, isDirty) {
  const onBeforeUnload = (e) => {
    let dirty = false;
    try {
      dirty = Boolean(isDirty());
    } catch {
      dirty = false; // denetim hatası kapanışı kilitlemesin
    }
    if (!dirty) return;
    e.preventDefault();
    e.returnValue = ''; // eski tarayıcılar
  };
  target?.addEventListener('beforeunload', onBeforeUnload);
  return () => target?.removeEventListener('beforeunload', onBeforeUnload);
}

/**
 * @param {object} [env]
 * @param {Storage} [env.storage] localStorage
 * @param {Document} [env.document]
 * @param {typeof URL} [env.url] createObjectURL/revokeObjectURL
 * @param {Console} [env.console]
 * @param {object} [env.target] pagehide / visibilitychange dinleyicilerinin bağlandığı pencere
 * @param {object} [env.cfg] config (varsayılan src/config.js)
 * @param {(message: string) => boolean} [env.confirm] window.confirm (kaydedilmemiş değişiklik onayı)
 * @param {object} [env.assets] varlık yüzü (varsayılan createBrowserAssets: IndexedDB, crypto.subtle, blob: URL)
 */
export function createBrowserPlatform({
  storage = globalThis.localStorage,
  document: doc = globalThis.document,
  url = globalThis.URL,
  console: out = globalThis.console,
  target = globalThis.window,
  cfg = config,
  confirm = globalThis.confirm?.bind(globalThis),
  assets = null,
} = {}) {
  const key = cfg.autosave.storageKey;
  const corruptKey = `${key}.bozuk`;
  const { extension: ext, maxBytes } = cfg.project;

  const autosave = {
    async read() {
      return storage.getItem(key);
    },
    async write(text) {
      try {
        storage.setItem(key, text);
      } catch (e) {
        throw new Error(`Otomatik kayıt yazılamadı (tarayıcı depolaması dolu olabilir): ${e.message}`);
      }
    },
    /** Eşzamanlı (sayfa kapanırken). Hata yutulur, konsola yazılır. */
    flush(text) {
      try {
        storage.setItem(key, text);
      } catch (e) {
        out.error('[studio] otomatik kayıt boşaltılamadı:', e);
      }
    },
    /**
     * Bozuk metin ayrı anahtara taşınır (yalnız sonuncusu; depolama sınırı); otomatik kayıt yuvası boşalır
     * (Electron'daki rename ile aynı sonuç: sonraki açılış bozuk kaydı yeniden denemez).
     */
    async keepCorrupt(text) {
      try {
        storage.setItem(corruptKey, text);
        if (storage.getItem(key) === text) storage.removeItem(key);
        out.warn(`[studio] bozuk otomatik kayıt "${corruptKey}" anahtarına taşındı`);
      } catch (e) {
        out.warn('[studio] bozuk otomatik kayıt saklanamadı:', e);
      }
    },
  };

  const project = {
    /**
     * Dosya seçici. Kullanıcı jesti içinde çağrılmalı (kısayol/menü). İptal → null. Büyük dosya → hata.
     * @returns {Promise<{ name: string, text: string } | null>}
     */
    open() {
      return new Promise((resolve, reject) => {
        const input = doc.createElement('input');
        input.type = 'file';
        input.accept = `.${ext}`;
        input.addEventListener(
          'change',
          async () => {
            const file = input.files?.[0];
            if (!file) return resolve(null);
            if (file.size > maxBytes) return reject(new Error(`Dosya çok büyük (sınır ${maxBytes} bayt).`));
            try {
              resolve({ name: nameFromFile(file.name, ext), text: await file.text() });
            } catch (e) {
              reject(new Error(`Dosya okunamadı: ${e.message}`));
            }
          },
          { once: true },
        );
        input.addEventListener('cancel', () => resolve(null), { once: true });
        input.click();
      });
    },
    /**
     * İndirme. Tarayıcı son adı bildirmez: dönen ad önerilen addır. `as` tarayıcıda farksız (her kayıt indirme).
     * @returns {Promise<{ name: string } | null>}
     */
    async save(text, { suggestedName } = {}) {
      const fileName = downloadName(suggestedName, cfg.project);
      const blob = new Blob([text], { type: 'application/json' });
      const href = url.createObjectURL(blob);
      const a = doc.createElement('a');
      a.href = href;
      a.download = fileName;
      a.rel = 'noopener';
      a.click();
      setTimeout(() => url.revokeObjectURL(href));
      return { name: nameFromFile(fileName, ext) };
    },
    /** Son projeler: tarayıcıda dosya yolu tutulmaz → her zaman boş. */
    async recent() {
      return [];
    },
    /** Tarayıcıda son proje açılamaz (yol yok). */
    async openRecent() {
      throw new Error('Tarayıcıda son projeler açılamaz.');
    },
    /** Proje kütüphanesi yalnız masaüstünde (ADR-0039): tarayıcıda ad aynen döner (sıra eki yok). */
    async nextName(base) {
      return { name: String(base ?? '') };
    },
    /** Tarayıcıda proje dosyası yaratılmaz. */
    async create() {
      return null;
    },
    /** Tarayıcıda yeniden adlandırılacak dosya yok. */
    async rename() {
      return { renamed: false };
    },
    /** Yeni proje: tarayıcıda tutulan dosya yolu yok. */
    async reset() {},
    /** Açılan proje yüklendi: tarayıcıda tutulan dosya yolu yok. */
    async opened() {},
  };

  return {
    kind: 'browser',
    autosave,
    project,
    /**
     * Varlık deposu (ADR-0020 §2): import(file, { accept, onProgress? }) → künye · has(ids) · url(id) → blob: URL ·
     * release(id) · releaseAll(). Video sınırı tarayıcıda düşük (tüm tampon karıştırılır).
     */
    assets: assets ?? createBrowserAssets({ url, assets: cfg.assets }),
    notify(level, message) {
      const fn = level === 'error' ? out.error : level === 'warn' ? out.warn : out.info;
      fn.call(out, `[studio] ${message}`);
    },
    /** Kullanıcı ayarları (localStorage, JSON). Proje dosyası değil. */
    settings: createSettings({ storage, console: out }),
    /**
     * Kaydedilmemiş değişiklik onayı. Tarayıcıda yalnız Tamam/İptal var (Kaydet seçeneği yok): Tamam = 'discard',
     * İptal = 'cancel'. confirm yoksa (kullanılamıyorsa) güvenli yol: 'cancel'.
     * @returns {Promise<'save'|'discard'|'cancel'>}
     */
    async confirmUnsaved({ name } = {}) {
      if (typeof confirm !== 'function') return 'cancel';
      const label = String(name ?? '').trim() || cfg.project.defaultName;
      return confirm(`"${label}" projesinde kaydedilmemiş değişiklikler var. Değişiklikler atılsın mı?`) ? 'discard' : 'cancel';
    },
    /** Lirik (ADR-0041): Spotify/LRCLIB erişimi yalnız Electron ana sürecinde; tarayıcıda hepsi 'unsupported'. */
    lyrics: {
      nowPlaying: async () => ({ state: 'unsupported' }),
      get: async () => ({ status: 'unsupported' }),
      cacheInfo: async () => ({ files: 0, bytes: 0 }),
      cacheClear: async () => ({ files: 0, bytes: 0 }),
    },
    /** Projektör ekranı seçimi yalnız masaüstü uygulamada (Electron); tarayıcıda yok. */
    displays: null,
    /** Belge "değişti" işareti: tarayıcıda yok (başlığı arayüz gösterir). */
    setDirty() {},
    /**
     * Sayfa kapanırken/gizlenirken çağrılacak işlev (otomatik kayıt boşaltma). Dönüş: aboneliği kaldırır.
     * @param {() => void} fn
     */
    onBeforeClose(fn) {
      const onHide = () => fn();
      const onVis = () => {
        if (doc.visibilityState === 'hidden') fn();
      };
      target?.addEventListener('pagehide', onHide);
      doc?.addEventListener('visibilitychange', onVis);
      return () => {
        target?.removeEventListener('pagehide', onHide);
        doc?.removeEventListener('visibilitychange', onVis);
      };
    },
  };
}
