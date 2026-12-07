// signals.js: canlı sinyal şeridi (dock kimliği `sinyaller`; Sahne A tasarımı, "Sinyaller" kartı). Her sinyal düğümünün
// birincil çıkışı (config.ui.strip.primary) + bağlı çıkışları, düğümün sinyal renginde seviye çubuğuyla; `audio.beat`
// nokta + BPM olarak. Çip tıklanınca o sinyal düğümü seçilir (Inspector'da düzenlenir). Değerler köprüden
// (`signals.outputs(id)`, salt okunur) ve T2'nin UI saatinden (`ui.tick`, config ui.liveHz) okunur; kendi rAF'i yok,
// graph'a yazmaz. Stil T1'in: yalnız sınıf + ARIA. Saf mantık: ../outliner-model.js.
//
// Seçici sözleşmesi: şerit `role=list` "Sinyaller"; çip `role=listitem` > düğme `.signal-chip` (`data-node-id`,
// `data-output`); çubuk `role=meter` (aria-valuenow 0..1 = (değer - min) / (max - min); ham değer `data-value`),
// dolgu `.signal-fill` (style.width yüzde).
//
// Beklenen config: ui.strip { primary: { audio: 'level', lfo: 'value' }, beat: { type: 'audio', output: 'beat',
//   bpm: 'bpm', dotMin }, }, ui.signalColors { audio: 'sig-audio', lfo: 'sig-lfo' }
import { el } from '../dom.js';
import { stripChips, chipValue, chipsSignature } from '../outliner-model.js';

/**
 * @param {object} deps
 * @param {object} deps.store
 * @param {object} deps.registry
 * @param {{ get(): string|null, set(id: string|null): void, subscribe(fn: Function): () => void }} deps.selection
 * @param {{ outputs(id: string): Readonly<Record<string, number>> | null }} deps.signals
 * @param {object} deps.config
 * @param {{ tick(fn: Function): (() => void) | void }} [deps.ui]
 * @param {{ isStripOpen(): boolean, toggleStrip(): unknown, subscribe(fn: Function): () => void }} [deps.workspace]
 *   F12b: aç/kat durumu workspace'te (kalıcı); yoksa yerel durum (açık). Yükseklik app.js'te grup boyutuna çevrilir.
 * @returns {{ element: HTMLElement, dispose(): void, onShow(): void }}
 */
