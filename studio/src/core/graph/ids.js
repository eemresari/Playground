// ids.js: düğüm ve bağlantı kimlikleri (ADR-0017 §2 kural 1). Saf: three/DOM/platform yok.
// Kimlikleri sistem üretir: önek + rastgele küçük harf/rakam (`n_k3j9x0ab`). Önek harfle başladığı için kimlik
// tamsayı gibi görünmez (nesne anahtarı sırası korunur) ve `__proto__` desene hiç uymaz.

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Kriptografik kaynaktan [0, 1) sayı (tarayıcı, Electron renderer ve Node 19+ `globalThis.crypto`). */
function cryptoRandom() {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0] / 0x1_0000_0000;
}

/**
 * Kimlik üreticisi.
 * @param {{ random?: () => number, length: number, maxAttempts: number }} opts
 *   random: [0, 1) üreten işlev (testte tohumlu; verilmezse crypto). length: rastgele kısmın uzunluğu.
 * @returns {{ next(prefix: string, taken: (id: string) => boolean): string }}
 */
export function createIdFactory({ random = cryptoRandom, length, maxAttempts }) {
  return {
    next(prefix, taken) {
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        let id = prefix;
        for (let i = 0; i < length; i++) id += ALPHABET[Math.floor(random() * ALPHABET.length) % ALPHABET.length];
        if (!taken(id)) return id;
      }
      throw new Error(`kimlik üretilemedi (${maxAttempts} deneme çakıştı)`);
    },
  };
}
