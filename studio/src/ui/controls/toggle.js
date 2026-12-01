// controls/toggle.js: aç/kapa anahtarı (bool parametre, Inspector "Görünür"). `role=switch` + `aria-checked`.
import { el } from '../dom.js';

/**
 * @param {object} o
 * @param {string} o.label aria-label
 * @param {boolean} o.value
 * @param {(value: boolean) => void} o.onCommit
 */
export function createToggle({ label, value, onCommit }) {
  let current = Boolean(value);
  const element = el(
    'button',
    {
      type: 'button',
      className: 'st-toggle',
      role: 'switch',
      'aria-label': label,
      'aria-checked': String(current),
      onclick: () => onCommit(!current),
    },
    el('span', { className: 'st-toggle-knob', 'aria-hidden': 'true' }),
  );
  return {
    element,
    set(v) {
      const b = Boolean(v);
      if (b === current) return;
      current = b;
      element.setAttribute('aria-checked', String(b));
    },
    dispose() {},
  };
}
