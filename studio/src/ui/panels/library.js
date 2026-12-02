// library.js: Kütüphane sekmesi (Kütüphane 1 · Panel sekmesi, ADR-0011). F6a kapsamı: arama + gruplu liste (Nesneler:
// shape, line, text; Sinyaller: lfo, audio; registry `order` sırasıyla) + ayrıntı kartı + "Sahneye ekle" (ADR-0017
// `node.add`; geri al adımı). Çip süzgeçleri, sürükle-bırak, tam ekran tarayıcı F6a dışı.
//
// Panel sözleşmesi (plans/F6 §1): createLibraryPanel(deps) → { element, dispose(), onShow(), focusSearch() }.
// scene.js bu paneli sol panelin "Kütüphane" sekmesine gömer (dock paneli değildir). Stil T1'in: yalnız sınıf + ARIA.
//
// Seçici sözleşmesi: arama `role=searchbox` "Kütüphanede ara"; liste `role=listbox`; öğe `role=option` + `data-operator`
// + `aria-selected`; düğme "Sahneye ekle".
// Bırakma alanı (F6b, ADR-0020 §7; Kütüphane 1 · Panel sekmesi altı): `role=region` "Dosya bırakma alanı" `.drop-zone`
// (`--over` sürüklerken, `--busy` + aria-busy içe aktarırken), "Dosya seç…" düğmesi + `input[type=file][data-asset-drop-input]`
// (`multiple`). Bırakılan dosyalar `importer.importDrop` ile nesneye dönüşür (tek geri al adımı).
import { el, setAttr } from '../dom.js';
import { libraryGroups, flattenGroups, operatorStats, statsText, stepSelection } from '../outliner-model.js';
import { dropAccept, formatsLine } from '../assets-model.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Yükleme ikonu (24×24, çizgi; tasarımdaki dil). */
function uploadIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: '24', height: '24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  for (const d of ['M12 16V4', 'M7 9l5-5 5 5', 'M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3']) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/**
 * Kütüphane öğesini sürüklenebilir yapar (F9b-1, K87): `dragstart` MIME'a operatör kimliğini yazar (`copy`).
 * Tıklama/çift tık/Enter ekleme yolu ayrı dinleyicilerdir, bundan etkilenmez. `mime` yoksa hiçbir şey yapmaz.
 * @param {HTMLElement} row
 * @param {string} operatorId
 * @param {string|undefined|null} mime config.ui.dnd.operatorMime
 */
export function makeOperatorDraggable(row, operatorId, mime) {
  if (!mime) return;
  row.setAttribute('draggable', 'true');
  row.addEventListener('dragstart', (e) => {
    if (!e.dataTransfer) return;
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData(mime, operatorId);
  });
}

/**
 * @param {object} deps
 * @param {object} deps.store ADR-0017 store (dispatch, registry)
 * @param {object} deps.registry operatör kaydı (list/entry; graph kaydı ya da operators/registry.js)
 * @param {{ set(id: string|null): void }} deps.selection
 * @param {{ notify?: (level: string, message: string) => void }} [deps.platform]
 * @param {(id: string, kind: string) => void} [deps.onAdded] ekleme başarılı olunca (scene.js sekmeyi değiştirir)
 * @param {object} [deps.config] platform config (bırakma alanı metinleri; verilmezse alan kurulmaz)
 * @param {object} [deps.importer] createImportController sonucu (importDrop, busy, subscribe)
 */
