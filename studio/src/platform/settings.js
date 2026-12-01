// platform/settings.js: kullanıcı ayarları (düzen genişlikleri, panel yerleşimi vb.). Proje dosyası değil (ADR-0017 §1).
// Tarayıcıda ve Electron'da renderer'ın localStorage'ı: Electron'da uygulama origin'i (studio://app) açılışlar arasında
// sabit olduğu için kalıcıdır. Değerler JSON'dur. Bozuk değer → null + anahtar başına tek uyarı (sonraki set onarır).
// Ortam nesneleri parametreyle: Node'da sahte depolamayla sınanır.

/**
 * @param {{ storage?: Storage|null, console?: Console }} [env]
 * @returns {{ get(key: string): any, set(key: string, value: any): boolean }}
 */
export function createSettings({ storage = globalThis.localStorage, console: out = globalThis.console } = {}) {
  const warned = new Set();
  const warnOnce = (key, msg, err) => {
    if (warned.has(key)) return;
    warned.add(key);
    out.warn(`[studio] ${msg}`, err ?? '');
  };

  return {
    /** Kayıtlı değer; yok, okunamaz ya da bozuksa null (bozuksa tek uyarı). */
    get(key) {
      let raw;
      try {
        raw = storage?.getItem(key) ?? null;
      } catch (err) {
        warnOnce(key, `ayar okunamadı: ${key}`, err);
        return null;
      }
      if (raw === null) return null;
      try {
        const v = JSON.parse(raw);
        return v === undefined ? null : v;
      } catch (err) {
        warnOnce(key, `ayar bozuk, yok sayıldı: ${key}`, err);
        return null;
      }
    },
    /**
     * Değeri yazar (JSON). null/undefined anahtarı siler. Yazılamazsa (depolama dolu, JSON'a çevrilemez) false + tek uyarı.
     * @returns {boolean}
     */
    set(key, value) {
      try {
        if (value === null || value === undefined) storage?.removeItem(key);
        else {
          const text = JSON.stringify(value);
          if (text === undefined) throw new TypeError('JSON\'a çevrilemeyen değer');
          storage?.setItem(key, text);
        }
        warned.delete(key); // onarıldı: sonraki bozulmada yeniden uyarılır
        return true;
      } catch (err) {
        warnOnce(`yaz:${key}`, `ayar yazılamadı: ${key}`, err);
        return false;
      }
    },
  };
}
