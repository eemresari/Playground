// bind/palette-menu.js: "Palete bağla ▾" listesi (renk parametresi → paletin c1..c<count> yuvası; ADR-0037 §3).
// Her satır küçük renk karesi + "Palet N"; seçim `connection.add { kind: 'palette' }` (tek geri al adımı, map yok) ve kapanır.
// Esc kapatır, ok tuşları satırlar arasında gezer. Graph'a yalnız store.dispatch ile yazar. Inspector menü yuvasına
// (`bind/menu.js` ile aynı arayüz: element, refresh, focus, close, nodeId, param) oturur.
import { el } from '../dom.js';
import { paletteCandidates } from './model.js';

/**
 * @param {object} o
 * @param {object} o.store
 * @param {string} o.nodeId hedef düğüm
 * @param {string} o.param hedef renk parametresi
 * @param {string} o.label parametre etiketi
 * @param {object} o.config platform config (palette)
 * @param {(info: { reason: 'cancel'|'bound'|'gone' }) => void} [o.onClose]
 */
export function createPaletteMenu({ store, nodeId, param, label, config, onClose }) {
  let closed = false;
  let sig = '';
  const list = el('div', { className: 'st-palmenu-list', role: 'menu', 'aria-label': `${label} için palet rengi seç` });
  const element = el('div', { className: 'st-palmenu', dataset: { param } }, list);

  function render(state) {
    const slots = paletteCandidates(state, store.registry, nodeId, param, config);
    const next = JSON.stringify(slots.map((s) => [s.output, s.color]));
    if (next === sig) return slots.length;
    sig = next;
    const hadFocus = list.contains(document.activeElement);
    list.replaceChildren(
      ...slots.map((s) =>
        el(
          'button',
          {
            type: 'button',
            className: 'st-palmenu-item',
            role: 'menuitem',
            dataset: { output: s.output },
            onclick: () => choose(s),
          },
          el('i', { className: 'st-palswatch', 'aria-hidden': 'true', style: `background:${s.color}` }),
          el('span', { textContent: s.label }),
        ),
      ),
    );
    if (hadFocus) focus();
    return slots.length;
  }

  function choose(s) {
    const r = store.dispatch({ type: 'connection.add', kind: 'palette', from: { node: s.node, output: s.output }, to: { node: nodeId, param } });
    if (r.ok) close('bound');
  }

  function close(reason = 'cancel') {
    if (closed) return;
    closed = true;
    element.remove();
    onClose?.({ reason });
  }

  function focus() {
    list.querySelector('button')?.focus();
  }

  element.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close('cancel');
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = [...list.querySelectorAll('button')];
      if (!items.length) return;
      e.preventDefault();
      const at = items.indexOf(document.activeElement);
      const to = e.key === 'ArrowDown' ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
      items[to].focus();
    }
  });

  if (!render(store.state)) closed = true; // aday yok: hiç açılmaz

  return {
    element,
    get nodeId() {
      return nodeId;
    },
    get param() {
      return param;
    },
    get empty() {
      return closed;
    },
    /** Store değişti: yuvalar yenilenir; düğüm gitti, bağlandı ya da aday kalmadıysa kapanır. */
    refresh(state) {
      if (closed) return;
      if (!Object.hasOwn(state.nodes, nodeId) || !render(state)) close('gone');
    },
    focus,
    close,
  };
}
