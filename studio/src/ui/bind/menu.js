// bind/menu.js: bağ menüsü (Sahne görünümü A, "menüden seç"; ADR-0040 anlık kaynak + kazanç). Kaynak çipleri ve eşleme
// alanları (Kazanç, Aralık, Yumuşatma, Eğri, Ters çevir). Bağsız parametrede çipe tıklamak bağı HEMEN kurar (menü
// açık kalır, düzenleme kipine geçer); bağlıyken çipler kaynağı değiştirir (`switchSource`, tek geri al adımı) ve her
// geçerli alan değişimi `connection.setMap` ile anında yazılır (alan başına coalesceKey). "Bağla/Uygula/Vazgeç" yok:
// yalnız "Kapat" ve "Bağı kaldır". Sahnede sinyal yoksa "Sahnede sinyal yok" + "<Sinyal> ekle" düğmeleri (her biri ayrı
// node.add). Esc ve (metin alanında) Enter kapatır, değişiklikler kalır; Tab odağı diyalogda döndürür.
// Graph'a yalnız store.dispatch (bind/actions.js üzerinden) ile yazar.
//
// Erişilebilir adlar (e2e sözleşmesi): diyalog "<etiket> için sinyal seç"; çıkış çipi düğmesi adı çıkış adı
// ("Değer", `aria-pressed`: seçili kaynak), kaynak grubu `role=group` adı kaynak ("LFO"); "Kazanç", "Aralık en az",
// "Aralık en çok", "Yumuşatma", "Eğri", "Ters çevir"; düğmeler "Kapat", "Bağı kaldır" (yalnız bağ varken).
import { el, uniqueId } from '../dom.js';
import { createSelect } from '../controls/select.js';
import { bindFromChip, bindKey, commitMap, sourceKey, switchSource } from './actions.js';
import {
  candidateSources,
  chipLabel,
  connectionFor,
  curveOptions,
  defaultMap,
  isPaletteConn,
  readMapField,
  readMapForm,
  signalOperators,
  smoothToMs,
  sourceLabel,
} from './model.js';

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let sessionCounter = 0; // menü açılış sayacı: coalesceKey oturumu (bir menü oturumunda art arda yazımlar tek adım)

/**
 * @param {object} o
 * @param {object} o.store ADR-0017 store (state, dispatch, undo, subscribe, registry)
 * @param {string} o.nodeId hedef düğüm
 * @param {string} o.param hedef parametre
 * @param {object} o.spec hedef parametre belirtimi
 * @param {string} o.label parametre etiketi
 * @param {object} o.config platform config (connection, signals.smoothMaxSec)
 * @param {object} o.settings uiSettings(config)
 * @param {(info: { reason: 'closed'|'removed'|'gone' }) => void} o.onClose
 * @returns {{ element: HTMLElement, refresh(state: object): void, focus(): void, close(reason?: string): void,
 *   readonly nodeId: string, readonly param: string }}
 */
