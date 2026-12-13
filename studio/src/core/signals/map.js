// map.js: bağlantı eşlemesi (ADR-0019 §1). Saf: three/DOM/platform yok; sayılar çağırandan (config) gelir.
//
// Sıra (bağlantı başına): normalize (kaynak çıkış aralığı) → kazanç → üstel yumuşatma → eğri → ters → aralık (hedef birimi)
// → hedef belirtimin [min, max]'ına kırpma.

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

/** Eğriler (config.connection.curves adları). Hepsi [0,1] → [0,1], uçlar sabit, monoton. */
export const curves = Object.freeze({
  linear: (t) => t,
  'ease-in': (t) => t * t,
  'ease-out': (t) => 1 - (1 - t) * (1 - t),
  'ease-in-out': (t) => t * t * (3 - 2 * t), // smoothstep
});

/** Ada göre eğri; bilinmeyen ad doğrusal (şema zaten reddeder; savunma). */
export const curveOf = (name) => (Object.hasOwn(curves, name) ? curves[name] : curves.linear);

/**
 * Kaynak çıkış değerini [0,1]'e taşır: `clamp((v − min) / (max − min), 0, 1)`.
 * Sonlu olmayan değer → null (sinyal yok). Aralık boşsa (max = min) v ≥ max → 1, değilse 0.
 * @returns {number | null}
 */
export function normalize(v, min, max) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const span = max - min;
  if (!(span > 0) && !(span < 0)) return v >= max ? 1 : 0;
  return clamp((v - min) / span, 0, 1);
}

/**
 * Üstel tek kutuplu yumuşatma katsayısı `1 − e^(−dt/τ)`. τ ≤ 0 → 1 (geçiş yok). dt ≤ 0 → 0 (ilerleme yok).
 */
export function smoothAlpha(dt, tau) {
  if (!(tau > 0)) return 1;
  if (!(dt > 0)) return 0;
  return 1 - Math.exp(-dt / tau);
}

/** Bağlantı başına yumuşatma durumu. `primed: false` → bir sonraki örnek doğrudan alınır (sıçrama yok). */
export const createSmoothState = () => ({ s: 0, primed: false });

/** Durumu sıfırlar (sinyal kayboldu, bağlantı eklendi/değişti, yükleme). */
export function resetSmooth(state) {
  state.s = 0;
  state.primed = false;
}

/**
 * `s += (t − s)·(1 − e^(−dt/τ))`; ilk örnekte `s = t`. Durumu günceller ve yeni değeri döner.
 * @param {{ s: number, primed: boolean }} state
 */
export function smoothStep(state, t, dt, tau) {
  if (!state.primed) {
    state.s = t;
    state.primed = true;
    return t;
  }
  const a = smoothAlpha(dt, tau);
  state.s = a === 1 ? t : state.s + (t - state.s) * a; // smooth 0 → birebir (kayan nokta artığı yok)
  return state.s;
}

/**
 * Yumuşatılmış [0,1] değerini hedef birime taşır: eğri → ters → aralık `a + (b − a)·c` → hedef [min, max] kırpma.
 * @param {number} s [0,1]
 * @param {{ range: [number, number], curve: string, invert: boolean }} map
 * @param {{ min: number, max: number }} [spec] hedef parametre belirtimi
 */
export function shapeValue(s, map, spec) {
  let c = curveOf(map.curve)(clamp(s, 0, 1));
  if (map.invert) c = 1 - c;
  const [a, b] = map.range;
  const v = a + (b - a) * c;
  return spec ? clamp(v, spec.min, spec.max) : v;
}

/**
 * Tam eşleme (ADR-0019 §1 sırası). Sinyal yoksa (v sonlu değil) ya da hedef belirtimin min/max'ı sonlu değilse
 * yumuşatma durumu sıfırlanır ve null döner; çağıran taban değeri kullanır.
 * @param {number} v kaynak çıkış değeri
 * @param {{ min: number, max: number }} out kaynak çıkış aralığı (manifest `outputs`)
 * @param {{ range: [number, number], smooth: number, curve: string, invert: boolean, gain?: number }} map
 * @param {{ min: number, max: number }} spec hedef parametre belirtimi
 * @param {{ s: number, primed: boolean }} state bağlantının yumuşatma durumu
 * @param {number} dt saniye
 * @param {number} smoothMaxSec config.signals.smoothMaxSec (τ = smooth × smoothMaxSec)
 * @returns {number | null}
 */
export function mapValue(v, out, map, spec, state, dt, smoothMaxSec) {
  let t = normalize(v, out.min, out.max);
  // Savunma: hedef aralığı (min/max) sonlu değilse kırpılamaz → taban (null)
  if (t === null || !Number.isFinite(spec?.min) || !Number.isFinite(spec?.max)) {
    resetSmooth(state);
    return null;
  }
  // Kazanç (ADR-0040 §3): normalize'dan sonra, yumuşatmadan önce; [0,1]'e kırpılır
  t = clamp(t * (map.gain ?? 1), 0, 1);
  const s = smoothStep(state, t, dt, map.smooth * smoothMaxSec);
  return shapeValue(s, map, spec);
}
