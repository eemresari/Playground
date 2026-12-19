// panels/surface-inspector.js: Inspector'ın "yüzey" görünümü ve nesne/fx "Yüzey" seçicisi (F20b1 Y15, ADR-0046; tasarım Liste A, sağ sütun).
// Yüzey seçiliyken inspector.js düğüm yerine createSurfaceInspector'ı gösterir: ad, Açık, Opaklık, En-boy (Çıktı/1:1/4:3/16:9/Serbest),
// Kalite, Köşeler (4 × X/Y), Maske, Yüzey efektleri, Test deseni. Hepsi `surface.update` ile yazılır; sürükleme (kaydırıcı) tek geri al adımı
// (`surfaceCoalesceKey(id, alan:oturum)`), yazılan alanlar her onayda ayrı adım. Komut reddederse alan eski değere döner + kısa ileti
// (`platform.notify('warn', …)`, Inspector'ın mevcut `report` kalıbı). "Hizala" düğmesi F20b2'de (hizalama görünümü) gelir; burada yok.
// createSurfaceSelector: nesne/fx seçiliyken "Yüzey" satırı (`node.setSurface`). Mantık surface-model.js'te (saf, Vitest).
// e2e seçicileri: data-testid = surface-name | surface-enabled | surface-opacity | surface-aspect(-<id>) | surface-aspect-free | surface-quality |
// surface-corner-<0..3>-<x|y> | surface-mask | surface-mask-clear | surface-fx-list | surface-test | node-surface (+ node-surface-hint).
import { el } from '../dom.js';
import { createSegmented, createSelect, createSlider, createToggle } from '../controls/index.js';
import { surfaceCoalesceKey } from '../../core/graph/index.js';
import { uiSettings } from '../params.js';
import {
  ASPECT_OPTIONS, CORNER_NAMES, aspectForMode, aspectMode, cornerPatch, formatCorner, fxLostMessage, fxLostOnAssign, hasSurfaces, maskSummary,
  parseNumberInput, surfaceChoices, surfaceColorVar, surfaceErrorMessage, surfaceFxList,
} from '../surface-model.js';

const own = (obj, key) => (obj != null && typeof key === 'string' && Object.hasOwn(obj, key) ? obj[key] : undefined);
const find = (state, id) => (state.surfaces ?? []).find((s) => s.id === id);

/** Komut sonucu bildirimi: reddedildiyse kısa ileti. */
function makeReport(platform) {
  return (r, what) => {
    if (r?.ok) return;
    const msg = `${what}: ${surfaceErrorMessage(r?.error)}`;
    if (platform?.notify) platform.notify('warn', msg);
    else console.warn(`[inspector] ${msg}`);
  };
}

/**
 * Yazılan alan: odak bırakılınca / Enter ile `commit(text)` çağrılır; `false` dönerse alan eski değere döner (Esc de aynı);
 * metin dönerse alan o (normalleşmiş) metni gösterir.
 * @returns {{ element: HTMLElement, input: HTMLInputElement, set(text: string): void }}
 */
function createField({ label, testid, value, className = 'st-numin', commit }) {
  let shown = value;
  const input = el('input', { type: 'text', className, value, 'aria-label': label, spellcheck: false, autocomplete: 'off', dataset: { testid } });
  const revert = () => { input.value = shown; };
  input.addEventListener('change', () => {
    const r = commit(input.value);
    if (r === false) revert();
    else if (typeof r === 'string') input.value = shown = r;
    else shown = input.value;
  });
  input.addEventListener('blur', () => { if (input.value !== shown) input.value = shown; });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
    else if (e.key === 'Escape') { revert(); input.blur(); }
  });
  return {
    element: input,
    input,
    set(text) {
      shown = text;
      if (document.activeElement !== input && input.value !== text) input.value = text;
    },
  };
}

/**
 * @param {object} o
 * @param {{ dispatch: Function, state: object }} o.store
 * @param {object} o.config
 * @param {string} o.id yüzey kimliği
 * @param {{ notify?(level: string, msg: string): void }} [o.platform]
 * @param {{ available: boolean, get(): string|null, toggle(id: string): void, aspectOf?(id: string): number|null }} [o.testPattern] oturum test deseni
 * @returns {{ element: HTMLElement, id: string, sync(state: object): void, dispose(): void }}
 */
