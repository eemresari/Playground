// library.js: Kütüphane sekmesi (Kütüphane 1 · Panel sekmesi, ADR-0011). F12c v2 (ADR-0032): arama + kategori çipleri
// (çip ∧ arama) + kategoriye göre gruplu ızgara kartları (önizleme: thumbUrl → SVG → yer tutucu; hover'da açıklama) +
// ayrıntı kartı + "Sahneye ekle" (ADR-0017 `node.add`; geri al adımı). Sürükle-bırak, Enter, çift tık ekler.
//
// Panel sözleşmesi (plans/F6 §1): createLibraryPanel(deps) → { element, dispose(), onShow(), focusSearch() }.
// scene.js bu paneli sol panelin "Kütüphane" sekmesine gömer (dock paneli değildir). Stil T1'in: yalnız sınıf + ARIA.
//
// Seçici sözleşmesi: arama `role=searchbox` "Kütüphanede ara"; liste `role=listbox`; öğe `role=option` + `.library-item`
// + `data-operator` + `aria-selected`; düğme "Sahneye ekle". Çipler `button.chip[aria-pressed]` (`.lib-chips` içinde).
// Bırakma alanı (F6b, ADR-0020 §7; Kütüphane 1 · Panel sekmesi altı): `role=region` "Dosya bırakma alanı" `.drop-zone`
// (`--over` sürüklerken, `--busy` + aria-busy içe aktarırken), "Dosya seç…" düğmesi + `input[type=file][data-asset-drop-input]`
// (`multiple`). Bırakılan dosyalar `importer.importDrop` ile nesneye dönüşür (tek geri al adımı).
import { el, setAttr } from '../dom.js';
import { libraryOrderFor } from '../../core/project/templates.js';
import { libraryGroups, categoryChips, categoryOf, flattenGroups, operatorStats, statsText, stepSelection } from '../outliner-model.js';
import { dropAccept, formatsLine } from '../assets-model.js';
import { dispatchAddWithAdopt } from '../../core/graph/palette.js';
import { config } from '../../config.js';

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
 * @param {string|null} [fxMime] config.ui.dnd.fxMime; verilirse (fx kartında) ek tür yazılır
 */
export function makeOperatorDraggable(row, operatorId, mime, fxMime = null) {
  if (!mime) return;
  row.setAttribute('draggable', 'true');
  row.addEventListener('dragstart', (e) => {
    if (!e.dataTransfer) return;
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData(mime, operatorId);
    if (fxMime) e.dataTransfer.setData(fxMime, operatorId); // fx kartı: ek tür (dragover'da yalnız türler okunur; F19b2)
  });
}

/**
 * Izgarada ↑/↓ → komşu satırdaki, yatay merkezi en yakın kart (saf, geometrik; gruplar arası da doğru). Uçta null.
 * @param {{ id: string, top: number, cx: number }[]} items ölçülmüş kartlar
 * @param {string} current
 * @param {1|-1} dir 1 aşağı, -1 yukarı
 * @returns {string|null}
 */
export function verticalNeighbor(items, current, dir) {
  const cur = items.find((i) => i.id === current);
  if (!cur) return null;
  const TOL = 2;
  const cand = items.filter((i) => (dir > 0 ? i.top > cur.top + TOL : i.top < cur.top - TOL));
  if (!cand.length) return null;
  const rowTop = cand.reduce((m, i) => (Math.abs(i.top - cur.top) < Math.abs(m - cur.top) ? i.top : m), cand[0].top);
  const row = cand.filter((i) => Math.abs(i.top - rowTop) < TOL);
  return row.reduce((best, i) => (Math.abs(i.cx - cur.cx) < Math.abs(best.cx - cur.cx) ? i : best), row[0]).id;
}

/**
 * Operatörü grafa ekler ve seçer (Kütüphane Enter/çift tık/düğme ve komut paleti tek yol). Başarısızsa `notify` ve null.
 * @param {{ store: object, selection: { set(id: string|null): void }, platform?: { notify?: Function }|null }} d
 * @param {string} operatorId
 * @returns {string|null} yeni düğüm kimliği
 */
