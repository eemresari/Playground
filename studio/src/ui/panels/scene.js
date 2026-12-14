// scene.js: sütunun üst paneli (dock kimliği `sahne`), çalışma alanı v3 (F14b B3b, ADR-0035; F14c2 C4a). Segment yok: gövdeyi Vision görünümü
// seçer (`visionModel.view() === 'mask'` → Vision katman listesi, başlık "Katmanlar"; aksi halde Sahne/Outliner, başlık "Sahne").
// Kütüphane F15b2'den beri yan panelde (ui/library-dock.js); "Ekle ⌘K" düğmesi (`deps.openAdd`) paneli açar ve aramaya odaklar. Outliner `object` düğümlerini üstteki önce listeler; seç, yeniden
// adlandır (node.rename), sürükle-bırak sırala (node.move), Delete ile sil (node.remove; genel kısayol dinleyicisi). Tüm yazımlar graph komutu
// (ADR-0017; geri al'a girer); seçim arayüz durumudur (graph'ta değil). Canlı güncelleme T2'nin UI saatinden (ui.tick).
// Stil T1'in: yalnız sınıf + ARIA. Saf mantık: ../outliner-model.js.
//
// Seçici sözleşmesi: listbox "Sahne nesneleri", öğe role=option + aria-selected + data-node-id; bölümler
// `[data-section="scene|vision"]` (id `sol-panel-sahne|vision`, görünmeyen `hidden`); başlık `.sol-title` (`Sahne` | `Katmanlar`); Ekle düğmesi `.outliner-add` (ad "Ekle ⌘K").
//
// Beklenen config (T6 src/config.js `ui` bölümüne taşır):
//   ui.outliner { maxDots, dropTiePx }, ui.signalColors { <operatör>: '<token adı>' }
import { el } from '../dom.js';
import { addShortcutLabel } from '../palette.js';
import { detectMac } from '../shortcuts.js';
import { createVisionPanel } from './vision.js';
import { outlinerWarning } from '../assets-model.js';
import { attachDropTarget } from '../dnd.js';
import { isFxDragTypes } from '../dnd-model.js';
import { createContextMenu } from '../context-menu.js';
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
  palet: ['M2 3h3.2v10H2z', 'M6.4 3h3.2v10H6.4z', 'M10.8 3H14v10h-3.2z'], // palet: üç renk dilimi (ADR-0037)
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
 * @param {object} [deps.importer] createImportController sonucu (kullanılmaz; sözleşme uyumu, Kütüphane katmanda)
 * @param {(from?: HTMLElement) => void} [deps.openAdd] Kütüphane panelini açar ve aramaya odaklar (app.js)
 * @param {object} [deps.visionModel] F8b1: verilirse Maske görünümünde katman listesi gösterilir
 * @param {object} [deps.workspace] kullanılmaz (F14c2: bölüm kavramı kalktı; sözleşme uyumu)
 * @param {() => object} [deps.visionStats] vision.stats() (Vision alt metinleri)
 * @param {{ handle(dt: DataTransfer): Promise<object> }} [deps.dropRouter] F9b-1 createDropRouter sonucu; yoksa bırakma hedefi takılmaz
 * @returns {{ element: HTMLElement, dispose(): void, onShow(): void, startRename(id?: string): void, showLibrary(): void }}
 */
