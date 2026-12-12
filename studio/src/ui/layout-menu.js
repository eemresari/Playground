// layout-menu.js: önizleme araç çubuğunun "Düzen ▾" menüsü (F14b B4a, ADR-0035). Açılış/kapanış davranışı audio-menu.js ile aynı:
// düğme aç/kapar, Esc kapatır ve odağı düğmeye döndürür, dış tıklama ve odak kaybı (Tab) kapatır, Yukarı/Aşağı/Home/End gezinir.
// Menü yalnız OLAY yayar (`onAction`); düzen uygulaması app.js/dock'ta (B4b). Öğeler `panel-layout-model.js` `layoutMenuItems` (saf).
// Hazır düzenler `role=menuitemradio` + `aria-checked`; diğerleri `role=menuitem`. Stil: app.css `.app-menu*` (ses menüsüyle ortak).
import { el, uniqueId } from './dom.js';
import { layoutMenuItems } from './panel-layout-model.js';

/**
 * @param {object} o
 * @param {(action: { type: 'preset', id: string } | { type: 'side', side: 'left'|'right' } | { type: 'toggleColumn' }) => void} o.onAction
 * @returns {{ element: HTMLElement, button: HTMLButtonElement, menu: HTMLElement, setState(s: { preset?: string|null, side?: 'left'|'right', columnHidden?: boolean }): void, open(): void, close(refocus?: boolean): void, isOpen(): boolean, dispose(): void }}
 */
export function createLayoutMenu({ onAction }) {
  const menuId = uniqueId('layout-menu');
  const button = el('button', {
    type: 'button',
    className: 'vp-layout-btn',
    'aria-haspopup': 'menu',
    'aria-expanded': 'false',
    'aria-controls': menuId,
    title: 'Panel düzeni',
  }, 'Düzen ', el('span', { className: 'vp-layout-caret', 'aria-hidden': 'true', textContent: '▾' }));
  const menu = el('div', { id: menuId, className: 'app-menu vp-layout-menu', role: 'menu', 'aria-label': 'Düzen', hidden: true });
  const element = el('div', { className: 'app-menu-wrap vp-layout' }, button, menu);

  let state = { preset: null, side: 'right', columnHidden: false };
  const isOpen = () => !menu.hidden;
  const options = () => [...menu.querySelectorAll('[role^="menuitem"]:not([aria-disabled="true"])')];

  function render() {
    menu.replaceChildren(
      ...layoutMenuItems(state).map((it) => {
        if (it.kind === 'separator') return el('div', { className: 'vp-layout-sep', role: 'separator' });
        const radio = it.kind === 'preset';
        return el(
          'button',
          {
            type: 'button',
            className: 'app-menu-opt vp-layout-opt',
            role: radio ? 'menuitemradio' : 'menuitem',
            tabIndex: -1,
            'aria-checked': radio ? String(it.checked) : null,
            'aria-disabled': it.disabled ? 'true' : null,
            dataset: { kind: it.kind },
            onclick: () => {
              if (it.disabled) return;
              close(true);
              onAction(it.action);
            },
          },
          el('span', { className: 'vp-layout-label', textContent: it.label }),
          ...(it.hint ? [el('span', { className: 'vp-layout-hint', textContent: it.hint })] : []),
        );
      }),
    );
  }

  function onKey(e) {
    if (!isOpen()) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
      return;
    }
    const keys = { ArrowDown: 1, ArrowUp: -1, Home: 'first', End: 'last' };
    if (!(e.key in keys)) return;
    const list = options();
    if (!list.length) return;
    e.preventDefault();
    const at = list.indexOf(document.activeElement);
    const step = keys[e.key];
    const next = step === 'first' ? 0 : step === 'last' ? list.length - 1 : (at + step + list.length) % list.length;
    list[next].focus();
  }
  function onPointer(e) {
    if (isOpen() && !element.contains(e.target)) close(false);
  }
  function open() {
    if (isOpen()) return;
    render();
    menu.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointer, true);
    (menu.querySelector('[aria-checked="true"]:not([aria-disabled="true"])') ?? options()[0])?.focus();
  }
  function close(refocus = false) {
    if (!isOpen()) return;
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('pointerdown', onPointer, true);
    if (refocus) button.focus();
  }
  button.addEventListener('click', () => (isOpen() ? close(true) : open()));
  element.addEventListener('focusout', (e) => {
    if (isOpen() && e.relatedTarget && !element.contains(e.relatedTarget)) close(false);
  });

  return {
    element,
    button,
    menu,
    setState(s) {
      const next = { ...state, ...s };
      const same = next.preset === state.preset && next.side === state.side && next.columnHidden === state.columnHidden;
      state = next;
      if (!same && isOpen()) {
        // yeniden çizim odaklı öğeyi yok eder: aynı sıradaki öğeye odak geri verilir
        const at = options().indexOf(document.activeElement);
        render();
        if (at >= 0) options()[Math.min(at, options().length - 1)]?.focus();
      }
    },
    open,
    close,
    isOpen,
    dispose() {
      close(false);
    },
  };
}
