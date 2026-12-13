// ekle-layer.js: "Ekle ⌘K" katmanı (F14c2 C3a; ADR-0035 §5, ADR-0032 §4; plan F14 §F14c karar 4-5).
// Tek katman: boş arama = Kütüphane v2 (`createLibraryPanel` içeriği aynen: çipler, ızgara, ayrıntı, dosya bırakma alanı); yazınca
// ızgaranın altında "Komutlar" bölümü (`paletteItems` + `filterCommands`). Ayrı arama kutusu yok: Kütüphane'nin `searchbox`ı beslenir.
// Biçim: yerel <dialog> + `show()` (MODAL DEĞİL: `showModal` inert yapar, önizlemeye bırakma imkânsız olurdu); önizleme panelinin
// üstünde konumlanır. Esc ya da ⌘K kapatır; kapanışta odak açan öğeye döner; açıkken genel kısayollar susar (`dialog[open]`).
// Sürükleme: Kütüphane öğesinde `dragstart` → bir sonraki görevde `data-dragging` (CSS `opacity:0; pointer-events:none`; düğüm DOM'da
// kalır, yoksa Chromium sürüklemeyi iptal eder, plan C3.0); `dragend`'de kalkar, bırakma gerçekleştiyse (`dropEffect≠none`) katman kapanır.
// Katman başlangıçta kurulur (gizli); açılışta yalnız konum + `show()` + odak (≤150 ms hedefi).
import { el, uniqueId } from './dom.js';
import { createLibraryPanel } from './panels/library.js';
import { filterCommands } from './palette.js';
import { attachDropTarget, withDropHooks } from './dnd.js';
import { classifyDragTypes, ekleLayerAccepts, splitDropFiles } from './dnd-model.js';

/**
 * Katman kutusu (saf): önizleme paneli dikdörtgenine göre sol-üste yaslı, genişliği `widthFrac` ile sınırlı (kalan alan bırakma alanı).
 * Önizleme yoksa/ölçülemiyorsa görünüm penceresinde yatay ortalı.
 * @param {{ left: number, top: number, width: number, height: number } | null} rect önizleme paneli
 * @param {{ insetPx: number, maxWidthPx: number, widthFrac: number, fallbackWidthPx: number }} o config.ui.ekleLayer
 * @param {{ width: number, height: number }} viewport
 * @returns {{ left: number, top: number, width: number, maxHeight: number }}
 */
export function layerBox(rect, o, viewport) {
  if (rect && rect.width > 0 && rect.height > 0) {
    const width = Math.max(0, Math.min(o.maxWidthPx, Math.round(rect.width * o.widthFrac), rect.width - 2 * o.insetPx));
    return { left: Math.round(rect.left + o.insetPx), top: Math.round(rect.top + o.insetPx), width, maxHeight: Math.max(0, Math.round(rect.height - 2 * o.insetPx)) };
  }
  const width = Math.max(0, Math.min(o.fallbackWidthPx, viewport.width - 2 * o.insetPx));
  return { left: Math.round((viewport.width - width) / 2), top: o.insetPx, width, maxHeight: Math.max(0, viewport.height - 2 * o.insetPx) };
}

/**
 * Katmanı kurar (gizli). Sınıflar: `dlg ekle-layer` (dialog, `aria-label` "Ekle ve komutlar", `data-dragging` sürüklerken), `dlg-h` (başlık + kapat),
 * `ekle-body` (kaydırılan gövde) > Kütüphane paneli + `section.ekle-commands` (`aria-label` "Komutlar"; `role=listbox` "Komutlar" >
 * `pal-item` `role=option` `data-id`). Arama kutusu: Kütüphane'nin `role=searchbox` "Kütüphanede ara".
 * @param {object} o
 * @param {object} o.libraryDeps createLibraryPanel bağımlılıkları (store, registry, selection, platform, config, importer, dropRouter?; `onAdded` verilmez)
 *   `dropRouter` varsa katmanın kendisi de bırakma hedefidir (dosya + operatör; kendi sürüklemesi sürerken değil); başarılı bırakmada katman kapanır
 * @param {object} o.config platform config (`ui.ekleLayer`, `ui.library.returnToScene`)
 * @param {() => object[]} o.getCommands açılışta okunan komut öğeleri (`paletteItems` biçimi)
 * @param {(item: object) => void} o.onRun komut seçilince, katman kapandıktan sonra
 * @returns {{ element: HTMLDialogElement, open(from?: HTMLElement|null): void, close(): void, isOpen(): boolean, toggle(from?: HTMLElement|null): void, dispose(): void }}
 */
