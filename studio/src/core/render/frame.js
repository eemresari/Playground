// frame.js: bir karenin çizim sırası (saf: GPU çağrıları parametreyle gelir → Vitest'te sahte renderer'la sınanır).
// Çıktı zemini (ADR-0006) operatörlerin önüne ve arkasına yeniden uygulanır: operatör update'i ya da program
// render'ı sırasında (ör. onBeforeRender) clearColor/autoClear değiştirilse bile güvenlik bileşimi saf siyah zeminle
// çizilir. Sıra: zemin → update → zemin → program → zemin → güvenlik bileşimi.
import { applyClear } from './renderer.js';

/**
 * @param {object} o
 * @param {object} o.renderer setClearColor ve autoClear alanları olan renderer
 * @param {object} o.config platform config (render.clearColor, render.clearAlpha)
 * @param {(() => void) | null} [o.update] kare güncellemesi (köprü: operatör update'leri)
 * @param {() => void} o.drawProgram program sahnesi → program hedefi
 * @param {() => void} o.composite güvenlik bileşimi → projektör ve önizleme
 */
export function runFrame({ renderer, config, update, drawProgram, composite }) {
  applyClear(renderer, config);
  update?.();
  applyClear(renderer, config);
  drawProgram();
  applyClear(renderer, config);
  composite();
}
