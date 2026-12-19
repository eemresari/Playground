// scene.js: sütunun üst paneli (dock kimliği `sahne`), çalışma alanı v3 (F14b B3b, ADR-0035; F14c2 C4a). Segment yok: gövdeyi Vision görünümü
// seçer (`visionModel.view() === 'mask'` → Vision katman listesi, başlık "Katmanlar"; aksi halde Sahne/Outliner, başlık "Sahne").
// Kütüphane F15b2'den beri yan panelde (ui/library-dock.js); "Ekle ⌘K" düğmesi (`deps.openAdd`) paneli açar ve aramaya odaklar. Outliner `object` düğümlerini üstteki önce listeler; seç, yeniden
// adlandır (node.rename), sürükle-bırak sırala (node.move), Delete ile sil (node.remove; genel kısayol dinleyicisi). Tüm yazımlar graph komutu
// (ADR-0017; geri al'a girer); seçim arayüz durumudur (graph'ta değil). Canlı güncelleme T2'nin UI saatinden (ui.tick).
// Stil T1'in: yalnız sınıf + ARIA. Saf mantık: ../outliner-model.js.
//
// F20b1 (Y14, ADR-0046, tasarım Liste A): "Ana katman" (yüzeye atanmamış nesneler; yukarıdaki `.outliner-list`) + "Yüzeyler n/8" grubu
// (`[data-section-part="surfaces"]`, listbox "Yüzeyler": yüzey satırı `[data-surface-id]` + ona atanmış nesne satırları girintili). Nesne satırı yüzey
// satırına sürüklenince `node.setSurface` (tek geri al); Ana katman başlığına/listesine bırakmak ya da "Yüzeyden çıkar" yüzeyden alır. Beden ışığı
// reddedilir (surface-model.js canAssign). Yüzey seçimi `selection.getSurface()` (Y15 Inspector'ı okur). Saf mantık: ../surface-model.js.
//
// Seçici sözleşmesi: listbox "Sahne nesneleri", öğe role=option + aria-selected + data-node-id; bölümler
// `[data-section="scene|vision"]` (id `sol-panel-sahne|vision`, görünmeyen `hidden`); başlık `.sol-title` (`Sahne` | `Katmanlar`); Ekle düğmesi `.outliner-add` (ad "Ekle ⌘K").
//
// Beklenen config (T6 src/config.js `ui` bölümüne taşır):
//   ui.outliner { maxDots, dropTiePx }, ui.signalColors { <operatör>: '<token adı>' }
import { el } from '../dom.js';
import { addShortcutLabel } from '../palette.js';
import { deletedMessage, detectMac } from '../shortcuts.js';
import { createVisionPanel } from './vision.js';
import { outlinerWarning } from '../assets-model.js';
import { attachDropTarget } from '../dnd.js';
import { isFxDragTypes } from '../dnd-model.js';
import { createContextMenu } from '../context-menu.js';
import {
  surfaceGroups, canAssign, moveOptions, addSurfaceState, surfaceColorVar, navItems, stepNav, fxLostOnAssign, fxLostMessage,
} from '../surface-model.js';
import {
  outlinerRows, fxRows, fxIds, moveIndexForAsc, sceneTitle, moveIndexFor, gapFromPointer, dropIndicator, sanitizeName, uniqueName,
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

function plusIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 10 10', width: '10', height: '10', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M5 1v8M1 5h8');
  svg.append(path);
  return svg;
}

