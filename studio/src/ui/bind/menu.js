// bind/menu.js: "+ Bağla" diyaloğu (Sahne görünümü A, "menüden seç"). Kaynak başlıkları ve çıkış çipleri, Aralık,
// Yumuşatma (ms), Eğri, Ters çevir, Vazgeç / Bağla. Sahnede sinyal yoksa "Sahnede sinyal yok" + "<Sinyal> ekle"
// düğmeleri (her biri ayrı node.add, ayrı geri al adımı; seçim değişmez). Parametre zaten bağlıysa düzenleme kipi:
// kaynak çipi sabit, eşleme `connection.setMap` ("Uygula"), "Bağı kaldır" `connection.remove`.
// Esc kapatır, Enter onaylar, Tab odağı diyalogda döndürür. Graph'a yalnız store.dispatch ile yazar.
//
// Erişilebilir adlar (e2e sözleşmesi): diyalog "<etiket> için sinyal seç"; çıkış çipi düğmesi adı çıkış adı
// ("Değer", `aria-pressed`), kaynak grubu `role=group` adı kaynak ("LFO"); "Aralık en az", "Aralık en çok",
// "Yumuşatma", "Eğri", "Ters çevir"; düğmeler "Vazgeç", "Bağla" | "Uygula", "Bağı kaldır".
import { el, uniqueId } from '../dom.js';
import { createSelect } from '../controls/select.js';
import {
  candidateSources,
  chipLabel,
  connectionFor,
  curveOptions,
  defaultMap,
  readMapForm,
  signalColorOf,
  signalOperators,
  smoothToMs,
  sourceLabel,
} from './model.js';

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * @param {object} o
 * @param {object} o.store ADR-0017 store (state, dispatch, subscribe, registry)
 * @param {string} o.nodeId hedef düğüm
 * @param {string} o.param hedef parametre
 * @param {object} o.spec hedef parametre belirtimi
 * @param {string} o.label parametre etiketi
 * @param {object} o.config platform config (connection, signals.smoothMaxSec)
 * @param {object} o.settings uiSettings(config)
 * @param {(info: { reason: 'cancel'|'bound'|'updated'|'removed'|'gone' }) => void} o.onClose
 * @returns {{ element: HTMLElement, refresh(state: object): void, focus(): void, close(reason?: string): void,
 *   readonly nodeId: string, readonly param: string }}
 */
