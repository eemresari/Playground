// edgeSampler.js — çözünme cephesinden spawn noktası örnekleme (CPU).
// GPU'daki dN formülünün (bodyMaterial.js) birebir CPU kopyası. Değişirse ikisi birlikte değişmeli;
// doğrulama: window.gommage.verifyNoise() (dev) GPU'dan dN okuyup CPU ile karşılaştırır.
// Perlin'in CPU kopyası platformdan gelir (engine/assets.js loadPerlinCPU).

export class EdgeSampler {
  /** Son örneklemenin isabetleri, maske uzayında [u0,v0,u1,v1,...] */
  hits = new Float32Array(0);
  hitCount = 0;

  /**
   * @param {object} params gommageConfig.edge yapısı (referans, panel buna bağlı)
   * @param {{data:Float32Array,width:number,height:number}} perlin
   * @param {import('../../input/maskStore.js').MaskStore} store
   * @param {import('./bodyMaterial.js').BodyEffect} body
   * @param {import('../../engine/distanceField.js').DistanceField} dist
   * @param {() => number} maskThreshold platformun gövde eşiği (maske değeri)
   */
  constructor(params, perlin, store, body, dist, maskThreshold) {
    this.params = params;
    this.maskThreshold = maskThreshold;
    this.perlin = perlin;
    this.store = store;
    this.body = body;
    this.dist = dist;
  }

  /**
   * GPU texture() ile aynı örnekleme: LinearFilter + RepeatWrapping, flipY=true (TextureLoader).
   * Bellek satırı m = v*H - 0.5 → görüntü satırı = H-1-m = (1-v)*H - 0.5.
   */
  perlinAt(qx, qy) {
    const { data, width: W, height: H } = this.perlin;
    const x = qx * W - 0.5;
    const y = (1 - qy) * H - 0.5;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const xa = mod(x0, W), xb = mod(x0 + 1, W);
    const ya = mod(y0, H) * W, yb = mod(y0 + 1, H) * W;
    const top = data[ya + xa] * (1 - fx) + data[ya + xb] * fx;
    const bot = data[yb + xa] * (1 - fx) + data[yb + xb] * fx;
    return top * (1 - fy) + bot * fy;
  }

  /** bodyMaterial.js'deki dN(maskUV) — aynı formül. */
  dN(u, v) {
    const U = this.body.U;
    const aspect = U.camAspect.value;
    const px = u * aspect, py = v;
    const nMin = U.noiseMin.value, nMax = U.noiseMax.value;
    const s = U.disScale.value, seed = U.seedDis.value;
    const n = clamp01((this.perlinAt(px * s + seed.x, py * s + seed.y) - nMin) / (nMax - nMin));
    const d = U.dir.value;
    const grad = clamp01((px * d.x + py * d.y - U.gradMin.value) / U.gradRange.value);
    const base = n + (this.dist.sample(u, v) - n) * U.edgeWeight.value;
    return base + (grad - base) * U.dirWeight.value;
  }

  /**
   * Gövde bbox'ı içinde rastgele deneme yapar.
   * - hits: dN ∈ [progress - band, progress] olan (yeni çözülen) gövde pikselleri
   * - döner: bu karede çözülen gövde alanı kesri (≈ tam çözünmenin ne kadarı), spawn kotası için
   */
  sample(prevProgress, progress) {
    if (progress <= prevProgress) {
      this.hitCount = 0;
      return 0;
    }
    return this.#scan(prevProgress, progress);
  }

  /**
   * Sürekli mod: silüet sınırına edgeBand kadar yakın noktalar; ufalanmış (dN < progress) olanlar her zaman,
   * diğerleri (1 - patchiness) olasılıkla kabul.
   * Ufalanma deseni kaydıkça sınırın farklı parçalarından kopar.
   */
  sampleBand(progress) {
    this.#scan(progress, progress, true);
    return this.hitCount;
  }

  #scan(prevProgress, progress, edgeOnly = false) {
    const st = this.store;
    const P = this.params;
    this.hitCount = 0;
    if (!st.hasMask || st.bbox.empty) return 0;
    if (this.hits.length < P.tries * 2) this.hits = new Float32Array(P.tries * 2);

    const { x0, y0, x1, y1 } = st.bbox;
    const w = st.width, h = st.height, cpu = st.cpu;
    const thr = this.maskThreshold(); // smoothstep(lo,hi,m) > 0.5
    const band = P.spawnBand;
    const edgeMax = this.dist.scale > 0 ? P.edgeBand / this.dist.scale : 0; // normalize dist birimine
    const dp = progress - prevProgress;
    let bodyHits = 0;
    let sliceHits = 0;

    for (let t = 0; t < P.tries; t++) {
      const u = x0 + (x1 - x0) * Math.random();
      const v = y0 + (y1 - y0) * Math.random();
      const m = cpu[Math.min(h - 1, (v * h) | 0) * w + Math.min(w - 1, (u * w) | 0)];
      if (m <= thr) continue;
      bodyHits++;
      const d = this.dN(u, v);
      const ok = edgeOnly
        ? this.dist.sample(u, v) <= edgeMax && (d < progress || Math.random() >= P.patchiness)
        : d < progress && d >= progress - band;
      if (ok) {
        this.hits[this.hitCount * 2] = u;
        this.hits[this.hitCount * 2 + 1] = v;
        this.hitCount++;
        if (d >= prevProgress) sliceHits++;
      }
    }
    if (!bodyHits) return 0;
    // Bu karede çözülen alan kesri: doğrudan dilim isabetleri az olur; bant isabetinden
    // (bant içinde düzgün yoğunluk varsayımıyla) daha düşük varyanslı tahmin.
    const fromBand = (this.hitCount / bodyHits) * Math.min(dp / band, 1);
    return sliceHits ? (fromBand + sliceHits / bodyHits) / 2 : fromBand;
  }
}

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
function mod(a, n) {
  return ((a % n) + n) % n;
}