/** 10×10 çizgi ikonu (yüzey satırı araçları). */
function glyph(d, size = 14, view = 14, width = 1.4) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: `0 0 ${view} ${view}`, width: String(size), height: String(size), fill: 'none', stroke: 'currentColor', 'stroke-width': String(width), 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  for (const part of [].concat(d)) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', part);
    svg.append(path);
  }
  return svg;
}
const EYE = ['M1 7s2.2-4 6-4 6 4 6 4-2.2 4-6 4-6-4-6-4z', 'M5.4 7a1.6 1.6 0 103.2 0 1.6 1.6 0 00-3.2 0z'];
const EYE_OFF = [...EYE, 'M2 12L12 2'];
const TRASH = ['M2 4h10', 'M5 4V2.5h4V4', 'M3.5 4l.6 8h5.8l.6-8'];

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
  const isLive = () => Boolean(workspace?.sceneMode); // Canlı'da yüzey ekleme/silme/atama yok (nesne silme ve bağlam menüsüyle aynı kapı)
  const disposers = [];
  let disposed = false;

  // --- iskelet ---------------------------------------------------------------------------------------------------------
  const meta = el('span', { className: 'outliner-meta' });
  const listbox = el('div', { className: 'outliner-list', role: 'listbox', tabindex: '0', 'aria-label': 'Sahne nesneleri' });
  // Ana katman başlığı (yalnız yüzey varken görünür): yüzeyden gelen nesne buraya bırakılınca ana katmana döner.
  const mainCount = el('span', { className: 'outliner-section-count' });
  const mainHead = el('div', { className: 'surface-main-head', dataset: { part: 'main-head' }, hidden: true },
    el('span', {}, 'Ana katman'), el('span', { className: 'surface-note' }, '· tüm çıktı'), mainCount);
  // Yüzeyler grubu: başlık + "Yüzey" düğmesi, red ipucu, yüzey listesi.
  const surfaceCount = el('span', { className: 'outliner-section-count', dataset: { part: 'surface-count' } });
  const surfaceAdd = el('button', { type: 'button', className: 'surface-add', dataset: { testid: 'surface-add' } },
    plusIcon(), 'Yüzey ekle');
  const surfaceHead = el('div', { className: 'surface-head' }, el('span', {}, 'Yüzeyler'), surfaceCount, surfaceAdd);
  const surfaceHint = el('p', { className: 'surface-hint', role: 'status', 'aria-live': 'polite', hidden: true, dataset: { testid: 'surface-hint' } });
  const surfaceEmpty = el('p', { className: 'surface-empty' }, 'Yüzey yok. Yüzey ekle, sonra nesneyi üstüne sürükle.');
  const surfaceBox = el('div', { className: 'surface-list', role: 'listbox', tabindex: '0', 'aria-label': 'Yüzeyler' });
  const surfaceSection = el('div', { className: 'surface-section', role: 'group', 'aria-label': 'Yüzeyler', dataset: { sectionPart: 'surfaces' } },
    surfaceHead, surfaceHint, surfaceEmpty, surfaceBox);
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
  const sceneBox = sectionBox('scene', 'sahne', 'Sahne', el('div', { className: 'outliner' }, meta, mainHead, listbox, emptyHint, surfaceSection, fxSection, addBtn), foot);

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
    ? createContextMenu({
      config, commands, hasSelection: () => selection.get() != null, isLive,
      surfaceOptions: () => moveOptions(store.state, reg, selection.get()),
      moveToSurface: (surface) => assignSelection(selection.get(), surface),
    })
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
        ctxMenu.open({ x: e.clientX, y: e.clientY, returnFocus: isFx ? fxListbox : row.closest('.surface-list') ? surfaceBox : listbox });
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
    // "Yüzeyden çıkar" (yalnız yüzeydeki nesne satırında; tasarım Liste A): ana katmana döner, tek geri al.
    const unassignBtn = isFx ? null : el('button', { type: 'button', className: 'outliner-unassign', dataset: { testid: 'unassign' }, onclick: (e) => {
      e.stopPropagation();
      assignNode(r.id, null);
    } }, glyph('M2 2l6 6M8 2L2 8', 10, 10, 1.5), 'Yüzeyden çıkar');
    return { row, nameEl, metaEl, targetEl, warnEl, unassignBtn, detachDrop, sig: '', warnSig: null, surfaceSig: null };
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
    const sig = JSON.stringify([r.name, r.type, r.enabled, r.missing, r.dots, r.target, r.targetWarn, r.bodyLight]);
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
      item.metaEl.replaceChildren(...(r.bodyLight ? [el('span', { className: 'outliner-body-tag' }, 'beden ışığı')] : []), ...r.dots.map(dotEl));
    }
  }

  /** Nesne satırının yüzey üyeliği: girinti, yüzey rengi, "Yüzeyden çıkar" düğmesi (kimlik/renk değişince yazılır). */
  function setMembership(item, surfaceId, colorVar) {
    const sig = surfaceId ? `${surfaceId}|${colorVar}` : '';
    if (sig === item.surfaceSig) return;
    item.surfaceSig = sig;
    item.row.classList.toggle('in-surface', Boolean(surfaceId));
    if (surfaceId) {
      item.row.style.setProperty('--surface-color', `var(${colorVar})`);
      item.row.dataset.surface = surfaceId;
      if (item.unassignBtn && !item.unassignBtn.isConnected) item.row.append(item.unassignBtn);
    } else {
      item.row.style.removeProperty('--surface-color');
      delete item.row.dataset.surface;
      item.unassignBtn?.remove();
    }
  }

  /** Yüzey satırları: id → { row, nameEl, countEl, eyeBtn, delBtn, chevBtn, sig } */
  const surfRows = new Map();
  const collapsed = new Set(); // daraltılmış yüzey kimlikleri (arayüz durumu)

  function createSurfaceRow(id) {
    const nameEl = el('span', { className: 'outliner-name' });
    const countEl = el('span', { className: 'surface-count' });
    const chevBtn = el('button', { type: 'button', className: 'surface-chev', tabIndex: -1, dataset: { testid: 'surface-toggle' }, onclick: (e) => {
      e.stopPropagation();
      if (!collapsed.delete(id)) collapsed.add(id);
      render();
    } }, glyph('M2 3.5l3 3 3-3', 10, 10, 1.5));
    const eyeBtn = el('button', { type: 'button', className: 'surface-tool surface-eye', dataset: { testid: 'surface-eye' }, onclick: (e) => {
      e.stopPropagation();
      const sf = store.state.surfaces?.find((x) => x.id === id);
      if (!sf) return;
      const r = store.dispatch({ type: 'surface.update', id, patch: { enabled: !sf.enabled } });
      if (!r.ok) notify('warn', `Yüzey değiştirilemedi: ${r.error.message}`);
    } });
    const delBtn = el('button', { type: 'button', className: 'surface-tool surface-del', dataset: { testid: 'surface-delete' }, onclick: (e) => {
      e.stopPropagation();
      removeSurface(id);
    } }, glyph(TRASH));
    const dropLabel = el('span', { className: 'surface-drop-label' }, 'Buraya bırak');
    const row = el('div', {
      className: 'outliner-row surface-row', role: 'option', id: `outliner-surface-${id}`, 'aria-selected': 'false', dataset: { surfaceId: id },
    }, chevBtn, el('span', { className: 'surface-swatch' }), nameEl, countEl, dropLabel, eyeBtn, delBtn);
    row.addEventListener('click', () => selection.setSurface?.(id));
    row.addEventListener('dblclick', (e) => {
      if (e.target?.closest?.('button')) return;
      beginSurfaceRename(id);
    });
    return { row, nameEl, countEl, eyeBtn, delBtn, chevBtn, sig: '' };
  }

  function updateSurfaceRow(item, g, open) {
    const sig = JSON.stringify([g.name, g.enabled, g.objects.length, g.index, open]);
    if (sig === item.sig) return;
    item.sig = sig;
    if (renamingId !== g.id) item.nameEl.textContent = g.name;
    item.countEl.textContent = String(g.objects.length);
    item.row.style.setProperty('--surface-color', `var(${surfaceColorVar(g.index)})`);
    item.row.classList.toggle('is-off', !g.enabled);
    item.row.setAttribute('aria-expanded', String(open));
    item.chevBtn.setAttribute('aria-expanded', String(open));
    item.chevBtn.setAttribute('aria-label', `${g.name} ${open ? 'daralt' : 'genişlet'}`);
    item.eyeBtn.setAttribute('aria-label', `${g.name} yüzeyini ${g.enabled ? 'kapat' : 'aç'}`);
    item.eyeBtn.title = g.enabled ? 'Yüzeyi kapat' : 'Yüzeyi aç';
    item.eyeBtn.replaceChildren(glyph(g.enabled ? EYE : EYE_OFF));
    item.delBtn.setAttribute('aria-label', `${g.name} yüzeyini sil`);
    item.delBtn.title = 'Yüzeyi sil (nesneler ana katmana döner)';
  }

  /** Yüzeyi siler (ADR-0046 §3: nesneler ana katmana döner, yüzeyli fx `targets: []`); onay yok, geri alınabilir. */
  function removeSurface(id) {
    if (isLive()) return;
    const name = store.state.surfaces?.find((x) => x.id === id)?.name;
    const r = store.dispatch({ type: 'surface.remove', id });
    if (!r.ok) notify('warn', `Yüzey silinemedi: ${r.error.message}`);
    else if (name !== undefined) notify('info', deletedMessage(name)); // "Silindi: <ad> · Geri al ⌘Z" (nesne silmeyle aynı kalıp)
  }

  /** "Yüzey ekle": yeni yüzey eklenir ve seçilir. */
  function addSurface() {
    if (isLive()) return;
    const r = store.dispatch({ type: 'surface.add' });
    if (!r.ok) {
      notify('warn', `Yüzey eklenemedi: ${r.error.message}`);
      return;
    }
    selection.setSurface?.(r.id);
  }
  surfaceAdd.addEventListener('click', addSurface);

  /** Nesneyi yüzeye (id) ya da ana katmana (null) atar: `node.setSurface`, tek geri al. */
  function assignNode(nodeId, surfaceId) {
    if (isLive()) return false;
    const state = store.state;
    const node = state.nodes[nodeId];
    const surface = surfaceId === null ? null : state.surfaces?.find((x) => x.id === surfaceId);
    const v = canAssign(node, surface, reg); // surface undefined (bulunamadı) → surface-unknown
    if (!v.ok) {
      notify('warn', v.message);
      return false;
    }
    if ((node.surface ?? null) === surfaceId) return false;
    const lost = fxLostOnAssign(state, nodeId, surfaceId).length; // komut nesneyi fx hedeflerinden çıkarır: dispatch öncesi durumdan say
    const r = store.dispatch({ type: 'node.setSurface', id: nodeId, surface: surfaceId });
    if (!r.ok) {
      notify('warn', `Taşınamadı: ${r.error.message}`);
      return false;
    }
    const msg = fxLostMessage(lost);
    if (msg) notify('info', msg);
    return true;
  }
  const assignSelection = (nodeId, surfaceId) => (nodeId ? assignNode(nodeId, surfaceId) : false);

  function render(state = store.state) {
    if (disposed) return;
    const rowOpts = {
      hasOperator: (type) => reg.has?.(type) ?? Boolean(reg.entry(type)),
      signalColors: cfg.signalColors,
      maxDots: cfg.maxDots,
    };
    const models = outlinerRows(state, rowOpts).map((r) => ({ ...r, bodyLight: reg.entry?.(r.type)?.bodyLight === true }));
    const byId = new Map(models.map((m) => [m.id, m]));
    const groups = surfaceGroups(state);
    const title = sceneTitle(state);
    if (meta.textContent !== title) meta.textContent = title;
    emptyHint.hidden = models.length > 0;
    const fxModels = fxRows(state, rowOpts);
    fxSection.hidden = fxModels.length === 0;
    const fxTotal = String(fxModels.length);
    if (fxCount.textContent !== fxTotal) fxCount.textContent = fxTotal;
    const seen = new Set();
    const created = new Set(); // bu turda eklenen satırlar: seçiliyse görünüre kaydırılır
    const ensure = (r, iconKey, isFx = false) => {
      let item = rows.get(r.id);
      if (!item) {
        item = createRow(r, typeof iconKey === 'function' ? iconKey(r) : iconKey, isFx);
        rows.set(r.id, item);
        created.add(r.id);
      }
      updateRow(item, r);
      syncWarn(item, r.id, r);
      seen.add(r.id);
      return item;
    };
    const sync = (box, els) => els.forEach((elx, i) => {
      const at = box.children[i] ?? null;
      if (at !== elx) box.insertBefore(elx, at);
    });
    const trim = (box, n) => { while (box.children.length > n) box.lastElementChild.remove(); };
    const place = (box, list, iconKey, isFx = false) => sync(box, list.map((r) => {
      const item = ensure(r, iconKey, isFx);
      if (!isFx) setMembership(item, null, '');
      return item.row;
    }));
    place(listbox, groups.main.map((id) => byId.get(id)));
    place(fxListbox, fxModels, (r) => (r.type === config.palette?.type ? 'palet' : 'fx'), true); // palet kendi ikonunu taşır, diğer fx üç kaydırıcı

    // Ana katman başlığı: yüzey yokken gizli (eski görünüm); yüzey varken sayaç
    mainHead.hidden = groups.surfaces.length === 0;
    if (mainCount.textContent !== String(groups.main.length)) mainCount.textContent = String(groups.main.length);

    // Yüzeyler grubu: yüzey satırı + (açıksa) atanmış nesne satırları, düz sırayla
    const add = addSurfaceState(state, config.surface.maxSurfaces);
    const countText = `${add.count}/${add.max}`;
    if (surfaceCount.textContent !== countText) surfaceCount.textContent = countText;
    surfaceAdd.disabled = add.disabled;
    surfaceAdd.title = add.hint;
    surfaceEmpty.hidden = groups.surfaces.length > 0;
    const surfaceEls = [];
    const surfSeen = new Set();
    for (const g of groups.surfaces) {
      let sitem = surfRows.get(g.id);
      if (!sitem) {
        sitem = createSurfaceRow(g.id);
        surfRows.set(g.id, sitem);
      }
      const open = !collapsed.has(g.id);
      updateSurfaceRow(sitem, g, open);
      surfSeen.add(g.id);
      surfaceEls.push(sitem.row);
      for (const id of g.objects) {
        const item = ensure(byId.get(id), undefined);
        setMembership(item, g.id, surfaceColorVar(g.index));
        if (open) surfaceEls.push(item.row);
        else item.row.remove(); // daraltılmış: satır bellekte kalır, DOM'da değil
      }
    }
    sync(surfaceBox, surfaceEls);
    trim(surfaceBox, surfaceEls.length);
    for (const [id, sitem] of surfRows) {
      if (surfSeen.has(id)) continue;
      if (renamingId === id) renamingId = null;
      collapsed.delete(id);
      sitem.row.remove();
      surfRows.delete(id);
    }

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
    const curSurface = selection.getSurface?.() ?? null;
    for (const [id, item] of rows) {
      const on = id === cur;
      if (item.row.getAttribute('aria-selected') !== String(on)) item.row.setAttribute('aria-selected', String(on));
      item.row.classList.toggle('is-selected', on);
    }
    for (const [id, item] of surfRows) {
      const on = id === curSurface;
      if (item.row.getAttribute('aria-selected') !== String(on)) item.row.setAttribute('aria-selected', String(on));
      item.row.classList.toggle('is-selected', on);
    }
    const sel = cur ? rows.get(cur) : curSurface ? surfRows.get(curSurface) : null;
    for (const box of [listbox, fxListbox, surfaceBox]) {
      if (sel && box.contains(sel.row)) box.setAttribute('aria-activedescendant', sel.row.id);
      else box.removeAttribute('aria-activedescendant');
    }
    // Store değişiminde (kaydırıcı sürükleme vb.) liste atlamasın: yalnız seçim değişince ya da satır yeni eklenince
    const key = cur ?? curSurface;
    if (sel && (scroll === true || (scroll instanceof Set && scroll.has(key)))) sel.row.scrollIntoView?.({ block: 'nearest' });
  }

  // --- yeniden adlandırma ----------------------------------------------------------------------------------------------
  /**
   * Satır içi ad düzenleme (nesne ve yüzey ortak). `commit(name)` temiz, değişmiş ad için çağrılır.
   * @param {{ row: HTMLElement, nameEl: HTMLElement }} item
   */
  function inlineRename(item, id, current, label, commit, focusBox) {
    renamingId = id;
    item.row.draggable = false;
    const input = el('input', { type: 'text', className: 'outliner-rename', value: current, 'aria-label': label, maxLength: cfg.nameMax });
    let done = false;
    const finish = (apply) => {
      if (done) return;
      done = true;
      renamingId = null;
      item.row.draggable = item.row.dataset.surfaceId ? false : true;
      if (apply) {
        const name = sanitizeName(input.value, cfg.nameMax);
        if (name && name !== current) commit(name);
      }
      item.sig = ''; // adı yeniden yaz
      input.remove();
      item.nameEl.hidden = false;
      render();
      focusBox.focus();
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

  function beginRename(id = selection.get()) {
    const item = id ? rows.get(id) : null;
    const node = id ? store.state.nodes[id] : null;
    if (!item || !node || renamingId) return;
    if (maskView()) return; // Outliner gizli (Maske görünümü): görünmeyen satırda yeniden adlandırma açılmaz
    inlineRename(item, id, node.name, 'Nesne adı', (name) => {
      if (!store.state.nodes[id]) return;
      const others = Object.values(store.state.nodes).filter((n) => n.id !== id).map((n) => n.name);
      const r = store.dispatch({ type: 'node.rename', id, name: uniqueName(name, others) });
      if (!r.ok) notify('warn', `Yeniden adlandırılamadı: ${r.error.message}`);
    }, item.row.closest('.surface-list') ? surfaceBox : listbox);
  }

  /** Yüzey adı: `surface.update { name }` (yüzey adları benzersiz olmak zorunda değil). */
  function beginSurfaceRename(id = selection.getSurface?.()) {
    const item = id ? surfRows.get(id) : null;
    const sf = id ? store.state.surfaces?.find((x) => x.id === id) : null;
    if (!item || !sf || renamingId) return;
    if (maskView()) return;
    inlineRename(item, id, sf.name, 'Yüzey adı', (name) => {
      const r = store.dispatch({ type: 'surface.update', id, patch: { name } });
      if (!r.ok) notify('warn', `Yeniden adlandırılamadı: ${r.error.message}`);
    }, surfaceBox);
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
  const mainIds = (state) => surfaceGroups(state).main;
  attachKeys(listbox, mainIds);
  attachKeys(fxListbox, fxIds);
  // Yüzeyler kutusu: ok tuşları yüzey satırı ve nesne satırları arasında gezer (daraltılmış yüzeyin nesneleri atlanır); F2 seçiliyi yeniden adlandırır.
  surfaceBox.addEventListener('keydown', (e) => {
    if (e.target !== surfaceBox) return;
    const cur = selection.get();
    const curSurface = selection.getSurface?.() ?? null;
    const current = cur ? { kind: 'node', id: cur } : curSurface ? { kind: 'surface', id: curSurface } : null;
    const items = navItems(store.state).filter((it) => it.kind === 'surface' || rows.get(it.id)?.row.isConnected);
    const pick = (it) => (it.kind === 'surface' ? selection.setSurface?.(it.id) : selection.set(it.id));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const next = stepNav(items, current, e.key === 'ArrowDown' ? 1 : -1);
      if (next) pick(next);
    } else if (e.key === 'Home' || e.key === 'End') {
      const next = e.key === 'Home' ? items[0] : items[items.length - 1];
      if (next) pick(next);
    } else if (e.key === 'F2') {
      if (cur) beginRename(cur);
      else beginSurfaceRename(curSurface);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      // Ağaç gezinmesi: yüzey satırında ← daraltır, → genişletir (açıksa ilk nesneye geçer); nesne satırında ← yüzey satırına çıkar
      const g = surfaceGroups(store.state).surfaces;
      if (cur) {
        const parent = store.state.nodes[cur]?.surface;
        if (e.key === 'ArrowRight' || !parent) return;
        selection.setSurface?.(parent);
      } else if (curSurface) {
        const open = !collapsed.has(curSurface);
        if (e.key === 'ArrowLeft') {
          if (!open) return;
          collapsed.add(curSurface);
          render();
        } else if (!open) {
          collapsed.delete(curSurface);
          render();
        } else {
          const first = g.find((x) => x.id === curSurface)?.objects[0];
          if (!first) return;
          selection.set(first);
        }
      } else return;
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && !cur && curSurface) {
      removeSurface(curSurface); // genel dinleyici yüzey silmez; nesne seçiliyken o siler
    } else return;
    e.preventDefault();
    e.stopPropagation();
  });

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
    clearAssignUi();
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
  attachReorder(listbox, mainIds, moveIndexFor); // yalnız ana katman nesneleri: yüzeydeki nesne buradan sıralanmaz
  attachReorder(fxListbox, fxIds, moveIndexForAsc);

  // --- yüzeye atama sürüklemesi (node.setSurface) -----------------------------------------------------------------------
  // Nesne satırı → yüzey satırı (ya da o yüzeyin nesnesi) = yüzeye ata; → Ana katman başlığı/listesi = yüzeyden çıkar. Reddedilen hedefte
  // (beden ışığı) bırakmaya izin verilmez: kırmızı vurgu + gerekçe satırı (`surfaceHint`). Tek komut = tek geri al.
  let hovered = null; // vurgulanan öğe (yüzey satırı ya da ana başlık)
  function clearAssignUi() {
    if (hovered) hovered.classList.remove('is-drop-target', 'is-drop-reject');
    hovered = null;
    surfaceHint.hidden = true;
    surfaceHint.textContent = '';
  }
  const dragObject = () => (drag && store.state.nodes[drag.id]?.kind === 'object' ? store.state.nodes[drag.id] : null);
  /** İşaretçi altındaki yüzey kimliği (yüzey satırı ya da o yüzeydeki nesne satırı). */
  function surfaceAt(e) {
    const r = e.target?.closest?.('.outliner-row');
    if (!r || !surfaceBox.contains(r)) return null;
    return r.dataset.surfaceId ?? (r.dataset.nodeId ? store.state.nodes[r.dataset.nodeId]?.surface ?? null : null);
  }
  const surfaceRowOf = (sid) => surfRows.get(sid)?.row ?? null;
  function showReject(row, message) {
    if (hovered !== row) clearAssignUi();
    hovered = row;
    row?.classList.add('is-drop-reject');
    surfaceHint.textContent = message;
    surfaceHint.hidden = false;
  }
  function surfaceOver(e) {
    const node = dragObject();
    if (!node) return;
    const sid = surfaceAt(e);
    if (!sid) return clearAssignUi();
    const surface = store.state.surfaces?.find((x) => x.id === sid);
    const verdict = canAssign(node, surface, reg);
    const row = surfaceRowOf(sid);
    if (!verdict.ok) return showReject(row, verdict.message);
    if (node.surface === sid) return clearAssignUi(); // zaten bu yüzeyde
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    if (hovered !== row) clearAssignUi();
    hovered = row;
    row?.classList.add('is-drop-target');
  }
  function surfaceDrop(e) {
    const node = dragObject();
    if (!node) return;
    const sid = surfaceAt(e);
    clearAssignUi();
    if (!sid) return;
    e.preventDefault();
    const id = drag.id;
    endDrag();
    assignNode(id, sid);
  }
  surfaceBox.addEventListener('dragover', surfaceOver);
  surfaceBox.addEventListener('dragenter', surfaceOver);
  surfaceBox.addEventListener('dragleave', (e) => {
    if (!surfaceBox.contains(e.relatedTarget)) clearAssignUi();
  });
  surfaceBox.addEventListener('drop', surfaceDrop);

  // Ana katman: yüzeydeki nesne başlığa ya da listeye bırakılınca yüzeyden çıkar.
  const mainTarget = (e) => {
    const node = dragObject();
    return node && node.surface !== undefined ? node : null;
  };
  for (const zone of [mainHead, listbox]) {
    zone.addEventListener('dragover', (e) => {
      if (!mainTarget(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      if (hovered !== mainHead) clearAssignUi();
      hovered = mainHead;
      mainHead.classList.add('is-drop-target');
    });
    zone.addEventListener('dragleave', (e) => {
      if (!zone.contains(e.relatedTarget)) clearAssignUi();
    });
    zone.addEventListener('drop', (e) => {
      if (!mainTarget(e)) return;
      e.preventDefault();
      const id = drag.id;
      clearAssignUi();
      endDrag();
      assignNode(id, null);
    });
  }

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
