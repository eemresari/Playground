// controls/text.js: metin parametresi (`textarea`). Odaklanmadan bırakmaya kadar bir düzenleme oturumu = tek geri al
// adımı; her `input` olayı store'a yazar (çıktı yazarken güncellenir). IME bileşimi sürerken yazılmaz.
// Odak bu alandayken Cmd/Ctrl+Z alanın kendi geri alıdır (ui/shortcuts.js isEditable).
import { el } from '../dom.js';
import { createEditSession, parseParamInput } from '../params.js';

/**
 * @param {object} o
 * @param {string} o.nodeId
 * @param {string} o.key
 * @param {object} o.spec metin belirtimi (maxLength)
 * @param {string} o.label
 * @param {string} o.value
 * @param {number} o.rows ui.inspector.textRows
 * @param {(value: string, coalesceKey?: string) => void} o.onCommit
 */
export function createText({ nodeId, key, spec, label, value, rows, onCommit }) {
  const session = createEditSession(nodeId, key);
  let current = String(value ?? '');
  const element = el('textarea', {
    className: 'st-text',
    'aria-label': label,
    rows,
    maxLength: spec.maxLength,
    spellcheck: false,
    value: current,
  });

  const emit = () => {
    const p = parseParamInput(spec, element.value);
    if (!p.ok || p.value === current) return;
    current = p.value;
    onCommit(current, session.ensure());
  };
  element.addEventListener('focus', () => session.begin());
  element.addEventListener('input', (e) => {
    if (!e.isComposing) emit();
  });
  element.addEventListener('compositionend', emit);
  element.addEventListener('blur', () => {
    emit();
    session.end();
  });

  return {
    element,
    set(v) {
      const s = String(v ?? '');
      if (s === current) return;
      current = s;
      if (document.activeElement !== element) element.value = s;
    },
    dispose() {},
  };
}
