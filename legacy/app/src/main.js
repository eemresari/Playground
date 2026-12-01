// main.js — giriş: kontrol arayüzü iskeleti → motor (WebGPU, kamera, segmentasyon) → sahne (katmanlar) → arayüz bağlanır.
// Projektör çıktısı ayrı pencerede (public/output.html), arayüzdeki "Çıktı penceresi" ile açılır.

import { Engine } from './engine/engine.js';
import { SceneStore } from './engine/scene.js';
import { ControlUI } from './ui/app.js';

async function main() {
  const ui = new ControlUI(document.querySelector('#app'));
  const engine = new Engine();
  await engine.init(ui.canvas);
  const scene = new SceneStore(engine);
  ui.attach(engine, scene);
  await scene.restoreOrDefault();

  // Durum işareti (üretim modunda da): Electron kabuğu açılış süresini ölçer, e2e hazır olmayı ve backend'i okur.
  document.documentElement.dataset.studioBackend = engine.renderer.backend?.isWebGPUBackend ? 'webgpu' : 'webgl';
  document.documentElement.dataset.studioReady = '1';

  if (import.meta.env.DEV) {
    // Konsoldan erişim: gommage.verifyNoise() → CPU/GPU dN eşleşmesi (~1e-4 beklenir).
    const layer = (id) => engine.layers.get(id)?.instance;
    window.gommage = {
      engine, scene, ui, layer,
      verifyNoise: () => layer('gommage')?.verifyNoise() ?? Promise.reject(new Error('gommage katmanı yok')),
    };
  }
}

function showError(err) {
  console.error(err);
  const el = document.createElement('pre');
  el.className = 'fatal';
  el.textContent = `Hata: ${err?.message ?? err}`;
  document.body.appendChild(el);
}

main().catch(showError);