export function createSignalsPanel({ store, registry, selection, signals, config, ui, workspace }) {
  const C = config.ui;
  const reg = typeof registry?.entry === 'function' ? registry : store.registry;
  const disposers = [];
  let disposed = false;
  let chips = [];
  let sig = null;
  /** key → { chip, button, fill, bar, dot, bpmEl, last } */
  let items = new Map();

  const title = el('strong', { className: 'signal-strip-title' }, 'Sinyaller');
  const list = el('div', { className: 'signal-strip', role: 'list', 'aria-label': 'Sinyaller' });
  const empty = el('span', { className: 'signal-strip-empty', hidden: true }, 'Sahnede sinyal yok. Kütüphane’den Ses ya da LFO ekle.');
  // Aç/kat düğmesi (F12b T5): aria-expanded workspace durumunu yansıtır; çipler iki durumda da tıklanabilir.
  let localOpen = true;
  const stripOpen = () => (workspace ? workspace.isStripOpen() : localOpen);
  const toggle = el('button', {
    type: 'button',
    className: 'signal-strip-toggle',
    'aria-label': 'Sinyal şeridi',
    'aria-expanded': 'true',
    onclick: () => {
      if (workspace) workspace.toggleStrip();
      else {
        localOpen = !localOpen;
        syncOpen();
      }
    },
  }, el('span', { className: 'signal-strip-caret', 'aria-hidden': 'true' }));
  const element = el('section', { className: 'panel signal-strip-panel' }, toggle, title, list, empty);
  function syncOpen() {
    const open = stripOpen();
    toggle.setAttribute('aria-expanded', String(open));
    element.dataset.open = String(open);
  }
  syncOpen();
  if (workspace) disposers.push(workspace.subscribe(syncOpen));

  function colorStyle(node, token) {
    if (token) node.style.setProperty('--signal', `var(--${token})`);
  }

  function build() {
    items = new Map();
    const nodes = chips.map((chip) => {
      const label = el('span', { className: 'signal-chip-label' }, chip.label);
      const parts = [label];
      const item = { chip, last: '' };
      if (chip.kind === 'beat') {
        item.dot = el('i', { className: 'signal-dot', 'aria-hidden': 'true' });
        item.bpmEl = el('span', { className: 'signal-bpm' });
        item.bar = el('i', {
          className: 'signal-bar signal-bar-beat',
          role: 'meter',
          'aria-label': chip.label,
          'aria-valuemin': '0',
          'aria-valuemax': '1',
          'aria-valuenow': '0',
        }, item.dot);
        parts.push(item.bar, item.bpmEl);
      } else {
        item.fill = el('b', { className: 'signal-fill' });
        item.bar = el('i', {
          className: 'signal-bar',
          role: 'meter',
          'aria-label': chip.label,
          'aria-valuemin': '0',
          'aria-valuemax': '1',
          'aria-valuenow': '0',
        }, item.fill);
        parts.push(item.bar);
      }
      item.button = el('button', {
        type: 'button',
        className: 'signal-chip',
        dataset: { nodeId: chip.nodeId, output: chip.output, kind: chip.kind },
        title: chip.label,
        onclick: () => selection.set(chip.nodeId),
      }, ...parts);
      colorStyle(item.button, chip.color);
      const wrap = el('div', { className: 'signal-chip-item', role: 'listitem' }, item.button);
      items.set(chip.key, item);
      return wrap;
    });
    list.replaceChildren(...nodes);
    empty.hidden = chips.length > 0;
    syncSelection();
  }

  function syncGraph(state = store.state) {
    if (disposed) return;
    chips = stripChips(state, {
      entryOf: (type) => reg.entry(type),
      strip: C.strip,
      signalColors: C.signalColors,
    });
    const next = chipsSignature(chips);
    if (next !== sig) {
      sig = next;
      build();
    }
    syncValues();
  }

  function syncSelection() {
    const cur = selection.get();
    for (const it of items.values()) {
      const on = it.chip.nodeId === cur;
      if (it.button.getAttribute('aria-pressed') !== String(on)) it.button.setAttribute('aria-pressed', String(on));
    }
  }

  /** UI saati: yalnız değeri değişen çipin DOM'una yazar. */
  function syncValues() {
    if (disposed) return;
    for (const it of items.values()) {
      const v = chipValue(it.chip, signals.outputs(it.chip.nodeId));
      const frac = Math.round(v.frac * 1000) / 1000;
      const key = `${v.active ? 1 : 0}|${frac}|${Math.round(v.bpm)}`;
      if (key === it.last) continue;
      it.last = key;
      it.bar.setAttribute('aria-valuenow', String(frac));
      it.bar.dataset.value = String(v.value);
      it.button.dataset.state = v.active ? 'live' : 'idle';
      if (it.fill) it.fill.style.width = `${frac * 100}%`;
      if (it.dot) it.dot.style.opacity = String(v.active ? Math.max(C.strip.beat.dotMin, frac) : C.strip.beat.dotMin);
      if (it.bpmEl) it.bpmEl.textContent = v.bpm > 0 ? `${Math.round(v.bpm)} BPM` : '';
    }
  }

  disposers.push(store.subscribe(({ state }) => syncGraph(state)));
  disposers.push(selection.subscribe(() => syncSelection()));
  const untick = ui?.tick?.(syncValues);
  if (typeof untick === 'function') disposers.push(untick);
  syncGraph();

  return {
    element,
    onShow() {
      syncGraph();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const d of disposers) d();
      element.replaceChildren();
    },
  };
}
