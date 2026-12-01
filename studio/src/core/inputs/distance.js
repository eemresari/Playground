// distance.js: maskeden "kenara uzaklık" alanı (CPU, düşük çözünürlük; ADR-0021 §3). 0 = silüet kenarı, 1 = gövdenin en iç noktası.
// legacy/app/src/engine/distanceField.js'ten uyarlandı (algoritma birebir: chamfer 3-4, delik doldurma, dış uzaklık).
// Saf: three/DOM yok, config enjekte edilir (`config.distanceField`); GPU dokuları gövde katmanındadır (body.js), burada baytlar.
// `sample()` GPU (LinearFilter, ClampToEdge, flipY=false) ile birebir aynı bilinear'ı yapar.
//
// Legacy'den farklar: `texture`/`outTexture`/`textureVersion` yerine `bytes`/`outBytes` ve `sizeVersion` (boyut değişince artar;
// gövde katmanı dokuyu yeniden kurar ve eskisini gecikmeyle bırakır); her güncellemede `version` artar.

const INF = 1e9;

/** @typedef {{ width: number, holeMaxArea: number, outsideRange: number }} DistanceConfig */

export class DistanceField {
  width = 1;
  height = 1;
  /** İç uzaklık, 0..255 (R8 yükleme kaynağı). */
  bytes = new Uint8Array(1);
  /**
   * Silüetin DIŞINDAKİ kenara uzaklık (son işlem halesini sınırlamak için): 0 = gövde ya da kenar, 255 = `outsideRange` ve ötesi.
   * Kare yüksekliği biriminde mutlak uzaklık = (bayt/255) × outsideRange. Maske yokken tümü 0 (sınırlama yok).
   */
  outBytes = new Uint8Array(1);
  /** Normalize iç uzaklık (0..1), CPU kopyası: bytes/255 ile aynı değerler. */
  dist = new Float32Array(1);
  /** Normalize uzaklık × scale = kare yüksekliği biriminde mutlak uzaklık. */
  scale = 0;
  /** Her güncellemede artar (GPU yükleme). */
  version = 0;
  /** Boyut her değiştiğinde artar. */
  sizeVersion = 0;

  #cfg;
  #work = new Float32Array(1);
  #workOut = new Float32Array(1);
  #label = new Int32Array(1);
  #stack = new Int32Array(1);

  /** @param {DistanceConfig} cfg */
  constructor(cfg) {
    this.#cfg = cfg;
  }

