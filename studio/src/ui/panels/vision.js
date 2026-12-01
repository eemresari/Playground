// panels/vision.js: Vision paneli, düzen A "Katman listesi" (docs/design/kaynak/ekranlar/VisionKatman.dc.html; F8b1 T22).
// Sol panelin 2. sekmesi (scene.js gömer). Satır: göz düğmesi + renk kutusu + ad + alt metin + opaklık %. Yüz koruma satırı
// KİLİTLİ: anahtar yok, kilit simgesi (ADR-0006/0022). Altta kapsam "Önizlemede: Hepsi / Seçili / Çıktı üstünde".
// Durumun tek kaynağı `visionModel` (vision-model.js); burada yalnız görünüm. Katman ↔ düğüm seçimi karşılıklı dışlama:
// katman seçilince düğüm seçimi boşalır, düğüm seçilince katman seçimi kalkar (plan karar 5).
// Seçici sözleşmesi: liste `ul[role=listbox][aria-label="Vision katmanları"]`; satır `li.vz-row[role=option][data-layer]` (+ aria-selected,
// data-locked, data-nodata); göz `button.vz-eye[aria-pressed]` (yüz korumada YOK); `.vz-lock[title=Kapatılamaz]`; kapsam `.vz-scope[role=group "Önizlemede"]`.
// Stil T23'ün (vision.css): burada yalnız sınıf + ARIA.
import { el, setAttr, setText } from '../dom.js';
import { createSegmented } from '../controls/index.js';
import { layerSubtext, opacityText, SCOPE_LABELS } from '../vision-panel-model.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(paths) {
  const s = document.createElementNS(SVG_NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, String(v));
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    s.append(p);
  }
  return s;
}
const eyeIcon = () => svg(['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z', 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z']);
const lockIcon = () => svg(['M7 11h10v9H7z', 'M8.5 11V7.5a3.5 3.5 0 0 1 7 0V11']);

/**
 * @param {object} o
 * @param {object} o.visionModel ui/vision-model.js örneği
 * @param {() => object|null} [o.visionStats] vision.stats() (alt metin; yoksa "veri yok")
 * @param {{ get(): string|null, set(id: string|null): boolean, subscribe(fn: Function): () => void }} o.selection düğüm seçimi
 * @param {object} o.config
 * @param {{ tick(fn: Function): (() => void) | void }} [o.ui]
 * @returns {{ element: HTMLElement, onShow(): void, dispose(): void }}
 */
export function createVisionPanel({ visionModel: model, visionStats = null, selection, config, ui = null }) {
  const disposers = [];
  let disposed = false;
  const shortcutHint = `Shift+1–${model.layers().filter((l) => !l.locked).length}`;

  const head = el('div', { className: 'vz-head' }, el('span', { className: 'vz-title', textContent: 'Katmanlar' }), el('span', { className: 'vz-keys', textContent: shortcutHint }));
  const list = el('ul', { className: 'vz-list', role: 'listbox', 'aria-label': 'Vision katmanları' });

  /** id → { row, eye, sub, op } */
  const rows = new Map();
  const toggleSelect = (id) => model.select(model.selected() === id ? null : id);
  for (const l of model.layers()) {
    const sub = el('span', { className: 'vz-sub' });
    const parts = [];
    let eye = null;
    let op = null;
    if (!l.locked) {
      eye = el('button', { type: 'button', className: 'vz-eye', dataset: { layer: l.id }, onclick: (e) => { e.stopPropagation(); model.setVisible(l.id, !model.layer(l.id).visible); } }, eyeIcon());
      parts.push(eye);
    }
    parts.push(el('i', { className: 'vz-swatch', 'aria-hidden': 'true' }), el('span', { className: 'vz-name' }, l.label, sub));
    if (l.locked) parts.push(el('span', { className: 'vz-lock', title: 'Kapatılamaz', role: 'img', 'aria-label': 'Kapatılamaz' }, lockIcon()));
    else {
      op = el('span', { className: 'vz-op' });
      parts.push(op);
    }
    const row = el('li', {
      className: 'vz-row',
      role: 'option',
      tabIndex: 0,
      'aria-selected': 'false',
      dataset: { layer: l.id, token: l.token, locked: l.locked ? 'true' : null },
      onclick: () => toggleSelect(l.id),
      onkeydown: (e) => {
        if (e.target !== row || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        toggleSelect(l.id);
      },
    }, ...parts);
    row.style.setProperty('--c', `var(--${l.token})`);
    list.append(row);
    rows.set(l.id, { row, eye, sub, op, label: l.label });
  }

  const scope = createSegmented({
    label: 'Önizlemede',
    options: Object.keys(SCOPE_LABELS).map((value) => ({ value, label: SCOPE_LABELS[value] })),
    value: model.scope(),
    onCommit: (v) => model.setScope(v),
  });
  scope.element.classList.add('vz-scope');
  const foot = el('div', { className: 'vz-foot' },
    el('span', { className: 'vz-scope-label', textContent: 'Önizlemede' }),
    scope.element,
    el('span', { className: 'vz-note', textContent: 'Katmanlar yalnız önizlemede görünür. Projektöre gitmez.' }));
  const element = el('div', { className: 'vz-panel' }, head, list, foot);

  function syncRows() {
    for (const l of model.layers()) {
      const r = rows.get(l.id);
      setAttr(r.row, 'aria-selected', String(model.selected() === l.id));
      if (r.eye) {
        setAttr(r.eye, 'aria-pressed', String(l.visible));
        setAttr(r.eye, 'aria-label', `${l.label} katmanını ${l.visible ? 'gizle' : 'göster'}`);
        r.row.classList.toggle('is-off', !l.visible);
        setText(r.op, opacityText(l.opacity));
      }
    }
    scope.set(model.scope());
  }
  /** Alt metinler canlı (UI saati): vision istatistiği ölçüldükçe değişir. */
  function syncSub() {
    if (disposed) return;
    let stats = null;
    try {
      stats = visionStats?.() ?? null;
    } catch {
      stats = null;
    }
    for (const [id, r] of rows) {
      const s = layerSubtext(id, stats, config);
      setText(r.sub, s.text);
      setAttr(r.row, 'data-nodata', s.empty ? 'true' : null);
    }
  }

  // Karşılıklı dışlama: katman ↔ düğüm seçimi (kenarlarda sonsuz döngü yok: null yazımı yeni değişiklik üretmez)
  disposers.push(model.subscribe(() => {
    if (disposed) return;
    if (model.selected() !== null && selection.get() !== null) selection.set(null);
    syncRows();
  }));
  const unsel = selection.subscribe((id) => {
    if (id !== null && model.selected() !== null) model.select(null);
  });
  if (typeof unsel === 'function') disposers.push(unsel);
  const untick = ui?.tick?.(syncSub);
  if (typeof untick === 'function') disposers.push(untick);
  syncRows();
  syncSub();

  return {
    element,
    onShow() {
      syncRows();
      syncSub();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const d of disposers.splice(0)) d();
      scope.dispose();
      element.replaceChildren();
    },
  };
}
