// features.js: saf ses öznitelikleri (ADR-0019 §3). DOM/Web Audio/three yok; Node'da test edilir, ses sağlayıcısı
// (core/inputs/audio.js) AnalyserNode çıktısını buraya verir. legacy/app/lab/ses/analiz.js'ten uyarlandı (kopya,
// içe aktarma yok); meyda kullanılmaz (F4 ret).
// Girdi biçimi: AnalyserNode.getByteFrequencyData (Uint8Array, minDecibels..maxDecibels → 0..255, uzunluk fftSize/2)
// ve getFloatTimeDomainData (Float32Array). Sayılar bu dosyada YOK: çağıran `config.inputs.audio`'dan verir
// (bands, fluxScale, onset { k, windowFrames, decaySec, minFlux, refractorySec }, beat.decaySec).

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Zaman alanı RMS (0..1, tam ölçekli sinüs 0,707). Boş dizi → 0. */
export function rmsOf(samples) {
  const n = samples.length;
  if (n === 0) return 0;
  let s = 0;
  for (let i = 0; i < n; i++) s += samples[i] * samples[i];
  return Math.sqrt(s / n);
}

/**
 * Bant seviyeleri: bandın bin'lerindeki bayt değerlerinin ortalaması / 255 (0..1).
 * Bin k = k × sampleRate / fftSize Hz; bant [lo, hi) Hz. Bantta bin yoksa merkeze en yakın bin kullanılır.
 * @param {ArrayLike<number>} bytes  uzunluk fftSize / 2
 * @param {Record<string, [number, number]>} bands  ör. { bass: [20, 150], mid: [150, 2000], treble: [2000, 8000] }
 * @param {Record<string, number>} [out]  verilirse yerinde yazılır (kare başı yeni nesne yok)
 * @returns {Record<string, number>}
 */
export function bandLevels(bytes, sampleRate, fftSize, bands, out = {}) {
  const n = bytes.length;
  const binHz = sampleRate / fftSize;
  for (const name of Object.keys(bands)) {
    const [lo, hi] = bands[name];
    let k0 = Math.max(0, Math.ceil(lo / binHz));
    let k1 = Math.min(n, Math.ceil(hi / binHz)); // [k0, k1)
    if (k1 <= k0) {
      k0 = Math.min(n - 1, Math.max(0, Math.round((lo + hi) / 2 / binHz)));
      k1 = k0 + 1;
    }
    let sum = 0;
    for (let k = k0; k < k1; k++) sum += bytes[k];
    out[name] = n === 0 ? 0 : sum / ((k1 - k0) * 255);
  }
  return out;
}

/**
 * Spektral flux: iki ardışık bayt spektrumu arasındaki yarım dalga düzeltilmiş artışın bin başına ortalaması
 * (0..1), `scale` ile çarpılıp [0, 1]'e kırpılır. `prev` yoksa 0.
 */
export function spectralFlux(bytes, prev, scale = 1) {
  if (!prev) return 0;
  const n = Math.min(bytes.length, prev.length);
  if (n === 0) return 0;
  let sum = 0;
  for (let k = 0; k < n; k++) {
    const d = bytes[k] - prev[k];
    if (d > 0) sum += d;
  }
  return clamp01((sum / (n * 255)) * scale);
}

/**
 * Tepe tutan üstel sönen zarf: trigger(v) değeri en az v'ye çıkarır, update(dt) exp(−dt/decaySec) ile söndürür.
 * dt kare hızından bağımsız. decaySec ≤ 0 → anlık söner.
 * @param {number} decaySec  zaman sabiti (s)
 */
export function envelope(decaySec) {
  let value = 0;
  return {
    get value() {
      return value;
    },
    trigger(v = 1) {
      const t = clamp01(v);
      if (t > value) value = t;
    },
    update(dt) {
      value = decaySec > 0 && dt > 0 ? value * Math.exp(-dt / decaySec) : dt > 0 ? 0 : value;
      if (value < 1e-4) value = 0;
      return value;
    },
    reset() {
      value = 0;
    },
  };
}

/**
 * Onset algılayıcı: flux, önceki `windowFrames` karenin ortalaması + k × standart sapması (uyarlanır eşik) ile
 * minFlux'un üstüne çıkınca ve son onset'ten en az refractorySec geçmişse tetiklenir; çıkış 1'den sönen zarftır.
 * Sessizlikte (flux 0) asla tetiklenmez. NaN/negatif flux 0 sayılır.
 * @param {{ k: number, windowFrames: number, decaySec: number, minFlux: number, refractorySec: number }} cfg
 */
export function createOnset({ k, windowFrames, decaySec, minFlux = 0, refractorySec = 0 }) {
  const win = new Float64Array(Math.max(1, Math.floor(windowFrames)));
  const env = envelope(decaySec);
  let head = 0;
  let count = 0;
  let sum = 0;
  let sumSq = 0;
  let since = Infinity;
  return {
    /** Son update'te onset tetiklendi mi. */
    fired: false,
    /** @returns {number} 0..1 zarf */
    update(flux, dt) {
      const f = Number.isFinite(flux) && flux > 0 ? flux : 0;
      since += dt;
      const mean = count ? sum / count : 0;
      const variance = count ? Math.max(0, sumSq / count - mean * mean) : 0;
      const threshold = Math.max(minFlux, mean + k * Math.sqrt(variance));
      this.fired = f > threshold && f > 0 && since >= refractorySec;
      env.update(dt);
      if (this.fired) {
        env.trigger(1);
        since = 0;
      }
      // pencereye ekle (halka)
      if (count === win.length) {
        const old = win[head];
        sum -= old;
        sumSq -= old * old;
      } else count++;
      win[head] = f;
      sum += f;
      sumSq += f * f;
      head = (head + 1) % win.length;
      return env.value;
    },
    reset() {
      win.fill(0);
      head = count = 0;
      sum = sumSq = 0;
      since = Infinity;
      this.fired = false;
      env.reset();
    },
  };
}

/** Örneklerin mutlak tepe değeri (0..1). Boş dizi → 0. */
export function peakOf(samples) {
  let p = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > p) p = a;
  }
  return p;
}

/**
 * Otomatik giriş kazancı (ADR-0044): girişin son tepe seviyesini izler, onu `target`'a getiren çarpanı verir. Tepe yükselince
 * hızlı (attackSec), düşünce yavaş (releaseSec) uyar; böylece müziğin iç dinamiği korunur. `gate` altı sessizlik sayılır:
 * kazanç olduğu yerde kalır (gürültü şişmez, darbeler arasında pompalamaz). İlk sinyalde doğrudan oturur.
 * @param {{ target: number, minGain: number, maxGain: number, gate: number, attackSec: number, releaseSec: number }} cfg
 */
export function createAutoGain({ target, minGain, maxGain, gate, attackSec, releaseSec }) {
  let ref = 0;
  let gain = 1;
  return {
    get gain() {
      return gain;
    },
    /** @param {number} peak ham (kazançsız) tepe @param {number} dt saniye @returns {number} kazanç */
    update(peak, dt) {
      if (!(peak > gate) || !Number.isFinite(peak)) return gain;
      if (ref === 0) ref = peak;
      else if (dt > 0) ref += (peak - ref) * (1 - Math.exp(-dt / (peak > ref ? attackSec : releaseSec)));
      gain = Math.min(maxGain, Math.max(minGain, target / ref));
      return gain;
    },
    reset() {
      ref = 0;
      gain = 1;
    },
  };
}