export function createBindMenu({ store, nodeId, param, spec, label, config, settings, onClose }) {
  const registry = store.registry;
  const session = ++sessionCounter;
  let srcN = 0; // kaynak değişim sayacı (her değişim taze sourceKey)
  const initial = connectionFor(store.state, nodeId, param);
  let editId = initial?.id ?? null; // düzenleme kipi: bağ kimliği (kaynak değişince/geri al ile yenilenir)
  const base0 = defaultMap(spec, config);
  const map0 = initial?.map ?? base0;
  const gainCfg = config.connection.gain;
  let closed = false;
  let candSig = '';
  let dispatching = false; // kendi komutlarımızın bildirimi refresh'te "gitti" sayılmasın

  /** Kendi komutlarımız sırasında refresh atlanır (sonucu çağıran işler). */
  function own(fn) {
    dispatching = true;
    try {
      return fn();
    } finally {
      dispatching = false;
    }
  }

  const titleId = uniqueId('bind');
  const title = el('span', { className: 'st-bindmenu-h', id: titleId });
  const sources = el('div', { className: 'st-bindmenu-sources' });

  // --- eşleme formu -----------------------------------------------------------------------------------------------
  const gain = el('input', {
    type: 'number',
    className: 'st-input',
    'aria-label': 'Kazanç',
    min: gainCfg.min,
    max: gainCfg.max,
    step: gainCfg.step,
    value: String(map0.gain ?? gainCfg.default),
  });
  const lo = el('input', { type: 'text', inputMode: 'decimal', className: 'st-input', 'aria-label': 'Aralık en az', value: String(map0.range[0]) });
  const hi = el('input', { type: 'text', inputMode: 'decimal', className: 'st-input', 'aria-label': 'Aralık en çok', value: String(map0.range[1]) });
  const ms = el('input', {
    type: 'number',
    className: 'st-input',
    'aria-label': 'Yumuşatma',
    min: 0,
    max: smoothToMs(config.connection.smooth.max, config.signals.smoothMaxSec),
    step: settings.bind.msStep,
    value: String(smoothToMs(map0.smooth, config.signals.smoothMaxSec)),
  });
  const curve = createSelect({ label: 'Eğri', options: curveOptions(config), value: map0.curve });
  const invert = el('input', { type: 'checkbox', className: 'st-check', 'aria-label': 'Ters çevir', checked: Boolean(map0.invert) });
  const fields = { gain, lo, hi, ms, curve: curve.element, invert };
  const form = el(
    'div',
    { className: 'st-bindmenu-map' },
    el('span', { textContent: 'Kazanç' }),
    el('span', { className: 'st-bindmenu-gain' }, gain, el('span', { textContent: '×', 'aria-hidden': 'true' })),
    el('span', { textContent: 'Aralık' }),
    el('span', { className: 'st-bindmenu-range' }, lo, el('span', { textContent: '–', 'aria-hidden': 'true' }), hi),
    el('span', { textContent: 'Yumuşatma' }),
    el('span', { className: 'st-bindmenu-ms' }, ms, el('span', { textContent: 'ms', 'aria-hidden': 'true' })),
    el('span', { textContent: 'Eğri' }),
    curve.element,
    el('span', { textContent: 'Ters çevir' }),
    invert,
  );
  const error = el('p', { className: 'st-bindmenu-error', role: 'alert', hidden: true });

  // --- eylemler ---------------------------------------------------------------------------------------------------
  const closeBtn = el('button', { type: 'button', className: 'st-btn', textContent: 'Kapat', onclick: () => close('closed') });
  const removeBtn = el('button', { type: 'button', className: 'st-btn danger', textContent: 'Bağı kaldır', hidden: !editId, onclick: removeBinding });
  const actions = el('div', { className: 'st-bindmenu-actions' }, removeBtn, closeBtn);

  const element = el(
    'div',
    { className: 'st-bindmenu', role: 'dialog', 'aria-label': `${label} için sinyal seç`, 'aria-describedby': titleId, dataset: { param } },
    title,
    sources,
    form,
    error,
    actions,
  );

  /** Kip görünümü: başlık ve "Bağı kaldır" düğmesi (editId'ye göre). */
  function syncMode() {
    title.textContent = editId ? `${label} · bağ` : `${label} → sinyal seç`;
    removeBtn.hidden = !editId;
  }

  let errorField = null; // hata satırının ilgili olduğu alan (yalnız o alan geçerli yazılınca hata kalkar)

  function clearError() {
    errorField = null;
    error.hidden = true;
    for (const input of Object.values(fields)) input.removeAttribute('aria-invalid');
  }

  function showError(message, field, focus = true) {
    errorField = field ?? null;
    error.textContent = message;
    error.hidden = false;
    for (const [k, input] of Object.entries(fields)) {
      if (k === field) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }
    if (focus && field && fields[field]) fields[field].focus();
  }

  function fail(r) {
    showError(r.error?.message ? `Olmadı: ${r.error.message}` : 'Olmadı.');
  }

  const formValues = () => ({ lo: lo.value, hi: hi.value, ms: ms.value, curve: curve.value, invert: invert.checked, gain: gain.value });
  const readForm = () => readMapForm(formValues(), spec, config);

  /** Formu bir eşlemeyle doldurur (yalnız dışarıdan, geri al ile bağ değişince; yazarken geri yazılmaz). */
  function loadForm(map) {
    gain.value = String(map.gain ?? gainCfg.default);
    lo.value = String(map.range[0]);
    hi.value = String(map.range[1]);
    ms.value = String(smoothToMs(map.smooth, config.signals.smoothMaxSec));
    curve.set(map.curve);
    invert.checked = Boolean(map.invert);
    clearError();
  }

  // --- kaynaklar --------------------------------------------------------------------------------------------------
  /** Seçili kaynak: bağ varsa bağın kaynağı, yoksa yok. */
  const selectedFrom = (state) => (editId ? state.connections[editId]?.from ?? null : null);

  function syncPressed(state) {
    const sel = selectedFrom(state);
    for (const b of sources.querySelectorAll('.st-chip-btn')) {
      b.setAttribute('aria-pressed', String(Boolean(sel) && b.dataset.node === sel.node && b.dataset.output === sel.output));
    }
  }

  function renderSources(state) {
    const groups = candidateSources(state, registry, nodeId, param, settings, editId);
    const sig = JSON.stringify(groups.map((g) => [g.node, g.label, g.outputs.map((o) => o.key)]));
    if (sig === candSig) {
      syncPressed(state);
      return;
    }
    candSig = sig;
    const active = document.activeElement;
    const focused = sources.contains(active) && active instanceof HTMLElement ? { node: active.dataset.node, output: active.dataset.output } : null;
    const hadFocus = Boolean(focused) || (element.contains(active) && sources.contains(active));

    if (!groups.length) {
      const adds = signalOperators(registry).map((op) =>
        el('button', {
          type: 'button',
          className: 'st-btn',
          textContent: op.label,
          dataset: { operator: op.type },
          onclick: () => {
            const r = store.dispatch({ type: 'node.add', operator: op.type });
            if (!r.ok) fail(r);
          },
        }),
      );
      sources.replaceChildren(
        el('p', { className: 'st-bindmenu-empty', textContent: 'Sahnede sinyal yok' }),
        el('div', { className: 'st-bindmenu-add' }, ...adds),
      );
    } else {
      const nodes = [];
      for (const g of groups) {
        const headId = uniqueId('bindsrc');
        const chips = g.outputs.map((o) => {
          const b = el('button', {
            type: 'button',
            className: `st-chip st-chip-btn ${g.type}`,
            textContent: o.label,
            'aria-pressed': 'false',
            title: chipLabel(g.label, o.label),
            dataset: { node: g.node, output: o.key },
            onclick: () => onChip(g.node, o.key),
          });
          if (g.color) b.style.setProperty('--c', `var(--${g.color})`);
          return b;
        });
        nodes.push(
          el('span', { className: 'st-bindmenu-src', id: headId, textContent: g.label }),
          el('div', { className: 'st-bindmenu-chips', role: 'group', 'aria-labelledby': headId }, ...chips),
        );
      }
      sources.replaceChildren(...nodes);
    }
    syncPressed(state);
    if (hadFocus) {
      const same = focused && [...sources.querySelectorAll('.st-chip-btn')].find((b) => b.dataset.node === focused.node && b.dataset.output === focused.output);
      (same ?? sources.querySelector('button'))?.focus();
    }
  }

  /** Çip tıklaması: bağsızsa bağı kurar, bağlıysa kaynağı değiştirir (menü açık kalır). */
  function onChip(node, output) {
    const from = { node, output };
    if (editId) {
      const cur = store.state.connections[editId];
      if (cur && cur.from.node === node && cur.from.output === output) return; // seçili çip: işlem yok
      const r = own(() => switchSource(store, editId, from, sourceKey(session, ++srcN)));
      if (!r.ok) {
        reconcile(store.state);
        fail(r);
        return;
      }
      editId = r.id;
      clearError();
      syncPressed(store.state);
      return;
    }
    const f = readForm();
    if (!f.ok) {
      showError(f.message, f.field);
      return;
    }
    const r = own(() => bindFromChip(store, nodeId, param, from, f.map, sourceKey(session, ++srcN)));
    if (!r.ok) {
      fail(r);
      return;
    }
    editId = r.id;
    clearError();
    syncMode();
    syncPressed(store.state);
  }

  // --- alanlar ----------------------------------------------------------------------------------------------------
  /** Alan değişimi: yalnız o alan doğrulanır (diğer alanlardaki hata yazımı engellemez); geçerliyse anında yazılır. */
  function onField(field) {
    const cur = editId ? store.state.connections[editId]?.map : undefined;
    const r = readMapField(field, formValues(), spec, config, cur);
    if (!r.ok) {
      showError(r.message, r.field, false); // yazarken odak çalınmaz; geçersiz değer yazılmaz
      return;
    }
    if (errorField === field) clearError(); // başka alanın hatası kalabilir
    if (!editId) return; // bağ yokken yalnız form güncellenir (çipe tıklayınca bağ kurulur)
    const res = own(() => commitMap(store, editId, r.patch, bindKey(session, field)));
    if (!res.ok) fail(res);
  }

  for (const [k, input] of Object.entries({ gain, lo, hi, ms })) input.addEventListener('input', () => onField(k));
  curve.element.addEventListener('change', () => onField('curve'));
  invert.addEventListener('change', () => onField('invert'));

  function removeBinding() {
    if (!editId) return;
    const r = own(() => store.dispatch({ type: 'connection.remove', id: editId }));
    if (!r.ok) {
      fail(r);
      return;
    }
    close('removed');
  }

  function close(reason = 'closed') {
    if (closed) return;
    closed = true;
    element.remove();
    onClose?.({ reason });
  }

  function focusFirst() {
    const first = sources.querySelector('[aria-pressed="true"]') ?? sources.querySelector('button') ?? element.querySelector(FOCUSABLE);
    first?.focus();
  }

  /** `editId` store'dan gittiyse (başkası/geri al): aynı hedefte sinyal bağı varsa ona geç, yoksa bağsız kipe dön; bağsız kipte
   * aynı hedefte sinyal bağı belirirse (yinele) ona geçer. */
  function reconcile(state) {
    if (editId && Object.hasOwn(state.connections, editId)) return;
    const found = connectionFor(state, nodeId, param);
    const c = found && !isPaletteConn(found) ? found : null; // palet bağına geçilmez
    if (!editId && !c) return;
    editId = c?.id ?? null;
    if (c?.map) loadForm(c.map);
    syncMode();
  }

  // --- klavye: Esc, Enter, odak tuzağı ----------------------------------------------------------------------------
  element.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation(); // genel Esc (seçimi kapat) tetiklenmesin
      close('closed');
      return;
    }
    if (e.key === 'Enter' && !e.isComposing) {
      const t = e.target;
      if (t instanceof HTMLInputElement && t.type !== 'checkbox') {
        e.preventDefault();
        e.stopPropagation();
        close('closed'); // değişiklikler zaten yazıldı
      }
      return;
    }
    if (e.key === 'Tab') {
      const list = [...element.querySelectorAll(FOCUSABLE)].filter((x) => !x.hidden && x.offsetParent !== null);
      if (!list.length) return;
      const first = list[0];
      const lastEl = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && document.activeElement === lastEl) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  syncMode();
  renderSources(store.state);

  return {
    element,
    get nodeId() {
      return nodeId;
    },
    get param() {
      return param;
    },
    /** Store değişti: düğüm gittiyse kapanır; bağ kimliği gittiyse (başkası/geri al) izlenir; aday listesi yenilenir. */
    refresh(state) {
      if (closed || dispatching) return;
      if (!Object.hasOwn(state.nodes, nodeId)) return close('gone');
      reconcile(state);
      if (!editId && connectionFor(state, nodeId, param)) return close('gone'); // başka yoldan bağlandı
      renderSources(state);
    },
    focus: focusFirst,
    close,
  };
}
