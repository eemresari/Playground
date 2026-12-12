// scene.js: sütunun üst paneli (dock kimliği `sahne`), çalışma alanı v3 (F14b B3b, ADR-0035). Sekme şeridi yok: panel başlığında
// segment `Sahne | Kütüphane | Vision` (`<button aria-pressed>`, aynı anda tek bölüm; geçici erişim, F14c'de Kütüphane katmana,
// Vision katman listesine taşınınca kalkar). Bölüm durumu ui/workspace-model.js'te (`deps.workspace`, yoksa kalıcılıksız yerel
// model); seçim `workspace.setSection`. Panel bir `sections` yüzü döner (set/open/toggle/isOpen). Outliner `object` düğümlerini üstteki önce listeler; seç, yeniden
// adlandır (node.rename), sürükle-bırak sırala (node.move), Delete ile sil (node.remove). Tüm yazımlar graph komutu
// (ADR-0017; geri al'a girer); seçim arayüz durumudur (graph'ta değil). Canlı güncelleme T2'nin UI saatinden (ui.tick).
// Stil T1'in: yalnız sınıf + ARIA. Saf mantık: ../outliner-model.js.
//
// Seçici sözleşmesi: listbox "Sahne nesneleri", öğe role=option + aria-selected + data-node-id; bölümler
// `[data-section="scene|library|vision"]` (id `sol-panel-sahne|kutuphane|vision`, kapalıyken `hidden`); segment düğmeleri
// `.sol-seg button` (erişilebilir ad: Sahne, Kütüphane, Vision; `data-seg`, `aria-pressed`).
//
// Beklenen config (T6 src/config.js `ui` bölümüne taşır):
//   ui.outliner { maxDots, dropTiePx }, ui.signalColors { <operatör>: '<token adı>' }, ui.library { returnToScene }
import { el } from '../dom.js';
import { createWorkspaceModel } from '../workspace-model.js';
import { createLibraryPanel } from './library.js';
import { createVisionPanel } from './vision.js';
import { outlinerWarning } from '../assets-model.js';
import { attachDropTarget } from '../dnd.js';
import {
  outlinerRows, fxRows, fxIds, moveIndexForAsc, sceneTitle, displayIds, moveIndexFor, gapFromPointer, dropIndicator, sanitizeName, uniqueName,
  stepSelection, audioFooterText, outputFooterText,
} from '../outliner-model.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
// Operatör ikonları (16×16, çizgi). Bilinmeyen tür → genel kare. Tasarımdaki çizgi dili (stroke 1.6).
const ICON_PATHS = {
  shape: ['M2 3h12v10H2z'],
  line: ['M1 9c2-5 3-5 5 0s3 5 5 0 3-5 4-2'],
  text: ['M3 3h10', 'M8 3v10', 'M6 13h4'],
  fx: ['M2 5h12', 'M2 8h12', 'M2 11h12', 'M5 3v4', 'M10 6v4', 'M7 9v4'], // çıktı efekti: üç kaydırıcı (karışım)
  _: ['M3 3h10v10H3z', 'M6 6h4v4H6z'],
};

function icon(type) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.6');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of ICON_PATHS[type] ?? ICON_PATHS._) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/**
 * Spring-load sayacı (F9b-1): `start()` ms sonra `onFire` çağırır, `cancel()` iptal eder; tekrar `start` öncekini yeniler.
 * `ms <= 0` kapalıdır (yedek: springLoadMs: 0). Zamanlayıcı enjekte edilebilir (test).
 * @param {{ ms: number, onFire: () => void, timers?: { set: Function, clear: Function } }} o
 */
export function createSpringLoad({ ms, onFire, timers = { set: (fn, t) => setTimeout(fn, t), clear: (h) => clearTimeout(h) } }) {
  let handle = null;
  const cancel = () => {
    if (handle === null) return;
    timers.clear(handle);
    handle = null;
  };
  return {
    start() {
      cancel();
      if (!(ms > 0)) return;
      handle = timers.set(() => {
        handle = null;
        onFire();
      }, ms);
    },
    cancel,
    get pending() {
      return handle !== null;
    },
  };
}

/**
 * Sahne bırakma hedefleri (F9b-1, K89): Outliner listesi ve "Sahne" segment düğmesi operatör/dosya kabul eder.
 * Sekme başlığında kabul edilen sürükleme `springLoadMs` kalınca `openScene` çağrılır (çıkış/bırakma sayacı iptal eder);
 * başlığa bırakma da ekler ve sekmeyi açar. Outliner'ın kendi satır sürüklemesi (`text/plain`) `none` sınıflanır: vurgu/kabul yok.
 * @returns {() => void} detach
 */
