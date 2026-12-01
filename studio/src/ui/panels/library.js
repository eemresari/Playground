// library.js: Kütüphane sekmesi (Kütüphane 1 · Panel sekmesi, ADR-0011). F6a kapsamı: arama + gruplu liste (Nesneler:
// shape, line, text; Sinyaller: lfo, audio; registry `order` sırasıyla) + ayrıntı kartı + "Sahneye ekle" (ADR-0017
// `node.add`; geri al adımı). Çip süzgeçleri, sürükle-bırak, tam ekran tarayıcı F6a dışı.
//
// Panel sözleşmesi (plans/F6 §1): createLibraryPanel(deps) → { element, dispose(), onShow(), focusSearch() }.
// scene.js bu paneli sol panelin "Kütüphane" sekmesine gömer (dock paneli değildir). Stil T1'in: yalnız sınıf + ARIA.
//
// Seçici sözleşmesi: arama `role=searchbox` "Kütüphanede ara"; liste `role=listbox`; öğe `role=option` + `data-operator`
// + `aria-selected`; düğme "Sahneye ekle".
import { el } from '../dom.js';
import { libraryGroups, flattenGroups, operatorStats, statsText, stepSelection } from '../outliner-model.js';

/**
 * @param {object} deps
 * @param {object} deps.store ADR-0017 store (dispatch, registry)
 * @param {object} deps.registry operatör kaydı (list/entry; graph kaydı ya da operators/registry.js)
 * @param {{ set(id: string|null): void }} deps.selection
 * @param {{ notify?: (level: string, message: string) => void }} [deps.platform]
 * @param {(id: string, kind: string) => void} [deps.onAdded] ekleme başarılı olunca (scene.js sekmeyi değiştirir)
 */
export function createLibraryPanel({ store, registry, selection, platform, onAdded }) {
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

  const element = el('div', { className: 'library-panel' },
    el('div', { className: 'library-search' }, search),
    list, empty, detail);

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
      element.replaceChildren();
    },
  };
}