export function createSurfaceInspector({ store, config, id, platform = null, testPattern = null }) {
  const cfg = config.surface;
  const settings = uiSettings(config);
  const report = makeReport(platform);
  const disposers = [];
  /** Serbest en-boy seçili (değer hazır bir orana denk gelse bile segment "Serbest" kalır); yüzey değişince sıfırlanır. */
  let freeAspect = false;
  let lastAspect = 0;

  const update = (patch, what, coalesceKey) => {
    const r = store.dispatch({ type: 'surface.update', id, patch }, coalesceKey ? { coalesceKey } : undefined);
    report(r, what);
    return r;
  };
  const initial = find(store.state, id);
  if (!initial) throw new Error(`bilinmeyen yüzey: ${id}`);

  // --- başlık ---
  const swatch = el('i', { className: 'surface-swatch', 'aria-hidden': 'true' });
  const name = el('strong', { className: 'st-inspector-name', textContent: initial.name, dataset: { testid: 'surface-title' } });
  const header = el('div', { className: 'st-panel-h' }, swatch, name, el('small', { textContent: 'yüzey' }));

  // --- açık + ad ---
  const enabled = createToggle({ label: 'Açık', value: initial.enabled, onCommit: (v) => update({ enabled: v }, 'Yüzey değiştirilemedi') });
  enabled.element.dataset.testid = 'surface-enabled';
  const enabledRow = el('div', { className: 'st-param st-param-inline', dataset: { param: 'enabled' } }, el('span', { className: 'lab', textContent: 'Açık' }), enabled.element);
  const nameField = createField({
    label: 'Ad', testid: 'surface-name', value: initial.name, className: 'st-input',
    commit: (text) => {
      const t = text.trim();
      if (t === '') { report({ ok: false, error: { message: 'ad boş olamaz' } }, 'Ad değiştirilemedi'); return false; }
      return update({ name: t }, 'Ad değiştirilemedi').ok;
    },
  });
  const nameRow = el('div', { className: 'st-param st-param-inline', dataset: { param: 'name' } }, el('span', { className: 'lab', textContent: 'Ad' }), nameField.element);

  // --- opaklık, kalite (kaydırıcı: sürükleme tek geri al adımı) ---
  const slide = (key, label, spec, value) => {
    const c = createSlider({
      nodeId: `$surface:${id}`, key, spec, label, value, settings,
      onCommit: (v, session) => update({ [key]: v }, `${label} değiştirilemedi`, session ? surfaceCoalesceKey(id, `${key}:${session}`) : undefined),
    });
    c.element.dataset.testid = `surface-${key}`;
    return c;
  };
  const opacity = slide('opacity', 'Opaklık', { type: 'number', min: 0, max: 1, step: 0.01 }, initial.opacity);
  const quality = slide('quality', 'Kalite', { type: 'number', min: cfg.qualityMin, max: 1, step: 0.01 }, initial.quality);

  // --- en-boy ---
  const modeOf = (s) => (freeAspect ? 'free' : aspectMode(s.aspect));
  const aspectSeg = createSegmented({
    label: 'En-boy',
    options: ASPECT_OPTIONS.map((o) => ({ value: o.id, label: o.label })),
    value: modeOf(initial),
    onCommit: (mode) => {
      const cur = find(store.state, id);
      if (!cur) return;
      if (mode === 'free') {
        freeAspect = true;
        // Çıktıdan serbeste geçişte başlangıç: yüzeyin etkin en-boyu (renderer), yoksa dokunulmaz
        const eff = cur.aspect === 0 ? testPattern?.aspectOf?.(id) : cur.aspect;
        if (cur.aspect === 0 && Number.isFinite(eff)) update({ aspect: Math.min(cfg.aspectMax, Math.max(cfg.aspectMin, eff)) }, 'En-boy değiştirilemedi');
        sync(store.state);
        return;
      }
      freeAspect = false;
      update({ aspect: aspectForMode(mode, cur.aspect) }, 'En-boy değiştirilemedi');
      sync(store.state);
    },
  });
  aspectSeg.element.dataset.testid = 'surface-aspect';
  aspectSeg.element.querySelectorAll('button').forEach((b) => { b.dataset.testid = `surface-aspect-${b.dataset.value}`; });
  const aspectField = createField({
    label: 'En-boy oranı (genişlik / yükseklik)', testid: 'surface-aspect-free', value: '',
    commit: (text) => {
      const n = parseNumberInput(text);
      if (n === null) { report({ ok: false, error: { message: 'sayı gerekli' } }, 'En-boy değiştirilemedi'); return false; }
      return update({ aspect: n }, 'En-boy değiştirilemedi').ok;
    },
  });
  const aspectFree = el('div', { className: 'st-param st-param-inline surface-aspect-free', hidden: true, dataset: { param: 'aspect' } },
    el('span', { className: 'lab', textContent: `Oran (${cfg.aspectMin}–${cfg.aspectMax})` }), aspectField.element);
  const aspectRow = el('div', { className: 'st-param st-param-inline surface-aspect', dataset: { param: 'aspectMode' } }, el('span', { className: 'lab', textContent: 'En-boy' }), aspectSeg.element);

  // --- köşeler ---
  const cornerFields = [];
  const cornerRows = CORNER_NAMES.map((cname, i) => {
    const mk = (axis, letter) => {
      const f = createField({
        label: `${cname} ${letter}`, testid: `surface-corner-${i}-${letter.toLowerCase()}`, value: formatCorner(initial.corners[i * 2 + axis]),
        commit: (text) => {
          const cur = find(store.state, id);
          if (!cur) return false;
          const p = cornerPatch(cur.corners, i, axis, text);
          if (!p.ok) { report({ ok: false, error: { message: 'sayı gerekli' } }, `${cname} köşesi değiştirilemedi`); return false; }
          if (!p.changed) return formatCorner(cur.corners[i * 2 + axis]);
          const r = update({ corners: p.corners }, `${cname} köşesi değiştirilemedi`);
          return r.ok ? formatCorner(p.corners[i * 2 + axis]) : false;
        },
      });
      cornerFields.push({ i, axis, f });
      return el('label', { className: 'surface-corner-cell' }, el('span', { className: 'surface-corner-axis', textContent: letter, 'aria-hidden': 'true' }), f.element);
    };
    return el('div', { className: 'surface-corner-row', dataset: { corner: String(i) } }, el('span', { className: 'surface-corner-name', textContent: cname }), mk(0, 'X'), mk(1, 'Y'));
  });
  const cornersHead = el('div', { className: 'surface-grp' }, 'Köşeler', el('span', { className: 'surface-grp-note', textContent: '· çıktı uv 0–1' }));

  // --- maske ---
  const maskText = el('span', { className: 'surface-mask-text', dataset: { testid: 'surface-mask' } });
  const maskNote = el('span', { className: 'surface-grp-note', textContent: `${cfg.minMaskPoints}–${cfg.maxMaskPoints} arası` });
  const maskClear = el('button', { type: 'button', className: 'st-btn sm', textContent: 'Maskeyi temizle', dataset: { testid: 'surface-mask-clear' }, onclick: () => update({ mask: null }, 'Maske temizlenemedi') });
  const maskRow = el('div', { className: 'surface-mask-row' }, maskText, maskNote, maskClear);
  const maskHead = el('div', { className: 'surface-grp' }, 'Maske');

  // --- yüzey efektleri ---
  const fxCount = el('span', { className: 'surface-grp-note', dataset: { testid: 'surface-fx-count' } });
  const fxHead = el('div', { className: 'surface-grp' }, 'Yüzey efektleri', fxCount);
  const fxList = el('ol', { className: 'surface-fx-list', dataset: { testid: 'surface-fx-list' } });
  const fxEmpty = el('p', { className: 'st-hint surface-fx-empty' });
  let fxSig = '';

  // --- test deseni ---
  const testBtn = testPattern?.available
    ? el('button', { type: 'button', className: 'st-btn', textContent: 'Test deseni', 'aria-pressed': 'false', dataset: { testid: 'surface-test' }, onclick: () => { testPattern.toggle(id); sync(store.state); } })
    : null;
  const actions = testBtn ? el('div', { className: 'surface-actions' }, testBtn) : null;

  const body = el('div', { className: 'st-inspector-body surface-inspector', dataset: { surface: id } },
    enabledRow, nameRow, opacity.element, aspectRow, aspectFree, quality.element,
    cornersHead, ...cornerRows, maskHead, maskRow, fxHead, fxList, fxEmpty, actions);
  const element = el('div', { className: 'surface-inspector-root' }, header, body);

  function sync(state) {
    const s = find(state, id);
    if (!s) return;
    const index = (state.surfaces ?? []).indexOf(s);
    swatch.style.setProperty('--surface-color', `var(${surfaceColorVar(index)})`);
    if (name.textContent !== s.name) name.textContent = s.name;
    enabled.set(s.enabled);
    nameField.set(s.name);
    opacity.set(s.opacity);
    quality.set(s.quality);
    if (freeAspect && s.aspect === 0 && lastAspect !== 0) freeAspect = false; // Çıktı'ya dönüldü (geri al): serbest kipi bitti
    lastAspect = s.aspect;
    const mode = modeOf(s);
    aspectSeg.set(mode);
    aspectFree.hidden = mode !== 'free';
    if (mode === 'free') aspectField.set(s.aspect === 0 ? '' : String(Number(s.aspect.toFixed(4))));
    for (const { i, axis, f } of cornerFields) f.set(formatCorner(s.corners[i * 2 + axis]));
    const m = maskSummary(s.mask);
    if (maskText.textContent !== m.text) maskText.textContent = m.text;
    maskClear.disabled = !m.has;
    const fx = surfaceFxList(state, id);
    const sig = fx.map((f) => `${f.id}:${f.name}`).join('|');
    if (sig !== fxSig) {
      fxSig = sig;
      fxList.replaceChildren(...fx.map((f, n) => el('li', { className: 'surface-fx-item', dataset: { testid: 'surface-fx-item', node: f.id } }, el('span', { className: 'surface-fx-n', textContent: String(n + 1) }), f.name)));
    }
    fxList.hidden = fx.length === 0;
    fxEmpty.hidden = fx.length !== 0;
    const emptyText = `Efekt yok. Efekti seç, Inspector'da Yüzey: ${s.name} yap`; // fx yüzeye yalnız Inspector "Yüzey" seçicisiyle atanır
    if (fxEmpty.textContent !== emptyText) fxEmpty.textContent = emptyText;
    const t = `${fx.length}/${cfg.maxFxPerSurface}`;
    if (fxCount.textContent !== t) fxCount.textContent = t;
    if (testBtn) {
      const on = testPattern.get() === id || testPattern.get() === 'all';
      if (testBtn.getAttribute('aria-pressed') !== String(on)) testBtn.setAttribute('aria-pressed', String(on));
    }
  }
  sync(store.state);

  return {
    element,
    id,
    sync,
    dispose() {
      enabled.dispose?.();
      opacity.dispose?.();
      quality.dispose?.();
      aspectSeg.dispose?.();
      for (const d of disposers.splice(0)) d();
    },
  };
}

