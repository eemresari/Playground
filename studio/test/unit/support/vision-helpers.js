// Vision/kalibrasyon birim testleri için ortak yardımcılar (test dosyası değil: include deseni *.test.js).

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

/** Sahte ms saati: `clock.now()`, `clock.advance(ms)`. */
export function fakeClock(start = 1000) {
  let t = start;
  return { now: () => t, advance: (ms) => void (t += ms) };
}

/** Homografi matrisini [8]=1 olacak şekilde ölçekler (matrisler ölçek farkına kadar eşdeğer). */
export const scaleTo1 = (M) => M.map((x) => x / M[8]);
