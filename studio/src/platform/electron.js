// platform/electron.js — Electron adaptörü (ADR-0016 §3). Native yetenekler preload'un açtığı window.studioHost
// üzerinden ana süreçtedir: otomatik kayıt userData/projeler/ altında atomik yazım, aç/kaydet native diyalog.
// Renderer dosya yolu görmez/göndermez. studioHost yanıtları { ok, value } | { ok: false, error } → burada açılır.
// Kullanıcı ayarları renderer'ın localStorage'ıdır (studio://app origin'i kalıcı), ana sürece gitmez.
import { createSettings } from './settings.js';

/** Ana sürecin kapanışta gönderdiği komut (electron/config.js close.flushCommand ile aynı). */
export const FLUSH_COMMAND = 'flush';

/** studioHost yanıtını açar: başarı → değer, hata → Error (Türkçe mesaj). */
export function unwrap(res) {
  if (res && res.ok === true) return res.value;
  throw new Error(res?.error || 'Masaüstü kabuğu yanıt vermedi.');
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
