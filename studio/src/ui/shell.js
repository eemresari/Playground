// shell.js: F5 kontrol penceresi, tasarımsız teknik kabuk (ADR-0011; F3 kanıt sayfası emsali). F6 bunu seçilen
// Sahne görünümü A ile değiştirir (docs/design/README.md). Üst çubuk (dosya, geri al/yinele, Şekil ekle,
// projektör), önizleme canvas'ı, düğüm listesi ve seçili düğümün parametre girdileri (operatör belirtiminden + ortak
// `opacity`). Stil index.html'de. Graph'a yalnız store.dispatch ile yazar; durum store aboneliğiyle yansıtılır.
//
// Saf yardımcılar (parseParamInput, parseRangeInput, titleFor) DOM'suzdur, Vitest ile sınanabilir.

/**
 * Girdi metni → parametre değeri (belirtime göre). Sayı aralığa kıstırılır.
 * @param {{ type: string, min?: number, max?: number, maxLength?: number, options?: {value: any}[] }} spec
 * @param {string|boolean} raw input.value (bool için checked)
 * @returns {{ ok: true, value: any } | { ok: false }}
 */
export function parseParamInput(spec, raw) {
  switch (spec.type) {
    case 'number': {
      const s = String(raw).trim().replace(',', '.');
      if (s === '') return { ok: false };
      const n = Number(s);
      if (!Number.isFinite(n)) return { ok: false };
      return { ok: true, value: Math.min(spec.max, Math.max(spec.min, n)) };
    }
    case 'bool':
      return { ok: true, value: Boolean(raw) };
    case 'color':
      return /^#[0-9a-fA-F]{6}$/.test(String(raw)) ? { ok: true, value: String(raw).toLowerCase() } : { ok: false };
    case 'enum': {
      const o = (spec.options ?? []).find((x) => String(x.value) === String(raw));
      return o ? { ok: true, value: o.value } : { ok: false };
    }
    case 'text':
      return { ok: true, value: [...String(raw)].slice(0, spec.maxLength).join('') };
    default:
      return { ok: false };
  }
}

/**
 * Bağlantı aralığı kutusu metni → sayı. Boş/boşluk ya da sayı değil → null (Number('') 0 olurdu). Ondalık virgül kabul.
 * @param {string} raw
 * @returns {number | null}
 */
export function parseRangeInput(raw) {
  const s = String(raw ?? '').trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Pencere başlığı: `<proje adı> · Projeksiyon Stüdyosu`. */
export function titleFor(state, ui) {
  return `${state.meta.name}${ui.titleSeparator}${ui.appTitle}`;
}

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k in node) node[k] = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
}

/**
 * @param {object} o
 * @param {HTMLElement} o.root
 * @param {object} o.store ADR-0017 store (state, dispatch, subscribe, registry, canUndo, canRedo)
 * @param {object} o.config platform config (ui, output.pollMs)
 * @param {Record<string, () => unknown>} o.commands undo, redo, newProject, openProject, saveProject, saveProjectAs
 * @param {() => ({ open(): unknown, close(): unknown, connected: boolean, message?: string } | null)} o.projector
 *   renderer hazır olunca projektör yüzü (o zamana dek null)
 * @param {object} [o.audio] ses sağlayıcısı (core/inputs/audio.js): useMic, useFile, stop, status, source, subscribe
 * @returns {{ canvas: HTMLCanvasElement, status(msg: string, level?: 'info'|'warn'|'error'): void, refresh(): void,
 *   readonly selected: string|null, dispose(): void }}
 */
