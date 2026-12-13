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
 * @param {boolean} [o.compact] true: hex metni yok (bağlı kutudaki A/B uç seçicileri; 260 px sütuna sığar)
 */
export function createColor({ nodeId, key, spec, label, value, onCommit, compact = false }) {
  const session = createEditSession(nodeId, key);
  let current = String(value).toLowerCase();
  const input = el('input', { type: 'color', className: 'st-color', 'aria-label': label, value: current });
  const hex = el('span', { className: 'val', textContent: current });
  const element = el('span', { className: `st-color-field${compact ? ' is-compact' : ''}` }, input);
  if (!compact) element.append(hex);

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
    /** Bağlı satır (renk bağı, ADR-0037): taban renk seçici devre dışı, taban gösterilir. */
    setBound(token) {
      input.disabled = Boolean(token);
    },
    /** Çözülmüş renk gösterilmez (taban gösterilir); sinyal sözleşmesi için no-op. */
    setLive() {},
    dispose() {},
  };
}
