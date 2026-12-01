// renderer.js: tek WebGPURenderer (önizleme canvas'ında). WebGL'e sessiz düşüş yok (ADR-0005): WebGPU arka ucu
// açılamazsa açık hata. Zemin her karede yeniden uygulanır (applyClear, ADR-0006).

import { WebGPURenderer } from 'three/webgpu';

/** @param {HTMLCanvasElement} canvas @param {object} config */
export async function createWebGPURenderer(canvas, config) {
  if (typeof navigator === 'undefined' || !navigator.gpu) {
    throw new Error('WebGPU yok. Chrome/Edge (ya da uygulama) kullan ve chrome://gpu sayfasını kontrol et.');
  }
  const renderer = new WebGPURenderer({ canvas, antialias: false });
  await renderer.init();
  if (!renderer.backend?.isWebGPUBackend) {
    renderer.dispose();
    throw new Error('WebGPU arka ucu açılamadı (WebGL yedeği kullanılmaz). chrome://gpu sayfasını kontrol et.');
  }
  applyClear(renderer, config);
  return renderer;
}

/**
 * Çıktı zemini saf siyah: config.render.clearColor (0x000000), clearAlpha; renk temizliği açık (autoClear,
 * autoClearColor; three Renderer alanları). Operatörün kapattığı temizlik bir sonraki geçişte geri açılır.
 */
export function applyClear(renderer, config) {
  renderer.autoClear = true;
  renderer.autoClearColor = true;
  renderer.setClearColor(config.render.clearColor, config.render.clearAlpha);
}
