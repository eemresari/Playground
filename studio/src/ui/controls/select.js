// controls/select.js: açılır liste (enum, seçenek sayısı ui.inspector.segmentedMax'tan fazlaysa; bağlama menüsünde eğri).
import { el } from '../dom.js';

/**
 * @param {object} o
 * @param {string} o.label aria-label
 * @param {{ value: any, label: string }[]} o.options
 * @param {any} o.value
 * @param {(value: any) => void} [o.onCommit] yoksa yalnız form alanı (değer `.value` ile okunur)
 */
export function createSelect({ label, options, value, onCommit }) {
  const element = el(
    'select',
    { className: 'st-select', 'aria-label': label },
    ...options.map((o) => el('option', { value: String(o.value), textContent: o.label })),
  );
  const pick = (v) => {
    const i = options.findIndex((o) => o.value === v);
    if (i >= 0) element.selectedIndex = i;
  };
  pick(value);
  if (onCommit) element.addEventListener('change', () => onCommit(options[element.selectedIndex]?.value));
  return {
    element,
    get value() {
      return options[element.selectedIndex]?.value;
    },
    set(v) {
      if (document.activeElement !== element) pick(v);
    },
    dispose() {},
  };
}
