// maskStore.js — canlı/donmuş maske, EMA yumuşatma, CPU kopyası, GPU DataTexture.
// Satır 0 = görüntünün üstü (MediaPipe düzeni). DataTexture.flipY=false olduğundan
// shader'da maske v ekseni çevrilerek örneklenir (bkz. maskUV()).

import * as THREE from 'three/webgpu';
import { config } from '../config.js';

export class MaskStore {
  width = 1;
  height = 1;
  /** EMA uygulanmış canlı maske (0..1), CPU kopyası. */
  cpu = new Float32Array(1);
  frozen = false;
  hasMask = false;
  /** Her maske güncellemesinde artar (türetilmiş veriler için). */
  version = 0;
  /** Kişinin sınır kutusu, maske uzayında [0,1] (y aşağı). */
  bbox = { empty: true, x0: 0, y0: 0, x1: 1, y1: 1 };
  emaAlpha = config.mask.emaAlpha;
  invert = config.mask.invert;

  #bytes = new Uint8Array(1);
  texture = this.#makeTexture();
  textureVersion = 0;

  #disposeLater(tex) {
    // O karede hâlâ bağlı olabilir; birkaç kare sonra bırak.
    setTimeout(() => tex.dispose(), config.mask.disposeDelayMs);
  }

  #makeTexture() {
    const tex = new THREE.DataTexture(this.#bytes, this.width, this.height, THREE.RedFormat, THREE.UnsignedByteType);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  }

  #resize(w, h) {
    this.width = w;
    this.height = h;
    this.cpu = new Float32Array(w * h);
    this.#bytes = new Uint8Array(w * h);
    // Boyut değişince yeni texture; kullanan TextureNode'lar textureVersion'a bakıp .value'yu günceller.
    const old = this.texture;
    this.texture = this.#makeTexture();
    this.textureVersion++;
    this.#disposeLater(old);
    this.hasMask = false;
  }

  #lostAt = -1;

  /**
   * Segmenter callback'i içinden çağrılır. data null ise kişi yok → holdMs sonra maske boşaltılır.
   * @param {boolean} [isBackground] model arka plan olasılığı veriyor (kişi = 1 - değer)
   */
  update(data, w, h, isBackground = false) {
    if (this.frozen) return;
    if (!data) {
      const now = performance.now();
      if (this.#lostAt < 0) this.#lostAt = now;
      if (now - this.#lostAt < config.mask.holdMs) return; // kısa kayıpta son maskeyi tut
      this.bbox.empty = true;
      if (this.hasMask) {
        this.cpu.fill(0);
        this.#bytes.fill(0);
        this.texture.needsUpdate = true;
        this.version++;
      }
      return;
    }
    this.#lostAt = -1;
    if (w !== this.width || h !== this.height) this.#resize(w, h);

    const a = this.hasMask ? this.emaAlpha : 1;
    const cpu = this.cpu;
    const bytes = this.#bytes;
    const inv = this.invert !== isBackground;
    const thr = config.mask.bboxThreshold;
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
    // bbox: maske uzayında normalize [0,1], y aşağı doğru. Kişi yoksa empty=true.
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
    this.texture.needsUpdate = true;
  }

  /** Test: kişi olmadan geliştirmek için sentetik silüet (baş + gövde elipsi). ?testmask=1 */
  fillTestMask(w, h) {
    const data = new Float32Array(w * h);
    const T = config.mask.testShape;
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
