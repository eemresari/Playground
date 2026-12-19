// content-menu.js: görünüm seçicideki "Yüzey" menüsü (F20b2 Y19b, tasarım İçerik A). Açılış/kapanış davranışı layout-menu.js ile aynı:
// düğme aç/kapar, Esc kapatır ve odağı düğmeye döndürür, dış tıklama ve odak kaybı kapatır, Yukarı/Aşağı/Home/End gezinir.
// Menü yalnız OLAY yayar (`onSelect(id|null)`: null = Çıktı); durum viewport.js'tedir. Öğeler content-model.js `contentMenuItems` (saf).
// testid: menü `view-surface-menu` (düğme), öğeler `view-surface-output` / `view-surface-<id>`. Stil: surface-content.css + app.css `.app-menu*`.
import { el, uniqueId } from './dom.js';

/**
 * @param {{ onSelect: (id: string|null) => void }} o
 * @returns {{ element: HTMLElement, button: HTMLButtonElement, menu: HTMLElement, setModel(m: { visible: boolean, activeId: string|null, activeLabel: string, activeColorVar: string|null, items: object[] }): void, close(refocus?: boolean): void, isOpen(): boolean, dispose(): void }}
 */
export function createContentMenu({ onSelect }) {
  const menuId = uniqueId('content-menu');
  const dot = el('span', { className: 'vp-content-dot', 'aria-hidden': 'true' });
  const label = el('span', { className: 'vp-content-label', textContent: 'Çıktı' });
  const button = el(
    'button',
    { type: 'button', className: 'vp-layout-btn vp-content-btn', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-controls': menuId, title: 'Yüzey içeriği: düzenlenecek yüzeyi seç', dataset: { testid: 'view-surface-menu' } },
    el('span', { className: 'vp-content-prefix', textContent: 'Yüzey ' }),
    dot,
    label,
    el('span', { className: 'vp-layout-caret', 'aria-hidden': 'true', textContent: ' ▾' }),
  );
  const menu = el('div', { id: menuId, className: 'app-menu vp-content-menu', role: 'menu', 'aria-label': 'Yüzey içeriği', hidden: true });
  const element = el('div', { className: 'app-menu-wrap vp-content', hidden: true }, button, menu);

  let model = { visible: false, activeId: null, activeLabel: 'Çıktı', activeColorVar: null, items: [] };
  const isOpen = () => !menu.hidden;
  const options = () => [...menu.querySelectorAll('[role^="menuitem"]:not([aria-disabled="true"])')];

  function paintButton() {
    element.hidden = !model.visible;
    label.textContent = model.activeLabel;
    dot.style.background = model.activeColorVar ? `var(${model.activeColorVar})` : '';
    dot.hidden = !model.activeColorVar;
    button.dataset.active = model.activeId ?? '';
  }

  function render() {
    const rows = [];
    let sepDone = false;
    for (const it of model.items) {
      if (it.kind === 'surface' && !sepDone) {
        sepDone = true;
        rows.push(el('div', { className: 'vp-content-group', textContent: `Yüzey tuvalleri (${model.items.length - 1})`, role: 'presentation' }));
      }
      const checked = (it.id ?? null) === (model.activeId ?? null);
      rows.push(
        el(
          'button',
          {
            type: 'button',
            className: 'app-menu-opt vp-layout-opt vp-content-opt',
            role: 'menuitemradio',
            tabIndex: -1,
            'aria-checked': String(checked),
            'aria-disabled': it.disabled ? 'true' : null,
            dataset: { testid: it.kind === 'output' ? 'view-surface-output' : `view-surface-${it.id}` },
            onclick: () => {
              if (it.disabled) return;
              close(true);
              onSelect(it.id ?? null);
            },
          },
          el('span', { className: 'vp-content-dot', 'aria-hidden': 'true', style: it.colorVar ? `background:var(${it.colorVar})` : 'visibility:hidden' }),
          el('span', { className: 'vp-layout-label', textContent: it.label }),
          el('span', { className: 'vp-layout-hint', textContent: it.disabled ? 'kapalı' : it.hint }),
        ),
      );
    }
    menu.replaceChildren(...rows);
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
    if (isOpen() || !model.visible) return;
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
    setModel(m) {
      model = { ...model, ...m };
      paintButton();
      if (!model.visible) close(false);
      else if (isOpen()) {
        const at = options().indexOf(document.activeElement);
        render();
        if (at >= 0) options()[Math.min(at, options().length - 1)]?.focus();
      }
    },
    close,
    isOpen,
    dispose() {
      close(false);
    },
  };
}