/**
 * Nesne/fx "Yüzey" seçici satırı (Ana katman + yüzeyler). Beden ışığında pasif + gerekçe; reddedilen seçenek pasif.
 * fx yüzeye girerken nesne hedefleri komutça temizlenir: kullanıcıya ileti.
 * @returns {{ element: HTMLElement, sync(state: object): void, dispose(): void }}
 */
export function createSurfaceSelector({ store, registry, nodeId, platform = null }) {
  const report = makeReport(platform);
  const label = el('span', { className: 'lab', textContent: 'Yüzey' });
  const hint = el('p', { className: 'st-hint surface-select-hint', role: 'status', hidden: true, dataset: { testid: 'node-surface-hint' } });
  const row = el('div', { className: 'st-param st-param-inline', dataset: { param: '$surface' } }, label);
  const element = el('div', { className: 'surface-select', dataset: { testid: 'node-surface-row' } }, row, hint);
  let select = null;
  let sig = '';

  function choose(value) {
    const node = own(store.state.nodes, nodeId);
    if (!node) return;
    const hadTargets = node.kind === 'fx' && Array.isArray(node.targets) && value !== '';
    const lost = node.kind === 'object' && value !== '' ? fxLostOnAssign(store.state, nodeId, value).length : 0; // komut nesneyi fx hedeflerinden çıkarır (dispatch öncesi say)
    const r = store.dispatch({ type: 'node.setSurface', id: nodeId, surface: value === '' ? null : value });
    report(r, 'Yüzey değiştirilemedi');
    if (!r?.ok) {
      const c = surfaceChoices(store.state, registry, nodeId);
      if (c && select) select.element.value = c.value; // reddedildi: seçici eski değere döner
    }
    if (r?.ok && hadTargets) platform?.notify?.('info', 'Efekt yüzeye atandı; nesne hedefleri temizlendi');
    const lostMsg = r?.ok ? fxLostMessage(lost) : null;
    if (lostMsg) platform?.notify?.('info', lostMsg);
    sync(store.state);
  }

  function sync(state) {
    element.hidden = !hasSurfaces(state); // yüzey yokken satır gösterilmez (gürültü)
    if (element.hidden) return;
    const c = surfaceChoices(state, registry, nodeId);
    if (!c) return;
    const next = `${c.options.map((o) => `${o.value}:${o.label}:${o.disabled}`).join('|')}`;
    if (next !== sig || !select) {
      sig = next;
      select?.dispose();
      select = createSelect({ label: 'Yüzey', options: c.options.map((o) => ({ value: o.value, label: o.label })), value: c.value, onCommit: choose });
      select.element.dataset.testid = 'node-surface';
      [...select.element.options].forEach((opt, i) => {
        opt.disabled = c.options[i].disabled;
        opt.title = c.options[i].hint;
      });
      const old = row.querySelector('select');
      if (old) old.replaceWith(select.element);
      else row.append(select.element);
    }
    select.set(c.value);
    select.element.disabled = c.locked;
    select.element.title = c.hint;
    const node = own(state.nodes, nodeId);
    const note = c.hint || (node?.kind === 'fx' && c.value !== '' ? 'Efekt yalnız bu yüzeyde çalışır' : '');
    if (hint.textContent !== note) hint.textContent = note;
    hint.hidden = note === '';
  }
  sync(store.state);
  return { element, sync, dispose() { select?.dispose(); } };
}
