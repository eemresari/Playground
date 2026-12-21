// mask.js: canlı/donmuş gövde maskesi: EMA yumuşatma, tutma, sınır kutusu, CPU kopyaları (ADR-0021 §3).
// legacy/app/src/input/maskStore.js'ten uyarlandı (kopya, içe aktarma yok). Saf: three/DOM/platform yok, config enjekte edilir
// (`config.mask`); GPU dokusu (R8 DataTexture) gövde katmanındadır (core/render/body.js), burada yalnız baytlar ve sürüm sayaçları.
// Satır 0 = görüntünün üstü (MediaPipe düzeni); shader'da maske v ekseni çevrilerek örneklenir.
//
// F21c (ADR-0047): gerçek kamera maskesi worker'da sabit boyuta örneklenir, ters çevrilir ve uyarlamalı EMA ile yumuşatılır; ana taraf `adopt`
// ile bellekten belleğe alır. `update` (ham maske + sabit α EMA) sentetik gövde, testler ve `adopt`ı olmayan alıcılar için kalır.
//
// Legacy'den farklar: three yok → `texture`/`textureVersion` yerine `bytes` (R8 yükleme kaynağı) ve `sizeVersion` (boyut değişince
// artar; gövde katmanı yeni doku kurar, eskisini `disposeDelayMs` sonra bırakır); saat (`now`, ms) enjekte edilir.

/**
 * @typedef {{ emaAlpha: number, invert: boolean, bboxThreshold: number, holdMs: number,
 *   testShape: { headR: number, headY: number, torsoRx: number, torsoRy: number, torsoY: number } }} MaskConfig
 */

export class Mask {
  width = 1;
  height = 1;
  /** EMA uygulanmış canlı maske (0..1), CPU kopyası. */
  cpu = new Float32Array(1);
  /** `cpu`nun 0..255 R8 karşılığı (GPU yüklemesi için). */
  bytes = new Uint8Array(1);
  frozen = false;
  hasMask = false;
  /** Her maske değişiminde artar (türetilmiş veriler: uzaklık alanı, GPU yükleme). */
  version = 0;
  /** Boyut her değiştiğinde artar (cpu/bytes yeni dizi olur; gövde katmanı yeni doku kurar). */
  sizeVersion = 0;
  /** Son uygulanan karenin kamera zaman damgası (ms; F21 ölçümü, ham güncellemelerde null). */
  stamp = null;
  /** Kişinin sınır kutusu, maske uzayında [0,1] (y aşağı). */
  bbox = { empty: true, x0: 0, y0: 0, x1: 1, y1: 1 };
  emaAlpha;
  invert;

  #cfg;
  #now;
  #lostAt = -1;

  /** @param {MaskConfig} cfg  @param {{ now?: () => number }} [opts]  now: ms saat */
  constructor(cfg, { now = () => performance.now() } = {}) {
    this.#cfg = cfg;
    this.#now = now;
    this.emaAlpha = cfg.emaAlpha;
    this.invert = cfg.invert;
  }

  #resize(w, h) {
    this.width = w;
    this.height = h;
    this.cpu = new Float32Array(w * h);
    this.bytes = new Uint8Array(w * h);
    this.sizeVersion++;
    this.hasMask = false;
  }

  /**
   * Segmenter çıktısıyla çağrılır. data null ise kişi yok → holdMs sonra maske boşaltılır.
   * @param {Float32Array|null} data  w×h, 0..1, satır 0 üstte
   * @param {boolean} [isBackground]  model arka plan olasılığı veriyor (kişi = 1 - değer)
   * @param {number|null} [stamp]  F21 ölçümü: karenin kamera geri çağrısı zamanı (ms); `stamp` alanına yazılır
   */
  update(data, w, h, isBackground = false, stamp = null) {
    if (this.frozen) return;
    if (!data) {
      const now = this.#now();
      if (this.#lostAt < 0) this.#lostAt = now;
      if (now - this.#lostAt < this.#cfg.holdMs) return; // kısa kayıpta son maskeyi tut
      this.bbox.empty = true;
      if (this.hasMask) {
        this.cpu.fill(0);
        this.bytes.fill(0);
        this.version++;
      }
      return;
    }
    this.#lostAt = -1;
    this.stamp = stamp;
    if (w !== this.width || h !== this.height) this.#resize(w, h);

    const a = this.hasMask ? this.emaAlpha : 1;
    const cpu = this.cpu;
    const bytes = this.bytes;
    const inv = this.invert !== isBackground;
    const thr = this.#cfg.bboxThreshold;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const v = inv ? 1 - data[i] : data[i];
        const m = cpu[i] + (v - cpu[i]) * a;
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
    // bbox: maske uzayında normalize [0,1], y aşağı. Kişi yoksa empty = true.
    const b = this.bbox;
    b.empty = x1 < 0;
    if (!b.empty) {
      b.x0 = x0 / w;
      b.y0 = y0 / h;
      b.x1 = (x1 + 1) / w;
      b.y1 = (y1 + 1) / h;
    }
    this.hasMask = true;
    this.version++;
  }

  /**
   * F21c: worker'ın yumuşattığı maskeyi bellekten belleğe alır (piksel döngüsü yok; ADR-0047 §3-4). Girdi zaten kişi olasılığı,
   * ters çevrilmiş ve EMA uygulanmış. Boyut aynıysa `cpu`/`bytes` dizileri AYNI kalır (GPU dokusu yeniden kurulmaz, sizeVersion artmaz).
   * Donmuşken yok sayılır. Maske yoksa `update(null, ...)` yolu kullanılır (holdMs).
   * @param {{ cpu: Float32Array, bytes: Uint8Array, bbox: { empty: boolean, x0: number, y0: number, x1: number, y1: number }|null,
   *   width: number, height: number }} m
   * @param {number|null} [stamp]  F21 ölçümü: kamera geri çağrısı zamanı (ms)
   */
  adopt(m, stamp = null) {
    if (this.frozen) return;
    if (!m || !m.cpu) {
      this.update(null, 0, 0);
      return;
    }
    this.#lostAt = -1;
    this.stamp = stamp;
    if (m.width !== this.width || m.height !== this.height) this.#resize(m.width, m.height);
    this.cpu.set(m.cpu);
    this.bytes.set(m.bytes);
    const b = this.bbox;
    const s = m.bbox;
    if (!s || s.empty) b.empty = true;
    else {
      b.empty = false;
      b.x0 = s.x0;
      b.y0 = s.y0;
      b.x1 = s.x1;
      b.y1 = s.y1;
    }
    this.hasMask = true;
    this.version++;
  }

  /** Test: kişi olmadan sentetik silüet (baş + gövde elipsi; `config.mask.testShape`). Donmuşken de yazar, donma durumu korunur. */
  fillTestMask(w, h) {
    const data = new Float32Array(w * h);
    const T = this.#cfg.testShape;
    const aspect = w / h;
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const u = (x / w - 0.5) * aspect;
        const v = y / h;
        const head = Math.hypot(u / T.headR, (v - T.headY) / T.headR);
        const torso = Math.hypot(u / T.torsoRx, (v - T.torsoY) / T.torsoRy);
        data[i] = Math.min(head, torso) < 1 ? 1 : 0;
      }
    }
    const wasFrozen = this.frozen;
    this.frozen = false;
    this.update(data, w, h);
    this.frozen = wasFrozen;
  }

  setFrozen(on) {
    this.frozen = on;
  }
}

/** @param {MaskConfig} cfg  `config.mask` @param {{ now?: () => number }} [opts] */
export function createMask(cfg, opts) {
  return new Mask(cfg, opts);
}
