// autosave.js: otomatik kayıt zamanlayıcısı (ADR-0017 §5). Saf: three/DOM/platform yok; platform enjekte edilir.
//
// Store'a abone olur; son değişiklikten `autosave.delayMs` sonra kanonik metni `platform.autosave.write`'a verir
// (art arda değişiklikler tek yazım; yazımlar sıralı). `flush()` bekleyen yazımı hemen, eşzamanlı
// `platform.autosave.flush(text)` ile yapar (kapanış/sayfa gizlenirken). `restore()` açılışta kaydı okur:
// geçerliyse yükler (geçmiş boş, yazma tetiklemez); geçersizse metni `keepCorrupt` ile saklar, boş proje açar,
// `notify('warn')`. Kullanıcının açtığı dosyanın üstüne yazmaz: yalnız platformun otomatik kayıt yuvasına yazar.
// Sıra: her yazım bir sıra numarası alır; kuyrukta bekleyen eski yazım, sonradan verilen (yazım ya da flush)
// varsa atlanır → eski metin yenisinin üstüne yazılmaz. Yazım hatasından sonra flush zamanlayıcı olmasa da yazar.
import { config as defaultConfig } from '../../config.js';
import { serialize, parse } from './file.js';

const defaultTimers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (t) => globalThis.clearTimeout(t),
};

/**
 * @param {{ store: object, platform: { autosave: { read, write, flush, keepCorrupt }, notify?: Function },
 *   registry?: any, config?: object, migrations?: object, timers?: { setTimeout, clearTimeout } }} opts
 *   registry: verilmezse store.registry. timers: testte sahte zamanlayıcı (varsayılan çağrı anında globalThis).
 * @returns {{ restore(): Promise<object>, flush(): boolean, dispose(): void, readonly pending: boolean,
 *   readonly idle: Promise<void> }}
 */
export function createAutosave({ store, platform, registry, config = defaultConfig, migrations, timers = defaultTimers }) {
  const fileOpts = { registry: registry ?? store.registry, config, migrations };
  const delayMs = config.autosave.delayMs;
  let timer = null;
  let restoring = false;
  let lastText = null; // en son platforma verilen metin (aynı içerik yeniden yazılmaz); hata sonrası null
  let seq = 0; // son verilen yazımın sıra numarası (kuyruktaki eski yazımlar atlanır)
  let queue = Promise.resolve();
  let failing = false;

  const notify = (level, message) => {
    try {
      platform.notify?.(level, message);
    } catch (err) {
      console.warn('[otomatik kayıt] bildirim gösterilemedi', err);
    }
  };

  const currentText = () => serialize(store.state, fileOpts);

  function write() {
    const text = currentText();
    if (text === lastText) return;
    lastText = text;
    const mine = ++seq;
    queue = queue
      .then(() => {
        if (mine !== seq) return; // daha yeni bir yazım/flush verildi: eski metin yazılmaz
        return platform.autosave.write(text);
      })
      .then(
        () => {
          if (mine === seq) failing = false;
        },
        (err) => {
          if (mine === seq) lastText = null; // sonraki değişiklikte ya da flush'ta yeniden denensin
          console.warn('[otomatik kayıt] yazılamadı', err);
          if (!failing) notify('warn', 'Otomatik kayıt yazılamadı; değişiklikler kaybolabilir.');
          failing = true;
        },
      );
  }

  function schedule() {
    if (timer !== null) timers.clearTimeout(timer);
    timer = timers.setTimeout(() => {
      timer = null;
      write();
    }, delayMs);
  }

  const unsubscribe = store.subscribe(() => {
    if (!restoring) schedule();
  });

  function loadQuietly(state) {
    restoring = true;
    try {
      return store.load(state);
    } finally {
      restoring = false;
    }
  }

  return {
    get pending() {
      return timer !== null;
    },
    /** Sıradaki asenkron yazımlar bitince çözülür (test ve kapanış için). */
    get idle() {
      return queue;
    },

    /**
     * Açılışta kaydı geri yükler.
     * @returns {Promise<{ restored: boolean, warnings?: object[], corrupt?: boolean, error?: object }>}
     */
    async restore() {
      let text;
      try {
        text = await platform.autosave.read();
      } catch (err) {
        console.warn('[otomatik kayıt] okunamadı', err);
        notify('warn', 'Otomatik kayıt okunamadı; boş proje açıldı.');
        return { restored: false };
      }
      if (text === null || text === undefined || text === '') return { restored: false };
      const r = parse(text, fileOpts);
      if (r.ok) {
        const loaded = loadQuietly(r.state);
        if (loaded.ok) {
          lastText = currentText();
          if (r.warnings.length) notify('warn', `Otomatik kayıt açıldı, ${r.warnings.length} uyarı: ${r.warnings[0].message}`);
          return { restored: true, warnings: r.warnings };
        }
        r.error = loaded.error;
      }
      try {
        await platform.autosave.keepCorrupt(text);
      } catch (err) {
        console.warn('[otomatik kayıt] bozuk kayıt saklanamadı', err);
      }
      loadQuietly(store.emptyState());
      notify('warn', `Otomatik kayıt açılamadı (${r.error.message}); kayıt ayrı saklandı, boş proje açıldı.`);
      return { restored: false, corrupt: true, error: r.error };
    },

    /**
     * Bekleyen yazımı hemen ve eşzamanlı yapar. Yazdıysa true. Zamanlayıcı beklemese de son yazım başarısızsa
     * (lastText null) son durumu yazar; kuyruktaki eski eşzamansız yazımlar bundan sonra atlanır.
     */
    flush() {
      const due = timer !== null || failing; // bekleyen değişiklik ya da başarısız kalmış son yazım
      if (timer !== null) timers.clearTimeout(timer);
      timer = null;
      if (!due) return false;
      const text = currentText();
      if (text === lastText) return false;
      lastText = text;
      seq++;
      try {
        platform.autosave.flush(text);
        failing = false;
        return true;
      } catch (err) {
        lastText = null;
        failing = true;
        console.warn('[otomatik kayıt] flush başarısız', err);
        return false;
      }
    },

    /** Aboneliği ve bekleyen zamanlayıcıyı bırakır (yazmaz; önce flush çağrılmalı). */
    dispose() {
      unsubscribe();
      if (timer !== null) timers.clearTimeout(timer);
      timer = null;
    },
  };
}