export function createShell({ root, store, config, commands, projector, audio = null }) {
  const ui = config.ui;
  let selected = null; // seçili düğüm kimliği (arayüz durumu, graph'ta değil)
  let statusTimer = null;
  const disposers = [];

  // --- üst çubuk -------------------------------------------------------------------------------------------------
  const btn = (label, title, onclick) => el('button', { type: 'button', textContent: label, title, onclick });
  const undoBtn = btn('Geri al', 'Geri al (Cmd/Ctrl+Z)', () => commands.undo());
  const redoBtn = btn('Yinele', 'Yinele (Shift+Cmd/Ctrl+Z)', () => commands.redo());
  const projBtn = btn('Projektör aç', 'Projektör penceresini aç/kapat', () => {
    const p = projector();
    if (!p) return;
    if (p.connected) p.close();
    else p.open();
    setTimeout(syncProjector, config.output.pollMs);
  });
  const addBtn = btn('Şekil ekle', 'Sahneye şekil ekle', () => {
    const r = store.dispatch({ type: 'node.add', operator: ui.addOperator });
    if (r.ok) select(r.id);
    else status(`Eklenemedi: ${r.error.message}`, 'error');
  });
  const addTyped = (operator) => {
    const r = store.dispatch({ type: 'node.add', operator });
    if (r.ok) select(r.id);
    else status(`Eklenemedi: ${r.error.message}`, 'error');
  };
  const lfoBtn = btn('LFO ekle', 'Sinyal olarak LFO ekle', () => addTyped(ui.addLfoOperator));
  const audioBtn = btn('Ses ekle', 'Sinyal olarak ses ekle', () => addTyped(ui.addAudioOperator));

  // Ses kaynağı (kurulum ayarı, projede değil; kendiliğinden başlamaz)
  const fileInput = el('input', { type: 'file', accept: 'audio/*', hidden: true });
  fileInput.addEventListener('change', () => {
    const f = fileInput.files?.[0];
    fileInput.value = '';
    if (f && audio) reportAudio(audio.useFile(f)); // boyut/tür sağlayıcıda denetlenir (config.inputs.audio)
  });
  /** Başlatma sonucu başarısızsa (iptal değil) iletisini durum satırına yazar. */
  const reportAudio = (p) =>
    Promise.resolve(p).then((r) => {
      if (r && !r.ok && !r.canceled && r.error?.message) status(r.error.message, 'error');
    });
  const micBtn = btn('Ses: Mikrofon', 'Mikrofonu ses kaynağı yap', () => audio && reportAudio(audio.useMic()));
  const fileBtn = btn('Ses: Dosya…', 'Ses dosyasını kaynak yap', () => fileInput.click());
  const stopBtn = btn('Ses: Durdur', 'Ses kaynağını bırak', () => audio?.stop());
  const audioStatusEl = el('span', { className: 'audio-status', role: 'status' });
  const SRC = { none: 'kaynak yok', mic: 'mikrofon', file: 'dosya' };
  const STAT = { off: 'kapalı', starting: 'başlıyor…', running: 'çalışıyor', denied: 'izin verilmedi', error: 'hata' };
  function syncAudio() {
    if (!audio) return;
    const off = audio.status === 'off';
    stopBtn.disabled = off;
    const text = off ? 'Ses: kapalı' : `Ses: ${SRC[audio.source] ?? audio.source}, ${STAT[audio.status] ?? audio.status}`;
    if (audioStatusEl.textContent !== text) audioStatusEl.textContent = text;
    audioStatusEl.dataset.status = audio.status;
  }

  const statusEl = el('span', { className: 'status', role: 'status' });
  const bar = el(
    'header',
    { className: 'bar' },
    el('div', { className: 'group' },
      btn('Yeni', 'Yeni proje', () => commands.newProject()),
      btn('Aç…', 'Proje aç (Cmd/Ctrl+O)', () => commands.openProject()),
      btn('Kaydet', 'Kaydet (Cmd/Ctrl+S)', () => commands.saveProject()),
      btn('Farklı kaydet…', 'Farklı kaydet (Shift+Cmd/Ctrl+S)', () => commands.saveProjectAs())),
    el('div', { className: 'group' }, undoBtn, redoBtn),
    el('div', { className: 'group' }, addBtn, lfoBtn, audioBtn),
    audio ? el('div', { className: 'group' }, micBtn, fileBtn, stopBtn, audioStatusEl, fileInput) : null,
    el('div', { className: 'group' }, projBtn),
    statusEl,
  );

  // --- önizleme + yan panel ----------------------------------------------------------------------------------------
  const canvas = el('canvas', { id: 'preview' });
  const stage = el('main', { className: 'stage' }, canvas);
  const list = el('ul', { className: 'nodes' });
  const inspector = el('div', { className: 'inspector' });
  const side = el('aside', { className: 'side' }, el('h2', { textContent: 'Sahne' }), list, inspector);
  root.replaceChildren(bar, stage, side);

  function status(msg, level = 'info') {
    statusEl.textContent = msg;
    statusEl.dataset.level = level;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      statusEl.textContent = '';
    }, ui.statusMs);
  }

  function select(id) {
    selected = id;
    render(store.state, true);
  }

  // --- düğüm listesi -----------------------------------------------------------------------------------------------
  function renderList(state) {
    list.replaceChildren(
      ...state.order.map((id) => {
        const n = state.nodes[id];
        const missing = !store.registry.has(n.type);
        return el(
          'li',
          { className: [id === selected ? 'sel' : '', n.enabled ? '' : 'off', missing ? 'missing' : ''].join(' ').trim() },
          el('button', {
            type: 'button',
            className: 'name',
            textContent: missing ? `${n.name} (operatör yok)` : n.name,
            title: n.type,
            onclick: () => select(id),
          }),
          el('button', {
            type: 'button',
            className: 'del',
            textContent: 'Sil',
            title: 'Düğümü sil',
            onclick: () => {
              const r = store.dispatch({ type: 'node.remove', id });
              if (!r.ok) status(`Silinemedi: ${r.error.message}`, 'error');
            },
          }),
        );
      }),
    );
  }

  // --- parametre girdileri -----------------------------------------------------------------------------------------
  /** Seçili düğümün girdileri: anahtar → { input, spec }. Düğüm/tür değişince yeniden kurulur. */
  let fields = new Map();
  let fieldsFor = null; // `${id}:${type}`

  function commit(id, key, spec, input) {
    const raw = spec.type === 'bool' ? input.checked : input.value;
    const p = parseParamInput(spec, raw);
    const node = store.state.nodes[id];
    if (!p.ok || !node) {
      writeInput(input, spec, node?.params[key]);
      return;
    }
    const r = store.dispatch({ type: 'node.setParam', id, key, value: p.value });
    if (!r.ok) status(`Değer reddedildi: ${r.error.message}`, 'error');
    writeInput(input, spec, store.state.nodes[id]?.params[key]); // kıstırılan değeri göster
  }

  function writeInput(input, spec, value) {
    if (value === undefined) return;
    if (spec.type === 'bool') input.checked = Boolean(value);
    else input.value = String(value);
  }

  function makeInput(id, key, spec) {
    let input;
    if (spec.type === 'enum') {
      input = el('select', {}, ...spec.options.map((o) => el('option', { value: String(o.value), textContent: o.label })));
    } else if (spec.type === 'bool') {
      input = el('input', { type: 'checkbox' });
    } else if (spec.type === 'color') {
      input = el('input', { type: 'color' });
    } else if (spec.type === 'number') {
      input = el('input', { type: 'number', min: String(spec.min), max: String(spec.max), step: String(spec.step ?? 'any') });
    } else {
      input = el('input', { type: 'text', maxLength: spec.maxLength });
    }
    input.name = key;
    input.dataset.param = key;
    input.addEventListener('change', () => commit(id, key, spec, input));
    if (spec.type === 'number' || spec.type === 'text') {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') input.blur(); // blur → change
      });
    }
    return input;
  }

  function buildInspector(state) {
    fields = new Map();
    const node = selected && state.nodes[selected];
    fieldsFor = node ? `${node.id}:${node.type}` : null;
    if (!node) {
      inspector.replaceChildren(el('p', { className: 'hint', textContent: 'Düğüm seçilmedi.' }));
      return;
    }
    const specs = store.registry.specs(node.type);
    const rows = [];
    const enabled = el('input', {
      type: 'checkbox',
      name: 'enabled',
      onchange: () => {
        const r = store.dispatch({ type: 'node.setEnabled', id: node.id, enabled: enabled.checked });
        if (!r.ok) status(`Değiştirilemedi: ${r.error.message}`, 'error');
      },
    });
    rows.push(el('label', { className: 'row' }, el('span', { textContent: 'Etkin' }), enabled));
    fields.set('$enabled', { input: enabled, spec: { type: 'bool' } });
    if (specs) {
      for (const [key, spec] of Object.entries(specs)) {
        const input = makeInput(node.id, key, spec);
        fields.set(key, { input, spec });
        rows.push(el('label', { className: 'row' }, el('span', { textContent: spec.unit ? `${spec.label} (${spec.unit})` : spec.label }), input));
      }
    } else {
      rows.push(el('p', { className: 'hint', textContent: `"${node.type}" operatörü yüklü değil; düğüm korunuyor, düzenlenemez.` }));
    }
    bindSig = null;
    bindBox = el('div', { className: 'bind' });
    inspector.replaceChildren(el('h3', { textContent: node.name }), ...rows, bindBox);
    renderBind(state);
  }

  // --- bağlantılar (teknik kabuk; F6'da "+ Bağla" menüsü) ----------------------------------------------------------
  let bindBox = null;
  let bindSig = null; // son kurulan bağlama bölümünün imzası: değişmedikçe form korunur

  /** Bağlanabilir (bindable sayı) hedef parametreler: [anahtar, belirtim]. */
  function bindTargets(node) {
    const specs = store.registry.specs(node.type) ?? {};
    return Object.entries(specs).filter(([, s]) => s.type === 'number' && s.bindable !== false);
  }

  /** Kaynak seçenekleri: sinyal düğümlerinin çıkışları (kendisi hariç). */
  function bindSources(state, node) {
    const out = [];
    for (const id of state.order) {
      const n = state.nodes[id];
      if (n.kind !== 'signal' || id === node.id) continue;
      const outs = store.registry.entry(n.type)?.outputs ?? {};
      for (const [key, o] of Object.entries(outs)) out.push({ id, key, label: `${n.name} · ${o.label ?? key}` });
    }
    return out;
  }

  function connLabel(state, c) {
    const f = state.nodes[c.from.node];
    const t = state.nodes[c.to.node];
    const fo = f ? store.registry.entry(f.type)?.outputs?.[c.from.output]?.label ?? c.from.output : c.from.output;
    const tp = t ? store.registry.specs(t.type)?.[c.to.param]?.label ?? c.to.param : c.to.param;
    return `${f?.name ?? '?'} · ${fo} → ${t?.name ?? '?'} · ${tp} [${c.map.range[0]}…${c.map.range[1]}]`;
  }

  function renderBind(state) {
    const node = selected && state.nodes[selected];
    if (!node || !bindBox) return;
    const conns = Object.values(state.connections).filter((c) => c.from.node === node.id || c.to.node === node.id);
    const targets = bindTargets(node);
    const sources = bindSources(state, node);
    const sig = JSON.stringify([node.id, targets.map(([k]) => k), sources.map((s) => `${s.id}:${s.key}:${s.label}`), conns.map((c) => [c.id, c.map])]);
    if (sig === bindSig) return;
    bindSig = sig;
    const children = [el('h3', { textContent: 'Bağlantılar' })];
    for (const c of conns) {
      children.push(
        el('div', { className: 'row conn', dataset: { conn: c.id } },
          el('span', { textContent: connLabel(state, c) }),
          el('button', {
            type: 'button',
            textContent: 'Kaldır',
            onclick: () => {
              const r = store.dispatch({ type: 'connection.remove', id: c.id });
              if (!r.ok) status(`Kaldırılamadı: ${r.error.message}`, 'error');
            },
          })),
      );
    }
    if (!conns.length) children.push(el('p', { className: 'hint', textContent: 'Bağlantı yok.' }));
    if (targets.length && sources.length) {
      const paramSel = el('select', { name: 'bind-param' }, ...targets.map(([k, s]) => el('option', { value: k, textContent: s.label })));
      const srcSel = el('select', { name: 'bind-source' }, ...sources.map((s, i) => el('option', { value: String(i), textContent: s.label })));
      const num = (name) => el('input', { type: 'number', name, step: 'any' });
      const lo = num('bind-min');
      const hi = num('bind-max');
      const fillRange = () => {
        const spec = store.registry.specs(node.type)[paramSel.value];
        lo.value = String(spec.min);
        hi.value = String(spec.max);
      };
      paramSel.addEventListener('change', fillRange);
      fillRange();
      children.push(
        el('label', { className: 'row' }, el('span', { textContent: 'Hedef' }), paramSel),
        el('label', { className: 'row' }, el('span', { textContent: 'Kaynak' }), srcSel),
        el('label', { className: 'row' }, el('span', { textContent: 'Aralık: en az' }), lo),
        el('label', { className: 'row' }, el('span', { textContent: 'Aralık: en çok' }), hi),
        btn('Bağla', 'Seçili kaynağı bu parametreye bağla', () => {
          const src = sources[Number(srcSel.value)];
          const a = parseRangeInput(lo.value);
          const b = parseRangeInput(hi.value);
          if (!src || a === null || b === null) {
            status('Aralık boş olamaz ve sayı olmalı', 'error');
            return;
          }
          const r = store.dispatch({
            type: 'connection.add',
            from: { node: src.id, output: src.key },
            to: { node: node.id, param: paramSel.value },
            map: { range: [a, b] },
          });
          if (!r.ok) status(`Bağlanamadı: ${r.error.message}`, 'error');
        }),
      );
    } else if (targets.length) {
      children.push(el('p', { className: 'hint', textContent: 'Bağlamak için önce LFO ya da Ses ekle.' }));
    }
    bindBox.replaceChildren(...children);
  }

  function syncInspector(state) {
    const node = selected && state.nodes[selected];
    if (!node) return;
    const active = document.activeElement;
    for (const [key, { input, spec }] of fields) {
      if (input === active && spec.type !== 'bool') continue; // yazılan değer ezilmesin
      writeInput(input, spec, key === '$enabled' ? node.enabled : node.params[key]);
    }
    const h = inspector.querySelector('h3');
    if (h && h.textContent !== node.name) h.textContent = node.name;
  }

  function render(state, force = false) {
    if (selected && !Object.hasOwn(state.nodes, selected)) selected = null;
    renderList(state);
    const key = selected ? `${selected}:${state.nodes[selected].type}` : null;
    if (force || key !== fieldsFor) buildInspector(state);
    syncInspector(state);
    renderBind(state);
    undoBtn.disabled = !store.canUndo;
    redoBtn.disabled = !store.canRedo;
    const title = titleFor(state, ui);
    if (document.title !== title) document.title = title;
  }

  function syncProjector() {
    const p = projector();
    projBtn.disabled = !p;
    const label = p?.connected ? 'Projektör kapat' : 'Projektör aç';
    if (projBtn.textContent !== label) projBtn.textContent = label;
    if (p?.message && statusEl.dataset.projector !== p.message) {
      statusEl.dataset.projector = p.message;
      status(p.message, 'warn');
    } else if (!p?.message) delete statusEl.dataset.projector;
  }

  disposers.push(store.subscribe(({ state, origin }) => render(state, origin === 'load')));
  if (audio) {
    disposers.push(audio.subscribe(syncAudio));
    syncAudio();
  }
  const poll = setInterval(syncProjector, config.output.pollMs);
  disposers.push(() => clearInterval(poll));
  render(store.state, true);
  syncProjector();

  return {
    canvas,
    status,
    /** Projektör düğmesini hemen eşitler (renderer hazır olunca main.js çağırır). */
    refresh: () => syncProjector(),
    /** Seçili düğüm kimliği (teşhis). */
    get selected() {
      return selected;
    },
    dispose() {
      for (const d of disposers) d();
      clearTimeout(statusTimer);
      root.replaceChildren();
    },
  };
}
