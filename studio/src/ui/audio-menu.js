// audio-menu.js: üst çubuk "Ses: ..." düğmesi + cihaz menüsü (F14a T6/T7, ADR-0035 §3). Açılır liste (popover): iki bölüm,
// Giriş ve Çıkış; her bölüm `role="listbox"`, seçenekler `role="option"` (`aria-selected`). Esc kapatır ve odağı düğmeye döndürür,
// dış tıklama kapatır, Yukarı/Aşağı/Home/End seçenekler arasında gezer. Mantık `audio-devices-model.js` (`menuSections`); burada yalnız DOM.
import { el, setText, uniqueId } from './dom.js';
import { menuSections } from './audio-devices-model.js';

/**
 * @param {object} o
 * @param {{ state: object, subscribe(fn: Function): () => void, selectInput(id: string): Promise<void>, selectOutput(id: string): Promise<void> }} o.model
 * @param {object} o.config  tam config (`inputs.audio`)
 * @returns {{ element: HTMLElement, button: HTMLButtonElement, menu: HTMLElement, sync(): void, open(): void, close(refocus?: boolean): void, isOpen(): boolean, dispose(): void }}
 */
export function createAudioMenu({ model, config }) {
  const cfg = config.inputs.audio;
  const menuId = uniqueId('audio-menu');
  const button = el('button', {
    type: 'button',
    className: 'app-dev app-audio',
    'aria-haspopup': 'listbox',
    'aria-expanded': 'false',
    'aria-controls': menuId,
    title: 'Ses cihazını seç',
  });
  const menu = el('div', { id: menuId, className: 'app-menu', hidden: true, dataset: { panel: 'ses-cihazi' } });
  const element = el('div', { className: 'app-menu-wrap' }, button, menu);

  const isOpen = () => !menu.hidden;
  const options = () => [...menu.querySelectorAll('[role="option"]:not([aria-disabled="true"])')];

  function render() {
    const sections = menuSections(model.state, cfg);
    menu.replaceChildren(
      ...sections.map((sec) => {
        const labelId = uniqueId('audio-menu-h');
        const box = el('div', { className: 'app-menu-sec', dataset: { section: sec.key } });
        const list = el('div', { className: 'app-menu-list', role: 'listbox', 'aria-labelledby': labelId, 'aria-disabled': String(sec.disabled) });
        for (const o of sec.options) {
          list.append(
            el('button', {
              type: 'button',
              className: 'app-menu-opt',
              role: 'option',
              tabIndex: -1,
              'aria-selected': String(o.selected),
              'aria-disabled': sec.disabled ? 'true' : null,
              textContent: o.label,
              dataset: { id: o.id },
              onclick: () => {
                if (sec.disabled) return;
                void (sec.key === 'input' ? model.selectInput(o.id) : model.selectOutput(o.id));
                close(true);
              },
            }),
          );
        }
        box.append(el('div', { id: labelId, className: 'app-menu-title', textContent: sec.title }), list);
        if (sec.note) box.append(el('div', { className: 'app-menu-note', textContent: sec.note }));
        return box;
      }),
    );
  }

  function sync() {
    setText(button, model.state.inputLabel);
    if (isOpen()) render();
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
    (menu.querySelector('[role="option"][aria-selected="true"]:not([aria-disabled="true"])') ?? options()[0])?.focus();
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
  // Odak menü + düğme dışına çıkınca (Tab) kapanır; relatedTarget null (pencere kaybı, boş alana tık) kapatmaz: dış tık pointerdown'dan kapanır
  element.addEventListener('focusout', (e) => {
    if (isOpen() && e.relatedTarget && !element.contains(e.relatedTarget)) close(false);
  });

  const unsub = model.subscribe(sync);
  sync();
  return {
    element,
    button,
    menu,
    sync,
    open,
    close,
    isOpen,
    dispose() {
      close(false);
      unsub();
    },
  };
}