export function addOperator({ store, selection, platform }, operatorId) {
  const r = dispatchAddWithAdopt(store, { type: 'node.add', operator: operatorId }, config.palette.type); // palet: nesne renkleri çekilir, tek geri al (ADR-0037 §4)
  if (!r.ok) {
    platform?.notify?.('warn', `Eklenemedi: ${r.error.message}`);
    return null;
  }
  selection.set(r.id);
  return r.id;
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
 * @param {{ handle: Function }|null} [deps.dropRouter] ui/dnd.js yönlendiricisi (F15b): bırakılan/seçilen dosyalar buradan geçer (`.studyo` proje olarak açılır, Canlı kuralı); yoksa `importer.importDrop`
 */
export function createLibraryPanel({ store, registry, selection, platform, onAdded, config = null, importer = null, dropRouter = null }) {
  let query = '';
  let category = 'all';
  let chipSig = '';
  let groups = [];
  let selected = null; // seçili operatör kimliği (arayüz durumu)
  const optionEls = new Map();
  const orderNow = () => libraryOrderFor(store.state?.meta?.tur); // proje türüne göre kategori sırası (ADR-0034)
  let orderTur = store.state?.meta?.tur ?? null;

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
  const chipsEl = el('div', { className: 'lib-chips', role: 'group', 'aria-label': 'Kategori' });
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
      if (dropRouter) {
        Promise.resolve(dropRouter.handle({ types: ['Files'], files: list }))
          .then((res) => {
            if (!res?.added?.length) return;
            const last = res.added[res.added.length - 1];
            onAdded?.(last, manifests().find((x) => x.id === store.state?.nodes?.[last]?.type)?.kind ?? 'object'); // gerçek tür (addSelected ile aynı)
          })
          .catch(() => {}); // router hata yollarını kendisi bildirir
      } else if (!importer) notify('warn', 'Bu pencerede içe aktarma kullanılamıyor');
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
      e.preventDefault(); // defaultPrevented: panel hedefi (dnd.js) bu bırakmayı işlemez, yalnız vurgusunu temizler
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
  // Proje türü değişince (yeni/aç/yükle) sırayı yeniden kur; çip imzası sırayı da içerir
  const unsubTur = store.subscribe?.(({ state }) => {
    syncSingles();
    const tur = state?.meta?.tur ?? null;
    if (tur === orderTur) return;
    orderTur = tur;
    render();
  });

  const element = el('div', { className: 'library-panel' },
    el('div', { className: 'library-search' }, search),
    chipsEl,
    list, empty, detail, dropEl);

  // --- çizim -----------------------------------------------------------------------------------------------------------
  /** Önizleme zinciri: thumbUrl (<img>) → manifest.thumbnail (SVG metni, derleme anında gömülü) → kategori harfli yer tutucu. */
  function thumb(m) {
    const box = el('div', { className: 'lib-thumb', 'aria-hidden': 'true' });
    const svgOk = typeof m.thumbnail === 'string' && m.thumbnail.trim().startsWith('<svg');
    const fallback = () => {
      if (svgOk) {
        box.innerHTML = m.thumbnail;
      } else {
        box.replaceChildren(el('div', { className: 'lib-thumb-ph' }, (categoryOf(m) || m.name || '?').charAt(0).toLocaleUpperCase('tr')));
      }
    };
    if (m.thumbUrl) {
      const img = el('img', { src: m.thumbUrl, alt: '', loading: 'lazy', draggable: false });
      img.addEventListener('error', fallback, { once: true });
      box.append(img);
    } else fallback();
    return box;
  }

  function buildOption(m) {
    const descId = `library-desc-${m.id}`;
    const row = el('div', {
      className: 'library-item lib-card',
      role: 'option',
      id: `library-opt-${m.id}`,
      'aria-selected': 'false',
      'aria-describedby': m.description ? descId : null,
      dataset: { operator: m.id, kind: m.kind },
    },
    thumb(m),
    el('span', { className: 'lib-name' }, m.name),
    m.description ? el('span', { className: 'lib-desc', id: descId }, m.description) : null);
    makeOperatorDraggable(row, m.id, config?.ui?.dnd?.operatorMime, m.kind === 'fx' ? config?.ui?.dnd?.fxMime : null);
    row.addEventListener('click', () => select(m.id));
    row.addEventListener('dblclick', () => {
      select(m.id);
      addSelected();
    });
    return row;
  }

  /** Çipler: kümeler/sayılar değişmediyse yalnız `aria-pressed` (odak kaybolmasın). */
  function renderChips() {
    const chips = categoryChips(manifests(), orderNow());
    if (!chips.some((c) => c.id === category)) category = 'all';
    const sig = chips.map((c) => `${c.id}:${c.count}`).join('|');
    if (sig !== chipSig) {
      chipSig = sig;
      chipsEl.replaceChildren(...chips.map((c) => el('button', {
        type: 'button',
        className: 'chip',
        'aria-pressed': 'false',
        dataset: { category: c.id },
        onclick: () => {
          category = c.id;
          render();
        },
      }, c.label, ' ', el('span', { className: 'chip-count' }, String(c.count)))));
    }
    for (const b of chipsEl.children) {
      const on = b.dataset.category === category;
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('is-active', on);
    }
  }

  function render() {
    renderChips();
    groups = libraryGroups(manifests(), query, category, orderNow());
    optionEls.clear();
    const children = groups.map((g) =>
      el('div', { className: 'library-group', role: 'group', 'aria-label': g.label, dataset: { group: g.id } },
        // tek kategori seçiliyken başlık gizli (çip zaten söylüyor); 'Tümü'nde görünür
        el('div', { className: 'library-group-head', hidden: category !== 'all' },
          el('span', { className: 'library-group-title' }, g.label),
          el('span', { className: 'library-group-count' }, String(g.items.length))),
        el('div', { className: 'lib-grid', role: 'presentation' },
          ...g.items.map((m) => {
            const row = buildOption(m);
            optionEls.set(m.id, row);
            return row;
          }))));
    list.replaceChildren(...children);
    empty.hidden = groups.length > 0;
    const flat = flattenGroups(groups);
    if (!flat.some((m) => m.id === selected)) selected = flat[0]?.id ?? null;
    syncSelection();
  }

  /** `single` operatör (ADR-0037 §1) sahnede varsa kart `aria-disabled`, "Sahneye ekle" düğmesi devre dışı. */
  function singleTaken(id) {
    return Boolean(entryOf(id)?.single) && Object.values(store.state?.nodes ?? {}).some((n) => n.type === id);
  }
  function syncSingles() {
    for (const [id, row] of optionEls) setAttr(row, 'aria-disabled', singleTaken(id) ? 'true' : null);
    addBtn.disabled = !selected || singleTaken(selected);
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
    syncSingles();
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

  /** ↑/↓: ölçülebiliyorsa geometrik komşu satır; ölçüm yoksa (düzen yok) düz liste ±1. ←/→: düz sıra ±1. */
  function step(key) {
    const ids = flattenGroups(groups).map((m) => m.id);
    const dir = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1;
    let next;
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      const items = [];
      for (const id of ids) {
        const r = optionEls.get(id)?.getBoundingClientRect?.();
        if (r) items.push({ id, top: r.top, cx: r.left + r.width / 2, empty: r.width === 0 && r.height === 0 });
      }
      next = selected && items.length && !items.every((i) => i.empty) ? verticalNeighbor(items, selected, dir) : stepSelection(ids, selected, dir);
    } else next = stepSelection(ids, selected, dir);
    if (next) select(next);
  }

  function addSelected() {
    if (!selected) return;
    const m = manifests().find((x) => x.id === selected);
    const id = addOperator({ store, selection, platform }, selected);
    if (id) onAdded?.(id, m?.kind ?? 'object');
  }

  // --- olaylar ---------------------------------------------------------------------------------------------------------
  search.addEventListener('input', () => {
    query = search.value;
    render();
  });
  // Arama kutusunda ←→ imleç içindir: yalnız ↑↓ ızgarayı gezer; listede dört ok da.
  const onKey = (e) => {
    const vertical = e.key === 'ArrowDown' || e.key === 'ArrowUp';
    const horizontal = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
    if (vertical || (horizontal && e.currentTarget === list)) {
      step(e.key);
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
      unsubTur?.();
      element.replaceChildren();
    },
  };
}