export function createScenePanel({ store, registry, selection, config, platform, ui, audio, output, assetsView = null, importer = null, visionModel = null, visionStats = null, dropRouter = null, openAdd = null, commands = null, workspace = null }) {
  const C = config.ui;
  const cfg = {
    maxDots: C.outliner.maxDots,
    dropTiePx: C.outliner.dropTiePx,
    signalColors: C.signalColors,
    nameMax: config.project.nameMaxLength,
  };
  const reg = typeof registry?.entry === 'function' ? registry : store.registry;
  const notify = (level, msg) => platform?.notify?.(level, msg);
  const disposers = [];
  let disposed = false;

  // --- iskelet ---------------------------------------------------------------------------------------------------------
  const meta = el('span', { className: 'outliner-meta' });
  const listbox = el('div', { className: 'outliner-list', role: 'listbox', tabindex: '0', 'aria-label': 'Sahne nesneleri' });
  const emptyHint = el('p', { className: 'outliner-empty', hidden: true }, 'Sahne boş. Ekle düğmesine bas ya da bir dosyayı buraya sürükle.');
  const addBtn = el('button', { type: 'button', className: 'btn btn-dashed outliner-add', 'aria-haspopup': 'dialog' },
    'Ekle ', el('kbd', { className: 'st-kbd', textContent: addShortcutLabel(detectMac()) }));
  // Çıktı efektleri bölümü (ADR-0030, F10a1): uygulanma sırasıyla yukarıdan aşağı; fx yoksa gizli. Nesne listesinden ayrı listbox.
  const fxCount = el('span', { className: 'outliner-section-count' });
  const fxHead = el('div', { className: 'outliner-section-head' }, el('span', { className: 'outliner-section-title' }, 'Çıktı efektleri'), fxCount);
  const fxListbox = el('div', { className: 'outliner-list outliner-fx-list', role: 'listbox', tabindex: '0', 'aria-label': 'Çıktı efektleri' });
  const fxSection = el('div', { className: 'outliner-section', role: 'group', 'aria-label': 'Çıktı efektleri', hidden: true }, fxHead, fxListbox);
  const footAudio = el('span', { className: 'panel-foot-line', dataset: { line: 'audio' } });
  const footOut = el('span', { className: 'panel-foot-line', dataset: { line: 'output' } });
  const foot = el('div', { className: 'panel-foot' }, footAudio, footOut);

  // Gövde kabı. Görünmeyen gövde `hidden` (DOM'da kalır). Hangisinin görüneceğini Vision görünümü seçer (`view() === 'mask'` → Vision).
  const sectionBox = (id, domId, title, ...body) =>
    el('section', {
      className: 'sol-section tabpanel', id: `sol-panel-${domId}`, role: 'region', 'aria-label': title,
      dataset: { section: id }, hidden: true,
    }, ...body);
  const sceneBox = sectionBox('scene', 'sahne', 'Sahne', el('div', { className: 'outliner' }, meta, listbox, emptyHint, fxSection, addBtn), foot);

  const visionPanel = visionModel ? createVisionPanel({ visionModel, visionStats, selection, config, ui }) : null;
  const visionBox = visionPanel ? sectionBox('vision', 'vision', 'Katmanlar', visionPanel.element) : null;

  const MASK_VIEW = 'mask';
  const boxes = { scene: sceneBox, ...(visionBox ? { vision: visionBox } : {}) };
  const order = ['scene', 'vision'].filter((id) => boxes[id]);
  const titleEl = el('span', { className: 'sol-title', textContent: 'Sahne' });
  const head = el('header', { className: 'sol-head' }, titleEl);
  const rowEl = el('div', { className: 'sol-sections' }, ...order.map((id) => boxes[id]));
  const element = el('aside', { className: 'panel panel-left' }, head, rowEl);

  // --- gövde (Vision görünümü ↔ DOM) -----------------------------------------------------------------------------------
  const maskView = () => !!visionModel && visionModel.view() === MASK_VIEW;
  const shown = new Set();
  let lastCur = null;
  function syncSections() {
    if (disposed) return;
    const cur = maskView() && boxes.vision ? 'vision' : 'scene';
    if (cur === lastCur) return; // vision modeli başka alanlar için de yayın yapar; yalnız görünüm değişince işle
    lastCur = cur;
    for (const id of order) {
      const on = id === cur;
      if (boxes[id].hidden === on) boxes[id].hidden = !on;
      if (on && !shown.has(id)) {
        shown.add(id);
        if (id === 'vision') visionPanel.onShow();
      } else if (!on) shown.delete(id);
    }
    titleEl.textContent = cur === 'vision' ? 'Katmanlar' : 'Sahne';
  }
  if (visionModel) disposers.push(visionModel.subscribe(syncSections));
  const showLibrary = () => openAdd?.(addBtn);
  const ctxMenu = commands?.copySelection
    ? createContextMenu({ config, commands, hasSelection: () => selection.get() != null, isLive: () => Boolean(workspace?.sceneMode) })
    : null;
  if (ctxMenu) disposers.push(() => ctxMenu.dispose());
  addBtn.addEventListener('click', () => showLibrary());

  // Bırakma hedefleri (F9b-1). Segment kalktığı için başlık/spring-load hedefi de kalktı (F14c2): Maske görünümünde Outliner gizli,
  // bırakma yalnız önizleme hedefine gider (görünüm kendiliğinden değişmez); Sahne görünümünde liste hedefi çalışır.
  if (dropRouter) disposers.push(attachDropTarget(listbox, { router: dropRouter }));
  // Boş sahnede liste 0 yükseklikte: boş durum metni de hedef (F15b B1), ilk düğüm buraya bırakılabilir.
  if (dropRouter) disposers.push(attachDropTarget(emptyHint, { router: dropRouter }));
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

  function createRow(r, iconKey = r.type, isFx = false) {
    const nameEl = el('span', { className: 'outliner-name' });
    const targetEl = isFx ? el('span', { className: 'outliner-row-target', dataset: { testid: 'fx-row-target' } }) : null; // fx hedef alt metni (ADR-0042)
    const metaEl = el('span', { className: 'outliner-row-meta' });
    const row = el('div', {
      className: 'outliner-row',
      role: 'option',
      id: `outliner-opt-${r.id}`,
      draggable: true,
      'aria-selected': 'false',
      dataset: { nodeId: r.id },
    }, el('span', { className: 'outliner-icon' }, icon(iconKey)), nameEl, ...(targetEl ? [targetEl] : []), metaEl);
    // Nesne satırı fx kartı için bırakma hedefi (F19b2): bırakınca o nesne hedef olur (resolveFxDrop; beden efekti reddedilir + ileti).
    // Yalnız fx sürüklemesi kabul edilir; diğer operatör/dosya bırakmaları listbox hedefine kabarır. fx satırları fx bölümüne kabarır (tüm çıktı).
    const detachDrop = dropRouter && !isFx
      ? attachDropTarget(row, { router: dropRouter, hit: () => r.id, accept: (kind, e) => kind === 'operator' && isFxDragTypes(e?.dataTransfer?.types) })
      : () => {};
    row.addEventListener('click', () => selection.set(r.id));
    row.addEventListener('dblclick', () => beginRename(r.id));
    if (ctxMenu) {
      // Sağ tık (F19c C4): önce satırı seçer, sonra menü; yeniden adlandırma alanında yerel menü kalır. Canlı'da menü de sistem menüsü de açılmaz.
      row.addEventListener('contextmenu', (e) => {
        if (e.target?.closest?.('input, textarea')) return;
        e.preventDefault();
        selection.set(r.id);
        ctxMenu.open({ x: e.clientX, y: e.clientY, returnFocus: isFx ? fxListbox : listbox });
      });
    }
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
    return { row, nameEl, metaEl, targetEl, warnEl, detachDrop, sig: '', warnSig: null };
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
    const sig = JSON.stringify([r.name, r.type, r.enabled, r.missing, r.dots, r.target, r.targetWarn]);
    if (sig === item.sig) return;
    item.sig = sig;
    if (renamingId !== r.id) item.nameEl.textContent = r.missing ? `${r.name} (operatör yok)` : r.name;
    item.row.title = r.type;
    if (item.targetEl) {
      item.targetEl.textContent = r.target ?? '';
      item.targetEl.classList.toggle('is-warn', Boolean(r.targetWarn));
      item.row.dataset.fxTarget = r.targetWarn ? 'none' : r.target === 'Tüm çıktı' ? 'all' : 'objects';
    }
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
    const place = (box, list, iconKey, isFx = false) =>
      list.forEach((r, i) => {
        let item = rows.get(r.id);
        if (!item) {
          item = createRow(r, typeof iconKey === 'function' ? iconKey(r) : iconKey, isFx);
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
    place(fxListbox, fxModels, (r) => (r.type === config.palette?.type ? 'palet' : 'fx'), true); // palet kendi ikonunu taşır, diğer fx üç kaydırıcı
    for (const [id, item] of rows) {
      if (seen.has(id)) continue;
      if (renamingId === id) renamingId = null;
      item.detachDrop?.();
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
    if (maskView()) return; // Outliner gizli (Maske görünümü): görünmeyen satırda yeniden adlandırma açılmaz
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
    } else return; // Delete/Backspace: genel dinleyici (shortcuts.js deleteSelection) siler ve "Silindi · Geri al" iletisini verir (F15a T6)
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
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const d of disposers) d();
      for (const item of rows.values()) item.detachDrop?.();
      visionPanel?.dispose();
      element.replaceChildren();
    },
  };
}
