// maskSmooth.js: piksel başına uyarlamalı EMA + bayt (R8) + sınır kutusu (ADR-0045 §2A, ADR-0047 §4). Saf: DOM/three yok.
// Girdi KİŞİ olasılığıdır (ters çevirme maskResample'da yapılır). Davranış core/inputs/mask.js `update` döngüsüyle aynı
// (bbox eşiği, bayt yuvarlama `(m*255+0.5)|0`), yalnız α sabit değil `adaptiveAlpha(|yeni - eski|)`.
// Farkın küçüğü (kenar titremesi) alphaMin ile güçlü yumuşar, büyüğü (hareket) α → 1 ile gecikmesiz izlenir.

/** @param {number} e0 @param {number} e1 */
export function smoothstep(e0, e1, x) {
  if (e1 <= e0) return x >= e1 ? 1 : 0;
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** α = alphaMin + (1 - alphaMin) · smoothstep(d0, d1, d); d = |yeni - eski|. */
export function adaptiveAlpha(d, alphaMin, d0, d1) {
  return alphaMin + (1 - alphaMin) * smoothstep(d0, d1, d);
}

/**
 * Yumuşatma durumu. `cpu` Float32 (0..1), `bytes` Uint8 R8, `bbox` normalize [0,1] (y aşağı).
 * @returns {{ width: number, height: number, cpu: Float32Array, bytes: Uint8Array, hasMask: boolean,
 *   bbox: { empty: boolean, x0: number, y0: number, x1: number, y1: number } }}
 */
export function createSmoother() {
  return {
    width: 0,
    height: 0,
    cpu: new Float32Array(0),
    bytes: new Uint8Array(0),
    hasMask: false,
    bbox: { empty: true, x0: 0, y0: 0, x1: 1, y1: 1 },
  };
}

/** Durumu sıfırla (sonraki kare α = 1, bbox boş). Diziler korunur. */
export function resetSmoother(state) {
  state.hasMask = false;
  state.cpu.fill(0);
  state.bytes.fill(0);
  state.bbox.empty = true;
}

/**
 * Yeni kareyi duruma harmanlar. Boyut değişirse durum yeniden kurulur (ilk kare gibi α = 1).
 * @param {ReturnType<typeof createSmoother>} state
 * @param {Float32Array} input  w × h kişi olasılığı
 * @param {{ alphaMin: number, d0: number, d1: number, bboxThreshold: number }} cfg
 */
export function smoothInto(state, input, w, h, cfg) {
  if (w !== state.width || h !== state.height) {
    state.width = w;
    state.height = h;
    state.cpu = new Float32Array(w * h);
    state.bytes = new Uint8Array(w * h);
    state.hasMask = false;
  }
  const { alphaMin, d0, d1, bboxThreshold: thr } = cfg;
  const first = !state.hasMask;
  const cpu = state.cpu, bytes = state.bytes;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const v = input[i];
      const old = cpu[i];
      let m = v;
      if (!first) {
        let d = v - old;
        if (d < 0) d = -d;
        m = old + (v - old) * (d >= d1 ? 1 : adaptiveAlpha(d, alphaMin, d0, d1));
      }
      cpu[i] = m;
      bytes[i] = (m * 255 + 0.5) | 0;
      if (m > thr) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  const b = state.bbox;
  b.empty = x1 < 0;
  if (!b.empty) {
    b.x0 = x0 / w;
    b.y0 = y0 / h;
    b.x1 = (x1 + 1) / w;
    b.y1 = (y1 + 1) / h;
  }
  state.hasMask = true;
  return state;
}
