// context-menu.js: sağ tık menüsü (F19c C4, ADR-0043): Kopyala / Yapıştır / Çoğalt. Görünüm ve davranış `.app-menu` (düzen/ses menüsü, layout-menu.js)
// ile aynı; yalnız imleç konumunda açılır (`position: fixed`, components.css `.ctx-menu`). Menü yalnız komutları çağırır (main.js `commands`).
// F20b1 (Y14, ADR-0046): nesne satırında "Yüzeye taşı ▸" (satır içinde açılan alt liste: yüzeyler + reddedilenler pasif gerekçeyle) ve "Ana katmana al".
// Saf yardımcılar (`contextMenuItems`, `placeContextMenu`) DOM'suz test edilir (test/unit/ui/shortcuts.test.js).
import { el, uniqueId } from './dom.js';
import { clipboardSession } from './clipboard-session.js';
import { detectMac } from './shortcuts.js';

/**
 * Menü öğeleri (saf). Kopyala/Çoğalt seçim ister, Yapıştır pano ister.
 * @param {{ hasSelection: boolean, hasClipboard: boolean, isMac?: boolean }} s
 * @returns {{ id: 'copy'|'paste'|'duplicate', command: string, label: string, hint: string, disabled: boolean }[]}
 */
export function contextMenuItems({ hasSelection, hasClipboard, isMac = false }) {
  const mod = isMac ? '⌘' : 'Ctrl+';
  return [
    { id: 'copy', command: 'copySelection', label: 'Kopyala', hint: `${mod}C`, disabled: !hasSelection },
    { id: 'paste', command: 'pasteClipboard', label: 'Yapıştır', hint: `${mod}V`, disabled: !hasClipboard },
    { id: 'duplicate', command: 'duplicateSelection', label: 'Çoğalt', hint: `${mod}D`, disabled: !hasSelection },
  ];
}

/**
 * Menü sol üst köşesi: imleçte açılır, taşarsa imlecin soluna/yukarısına döner, pencere sınırına (kenar payı) sıkıştırılır.
 * @param {{ x: number, y: number, w: number, h: number, vw: number, vh: number, margin?: number }} p
 * @returns {{ left: number, top: number }}
 */
export function placeContextMenu({ x, y, w, h, vw, vh, margin }) {
  let left = x;
  let top = y;
  if (left + w > vw - margin) left = x - w;
  if (top + h > vh - margin) top = y - h;
  left = Math.max(margin, Math.min(left, vw - margin - w));
  top = Math.max(margin, Math.min(top, vh - margin - h));
  return { left, top };
}

/**
 * @param {object} o
 * @param {Record<string, () => any>} o.commands copySelection / pasteClipboard / duplicateSelection
 * @param {() => boolean} o.hasSelection
 * @param {() => boolean} [o.isLive] Canlı modda menü açılmaz
 * @param {() => (object|null)} [o.surfaceOptions] surface-model `moveOptions` sonucu; seçili nesne için (null: öğeler görünmez)
 * @param {(surfaceId: string|null) => void} [o.moveToSurface] seçili nesneyi yüzeye (id) ya da ana katmana (null) taşır
 * @param {{ ui: { contextMenu: { margin: number } } }} o.config
 * @param {boolean} [o.isMac]
 * @returns {{ open(p: { x: number, y: number, returnFocus?: HTMLElement|null }): boolean, close(refocus?: boolean): void, isOpen(): boolean, menu: HTMLElement, dispose(): void }}
 */
