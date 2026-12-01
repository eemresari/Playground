// dirty.js: kaydedilmemiş değişiklik takibi (F6 T5, K14). Saf: three/DOM/platform yok; store ve zamanlayıcı enjekte edilir.
//
// "Temel" = en son kaydedilen / açılan / yeni açılan projenin parmak izi (kanonik metin). Durum bu temelden farklıysa
// proje kirlidir; geri alıp temele dönmek TEMİZdir (karşılaştırma içerik üzerinden, geçmiş sayacı değil).
// Otomatik kayıt "kaydet" sayılmaz: temeli yalnız markClean() değiştirir (kaydet/aç/yeni sonrası çağrılır).
// Varlık tablosu da kanonik metin üzerinden kapsanır: yalnız BAŞVURULAN künyeler (ADR-0020 §8) parmak izine girer;
// başvurulmayan tablo girdisi (sil sonrası durumda kalan) içeriği değiştirmez, kirli saymaz.
// `meta.created` karşılaştırmaya girmez (boş proje her açılışta yeni zaman damgası alır; kullanıcı değişikliği değil).
// Hesap kare başına yapılmaz: store değişince `delayMs` gecikmeyle (başlık/nokta için); Yeni/Aç anında check() eşzamanlı.

const defaultTimers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (t) => globalThis.clearTimeout(t),
};

/**
 * Parmak izi üretici: durumun kanonik metni (created hariç). `serialize` file.js'in serialize'ı (registry/config bağlı).
 * @param {(state: object) => string} serialize
 * @returns {(state: object) => string}
 */
export function contentFingerprint(serialize) {
  return (state) => serialize({ ...state, meta: { ...state.meta, created: '' } });
}

/**
 * @param {object} o
 * @param {{ state: object, subscribe(fn: Function): () => void }} o.store
 * @param {(state: object) => string} o.fingerprint  durum → kanonik metin (contentFingerprint(serialize))
 * @param {number} o.delayMs  değişiklikten sonra yeniden hesaplama gecikmesi (config.autosave.delayMs)
 * @param {(dirty: boolean) => void} [o.onChange]  kirli bayrağı değişince (başlık, platform.setDirty)
 * @param {object} [o.baseline]  başlangıç temeli (varsayılan: o anki store.state). Otomatik kayıttan geri yüklenen,
 *   hiç kaydedilmemiş çalışmayı kirli saymak için `store.emptyState()` verilir.
 * @param {{ setTimeout, clearTimeout }} [o.timers]
 * @returns {{ readonly dirty: boolean, check(): boolean, markClean(state?: object): void, dispose(): void }}
 */
export function createDirtyTracker({ store, fingerprint, delayMs, onChange, baseline, timers = defaultTimers }) {
  let base = fingerprint(baseline ?? store.state);
  let dirty = false;
  let timer = null;

  const apply = (next) => {
    if (next === dirty) return;
    dirty = next;
    onChange?.(dirty);
  };

  /** Hemen yeniden hesaplar (bekleyen zamanlayıcı iptal). Yeni/Aç öncesi çağrılır. */
  function check() {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
    apply(fingerprint(store.state) !== base);
    return dirty;
  }

  const unsubscribe = store.subscribe(() => {
    if (timer !== null) timers.clearTimeout(timer);
    timer = timers.setTimeout(() => {
      timer = null;
      apply(fingerprint(store.state) !== base);
    }, delayMs);
  });

  return {
    /** Son hesaplanan bayrak (gecikmeli; kesin sonuç için check()). */
    get dirty() {
      return dirty;
    },
    check,
    /** Verilen (varsayılan: şimdiki) durumu temel yapar: kaydedildi / açıldı / yeni proje. */
    markClean(state = store.state) {
      base = fingerprint(state);
      if (timer !== null) timers.clearTimeout(timer);
      timer = null;
      apply(fingerprint(store.state) !== base);
    },
    dispose() {
      unsubscribe();
      if (timer !== null) timers.clearTimeout(timer);
      timer = null;
    },
  };
}