export function createBindMenu({ store, nodeId, param, spec, label, config, settings, onClose }) {
  const registry = store.registry;
  const initial = connectionFor(store.state, nodeId, param);
  const editId = initial?.id ?? null; // düzenleme kipi: bağlantı kimliği
  const map0 = initial ? initial.map : defaultMap(spec, config);
  let picked = null; // { node, output }
  let closed = false;
  let candSig = '';
  let dispatching = false; // kendi komutumuzun bildirimi refresh'te "gitti" sayılmasın

  /** Komutu gönderir; bildirim sırasında refresh atlanır (sonucu çağıran işler). */
  function send(cmd) {
    dispatching = true;
    try {
      return store.dispatch(cmd);
    } finally {
      dispatching = false;
    }
  }

  const titleId = uniqueId('bind');
  const title = el('span', { className: 'st-bindmenu-h', id: titleId, textContent: editId ? `${label} · bağ` : `${label} → sinyal seç` });
  const sources = el('div', { className: 'st-bindmenu-sources' });

  // --- eşleme formu -----------------------------------------------------------------------------------------------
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
  const fields = { lo, hi, ms, curve: curve.element };
  const form = el(
    'div',
    { className: 'st-bindmenu-map' },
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
  const cancelBtn = el('button', { type: 'button', className: 'st-btn', textContent: 'Vazgeç', onclick: () => close('cancel') });
  const okBtn = el('button', { type: 'button', className: 'st-btn primary', textContent: editId ? 'Uygula' : 'Bağla', onclick: confirm });
  const removeBtn = editId
    ? el('button', { type: 'button', className: 'st-btn danger', textContent: 'Bağı kaldır', onclick: removeBinding })
    : null;
  const actions = el('div', { className: 'st-bindmenu-actions' }, removeBtn, cancelBtn, okBtn);

  const element = el(
    'div',
    { className: 'st-bindmenu', role: 'dialog', 'aria-label': `${label} için sinyal seç`, 'aria-describedby': titleId, dataset: { param } },
    title,
    sources,
    form,
    error,
    actions,
  );

  function showError(message, field) {
    error.textContent = message;
    error.hidden = false;
    for (const [k, input] of Object.entries(fields)) {
      if (k === field) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }
    if (field && fields[field]) fields[field].focus();
  }

  function fail(r) {
    showError(r.error?.message ? `Olmadı: ${r.error.message}` : 'Olmadı.');
  }

  // --- kaynaklar --------------------------------------------------------------------------------------------------
  function renderSources(state) {
    if (editId) {
      const c = state.connections[editId];
      if (!c) return;
      const n = state.nodes[c.from.node];
      const out = registry.entry(n?.type)?.outputs?.[c.from.output];
      const token = signalColorOf(n?.type, settings);
      const chip = el('span', { className: `st-chip${n ? ` ${n.type}` : ''}`, textContent: chipLabel(sourceLabel(state, registry, c.from.node), out?.label ?? c.from.output) });
      if (token) chip.style.setProperty('--c', `var(--${token})`);
      const sig = `edit|${chip.textContent}`;
      if (sig === candSig) return;
      candSig = sig;
      sources.replaceChildren(chip);
      return;
    }
    const groups = candidateSources(state, registry, nodeId, param, settings);
    const sig = JSON.stringify(groups.map((g) => [g.node, g.label, g.outputs.map((o) => o.key)]));
    if (sig === candSig) return;
    candSig = sig;
    if (picked && !groups.some((g) => g.node === picked.node && g.outputs.some((o) => o.key === picked.output))) picked = null;
    const hadFocus = element.contains(document.activeElement) && sources.contains(document.activeElement);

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
          const pressed = picked?.node === g.node && picked?.output === o.key;
          const b = el('button', {
            type: 'button',
            className: `st-chip st-chip-btn ${g.type}`,
            textContent: o.label,
            'aria-pressed': String(pressed),
            title: chipLabel(g.label, o.label),
            dataset: { node: g.node, output: o.key },
            onclick: () => pick(g.node, o.key),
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
    syncOk();
    if (hadFocus) focusFirst();
  }

  function pick(node, output) {
    picked = { node, output };
    for (const b of sources.querySelectorAll('.st-chip-btn')) {
      b.setAttribute('aria-pressed', String(b.dataset.node === node && b.dataset.output === output));
    }
    error.hidden = true;
    syncOk();
  }

  function syncOk() {
    okBtn.disabled = !editId && !picked;
  }

  // --- onay / kaldır ----------------------------------------------------------------------------------------------
  function confirm() {
    if (!editId && !picked) {
      showError('Önce bir sinyal seç.');
      return;
    }
    const f = readMapForm({ lo: lo.value, hi: hi.value, ms: ms.value, curve: curve.value, invert: invert.checked }, spec, config);
    if (!f.ok) {
      showError(f.message, f.field);
      return;
    }
    const r = editId
      ? send({ type: 'connection.setMap', id: editId, map: f.map })
      : send({
          type: 'connection.add',
          from: { node: picked.node, output: picked.output },
          to: { node: nodeId, param },
          map: f.map,
        });
    if (!r.ok) {
      fail(r);
      return;
    }
    close(editId ? 'updated' : 'bound');
  }

  function removeBinding() {
    const r = send({ type: 'connection.remove', id: editId });
    if (!r.ok) {
      fail(r);
      return;
    }
    close('removed');
  }

  function close(reason = 'cancel') {
    if (closed) return;
    closed = true;
    element.remove();
    onClose?.({ reason });
  }

  function focusFirst() {
    const first = sources.querySelector('button') ?? (editId ? lo : null) ?? element.querySelector(FOCUSABLE);
    first?.focus();
  }

  // --- klavye: Esc, Enter, odak tuzağı ----------------------------------------------------------------------------
  element.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation(); // genel Esc (seçimi kapat) tetiklenmesin
      close('cancel');
      return;
    }
    if (e.key === 'Enter' && !e.isComposing) {
      const t = e.target;
      if (t instanceof HTMLButtonElement) return; // düğmenin kendi tıklaması
      e.preventDefault();
      e.stopPropagation();
      confirm();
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

  renderSources(store.state);
  syncOk();

  return {
    element,
    get nodeId() {
      return nodeId;
    },
    get param() {
      return param;
    },
    /** Store değişti: aday listesi yenilenir; düğüm/bağlantı gittiyse (silme, geri al) menü kapanır. */
    refresh(state) {
      if (closed || dispatching) return;
      if (!Object.hasOwn(state.nodes, nodeId)) return close('gone');
      if (editId && !Object.hasOwn(state.connections, editId)) return close('gone');
      if (!editId && connectionFor(state, nodeId, param)) return close('gone'); // başka yoldan bağlandı
      renderSources(state);
    },
    focus: focusFirst,
    close,
  };
}
