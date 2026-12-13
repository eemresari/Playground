// file-autosave.js: dosyası olan projeyi otomatik dosyaya yazma zamanlayıcısı (ADR-0036 §3, §5). Saf: three/DOM/platform yok;
// yazım (`write`), koşullar ve zamanlayıcı enjekte edilir. Kurtarma yuvası (autosave.js) ayrıdır; bu modül yuvaya dokunmaz.
//
// Store değişince `delayMs` debounce (her değişim zamanlayıcıyı sıfırlar). Zamanı gelince: `enabled()` true, `paused()` false
// (Canlı) ve (varsa) `needed()` true ise tek yazım yapılır; koşul sağlanmıyorsa değişiklik "bekliyor" kalır (kaybolmaz),
// `kick()` (Canlı çıkışı, ayar açılışı) bekleyeni hemen yazar. Aynı anda tek yazım uçuşta: yazım sürerken gelen değişiklik
// bitince sıradaki yazıma kalır. Başarıda `onWritten(yazılanDurum)` (tracker.markClean); `{ lost }` → `onLost()` ve bekleyen
// bırakılır; `{ skipped }` (bağ yok) → sessizce bırakılır; hata/ret → console.warn, sonraki değişikliğe kadar yeniden denenmez.
// `cancel()` (Yeni/Aç/Bırak, store.load öncesi): bekleyeni ve zamanlayıcıyı bırakır; uçuştaki yazımın sonucu yok sayılır
// (jenerasyon sayacı: eski projenin `onWritten(eskiDurum)`'ı yeni projenin tracker temelini bozmaz). Kalıcı yazım hatasında
// (ret/hata) `onError(err)` bir kez çağrılır; başarılı yazımda sayaç sıfırlanır (sonraki hata yeniden bildirilir).
// Plandan sapma: planın `tracker`/`settings`/`isLive` bağımlılıkları geri çağrılara (`enabled`, `paused`, `needed`) indirildi.

const defaultTimers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (t) => globalThis.clearTimeout(t),
};

/**
 * @param {object} o
 * @param {{ state: object, subscribe(fn: Function): () => void }} o.store
 * @param {(state: object) => string} o.serialize  durum → kanonik metin
 * @param {(text: string) => Promise<{ ok?: boolean, skipped?: boolean, lost?: boolean }>} o.write
 * @param {number} o.delayMs  config.autosave.fileDelayMs
 * @param {() => boolean} o.enabled  ayar açık mı (kapalıyken yazılmaz, bekler)
 * @param {() => boolean} [o.paused]  Canlı modu (true iken yazılmaz, bekler)
 * @param {() => boolean} [o.needed]  yazmaya değer mi (ör. tracker.check() kirli); false ise bekleyen bırakılır
 * @param {(state: object) => void} [o.onWritten]
 * @param {() => void} [o.onLost]
 * @param {(err: unknown) => void} [o.onError]  yazım hatası/reddi (ardışık hatalarda yalnız ilki)
 * @param {{ setTimeout, clearTimeout }} [o.timers]
 * @returns {{ touch(): void, kick(): void, cancel(): void, flush(): Promise<void>, dispose(): void, readonly pending: boolean, readonly busy: boolean }}
 */
export function createFileAutosave({
  store,
  serialize,
  write,
  delayMs,
  enabled,
  paused = () => false,
  needed = () => true,
  onWritten,
  onLost,
  onError,
  timers = defaultTimers,
}) {
  let timer = null;
  let pending = false; // yazılmamış değişiklik var
  let inflight = null; // uçuştaki yazımın Promise'i (asla reddedilmez)
  let disposed = false;
  let generation = 0; // cancel() artırır; eski jenerasyonun yazım sonucu yok sayılır
  let errorReported = false; // ardışık hatalarda tek bildirim

  const canWrite = () => enabled() && !paused();

  function clearTimer() {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
  }

  /** Koşullar uygunsa bekleyeni yazar (uçuşta yazım yoksa); true: yazım başlatıldı. */
  function tryWrite() {
    if (disposed || !pending || inflight || !canWrite()) return false;
    if (!needed()) {
      pending = false; // zaten temiz (ör. geri al ile dosyadaki duruma dönüldü)
      return false;
    }
    pending = false;
    const state = store.state;
    let text;
    try {
      text = serialize(state);
    } catch (err) {
      console.warn('[dosyaya otomatik kayıt] serileştirilemedi', err);
      return false;
    }
    const gen = generation;
    const reportError = (err) => {
      if (errorReported) return;
      errorReported = true;
      try {
        onError?.(err);
      } catch (e) {
        console.warn('[dosyaya otomatik kayıt] onError hatası', e);
      }
    };
    const run = (async () => {
      let r;
      try {
        r = await write(text);
      } catch (err) {
        console.warn('[dosyaya otomatik kayıt] yazılamadı', err);
        if (!disposed && gen === generation) reportError(err);
        return;
      }
      if (disposed || gen !== generation) return; // proje değişti (cancel): eski yazımın sonucu yeni projeye işlenmez
      if (r?.lost) {
        pending = false;
        clearTimer();
        try {
          onLost?.();
        } catch (err) {
          console.warn('[dosyaya otomatik kayıt] onLost hatası', err);
        }
      } else if (r?.ok) {
        errorReported = false;
        try {
          onWritten?.(state);
        } catch (err) {
          console.warn('[dosyaya otomatik kayıt] onWritten hatası', err);
        }
      } else if (!r?.skipped) {
        console.warn('[dosyaya otomatik kayıt] yazım reddedildi', r);
        reportError(r);
      }
    })().finally(() => {
      inflight = null;
      // Yazım sürerken gelen değişiklik: zamanlayıcısı yoksa (ör. koşul o an sağlanmıyordu) sıradaki yazımı dene.
      if (pending && timer === null) tryWrite();
    });
    inflight = run;
    return true;
  }

  function schedule() {
    if (disposed) return;
    pending = true;
    clearTimer();
    timer = timers.setTimeout(() => {
      timer = null;
      tryWrite();
    }, delayMs);
  }

  const unsubscribe = store.subscribe(schedule);

  return {
    get pending() {
      return pending;
    },
    get busy() {
      return inflight !== null;
    },

    /** Store değişmeden bekleyen yazım işaretler ve `delayMs` sonra yazar (açılışta yuva dosyadan farklıysa, K3). */
    touch: schedule,

    /** Bekleyeni hemen (debounce beklemeden) yazar; koşullar yine geçerli. Uçuşta yazım varsa bitince sıralanır. */
    kick() {
      if (!pending) return;
      clearTimer();
      if (inflight) return; // bitince finally yeniden değerlendirir
      tryWrite();
    },

    /** Bekleyeni ve zamanlayıcıyı bırakır, uçuştaki yazımın sonucunu yok sayar (proje değişiyor; yazmaz, abonelik sürer). */
    cancel() {
      generation++;
      pending = false;
      errorReported = false;
      clearTimer();
    },

    /** Bekleyeni hemen yazar ve uçuştakiyle birlikte bitmesini bekler (kapanış). Koşul sağlanmıyorsa yazmadan döner. */
    async flush() {
      clearTimer();
      for (;;) {
        if (inflight) {
          await inflight;
          continue;
        }
        if (!tryWrite()) break;
      }
    },

    /** Aboneliği ve zamanlayıcıyı bırakır (yazmaz; önce flush çağrılmalı). */
    dispose() {
      disposed = true;
      unsubscribe();
      clearTimer();
    },
  };
}
