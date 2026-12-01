// program.js: program sahnesi (operatörlerin nesneleri, projektör uzayı) ve onun render hedefi.
// Projektör uzayı: dikey [-1, 1], yatay [-outAspect, outAspect], y yukarı (ADR-0018 §3).
// Hedef çözünürlüğü projektör canvas'ınınkidir; projektör yokken config.output.virtualWidth/Height.

import * as THREE from 'three/webgpu';

/** Çizim tamponu boyutu: CSS boyutu × piksel oranı (en az 1). Saf. */
export function drawingSize(cssW, cssH, dpr) {
  return { w: Math.max(1, Math.round(cssW * dpr)), h: Math.max(1, Math.round(cssH * dpr)) };
}

export function createProgram(config) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10); // legacy effectCamera ile aynı
  camera.position.z = 1;
  // HalfFloat: toplamsal ışık 1'i aşabilir, bileşim kıssa da bant oluşmasın (legacy rt ile aynı).
  const target = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true });
  let key = '';
  let outAspect = config.output.virtualWidth / config.output.virtualHeight;

  return {
    scene,
    camera,
    target,
    get outAspect() {
      return outAspect;
    },
    get width() {
      return target.width;
    },
    get height() {
      return target.height;
    },
    /** Hedef boyutu değişince render hedefi ve kamera. */
    setSize(w, h) {
      const k = `${w}x${h}`;
      if (k === key) return false;
      key = k;
      target.setSize(w, h);
      outAspect = w / h;
      camera.left = -outAspect;
      camera.right = outAspect;
      camera.updateProjectionMatrix();
      return true;
    },
    dispose() {
      target.dispose();
    },
  };
}
