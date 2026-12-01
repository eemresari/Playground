// Birim testleri için ortak yardımcılar (test dosyası değil: include deseni *.test.js).

/** Tohumlu PRNG (mulberry32): aynı tohum, aynı dizi. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** localStorage taklidi (jsdom/happy-dom eklenmez). */
export function makeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    get size() { return m.size; },
  };
}

/** Homografi matrisini [8]=1 olacak şekilde ölçekler (matrisler ölçek farkına kadar eşdeğer). */
export const scaleTo1 = (M) => M.map((x) => x / M[8]);