export function attachSceneDropTargets({ dropRouter, listbox, tabScene, springLoadMs, isSceneOpen, openScene }) {
  if (!dropRouter) return () => {};
  const spring = createSpringLoad({ ms: springLoadMs, onFire: openScene });
  const detachList = attachDropTarget(listbox, { router: dropRouter });
  const tabRouter = {
    handle(dt) {
      const p = dropRouter.handle(dt); // DataTransfer eşzamanlı okunur (router ilk await'ten önce okur)
      // Sahne sekmesi yalnız gerçekten nesne eklendiyse açılır (bilinmeyen id / boş dosya → sekme değişmez, uyarı yeter)
      return Promise.resolve(p).then((r) => {
        if (r?.added?.length > 0) openScene();
        return r;
      });
    },
  };
  const detachTab = attachDropTarget(tabScene, {
    router: tabRouter,
    onOver(over) {
      if (over && !isSceneOpen()) spring.start();
      else spring.cancel();
    },
  });
  return () => {
    spring.cancel();
    detachList();
    detachTab();
  };
}

/**
 * @param {object} deps
 * @param {object} deps.store ADR-0017 store (state, dispatch, subscribe, registry)
 * @param {object} deps.registry operatör kaydı
 * @param {{ get(): string|null, set(id: string|null): void, subscribe(fn: Function): () => void }} deps.selection
 * @param {object} deps.signals köprü görünümü (burada kullanılmaz; sözleşme uyumu)
 * @param {object} deps.commands
 * @param {object} deps.config platform config
 * @param {{ notify?: (level: string, message: string) => void }} [deps.platform]
 * @param {{ tick(fn: Function): (() => void) | void }} [deps.ui] T2 UI saati (config ui.liveHz)
 * @param {{ source: string, status: string }} [deps.audio] ses durumu; verilmezse `globalThis.studio.inputs.audio`
 * @param {{ size(): { width: number, height: number } }} [deps.output] çıktı çözünürlüğü; verilmezse config.output sanal boyutu
 * @param {{ status(nodeId: string): object|null, readonly revision: number }} [deps.assetsView] varlık durumu (F6b S5): Outliner uyarı ışığı
 * @param {object} [deps.importer] createImportController sonucu (Kütüphane bırakma alanı)
 * @param {object} [deps.visionModel] F8b1: verilirse Vision bölümü de kurulur
 * @param {object} [deps.workspace] createWorkspaceModel sonucu (app.js); yoksa kalıcılıksız yerel model
 * @param {() => object} [deps.visionStats] vision.stats() (Vision alt metinleri)
 * @param {{ handle(dt: DataTransfer): Promise<object> }} [deps.dropRouter] F9b-1 createDropRouter sonucu; yoksa bırakma hedefi takılmaz
 * @returns {{ element: HTMLElement, dispose(): void, onShow(): void, startRename(id?: string): void, showLibrary(focus?: boolean): void, showScene(): void,
 *   sections: { set(id: string, open: boolean): boolean, open(id: string): boolean, toggle(id: string): boolean, isOpen(id: string): boolean } }}
 */