  #resize(w, h) {
    this.width = w;
    this.height = h;
    this.bytes = new Uint8Array(w * h);
    this.outBytes = new Uint8Array(w * h);
    this.dist = new Float32Array(w * h);
    this.#work = new Float32Array(w * h);
    this.#workOut = new Float32Array(w * h);
    this.sizeVersion++;
  }

  /**
   * Maske değiştiğinde çağrılır.
   * @param {{ hasMask: boolean, width: number, height: number, cpu: Float32Array }} store  `Mask`
   * @param {number} thr  gövde eşiği (maske değeri)
   */
  update(store, thr) {
    if (!store.hasMask) return;
    const W = this.#cfg.width;
    const H = Math.max(1, Math.round((W * store.height) / store.width));
    if (W !== this.width || H !== this.height) this.#resize(W, H);

    // Maskeyi düşük çözünürlüğe örnekle; içerisi INF, dışarısı 0.
    const d = this.#work;
    const mw = store.width, mh = store.height, cpu = store.cpu;
    for (let y = 0, i = 0; y < H; y++) {
      const my = Math.min(mh - 1, (((y + 0.5) / H) * mh) | 0) * mw;
      for (let x = 0; x < W; x++, i++) {
        const mx = Math.min(mw - 1, (((x + 0.5) / W) * mw) | 0);
        d[i] = cpu[my + mx] > thr ? INF : 0;
      }
    }
    this.#fillHoles(d, W, H);
    // Dış uzaklık için kaynak: gövde pikselleri 0, dışarısı INF (iç uzaklık hesabı d'yi bozmadan önce).
    const e = this.#workOut;
    let hasBody = false;
    for (let i = 0; i < d.length; i++) {
      const body = d[i] >= INF;
      e[i] = body ? 0 : INF;
      hasBody ||= body;
    }
    const max = chamfer(d, W, H);
    // Karede gövde yoksa sınırlanacak bir hale de yok: dış uzaklık 0 (sınırlama kapalı), her şey kesilmez.
    if (hasBody) {
      chamfer(e, W, H);
      const outRange = this.#cfg.outsideRange * H; // düşük çözünürlük pikseli
      for (let i = 0; i < e.length; i++) this.outBytes[i] = (Math.min(1, e[i] / outRange) * 255 + 0.5) | 0;
    } else {
      this.outBytes.fill(0);
    }
    // Hiç dış piksel yoksa (tüm kare gövde) INF kalır → 1.
    const inv = max > 0 ? 1 / max : 0;
    this.scale = max / H;
    for (let i = 0; i < d.length; i++) {
      const n = d[i] >= INF ? 1 : d[i] * inv;
      const q = (n * 255 + 0.5) | 0;
      this.bytes[i] = q;
      this.dist[i] = q / 255;
    }
    this.version++;
  }

  /** Kadraj kenarına bağlı olmayan, holeMaxArea'dan küçük dış bölgeleri (delikler) gövdeye kat. */
  #fillHoles(d, W, H) {
    const maxArea = this.#cfg.holeMaxArea * W * H;
    if (maxArea <= 0) return;
    const N = W * H;
    if (this.#label.length !== N) {
      this.#label = new Int32Array(N);
      this.#stack = new Int32Array(N);
    }
    const lab = this.#label, st = this.#stack;
    lab.fill(0);
    let id = 0;
    for (let start = 0; start < N; start++) {
      if (d[start] !== 0 || lab[start]) continue;
      id++;
      let sp = 0, area = 0, border = false;
      st[sp++] = start;
      lab[start] = id;
      const first = start;
      while (sp) {
        const i = st[--sp];
        area++;
        const x = i % W, y = (i / W) | 0;
        if (x === 0 || y === 0 || x === W - 1 || y === H - 1) border = true;
        if (x > 0 && d[i - 1] === 0 && !lab[i - 1]) { lab[i - 1] = id; st[sp++] = i - 1; }
        if (x < W - 1 && d[i + 1] === 0 && !lab[i + 1]) { lab[i + 1] = id; st[sp++] = i + 1; }
        if (y > 0 && d[i - W] === 0 && !lab[i - W]) { lab[i - W] = id; st[sp++] = i - W; }
        if (y < H - 1 && d[i + W] === 0 && !lab[i + W]) { lab[i + W] = id; st[sp++] = i + W; }
      }
      if (!border && area <= maxArea) {
        for (let i = first; i < N; i++) if (lab[i] === id) d[i] = INF;
      }
    }
  }

  /** GPU LinearFilter + ClampToEdge ile aynı örnekleme. u sağa, v aşağı (satır 0 = üst). */
  sample(u, v) {
    const W = this.width, H = this.height, D = this.dist;
    const x = clamp(u * W - 0.5, 0, W - 1);
    const y = clamp(v * H - 0.5, 0, H - 1);
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const x1 = Math.min(x0 + 1, W - 1), y1 = Math.min(y0 + 1, H - 1);
    const fx = x - x0, fy = y - y0;
    const top = D[y0 * W + x0] * (1 - fx) + D[y0 * W + x1] * fx;
    const bot = D[y1 * W + x0] * (1 - fx) + D[y1 * W + x1] * fx;
    return top * (1 - fy) + bot * fy;
  }

  /** Dışa bakan kenar normali (maske uzayında, en-boy düzeltmeli, normalize). `out` {x, y} yerinde yazılır. */
  outward(u, v, aspect, out) {
    const eu = 1.5 / this.width, ev = 1.5 / this.height;
    const gx = (this.sample(u + eu, v) - this.sample(u - eu, v)) / (eu * aspect);
    const gy = (this.sample(u, v + ev) - this.sample(u, v - ev)) / ev;
    const len = Math.hypot(gx, gy);
    if (len < 1e-6) {
      out.x = 0;
      out.y = 0;
      return out;
    }
    out.x = -gx / len;
    out.y = -gy / len;
    return out;
  }
}

/** @param {DistanceConfig} cfg  `config.distanceField` */
export function createDistance(cfg) {
  return new DistanceField(cfg);
}

/** Chamfer 3-4 iki geçiş, yerinde: d[i] = 0 kaynak, INF bilinmeyen. Görüntü sınırı kaynak sayılmaz (kadrajdan taşan bacak kenar değildir).
 *  Dönüş: INF olmayan en büyük uzaklık. */
function chamfer(d, W, H) {
  const a = 1, b = Math.SQRT2;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let v = d[i];
      if (v === 0) continue;
      if (x > 0) v = Math.min(v, d[i - 1] + a);
      if (y > 0) {
        v = Math.min(v, d[i - W] + a);
        if (x > 0) v = Math.min(v, d[i - W - 1] + b);
        if (x < W - 1) v = Math.min(v, d[i - W + 1] + b);
      }
      d[i] = v;
    }
  }
  let max = 0;
  for (let y = H - 1; y >= 0; y--) {
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      let v = d[i];
      if (v === 0) continue;
      if (x < W - 1) v = Math.min(v, d[i + 1] + a);
      if (y < H - 1) {
        v = Math.min(v, d[i + W] + a);
        if (x < W - 1) v = Math.min(v, d[i + W + 1] + b);
        if (x > 0) v = Math.min(v, d[i + W - 1] + b);
      }
      d[i] = v;
      if (v < INF && v > max) max = v;
    }
  }
  return max;
}

function clamp(x, a, b) {
  return x < a ? a : x > b ? b : x;
}
