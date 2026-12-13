// library-dock.js: Kütüphane yan paneli (F15b2, ADR-0038; ui/ekle-layer.js'in yerini alır).
// Boş arama = Kütüphane v2 (`createLibraryPanel` içeriği aynen: çipler, ızgara, ayrıntı, dosya bırakma alanı); yazınca ızgaranın altında "Komutlar"
// bölümü (`paletteItems` + `filterCommands`). Ayrı arama kutusu yok: Kütüphane'nin `searchbox`ı beslenir.
// Biçim: <dialog> DEĞİL; `app-main` içinde dock'un kardeşi `<aside>` + ince ray düğmesi (panel kapalıyken de görünür). Önizlemeyi örtmez, bu yüzden
// sürüklerken gizlenmez; panel sürükleme sonrası açık kalır. Açık/kapalı durumu workspace modelindedir (`libraryOpen`); Canlı'da (sahne modu) panel ve
// ray gizli, ⌘K etkisiz. ⌘K genel kısayoldan gelir (`app.openPalette` → `toggle`); burada yalnız panel içi tuşlar var:
// Esc paneli kapatmaz (arama doluysa temizler, değilse odağı açan öğeye/önizlemeye döndürür), ↑/↓/Enter komut bölümünde.
// Yapı:  aside.lib-dock[data-side][data-open] > div.lib-dock-head > h2.lib-dock-title "Kütüphane"
//          + div.lib-dock-body > Kütüphane paneli + p.lib-hint + section.lib-commands (role=listbox "Komutlar" > .pal-item[role=option])
//        button.lib-dock-rail[data-side][aria-expanded][aria-controls] (aside'ın kardeşi)
import { el, uniqueId } from './dom.js';
import { createLibraryPanel } from './panels/library.js';
import { filterCommands } from './palette.js';
import { attachDropTarget } from './dnd.js';
import { libraryDockAccepts } from './dnd-model.js';

/** Sahne sütununun tarafına göre Kütüphane paneli karşı yanda durur (sağdaki Sahne → panel solda). */
export function dockSide(sceneSide) {
  return sceneSide === 'left' ? 'right' : 'left';
}

/**
 * Panel içi Esc kararı (saf). `query` doluysa aramayı temizler, değilse odağı geri verir; panel hiçbir zaman kapanmaz.
 * @param {{ key: string, query: string, focusInside: boolean }} o
 * @returns {'clearQuery'|'returnFocus'|null} null: tuş burada işlenmez
 */
export function dockKeyAction({ key, query, focusInside }) {
  if (key !== 'Escape' || !focusInside) return null;
  return query ? 'clearQuery' : 'returnFocus';
}

/**
 * ⌘K / ray kararı (saf): Canlı'da etkisiz, kapalıysa açıp arama kutusunu odaklar; açıksa odak paneldeyse kapatır,
 * odak dışarıdaysa önce aramaya odaklanır (`focus`; ikinci ⌘K kapatır). Ray tıklaması `focusInside: true` verir (salt aç/kapa).
 * @param {{ open: boolean, sceneMode: boolean, focusInside?: boolean }} o
 * @returns {'open'|'focus'|'close'|null}
 */
export function dockToggleAction({ open, sceneMode, focusInside = true }) {
  if (sceneMode) return null;
  if (!open) return 'open';
  return focusInside ? 'close' : 'focus';
}

/**
 * Paneli kurar. Başlangıçta DOM hazır; açılışta yalnız görünürlük + odak (≤150 ms hedefi).
 * @param {object} o
 * @param {object} o.libraryDeps createLibraryPanel bağımlılıkları (store, registry, selection, platform, importer, dropRouter?; `onAdded` verilmez)
 *   `dropRouter` varsa panelin kendisi de bırakma hedefidir (dosya + operatör; kendi sürüklemesi sürerken değil)
 * @param {object} o.config platform config (`ui.libraryDock`, `ui.dnd`)
 * @param {object} o.workspace createWorkspaceModel sonucu (`isLibraryOpen/setLibraryOpen/toggleLibrary`, `sceneMode`, `subscribe`)
 * @param {() => object[]} o.getCommands açılışta okunan komut öğeleri (`paletteItems` biçimi)
 * @param {(item: object) => void} o.onRun komut seçilince
 * @returns {{ element: HTMLElement, rail: HTMLButtonElement, open(from?: HTMLElement|null): void, close(): void, toggle(from?: HTMLElement|null): void,
 *   isOpen(): boolean, setSide(side: 'left'|'right'): void, sync(): void, focusSearch(): void, dispose(): void }}
 */