export function createScenePanel({ store, registry, selection, config, platform, ui, audio, output, assetsView = null, importer = null, visionModel = null, visionStats = null, dropRouter = null, workspace = null }) {
  const C = config.ui;
  const cfg = {
    maxDots: C.outliner.maxDots,
    dropTiePx: C.outliner.dropTiePx,
    signalColors: C.signalColors,
    returnToScene: C.library.returnToScene,
    nameMax: config.project.nameMaxLength,
  };
  const reg = typeof registry?.entry === 'function' ? registry : store.registry;
  const notify = (level, msg) => platform?.notify?.(level, msg);
  const disposers = [];
  let disposed = false;

  // --- iskelet ---------------------------------------------------------------------------------------------------------
  const ws = workspace ?? createWorkspaceModel(config.ui.layout, null);

  const meta = el('span', { className: 'outliner-meta' });
  const listbox = el('div', { className: 'outliner-list', role: 'listbox', tabindex: '0', 'aria-label': 'Sahne nesneleri' });
  const emptyHint = el('p', { className: 'outliner-empty', hidden: true }, 'Sahne boş. Kütüphane’den nesne ekle.');
  const addBtn = el('button', { type: 'button', className: 'btn btn-dashed outliner-add' }, '+ Nesne ekle');
  // Çıktı efektleri bölümü (ADR-0030, F10a1): uygulanma sırasıyla yukarıdan aşağı; fx yoksa gizli. Nesne listesinden ayrı listbox.
  const fxCount = el('span', { className: 'outliner-section-count' });
  const fxHead = el('div', { className: 'outliner-section-head' }, el('span', { className: 'outliner-section-title' }, 'Çıktı efektleri'), fxCount);
  const fxListbox = el('div', { className: 'outliner-list outliner-fx-list', role: 'listbox', tabindex: '0', 'aria-label': 'Çıktı efektleri' });
  const fxSection = el('div', { className: 'outliner-section', role: 'group', 'aria-label': 'Çıktı efektleri', hidden: true }, fxHead, fxListbox);
  const footAudio = el('span', { className: 'panel-foot-line', dataset: { line: 'audio' } });
  const footOut = el('span', { className: 'panel-foot-line', dataset: { line: 'output' } });
  const foot = el('div', { className: 'panel-foot' }, footAudio, footOut);

  // Bölüm kabı: gövde (başlık segmentte). Kapalıyken `hidden` (DOM'da kalır; kaynak Kütüphane öğesi sürüklenebilsin).
  const sectionBox = (id, domId, title, ...body) =>
    el('section', {
      className: 'sol-section tabpanel', id: `sol-panel-${domId}`, role: 'region', 'aria-label': title,
      dataset: { section: id }, hidden: true,
    }, ...body);
  const sceneBox = sectionBox('scene', 'sahne', 'Sahne', el('div', { className: 'outliner' }, meta, listbox, emptyHint, fxSection, addBtn), foot);

  const library = createLibraryPanel({
    store, registry: reg, selection, platform, config, importer,
    // Ekleme sonrası Sahne bölümü açılır (returnToScene)
    onAdded: () => {
      if (cfg.returnToScene) ws.setSection('scene');
    },
  });
  const libBox = sectionBox('library', 'kutuphane', 'Kütüphane', library.element);

  const visionPanel = visionModel ? createVisionPanel({ visionModel, visionStats, selection, config, ui }) : null;
  const visionBox = visionPanel ? sectionBox('vision', 'vision', 'Vision', visionPanel.element) : null;

  const boxes = { scene: sceneBox, library: libBox, ...(visionBox ? { vision: visionBox } : {}) };
  const LABELS = { scene: 'Sahne', library: 'Kütüphane', vision: 'Vision' };
  const order = ['scene', 'library', 'vision'].filter((id) => boxes[id]); // segment sırası
  const segBtns = new Map(order.map((id) => [id, el('button', {
    type: 'button', textContent: LABELS[id], 'aria-pressed': 'false', dataset: { seg: id }, onclick: () => ws.setSection(id),
  })]));
  segBtns.get('scene').id = 'sol-tab-sahne'; // bırakma hedefi + vurgu (assets.css)
  const seg = el('div', { className: 'st-seg sol-seg', role: 'group', 'aria-label': 'Bölüm' }, ...segBtns.values());
  const head = el('header', { className: 'sol-head' }, seg);
  const rowEl = el('div', { className: 'sol-sections' }, ...order.map((id) => boxes[id]));
  const element = el('aside', { className: 'panel panel-left' }, head, rowEl);

  // --- bölümler (segment ↔ DOM) ----------------------------------------------------------------------------------------
  const shown = new Set();
  function syncSections() {
    if (disposed) return;
    const cur = ws.section();
    for (const id of order) {
      const on = id === cur;
      if (boxes[id].hidden === on) boxes[id].hidden = !on;
      const btn = segBtns.get(id);
      if (btn.getAttribute('aria-pressed') !== String(on)) btn.setAttribute('aria-pressed', String(on));
      if (on && !shown.has(id)) {
        shown.add(id);
        if (id === 'library') library.onShow();
        else if (id === 'vision') visionPanel.onShow();
      } else if (!on) shown.delete(id);
    }
  }
  const sections = Object.freeze({
    set: (id, on) => (on ? ws.setSection(id) : id === ws.section() && id !== 'scene' && ws.setSection('scene')),
    open: (id) => ws.setSection(id),
    toggle: (id) => (ws.section() === id ? id !== 'scene' && ws.setSection('scene') : ws.setSection(id)),
    isOpen: (id) => ws.section() === id,
  });
  disposers.push(ws.subscribe(syncSections));
  const showLibrary = (focus = true) => {
    ws.setSection('library');
    syncSections();
    if (focus) library.focusSearch();
  };
  addBtn.addEventListener('click', () => showLibrary(true));

  // Bırakma hedefleri + spring-load (F9b-1). Bölüm gizleme `hidden` (display:none): kaynak Kütüphane öğesi DOM'da kalır.
  disposers.push(attachSceneDropTargets({
    dropRouter, listbox, tabScene: segBtns.get('scene'), springLoadMs: C.dnd?.springLoadMs ?? 0,
    isSceneOpen: () => ws.section() === 'scene', openScene: () => ws.setSection('scene'),
  }));
  // Kütüphane'den sürüklenen fx bölüme de bırakılabilir (konumsuz, sona eklenir: node.add)
  if (dropRouter) disposers.push(attachDropTarget(fxSection, { router: dropRouter }));

  // --- Outliner satırları ----------------------------------------------------------------------------------------------
  /** id → { row, nameEl, metaEl, sig } */
  const rows = new Map();
  let renamingId = null;

  function dotEl(token) {
    const d = el('span', { className: 'outliner-dot', dataset: { signal: token } });
    d.style.setProperty('--signal', `var(--${token})`);
    return d;
  }

  function createRow(r, iconKey = r.type) {
    const nameEl = el('span', { className: 'outliner-name' });
    const metaEl = el('span', { className: 'outliner-row-meta' });
    const row = el('div', {
      className: 'outliner-row',
      role: 'option',
      id: `outliner-opt-${r.id}`,
      draggable: true,
      'aria-selected': 'false',
      dataset: { nodeId: r.id },
    }, el('span', { className: 'outliner-icon' }, icon(iconKey)), nameEl, metaEl);
    row.addEventListener('click', () => selection.set(r.id));
    row.addEventListener('dblclick', () => beginRename(r.id));
    row.addEventListener('dragstart', (e) => {
      drag = { id: r.id };
      row.classList.add('is-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', r.id);
      }
    });
    row.addEventListener('dragend', endDrag);
    const warnEl = el('span', { className: 'outliner-warn', role: 'img' }); // uyarı yokken DOM'da değil (CSS display hidden'ı ezer)
    return { row, nameEl, metaEl, warnEl, sig: '', warnSig: null };
  }

  /** Varlık uyarısı: eksik → warn, hata → danger (`data-asset-state` + ışık; title/aria-description = ileti). */
  function syncWarn(item, id, r) {
    const w = assetsView ? outlinerWarning(assetsView.status?.(id) ?? null, config) : null;
    const sig = w ? `${w.state}|${w.message}` : '';
    if (sig === item.warnSig) return;
    item.warnSig = sig;
    const { row, warnEl } = item;
    if (!w) {
      delete row.dataset.assetState;
      row.removeAttribute('aria-description');
      row.title = r?.type ?? store.state.nodes[id]?.type ?? '';
      warnEl.remove();
      return;
    }
    row.dataset.assetState = w.state;
    row.title = w.message;
    row.setAttribute('aria-description', w.message);
    if (!warnEl.isConnected) row.append(warnEl);
    warnEl.dataset.assetState = w.state;
    warnEl.dataset.level = w.level;
    warnEl.title = w.message;
    warnEl.setAttribute('aria-description', w.message);
    warnEl.setAttribute('aria-label', w.message);
  }

  function updateRow(item, r) {
    const sig = JSON.stringify([r.name, r.type, r.enabled, r.missing, r.dots]);
    if (sig === item.sig) return;
    item.sig = sig;
    if (renamingId !== r.id) item.nameEl.textContent = r.missing ? `${r.name} (operatör yok)` : r.name;
    item.row.title = r.type;
    item.warnSig = null; // başlık yeniden yazıldı: uyarı iletisi geri konur
    item.row.classList.toggle('is-hidden', !r.enabled);
    item.row.classList.toggle('is-missing', r.missing);
    if (!r.enabled) {
      item.metaEl.replaceChildren(el('span', { className: 'outliner-hidden-tag' }, 'gizli'));
    } else {
      item.metaEl.replaceChildren(...r.dots.map(dotEl));
    }
  }

  function render(state = store.state) {
    if (disposed) return;
    const models = outlinerRows(state, {
      hasOperator: (type) => reg.has?.(type) ?? Boolean(reg.entry(type)),
      signalColors: cfg.signalColors,
      maxDots: cfg.maxDots,
    });
    const title = sceneTitle(state);
    if (meta.textContent !== title) meta.textContent = title;
    emptyHint.hidden = models.length > 0;
    const fxModels = fxRows(state, {
      hasOperator: (type) => reg.has?.(type) ?? Boolean(reg.entry(type)),
      signalColors: cfg.signalColors,
      maxDots: cfg.maxDots,
    });
    fxSection.hidden = fxModels.length === 0;
    const fxTotal = String(fxModels.length);
    if (fxCount.textContent !== fxTotal) fxCount.textContent = fxTotal;
    const seen = new Set();
    const created = new Set(); // bu turda eklenen satırlar: seçiliyse görünüre kaydırılır
    const place = (box, list, iconKey) =>
      list.forEach((r, i) => {
        let item = rows.get(r.id);
        if (!item) {
          item = createRow(r, iconKey);
          rows.set(r.id, item);
          created.add(r.id);
        }
        updateRow(item, r);
        syncWarn(item, r.id, r);
        seen.add(r.id);
        const at = box.children[i] ?? null;
        if (at !== item.row) box.insertBefore(item.row, at);
      });
    place(listbox, models);
    place(fxListbox, fxModels, 'fx');
    for (const [id, item] of rows) {
      if (seen.has(id)) continue;
      if (renamingId === id) renamingId = null;
      item.row.remove();
      rows.delete(id);
    }
    syncSelection(created);
  }

  /** @param {boolean | Set<string>} scroll true: seçim değişti (kaydır) · küme: yalnız bu satırlar yeniyse kaydır · aksi: kaydırma */
  function syncSelection(scroll = true) {
    const cur = selection.get();
    for (const [id, item] of rows) {
      const on = id === cur;
      if (item.row.getAttribute('aria-selected') !== String(on)) item.row.setAttribute('aria-selected', String(on));
      item.row.classList.toggle('is-selected', on);
    }
    const sel = cur ? rows.get(cur) : null;
    for (const box of [listbox, fxListbox]) {
      if (sel && box.contains(sel.row)) box.setAttribute('aria-activedescendant', sel.row.id);
      else box.removeAttribute('aria-activedescendant');
    }
    // Store değişiminde (kaydırıcı sürükleme vb.) liste atlamasın: yalnız seçim değişince ya da satır yeni eklenince
    if (sel && (scroll === true || (scroll instanceof Set && scroll.has(cur)))) sel.row.scrollIntoView?.({ block: 'nearest' });
  }

  // --- yeniden adlandırma ----------------------------------------------------------------------------------------------
  function beginRename(id = selection.get()) {
    const item = id ? rows.get(id) : null;
    const node = id ? store.state.nodes[id] : null;
    if (!item || !node || renamingId) return;
    ws.setSection('scene');
    renamingId = id;
    item.row.draggable = false;
    const input = el('input', { type: 'text', className: 'outliner-rename', value: node.name, 'aria-label': 'Nesne adı', maxLength: cfg.nameMax });
    let done = false;
    const finish = (commit) => {
      if (done) return;
      done = true;
      renamingId = null;
      item.row.draggable = true;
      const current = store.state.nodes[id];
      if (commit && current) {
        const name = sanitizeName(input.value, cfg.nameMax);
        if (name && name !== current.name) {
          const others = Object.values(store.state.nodes).filter((n) => n.id !== id).map((n) => n.name);
          const r = store.dispatch({ type: 'node.rename', id, name: uniqueName(name, others) });
          if (!r.ok) notify('warn', `Yeniden adlandırılamadı: ${r.error.message}`);
        }
      }
      item.sig = ''; // adı yeniden yaz
      input.remove();
      item.nameEl.hidden = false;
      render();
      listbox.focus();
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', (e) => e.stopPropagation());
    input.addEventListener('dblclick', (e) => e.stopPropagation());
    item.nameEl.hidden = true;
    item.nameEl.after(input);
    input.focus();
    input.select();
  }

  // --- klavye (liste odaktayken) ---------------------------------------------------------------------------------------
  const attachKeys = (box, idsOf) => box.addEventListener('keydown', (e) => {
    if (e.target !== box) return;
    const ids = idsOf(store.state);
    const cur = selection.get();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const next = stepSelection(ids, cur, e.key === 'ArrowDown' ? 1 : -1);
      if (next) selection.set(next);
    } else if (e.key === 'Home' || e.key === 'End') {
      const next = e.key === 'Home' ? ids[0] : ids[ids.length - 1];
      if (next) selection.set(next);
    } else if (e.key === 'F2') {
      beginRename(cur);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (cur && store.state.nodes[cur]) {
        const r = store.dispatch({ type: 'node.remove', id: cur });
        if (!r.ok) notify('warn', `Silinemedi: ${r.error.message}`);
      }
    } else return;
    // Liste odaktayken işlenen tuş: genel kısayol dinleyicisi (shortcuts.js) tekrar işlemesin
    e.preventDefault();
    e.stopPropagation();
  });
  attachKeys(listbox, displayIds);
  attachKeys(fxListbox, fxIds);

  // --- sürükle-bırak (node.move) ---------------------------------------------------------------------------------------
  let drag = null; // { id }
  let gap = null;

  function clearIndicator() {
    for (const { row } of rows.values()) row.classList.remove('drop-above', 'drop-below');
  }
  function endDrag() {
    drag = null;
    gap = null;
    clearIndicator();
    for (const { row } of rows.values()) row.classList.remove('is-dragging');
  }
  /**
   * Bir liste için sıralama bırakma hedefi. `display(state)`: görünen kimlik sırası; `moveIndex`: aralık → node.move dizini.
   * Sürüklenen satır başka listeden ise (nesne ↔ fx) hedef kabul etmez: nesne ve fx listeleri birbirine karışmaz.
   */
  function attachReorder(box, display, moveIndex) {
    const currentGap = (clientY) => {
      const ids = display(store.state);
      const mids = ids.map((id) => {
        const rect = rows.get(id).row.getBoundingClientRect();
        return rect.top + rect.height / 2;
      });
      return { ids, gap: gapFromPointer(mids, clientY, { from: ids.indexOf(drag.id), tie: cfg.dropTiePx }) };
    };
    box.addEventListener('dragover', (e) => {
      if (!drag || !display(store.state).includes(drag.id)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      const cg = currentGap(e.clientY);
      gap = cg.gap;
      clearIndicator();
      if (moveIndex({ order: store.state.order, display: cg.ids, id: drag.id, gap }) === null) return;
      const ind = dropIndicator(gap, cg.ids.length);
      const target = ind && rows.get(cg.ids[ind.row]);
      if (target) target.row.classList.add(ind.edge === 'above' ? 'drop-above' : 'drop-below');
    });
    box.addEventListener('dragleave', (e) => {
      if (!box.contains(e.relatedTarget)) clearIndicator();
    });
    box.addEventListener('drop', (e) => {
      if (!drag || !display(store.state).includes(drag.id)) return;
      e.preventDefault();
      const cg = currentGap(e.clientY);
      const index = moveIndex({ order: store.state.order, display: cg.ids, id: drag.id, gap: cg.gap });
      const id = drag.id;
      endDrag();
      if (index === null) return;
      const r = store.dispatch({ type: 'node.move', id, index });
      if (!r.ok) notify('warn', `Taşınamadı: ${r.error.message}`);
    });
  }
  attachReorder(listbox, displayIds, moveIndexFor);
  attachReorder(fxListbox, fxIds, moveIndexForAsc);

  // --- alt bilgi (canlı; UI saati) -------------------------------------------------------------------------------------
  function syncFooter() {
    if (disposed) return;
    const a = audio ?? globalThis.studio?.inputs?.audio ?? null;
    const size = output?.size?.() ?? { width: config.output.virtualWidth, height: config.output.virtualHeight };
    const t1 = audioFooterText(a);
    const t2 = outputFooterText(size);
    if (footAudio.textContent !== t1) footAudio.textContent = t1;
    if (footOut.textContent !== t2) footOut.textContent = t2;
  }

  // --- bağlantılar -----------------------------------------------------------------------------------------------------
  disposers.push(store.subscribe(({ state }) => render(state)));
  disposers.push(selection.subscribe(() => syncSelection()));
  let assetRev = -1;
  function syncWarns() {
    if (disposed || !assetsView) return;
    const rev = assetsView.revision;
    if (rev === assetRev) return;
    assetRev = rev;
    for (const [id, item] of rows) syncWarn(item, id, null);
  }
  const untick = ui?.tick?.(() => {
    syncFooter();
    syncWarns();
  });
  if (typeof untick === 'function') disposers.push(untick);
  syncSections();
  render();
  syncFooter();

  return {
    element,
    onShow() {
      render();
      syncFooter();
    },
    startRename: (id) => beginRename(id),
    showLibrary,
    showScene: () => ws.setSection('scene'),
    sections,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const d of disposers) d();
      visionPanel?.dispose();
      library.dispose();
      element.replaceChildren();
    },
  };
}
