// controls/segmented.js: birbirini dışlayan seçenekler (tasarım dili Segmented: `st-seg`, seçili `aria-pressed`).
// Enum parametreleri (≤ ui.inspector.segmentedMax seçenek) ve Inspector'daki ses kaynağı seçimi kullanır.
import { el } from '../dom.js';

/**
 * @param {object} o
 * @param {string} o.label grup adı (aria-label)
 * @param {{ value: any, label: string }[]} o.options
 * @param {any} o.value seçili değer
 * @param {(value: any) => void} o.onCommit
 */
export function createSegmented({ label, options, value, onCommit }) {
  let current = value;
  const buttons = options.map((o) =>
    el('button', {
      type: 'button',
      textContent: o.label,
      'aria-pressed': String(o.value === current),
      dataset: { value: String(o.value) },
      onclick: () => onCommit(o.value),
    }),
  );
  const element = el('div', { className: 'st-seg', role: 'group', 'aria-label': label }, ...buttons);
  return {
    element,
    set(v) {
      if (v === current) return;
      current = v;
      options.forEach((o, i) => buttons[i].setAttribute('aria-pressed', String(o.value === v)));
    },
    dispose() {},
  };
}