export function createContextMenu({ config, commands, hasSelection, isLive = () => false, isMac = detectMac(), surfaceOptions = null, moveToSurface = null }) {
  const menu = el('div', { id: uniqueId('ctx-menu'), className: 'app-menu ctx-menu', role: 'menu', 'aria-label': 'Nesne', hidden: true, dataset: { testid: 'ctx-menu' } });
  let returnTo = null;
  let moveOpen = false; // "Yüzeye taşı" alt listesi açık mı
  let anchor = { x: 0, y: 0 }; // menünün açıldığı imleç konumu (alt liste açılınca yeniden yerleştirmek için)
  const isOpen = () => !menu.hidden;
  const options = () => [...menu.querySelectorAll('[role="menuitem"]:not([aria-disabled="true"])')];

  /** Yüzey öğeleri (satır içi alt liste); seçenek yoksa boş. */
  function surfaceItems() {
    const opts = surfaceOptions && moveToSurface ? surfaceOptions() : null;
    if (!opts) return [];
    const btn = (testid, label, { disabled = false, hint = '', sub = false, extra = {}, onclick }) => el(
      'button',
      {
        type: 'button',
        className: `app-menu-opt vp-layout-opt${sub ? ' ctx-sub' : ''}`,
        role: 'menuitem',
        tabIndex: -1,
        'aria-disabled': disabled ? 'true' : null,
        title: hint || null,
        dataset: { testid },
        onclick: () => {
          if (disabled) return;
          onclick();
        },
        ...extra,
      },
      el('span', { className: 'vp-layout-label', textContent: label }),
      el('span', { className: 'vp-layout-hint', textContent: hint && sub ? 'atanamaz' : '' }),
    );
    const move = (id) => () => {
      close(true);
      moveToSurface(id);
    };
    const items = [];
    if (opts.surfaces.length > 0) {
      items.push(btn('ctx-move-surface', 'Yüzeye taşı ▸', {
        extra: { 'aria-haspopup': 'menu', 'aria-expanded': String(moveOpen) },
        onclick: () => {
          moveOpen = !moveOpen;
          render();
          reposition(); // alt liste menüyü büyütür: ekrandan taşmasın
          menu.querySelector('[data-testid="ctx-move-surface"]')?.focus();
        },
      }));
      if (moveOpen) {
        for (const s of opts.surfaces) {
          items.push(btn(`ctx-surface-${s.id}`, s.label, { sub: true, disabled: s.disabled, hint: s.hint, onclick: move(s.id) }));
        }
      }
    }
    items.push(btn('ctx-main-layer', 'Ana katmana al', { disabled: opts.main.disabled, onclick: move(null) }));
    return items;
  }

  function render() {
    menu.replaceChildren(
      ...contextMenuItems({ hasSelection: hasSelection(), hasClipboard: clipboardSession.get() != null, isMac }).map((it) => el(
        'button',
        {
          type: 'button',
          className: 'app-menu-opt vp-layout-opt',
          role: 'menuitem',
          tabIndex: -1,
          'aria-disabled': it.disabled ? 'true' : null,
          dataset: { testid: `ctx-${it.id}` },
          onclick: () => {
            if (it.disabled) return;
            close(true);
            commands[it.command]?.();
          },
        },
        el('span', { className: 'vp-layout-label', textContent: it.label }),
        el('span', { className: 'vp-layout-hint', textContent: it.hint }),
      )),
      ...surfaceItems(),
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
    if (e.key === 'Tab') {
      close(false);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      const cur = document.activeElement;
      if (menu.contains(cur) && cur.getAttribute('role') === 'menuitem') {
        e.preventDefault();
        e.stopPropagation();
        cur.click();
      }
      return;
    }
    const cur = document.activeElement;
    if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && menu.contains(cur) && cur.dataset?.testid === 'ctx-move-surface') {
      const want = e.key === 'ArrowRight';
      if (want !== moveOpen) {
        e.preventDefault();
        e.stopPropagation();
        cur.click();
      }
      return;
    }
    const keys = { ArrowDown: 1, ArrowUp: -1, Home: 'first', End: 'last' };
    if (!(e.key in keys)) return;
    const list = options();
    if (!list.length) return;
    e.preventDefault();
    e.stopPropagation();
    const at = list.indexOf(document.activeElement);
    const step = keys[e.key];
    list[step === 'first' ? 0 : step === 'last' ? list.length - 1 : (at + step + list.length) % list.length].focus();
  }
  const onPointer = (e) => {
    if (isOpen() && !menu.contains(e.target)) close(false);
  };
  const onDismiss = () => close(false); // kaydırma / yeniden boyutlandırma / pencere odak kaybı
  const onFocusOut = (e) => {
    if (isOpen() && e.relatedTarget && !menu.contains(e.relatedTarget)) close(false);
  };

  /** Menüyü açıldığı imlece göre (taşarsa sola/yukarı) yerleştirir; içerik değişince yeniden çağrılır. */
  function reposition() {
    const r = menu.getBoundingClientRect();
    const pos = placeContextMenu({ x: anchor.x, y: anchor.y, w: r.width, h: r.height, vw: window.innerWidth, vh: window.innerHeight, margin: config.ui.contextMenu.margin });
    menu.style.left = `${pos.left}px`;
    menu.style.top = `${pos.top}px`;
  }

  function open({ x, y, returnFocus = null }) {
    if (isLive()) return false;
    if (!hasSelection() && clipboardSession.get() == null) return false; // etkin öğe yok: odak girmez, tuşlar sayfaya sızmasın
    if (isOpen()) close(false);
    if (!menu.isConnected) document.body.append(menu);
    moveOpen = false;
    returnTo = returnFocus ?? (document.activeElement && document.activeElement !== document.body ? document.activeElement : null);
    render();
    anchor = { x, y };
    menu.style.visibility = 'hidden';
    menu.hidden = false;
    reposition();
    menu.style.visibility = '';
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointer, true);
    window.addEventListener('scroll', onDismiss, true);
    window.addEventListener('resize', onDismiss);
    window.addEventListener('blur', onDismiss);
    options()[0]?.focus();
    return true;
  }
  function close(refocus = false) {
    if (!isOpen()) return;
    menu.hidden = true;
    if (moveOpen) { // gizli menüde aria-expanded="true" kalmasın: hasOpenMenu() genel kısayolları (ok, Delete, T...) kilitler
      moveOpen = false;
      render();
    }
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('pointerdown', onPointer, true);
    window.removeEventListener('scroll', onDismiss, true);
    window.removeEventListener('resize', onDismiss);
    window.removeEventListener('blur', onDismiss);
    const back = returnTo;
    returnTo = null;
    if (refocus && back?.isConnected) back.focus?.({ preventScroll: true });
  }
  menu.addEventListener('focusout', onFocusOut);

  return {
    open,
    close,
    isOpen,
    menu,
    dispose() {
      close(false);
      menu.removeEventListener('focusout', onFocusOut);
      menu.remove();
    },
  };
}
