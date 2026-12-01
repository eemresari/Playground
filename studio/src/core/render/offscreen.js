// offscreen.js: test kancası yardımcısı (F8 T7b; plan T9a test.operators.verify). Bir TSL renk düğümünü float render hedefine
// çizip RGBA float olarak okur. Canvas'a ya da programa çizmez: `verifyNoise` gibi GPU/CPU eşleşme doğrulamaları içindir.
// Operatörler render hedefine dokunamaz (K18); platform bu işlevi `inst.verifyNoise(...)` çağrısına verir.

import * as THREE from 'three/webgpu';

/**
 * @param {import('three/webgpu').WebGPURenderer} renderer
 * @param {import('three/webgpu').Node} colorNode  rgb çıktı (ör. vec3(dN)); uv() düğümleri tam kare quad'ın uv'sidir
 * @param {number} width
 * @param {number} height
 * @returns {Promise<Float32Array>} width*height*4 RGBA (satır sırası renderer'a bağlı)
 */
export async function renderNodeToFloat(renderer, colorNode, width, height) {
  const rt = new THREE.RenderTarget(width, height, { type: THREE.FloatType });
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10);
  camera.position.z = 1;
  const material = new THREE.MeshBasicNodeMaterial();
  material.colorNode = colorNode;
  const geometry = new THREE.PlaneGeometry(2, 2);
  scene.add(new THREE.Mesh(geometry, material));
  const previous = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(previous);
    return await renderer.readRenderTargetPixelsAsync(rt, 0, 0, width, height);
  } finally {
    renderer.setRenderTarget(previous);
    rt.dispose();
    material.dispose();
    geometry.dispose();
  }
}