export function createLibraryPanel({ store, registry, selection, platform, onAdded, config = null, importer = null }) {
  let query = '';
  let groups = [];
  let selected = null; // seçili operatör kimliği (arayüz durumu)
  const optionEls = new Map();

  // Graph kaydı (list/entry); verilen kayıt o arayüzde değilse store'un kaydı (her zaman graph kaydı)
  const reg = typeof registry?.list === 'function' && typeof registry?.entry === 'function' ? registry : store.registry;
  const manifests = () => reg.list();
  const entryOf = (type) => reg.entry(type);
  const notify = (level, msg) => platform?.notify?.(level, msg);

  // --- iskelet ---------------------------------------------------------------------------------------------------------
  const search = el('input', {
    type: 'search',
    className: 'library-search-input',
    placeholder: 'Nesne, sinyal…',
    autocomplete: 'off',
    spellcheck: false,
    role: 'searchbox',
    'aria-label': 'Kütüphanede ara',
  });
  const list = el('div', { className: 'library-list', role: 'listbox', tabindex: '0', 'aria-label': 'Kütüphane' });
  const empty = el('p', { className: 'library-empty', hidden: true, textContent: 'Eşleşen öğe yok.' });
  const detailName = el('strong', { className: 'library-detail-name' });
  const detailDesc = el('p', { className: 'library-detail-desc' });
  const detailStats = el('p', { className: 'library-detail-stats' });
  const addBtn = el('button', {
    type: 'button',
    className: 'btn btn-primary library-add',
    'aria-label': 'Sahneye ekle',
    onclick: () => addSelected(),
  }, 'Sahneye ekle ', el('kbd', { className: 'library-kbd', 'aria-hidden': 'true' }, '⏎'));
  const detail = el('section', { className: 'library-detail', 'aria-label': 'Ayrıntı', 'aria-live': 'polite' },
    detailName, detailDesc, detailStats, addBtn);

  // Bırakma alanı (config yoksa kurulmaz: eski çağıranlar ve testler etkilenmez)
  let dropEl = null;
  let dropDepth = 0;
  let dropBtn = null;
  if (config?.assets) {
    const dropInput = el('input', { type: 'file', hidden: true, multiple: true, accept: dropAccept(config), tabindex: '-1', dataset: { assetDropInput: '' } });
    dropBtn = el('button', { type: 'button', className: 'st-btn', onclick: () => dropInput.click() }, 'Dosya seç…');
    dropEl = el('div', { className: 'drop-zone', role: 'region', 'aria-label': 'Dosya bırakma alanı' },
      uploadIcon(),
      el('strong', { className: 'drop-zone__title' }, 'Dosya bırak ya da seç'),
      el('span', { className: 'drop-zone__formats' }, formatsLine(config)),
      dropBtn, dropInput);
    const takeFiles = (files) => {
      const list = Array.from(files ?? []);
      if (!list.length) return;
      if (!importer) notify('warn', 'Bu pencerede içe aktarma kullanılamıyor');
      else importer.importDrop(list, { onAdded: (id, kind) => onAdded?.(id, kind) });
    };
    dropInput.addEventListener('change', () => {
      const files = Array.from(dropInput.files ?? []);
      dropInput.value = '';
      takeFiles(files);
    });
    const hasFiles = (e) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const over = (on) => dropEl.classList.toggle('drop-zone--over', on);
    dropEl.addEventListener('dragenter', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dropDepth += 1;
      over(true);
    });
    dropEl.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      over(true);
    });
    dropEl.addEventListener('dragleave', (e) => {
      if (!hasFiles(e)) return;
      dropDepth = Math.max(0, dropDepth - 1);
      if (dropDepth === 0 || !dropEl.contains(e.relatedTarget)) over(false);
    });
    dropEl.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      dropDepth = 0;
      over(false);
      takeFiles(e.dataTransfer.files);
    });
  }
  function syncBusy() {
    if (!dropEl) return;
    const busy = Boolean(importer?.busy);
    dropEl.classList.toggle('drop-zone--busy', busy);
    setAttr(dropEl, 'aria-busy', busy ? 'true' : null);
  }
  const unsubBusy = importer?.subscribe?.(syncBusy);

  const element = el('div', { className: 'library-panel' },
    el('div', { className: 'library-search' }, search),
    list, empty, detail, dropEl);

  // --- çizim -----------------------------------------------------------------------------------------------------------
  function thumb(manifest) {
    // manifest.thumbnail: depodaki thumb.svg (?raw, derleme anında gömülü, kullanıcı girdisi değil)
    const span = el('span', { className: 'library-thumb', 'aria-hidden': 'true' });
    if (typeof manifest.thumbnail === 'string' && manifest.thumbnail.trim().startsWith('<svg')) {
      span.innerHTML = manifest.thumbnail;
    }
    return span;
  }

  function buildOption(m) {
    const row = el('div', {
      className: 'library-item',
      role: 'option',
      id: `library-opt-${m.id}`,
      'aria-selected': 'false',
      dataset: { operator: m.id, kind: m.kind },
    },
    thumb(m),
    el('span', { className: 'library-item-text' },
      el('span', { className: 'library-item-name' }, m.name),
      el('span', { className: 'library-item-tags' }, (m.tags ?? []).join(' · '))));
    makeOperatorDraggable(row, m.id, config?.ui?.dnd?.operatorMime);
    row.addEventListener('click', () => select(m.id));
    row.addEventListener('dblclick', () => {
      select(m.id);
      addSelected();
    });
    return row;
  }

  function render() {
    groups = libraryGroups(manifests(), query);
    optionEls.clear();
    const children = groups.map((g) =>
      el('div', { className: 'library-group', role: 'group', 'aria-label': g.label, dataset: { group: g.id } },
        el('div', { className: 'library-group-head' },
          el('span', { className: 'library-group-title' }, g.label),
          el('span', { className: 'library-group-count' }, String(g.items.length))),
        ...g.items.map((m) => {
          const row = buildOption(m);
          optionEls.set(m.id, row);
          return row;
        })));
    list.replaceChildren(...children);
    empty.hidden = groups.length > 0;
    const flat = flattenGroups(groups);
    if (!flat.some((m) => m.id === selected)) selected = flat[0]?.id ?? null;
    syncSelection();
  }

  function syncSelection() {
    for (const [id, row] of optionEls) {
      const on = id === selected;
      row.setAttribute('aria-selected', String(on));
      row.classList.toggle('is-selected', on);
    }
    const opt = selected ? optionEls.get(selected) : null;
    if (opt) {
      list.setAttribute('aria-activedescendant', opt.id);
      opt.scrollIntoView?.({ block: 'nearest' });
    } else list.removeAttribute('aria-activedescendant');
    const m = selected ? manifests().find((x) => x.id === selected) : null;
    detail.hidden = !m;
    addBtn.disabled = !m;
    if (m) {
      detailName.textContent = m.name;
      detailDesc.textContent = m.description ?? '';
      detailStats.textContent = statsText(operatorStats(entryOf(m.id)?.specs ?? m.params));
    }
  }

  function select(id) {
    selected = id;
    syncSelection();
  }

  function step(dir) {
    const ids = flattenGroups(groups).map((m) => m.id);
    const next = stepSelection(ids, selected, dir);
    if (next) select(next);
  }

  function addSelected() {
    if (!selected) return;
    const m = manifests().find((x) => x.id === selected);
    const r = store.dispatch({ type: 'node.add', operator: selected });
    if (!r.ok) {
      notify('warn', `Eklenemedi: ${r.error.message}`);
      return;
    }
    selection.set(r.id);
    onAdded?.(r.id, m?.kind ?? 'object');
  }

  // --- olaylar ---------------------------------------------------------------------------------------------------------
  search.addEventListener('input', () => {
    query = search.value;
    render();
  });
  const onKey = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      step(e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter') {
      addSelected();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  search.addEventListener('keydown', onKey);
  list.addEventListener('keydown', onKey);

  render();

  return {
    element,
    /** Aramayı odaklar (Outliner "+ Nesne ekle"). */
    focusSearch() {
      search.focus();
      search.select?.();
    },
    onShow() {
      render();
    },
    dispose() {
      unsubBusy?.();
      element.replaceChildren();
    },
  };
}