export function createEkleLayer({ libraryDeps, config, getCommands, onRun }) {
  const L = config.ui.ekleLayer;
  const returnToScene = Boolean(config.ui.library?.returnToScene);
  const library = createLibraryPanel({ ...libraryDeps, config, onAdded: () => { if (returnToScene) close(); }, onProjectDrop: () => close() });
  const search = library.element.querySelector('[role="searchbox"]');
  const libEmpty = library.element.querySelector('.library-empty');

  const listId = uniqueId('ekle-cmd');
  const cmdList = el('div', { id: listId, className: 'pal-list ekle-cmd-list', role: 'listbox', tabindex: '0', 'aria-label': 'Komutlar' });
  const cmdSection = el('section', { className: 'ekle-commands', 'aria-label': 'Komutlar', hidden: true },
    el('h2', { className: 'keys-group', textContent: 'Komutlar' }), cmdList);
  const closeBtn = el('button', { type: 'button', className: 'icon-btn', 'aria-label': 'Kapat' }, el('span', { 'aria-hidden': 'true', textContent: '×' }));
  const element = el('dialog', { className: 'dlg ekle-layer', 'aria-label': 'Ekle ve komutlar' },
    el('div', { className: 'dlg-h' }, el('h1', { textContent: 'Ekle' }), closeBtn),
    el('div', { className: 'ekle-body' }, library.element, el('p', { className: 'ekle-hint' }, 'Bir nesneyi sürükleyip önizlemeye bırakabilirsin. Dosyalar da olur.'), cmdSection));

  let all = [];
  let results = [];
  let active = 0;
  let opener = null;
  let dragging = false;
  let disposed = false;

  const isOpen = () => element.hasAttribute('open');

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
    close();
    onRun(it);
  }
  search?.addEventListener('input', refilter);

  // --- açma / kapama -----------------------------------------------------------------------------------------------------
  const restore = () => {
    const o = opener;
    opener = null;
    if (o?.isConnected && typeof o.focus === 'function') o.focus();
  };
  function place() {
    const host = document.querySelector(L.previewSelector);
    const r = host?.getBoundingClientRect?.() ?? null;
    const box = layerBox(r, L, { width: window.innerWidth, height: window.innerHeight });
    const st = element.style;
    st.left = `${box.left}px`;
    st.top = `${box.top}px`;
    st.width = `${box.width}px`;
    st.maxHeight = `${box.maxHeight}px`;
  }
  function open(from = null) {
    if (disposed) return;
    if (isOpen()) {
      library.focusSearch();
      return;
    }
    opener = from ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    all = getCommands();
    if (search && search.value !== '') {
      search.value = '';
      search.dispatchEvent(new Event('input', { bubbles: true })); // Kütüphane süzgeci + komut bölümü sıfırlanır
    } else {
      library.onShow();
      refilter();
    }
    place();
    if (typeof element.show === 'function') element.show();
    else element.setAttribute('open', '');
    library.focusSearch();
    document.addEventListener('keydown', onDocKey);
    window.addEventListener('resize', place);
  }
  function close() {
    if (!isOpen()) return;
    if (typeof element.close === 'function') element.close();
    else element.removeAttribute('open');
    cleanup();
    restore(); // eşzamanlı: onRun odağı sonra kendi alabilir
  }
  function cleanup() {
    document.removeEventListener('keydown', onDocKey);
    window.removeEventListener('resize', place);
    window.removeEventListener('dragend', endDrag, true);
    window.removeEventListener('drop', endDrag, true);
    dragging = false;
    delete element.dataset.dragging;
  }
  const toggle = (from = null) => (isOpen() ? close() : open(from));
  // Odak katmanın dışına çıksa da (önizlemeye tıklandı) Esc kapatır
  function onDocKey(e) {
    if (e.key === 'Escape' && !e.defaultPrevented && isOpen()) {
      e.preventDefault(); // aynı Esc genel kısayolda seçimi de temizlemesin
      close();
    }
  }
  element.addEventListener('close', () => { // yerel kapanış yolları (close() sonrası yeniden açıldıysa yeni oturuma dokunma)
    if (isOpen()) return;
    cleanup();
    restore();
  });
  closeBtn.addEventListener('click', close);

  // --- klavye (yakalama aşaması: Kütüphane'nin kendi dinleyicilerinden önce) ---------------------------------------------
  const libraryHasResults = () => !(libEmpty && !libEmpty.hidden);
  element.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === 'Escape' || ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k')) {
      stop();
      close();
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

  // --- sürükleme ---------------------------------------------------------------------------------------------------------
  // Yedek: kaynak düğüm sürüklemede yeniden çizilirse `dragend` katmana kabarcıklanmaz; gizleme takılı kalmasın
  function endDrag() {
    window.removeEventListener('dragend', endDrag, true);
    window.removeEventListener('drop', endDrag, true);
    dragging = false;
    delete element.dataset.dragging;
  }
  element.addEventListener('dragstart', () => {
    dragging = true;
    window.addEventListener('dragend', endDrag, true);
    window.addEventListener('drop', endDrag, true);
    setTimeout(() => { // eşzamanlı gizleme kaynağı kopardığı için bir sonraki görevde (plan C3.0)
      if (dragging) element.dataset.dragging = '1';
    }, 0);
  });
  element.addEventListener('dragend', (e) => {
    dragging = false;
    delete element.dataset.dragging;
    const dropped = Boolean(e.dataTransfer?.dropEffect) && e.dataTransfer.dropEffect !== 'none';
    if (dropped && returnToScene) close();
  });

  // --- bırakma hedefi (F15b): katman gövdesine bırakılan dosya/operatör ortak yönlendiriciye gider --------------------------
  // Kütüphane'nin kendi bırakma alanı olayı durdurur (stopPropagation), çift işlenmez. `.studyo`: açık dialog proje açmayı engellediği
  // için katman yönlendiriciden ÖNCE kapanır; diğer bırakmalar başarılıysa (yeni nesne) sonra kapanır.
  const detachDrop = libraryDeps?.dropRouter
    ? attachDropTarget(element, {
        router: withDropHooks(libraryDeps.dropRouter, {
          before: (dt) => {
            if (classifyDragTypes(dt?.types, config.ui.dnd.operatorMime) === 'files' && splitDropFiles(dt.files, config.project.extension).project) close();
          },
          after: (res) => { if (returnToScene && res?.added?.length) close(); },
        }),
        accept: (kind) => ekleLayerAccepts(kind, dragging),
      })
    : () => {};

  return {
    element,
    open,
    close,
    isOpen,
    toggle,
    dispose() {
      if (disposed) return;
      close();
      disposed = true;
      detachDrop();
      library.dispose();
      element.remove();
    },
  };
}