export function createLibraryDock({ libraryDeps, config, workspace, getCommands, onRun }) {
  const D = config.ui.libraryDock;
  const library = createLibraryPanel({ ...libraryDeps, config });
  const search = library.element.querySelector('[role="searchbox"]');
  const libEmpty = library.element.querySelector('.library-empty');

  const listId = uniqueId('lib-cmd');
  const dockId = uniqueId('lib-dock');
  const cmdList = el('div', { id: listId, className: 'pal-list lib-cmd-list', role: 'listbox', tabindex: '0', 'aria-label': 'Komutlar' });
  const cmdSection = el('section', { className: 'lib-commands', 'aria-label': 'Komutlar', hidden: true },
    el('h3', { className: 'keys-group', textContent: 'Komutlar' }), cmdList);
  const element = el('aside', { id: dockId, className: 'lib-dock', 'aria-label': 'Kütüphane', hidden: true, dataset: { side: 'left', open: '0' } },
    el('div', { className: 'lib-dock-head' }, el('h2', { className: 'lib-dock-title', textContent: 'Kütüphane' })),
    el('div', { className: 'lib-dock-body' }, library.element,
      el('p', { className: 'lib-hint' }, 'Bir nesneyi sürükleyip önizlemeye bırakabilirsin. Dosyalar da olur.'), cmdSection));
  const rail = el('button', { type: 'button', className: 'lib-dock-rail', 'aria-label': 'Kütüphane', 'aria-expanded': 'false', 'aria-controls': dockId, dataset: { side: 'left' } },
    el('span', { className: 'lib-dock-rail-mark', 'aria-hidden': 'true' }));
  // Genişlikler config'ten (CSS `library-dock.css` bu değişkenleri okur)
  element.style.setProperty('--lib-dock-w', `${D.width}px`);
  rail.style.setProperty('--lib-rail-w', `${D.railWidth}px`);

  let all = [];
  let results = [];
  let active = 0;
  let opener = null;
  let dragging = false;
  let shown = false;
  let disposed = false;

  const visible = () => workspace.isLibraryOpen() && !workspace.sceneMode;
  const isOpen = () => !disposed && visible();
  const focusInside = () => element.contains(document.activeElement);

  // --- komut bölümü ------------------------------------------------------------------------------------------------------
  function paintActive() {
    [...cmdList.children].forEach((opt, i) => {
      const on = i === active;
      opt.setAttribute('aria-selected', String(on));
      if (on) {
        cmdList.setAttribute('aria-activedescendant', opt.id);
        opt.scrollIntoView?.({ block: 'nearest' });
      }
    });
    if (results.length === 0) cmdList.removeAttribute('aria-activedescendant');
  }
  function renderCommands() {
    cmdList.replaceChildren(...results.map((it, i) => {
      const opt = el('div', { id: `${listId}-opt-${i}`, className: 'pal-item', role: 'option', 'aria-selected': 'false', dataset: { kind: it.kind, id: it.id } },
        el('span', { className: 'pal-label', textContent: it.label }),
        it.hint ? el('span', { className: 'pal-hint', textContent: it.hint }) : null);
      opt.addEventListener('mousedown', (e) => e.preventDefault()); // odak arama kutusunda kalsın
      opt.addEventListener('mousemove', () => { if (active !== i) { active = i; paintActive(); } });
      opt.addEventListener('click', () => run(i));
      return opt;
    }));
    cmdSection.hidden = results.length === 0;
    paintActive();
  }
  function refilter() {
    results = filterCommands(all, search?.value ?? '');
    active = 0;
    renderCommands();
  }
  function run(i) {
    const it = results[i];
    if (!it) return;
    onRun(it); // panel açık kalır
  }
  search?.addEventListener('input', refilter);

  // --- görünürlük --------------------------------------------------------------------------------------------------------
  /** Modelden DOM'a (workspace aboneliği + açma/kapama sonrası): idempotent. */
  function sync() {
    if (disposed) return;
    const live = workspace.sceneMode;
    const on = visible();
    rail.hidden = live;
    rail.setAttribute('aria-expanded', String(on));
    element.hidden = !on;
    element.dataset.open = on ? '1' : '0';
    if (on && !shown) { // kapalıdan açığa: komutlar yenilenir, arama sıfırlanır
      all = getCommands();
      if (search && search.value !== '') {
        search.value = '';
        search.dispatchEvent(new Event('input', { bubbles: true })); // Kütüphane süzgeci + komut bölümü sıfırlanır
      } else {
        library.onShow();
        refilter();
      }
    }
    shown = on;
  }
  const unsub = workspace.subscribe(sync);

  function restoreFocus() {
    const o = opener;
    opener = null;
    if (o?.isConnected && typeof o.focus === 'function') { o.focus(); return; }
    const host = document.querySelector(config.ui.libraryDock.previewSelector);
    if (host?.isConnected && host.tabIndex >= 0) { host.focus(); return; }
    if (document.activeElement instanceof HTMLElement && element.contains(document.activeElement)) document.activeElement.blur();
  }
  function open(from = null) {
    if (disposed || workspace.sceneMode) return;
    if (!isOpen()) {
      opener = from ?? (document.activeElement instanceof HTMLElement && !element.contains(document.activeElement) ? document.activeElement : null);
      workspace.setLibraryOpen(true); // abone sync() çağırır; yine de eşzamanlı
      sync();
    }
    library.focusSearch();
  }
  function close() {
    if (disposed || !isOpen()) return;
    const had = focusInside();
    workspace.setLibraryOpen(false);
    sync();
    if (had) restoreFocus();
    else opener = null;
  }
  /** `fromKey`: ⌘K (odak dışarıdaysa önce aramaya odaklanır); ray tıklaması salt aç/kapa. */
  const toggle = (from = null, { fromKey = false } = {}) => {
    const focusInside = !fromKey || element.contains(document.activeElement);
    const a = dockToggleAction({ open: isOpen(), sceneMode: workspace.sceneMode, focusInside });
    if (a === 'open' || a === 'focus') open(from);
    else if (a === 'close') close();
  };
  rail.addEventListener('click', () => toggle(rail));

  // --- klavye (yakalama aşaması: Kütüphane'nin kendi dinleyicilerinden önce) ---------------------------------------------
  const libraryHasResults = () => !(libEmpty && !libEmpty.hidden);
  element.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    const esc = dockKeyAction({ key: e.key, query: search?.value ?? '', focusInside: true });
    if (esc) {
      stop(); // aynı Esc genel kısayolda seçimi de temizlemesin
      if (esc === 'clearQuery') {
        search.value = '';
        search.dispatchEvent(new Event('input', { bubbles: true }));
        search.focus();
      } else restoreFocus();
      return;
    }
    const nav = e.key === 'ArrowDown' || e.key === 'ArrowUp';
    if (!nav && e.key !== 'Enter') return;
    // Komutlar: kendi listbox'ı odaktaysa ya da arama kutusunda Kütüphane'de sonuç yokken komut eşleşiyorsa
    const inCmd = e.target === cmdList;
    const fromSearch = e.target === search && results.length > 0 && !libraryHasResults();
    if (!inCmd && !fromSearch) return;
    stop();
    if (e.key === 'Enter') run(active);
    else if (results.length > 0) {
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
      paintActive();
    }
  }, true);

  // --- sürükleme: yalnız kendi sürüklemesini bırakma hedefinden dışlamak için (panel görünür kalır, gizleme yok) ----------
  function endDrag() {
    window.removeEventListener('dragend', endDrag, true);
    window.removeEventListener('drop', endDrag, true);
    dragging = false;
  }
  element.addEventListener('dragstart', () => {
    dragging = true;
    window.addEventListener('dragend', endDrag, true); // kaynak düğüm yeniden çizilirse dragend panele kabarcıklanmaz
    window.addEventListener('drop', endDrag, true);
  });
  element.addEventListener('dragend', endDrag);

  // --- bırakma hedefi (F15b): panel gövdesine bırakılan dosya/operatör ortak yönlendiriciye gider --------------------------
  // Kütüphane'nin kendi bırakma alanı olayı durdurur (stopPropagation), çift işlenmez.
  const detachDrop = libraryDeps?.dropRouter
    ? attachDropTarget(element, { router: libraryDeps.dropRouter, accept: (kind) => libraryDockAccepts(kind, dragging) })
    : () => {};

  sync();

  return {
    element,
    rail,
    open,
    close,
    toggle,
    isOpen,
    sync,
    /** Panel tarafı: 'left' | 'right' (dockSide ile Sahne sütununun karşısı). */
    setSide(side) {
      const s = side === 'right' ? 'right' : 'left';
      element.dataset.side = s;
      rail.dataset.side = s;
    },
    focusSearch: () => library.focusSearch(),
    dispose() {
      if (disposed) return;
      disposed = true;
      unsub();
      endDrag();
      detachDrop();
      library.dispose();
      element.remove();
      rail.remove();
    },
  };
}
