// bodyFields.js: R8 GPU alanı yardımcıları (body.js'ten taşındı, F9b-4 T78; davranış aynı). Maske / iç uzaklık / dış uzaklık
// dokuları için: boyut ya da veri dizisi değişince yeni doku (eskisi gecikmeli bırakılır), aynı dizide sürüm değişince needsUpdate.
// Kamera alanları body.js'te, görsel kaynak alanları (T79) bodySources.js'te aynı yardımcıyla kurulur.

import * as THREE from 'three/webgpu';

// --- GPU dokusu (R8) --------------------------------------------------------------------------------

export function makeR8(data, w, h) {
  const tex = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Boyut/veri dizisi değişince yeni doku (eskisi gecikmeli bırakılır), aynı dizide sürüm değişince needsUpdate. */
export function createField(schedule, delayMs) {
  let tex = makeR8(new Uint8Array(1), 1, 1);
  let version = null;
  const pending = new Map(); // zamanlayıcı → bırakılmayı bekleyen eski doku
  return {
    get texture() {
      return tex;
    },
    /** @returns {boolean} doku nesnesi değişti mi (texture düğümünün .value'su güncellenmeli) */
    sync(w, h, data, ver) {
      const img = tex.image;
      if (data !== img.data || w !== img.width || h !== img.height) {
        const old = tex;
        tex = makeR8(data, w, h);
        version = ver;
        const t = schedule(() => {
          pending.delete(t);
          old.dispose();
        }, delayMs);
        pending.set(t, old);
        return true;
      }
      if (ver !== version) {
        version = ver;
        tex.needsUpdate = true;
      }
      return false;
    },
    /** Bekleyen zamanlayıcılar iptal edilir; bekleyen eski dokular ve geçerli doku hemen bırakılır. */
    dispose(cancel) {
      for (const [t, old] of pending) {
        cancel(t);
        old.dispose();
      }
      pending.clear();
      tex.dispose();
    },
  };
}
