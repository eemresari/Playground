// controls/color.js: renk parametresi. Şimdilik yerel `<input type=color>` (tweakpane denemesi T1b'de; ADR-0015).
// Seçici açıkken gelen `input` olayları tek düzenleme oturumudur (tek geri al adımı); `change` oturumu kapatır.
import { el } from '../dom.js';
import { createEditSession, parseParamInput } from '../params.js';

/**
 * @param {object} o
 * @param {string} o.nodeId
 * @param {string} o.key
 * @param {object} o.spec renk belirtimi
 * @param {string} o.label
 * @param {string} o.value '#rrggbb'
 * @param {(value: string, coalesceKey?: string) => void} o.onCommit
 */
export function createColor({ nodeId, key, spec, label, value, onCommit }) {
  const session = createEditSession(nodeId, key);
  let current = String(value).toLowerCase();
  const input = el('input', { type: 'color', className: 'st-color', 'aria-label': label, value: current });
  const hex = el('span', { className: 'val', textContent: current });
  const element = el('span', { className: 'st-color-field' }, input, hex);

  const emit = (end) => {
    const p = parseParamInput(spec, input.value);
    if (p.ok && p.value !== current) {
      current = p.value;
      hex.textContent = current;
      onCommit(current, session.ensure());
    }
    if (end) session.end();
  };
  input.addEventListener('input', () => emit(false));
  input.addEventListener('change', () => emit(true));
  input.addEventListener('blur', () => session.end());

  return {
    element,
    set(v) {
      const s = String(v).toLowerCase();
      if (s === current) return;
      current = s;
      input.value = s;
      hex.textContent = s;
    },
    dispose() {},
  };
}
