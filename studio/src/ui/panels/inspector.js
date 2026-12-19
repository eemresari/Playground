// panels/inspector.js: sağ panel Inspector (Sahne görünümü A; tasarım dili Param, SignalChip, Segmented, Button).
// Başlık (ad + operatör adı), "Görünür" anahtarı (node.setEnabled), Temel grubu (önce opacity), "Gelişmiş" açılır
// grup; sinyal düğümünde çıkışların canlı çubukları, `audio` düğümünde Kaynak segmenti (Kapalı / Mikrofon / Dosya…)
// ve durum. Bağlanabilir sayı parametresinde "+ Bağla" (bind/menu.js); bağlı satırda dolgu sinyal renginde, değer
// çözülmüş (signals.resolved), altında bağ satırı: kaynak çipi (tıkla → düzenle) + canlı seviye + eşleme özeti.
//
// Sözleşme (F6-plan §1 "Paneller arası sözleşme"): createInspectorPanel({ store, registry, selection, signals,
// commands, config, platform, ui, inputs }) → { element, dispose(), onShow() }.
//   selection: { get(), set(id|null), subscribe(fn) } · signals: { resolved(id), outputs(id) } (köprünün salt okunur
//   görünümü) · ui.tick(fn) → bırakma işlevi: tek UI saati (config ui.liveHz); panel kendi rAF'ini kurmaz ·
//   inputs.audio: ses sağlayıcısı (core/inputs/audio.js: useMic, useFile, stop, status, source, error, subscribe).
//   assetsView: varlık durumu (render köprüsü; { status(nodeId), revision }, F6b S5) · importer: içe aktarma denetleyicisi
//   (ui/import.js createImportController; `asset` satırındaki "Dosya seç…"). İkisi de isteğe bağlı; main.js sarmalayıcıyla verir.
//   bodySources: beden kaynağı durumu (F9b-4b; { status(efektDüğümKimliği) → 'camera'|'ready'|'loading'|'missing'|null }); `node`
//   satırında 'missing' iken satır data-status="missing" + ipucu gösterir. İsteğe bağlı (yoksa durum gösterilmez).
// Graph'a yalnız store.dispatch ile yazar (geri al): kaydırıcı sürüklemesi ve metin düzenleme oturumu tek adım
// (coalesceKey `param:<id>:<anahtar>:<oturum>`). Stil T1'de (src/ui/styles); burada yalnız sınıf adı + ARIA.
import { el } from '../dom.js';
import { createColor, createControl, createSegmented, createSelect, createToggle } from '../controls/index.js';
import { createBindMenu } from '../bind/menu.js';
import { createPaletteMenu } from '../bind/palette-menu.js';
import { colorStripCss, connectionFor, describeMap, isBindable, isPaletteConn, mapSpec, needsAudio, outputLevel, paletteBinding, paletteCandidates, rangeSpan, signalColorOf, signalLabel, sourceLabel } from '../bind/model.js';
import { activeColors, CUSTOM_PRESET, matchPreset, presetCommand, presetOptions, slotVisible } from '../palet-model.js';
import { formatValue, uiSettings } from '../params.js';
import { foldOpen, setFold } from '../workspace-model.js';
import { groupParamKeys, nodeRefModel } from '../controls/noderef.js';
import { createVisionInspector } from './vision-inspector.js';
import { fxLimitHint } from '../outliner-model.js';
import { targetLabel, targetListState } from '../fx-target-model.js';
import { reconcileTestPattern } from '../surface-model.js';
import { createSurfaceInspector, createSurfaceSelector } from './surface-inspector.js';

const own = (obj, key) => (obj != null && typeof key === 'string' && Object.hasOwn(obj, key) ? obj[key] : undefined);

const AUDIO_SOURCES = [
  { value: 'none', label: 'Kapalı' },
  { value: 'mic', label: 'Mikrofon' },
  { value: 'file', label: 'Dosya…' },
];
const AUDIO_STATUS = { off: 'kapalı', starting: 'başlıyor…', running: 'çalışıyor', denied: 'izin verilmedi', error: 'hata' };
const AUDIO_SOURCE_NAME = { none: 'kaynak yok', mic: 'Mikrofon', file: 'Dosya' };

/**
 * @param {object} o
 * @param {object} o.store ADR-0017 store
 * @param {object} [o.registry] kullanılmaz (store.registry esas; sözleşme uyumu için kabul edilir)
 * @param {{ get(): string|null, subscribe(fn: Function): (() => void) }} o.selection
 * @param {{ resolved(id: string): object|null, outputs(id: string): object|null }} [o.signals]
 * @param {object} o.config platform config
 * @param {{ notify?(level: string, msg: string): void }} [o.platform]
 * @param {{ tick(fn: Function): (() => void) | void }} [o.ui] T2 UI saati
 * @param {{ audio?: object }} [o.inputs]
 * @param {{ status(nodeId: string): object|null, readonly revision: number }} [o.assetsView]
 * @param {{ status(effectNodeId: string): string|null, readonly revision?: number }} [o.bodySources] F9b-4b: `node` satırı durumu
 * @param {object} [o.importer] createImportController sonucu
 * @param {{ trigger?(id: string): unknown, reset?(id: string): unknown, canTrigger?(id: string): boolean, canReset?(id: string): boolean }} [o.commands]
 *   F8b2: Tetikle/Sıfırla düğmeleri (canTrigger/canReset desteği ve durumu söyler; tıklama history'ye yazmaz)
 * @param {{ isFoldOpen(group: string): boolean, setFold(group: string, open: boolean): unknown }} [o.workspace]
 *   F12c: grup katlama durumu (workspace-model); yoksa oturum içi bellek (kalıcılık yok), varsayılan Temel açık
 * @param {object} [o.visionModel] F8b1: katman seçiliyken düğüm yerine katman ayarı gösterilir (vision-inspector.js)
 * @param {{ setTestPattern(id: string|null): void, aspectOf?(id: string): number|null }} [o.surfaceTools] F20b1: renderer yüzey alıcısı (test deseni; oturum
 *   durumu burada tutulur, dosyaya/geri al'a girmez). Yüzey seçiliyken (`selection.getSurface()`) düğüm yerine yüzey görünümü (surface-inspector.js)
 */
export function createInspectorPanel({ store, selection, signals = null, config, platform = null, ui = null, inputs = {}, assetsView = null, bodySources = null, importer = null, visionModel = null, commands = null, workspace = null, surfaceTools = null }) {
  const registry = store.registry;
  const settings = uiSettings(config);
  const audio = inputs?.audio ?? null;
  const disposers = [];
  const element = el('section', { className: 'st-inspector', role: 'region', 'aria-label': 'Inspector' });

  /** Kurulu görünüm (seçili düğüm) ya da null. */
  let view = null;
  /** Açık bağlama menüsü ya da null. */
  let menu = null;
  /** Seçili Vision katmanının görünümü (vision-inspector.js) ya da null; doluyken düğüm görünümü kurulu değildir. */
  let layerView = null;
  /** Seçili yüzeyin görünümü (surface-inspector.js) ya da null; doluyken düğüm görünümü kurulu değildir. */
  let surfaceView = null;
  /** Test deseni (oturum durumu): yüzey kimliği, 'all' ya da null. Proje yüklenince kapanır; yüzey silinince düşer. Yüzeyler görünümüyle (T tuşu)
   *  paylaşılırsa tutucu `surfaceTools.getTestPattern`/`subscribeTestPattern` verir (F20b2); yoksa yerel. */
  let localPattern = null;
  const curPattern = () => (typeof surfaceTools?.getTestPattern === 'function' ? surfaceTools.getTestPattern() : localPattern);
  const setPattern = (v) => {
    if (v === curPattern()) return;
    localPattern = v;
    surfaceTools?.setTestPattern?.(v);
  };
  const testPattern = {
    available: typeof surfaceTools?.setTestPattern === 'function',
    get: curPattern,
    toggle: (id) => setPattern(curPattern() === id ? null : id),
    aspectOf: (id) => surfaceTools?.aspectOf?.(id) ?? null,
  };
  /** Menüyü panel kapatıyorsa (seçim değişti, yeniden kurulum) odak satıra geri taşınmaz. */
  let quietClose = false;

  function report(r, what) {
    if (r?.ok) return;
    const msg = `${what}: ${r?.error?.message ?? 'bilinmeyen hata'}`;
    if (platform?.notify) platform.notify('warn', msg);
    else console.warn(`[inspector] ${msg}`);
  }

  const dispatch = (cmd, what, coalesceKey) => {
    const r = store.dispatch(cmd, coalesceKey ? { coalesceKey } : undefined);
    report(r, what);
    return r;
  };

  // --- kurulum ----------------------------------------------------------------------------------------------------

  function emptyState() {
    return el(
      'div',
      { className: 'st-empty' },
      el('strong', { textContent: 'Nesne seçilmedi' }),
      el('p', { textContent: 'Sahneden bir nesne seç ya da Kütüphane\'den ekle.' }),
    );
  }

  /** Grup katlama durumu: `workspace` (kalıcı) ya da oturum içi yedek (varsayılan Temel açık). */
  const fold = workspace ?? (() => {
    let ws = {};
    return { isFoldOpen: (g) => foldOpen(ws, g), setFold: (g, o) => void (ws = setFold(ws, g, o)) };
  })();

  /** Grup: `<details class="grp">` + özet (başlık, sayaç). `toggle` olayında durum yazılır. */
  function buildGroup(group, title, rows) {
    const summary = el('summary', { className: 'st-group-h' }, el('span', { className: 'grp-title', textContent: title }), el('span', { className: 'grp-count', textContent: String(rows.length) }));
    const details = el('details', { className: `st-group grp${group === 'gelismis' ? ' st-group-adv' : ''}`, dataset: { group } }, summary, ...rows);
    details.open = fold.isFoldOpen(group);
    details.addEventListener('toggle', () => fold.setFold(group, details.open));
    return details;
  }

  /** Parametre anahtarları gruplara: temel (önce `node` türü, opacity, manifest sırası) ve gelişmiş. */
  const groupKeys = (entry) => groupParamKeys(entry.keys, entry.specs);

  function buildParamRow(node, key, spec) {
    const label = spec.label ?? key;
    const control = createControl(spec, {
      nodeId: node.id,
      key,
      label,
      value: node.params[key],
      settings,
      config,
      onPick: (file) => importer?.importInto({ nodeId: node.id, key, file }),
      onCommit: (value, coalesceKey) => dispatch({ type: 'node.setParam', id: node.id, key, value }, `${label} değiştirilemedi`, coalesceKey),
    });
    if (!control) return null;
    if (spec.type === 'number' || spec.type === 'asset') {
      const row = { key, spec, label, control, element: control.element, bindline: control.bindline, bindSig: null, conn: null, meter: null, meterW: '' };
      return row;
    }
    // Renk (ADR-0037): sayıdaki gibi sinyale bağlanabilir; "Bağla" / bağlı kutu aynı bindline yolundan (renderBindline)
    const bindline = isBindable(spec) ? el('div', { className: 'st-bindline' }) : null;
    const element = el(
      'div',
      { className: 'st-param', dataset: { param: key, kind: spec.type } },
      el('span', { className: 'lab', textContent: label }),
      el('div', { className: 'st-param-control' }, control.element),
      bindline,
    );
    return { key, spec, label, control, element, bindline, bindSig: null, conn: null, meter: null, meterW: '', hintEl: null, status: undefined };
  }

  /**
   * `node` satırı (F9b-4b): aday listesi (store durumundan), değer, K169 durumu (`data-status`) ve ipucu. Hepsi
   * idempotent: aday imzası ve durum değişmedikçe DOM'a yazılmaz.
   */
  function syncNodeRef(state, node, row) {
    const m = nodeRefModel({
      state,
      entryOf: (type) => registry.entry(type),
      selfId: node.id,
      accept: row.spec.accept,
      value: node.params[row.key],
      status: bodySources?.status?.(node.id) ?? null,
    });
    row.control.setOptions(m.candidates);
    row.control.set(node.params[row.key]);
    row.status = m.status;
    if (m.status) {
      if (row.element.dataset.status !== m.status) row.element.dataset.status = m.status;
    } else delete row.element.dataset.status;
    if (m.hint) {
      if (!row.hintEl) {
        row.hintEl = el('p', { className: 'st-hint', role: 'note' });
        row.element.append(row.hintEl);
      }
      if (row.hintEl.textContent !== m.hint) row.hintEl.textContent = m.hint;
    } else if (row.hintEl) {
      row.hintEl.remove();
      row.hintEl = null;
    }
  }

  /** Bağ satırı imzası: değişmedikçe satır yeniden kurulmaz. */
  function bindSignature(state, node, row) {
    const c = connectionFor(state, node.id, row.key);
    if (!c) {
      // Renk satırı: "Palete bağla" listesi palet yuvalarına bağlı (palet eklenir/silinir, count değişir → düğme yenilenir)
      const slots = row.spec.type === 'color' ? paletteCandidates(state, registry, node.id, row.key, config) : [];
      return { sig: slots.length ? `free:${slots.length}` : '', conn: null, slots };
    }
    if (isPaletteConn(c)) {
      const pb = paletteBinding(state, c, config);
      return { sig: JSON.stringify(['palette', c.id, c.from, pb.color, pb.missing]), conn: c, pal: pb };
    }
    const src = state.nodes[c.from.node];
    // Renkte eşleme imzada yok: A/B seçici sürüklenirken kutu yeniden kurulmaz (yerinde güncellenir, updateColorBox)
    return { sig: JSON.stringify([c.id, c.from, row.spec.type === 'color' ? null : c.map, src?.type, sourceLabel(state, registry, c.from.node)]), conn: c };
  }

  function renderBindline(state, node, row) {
    if (!row.bindline || !isBindable(row.spec)) return;
    const { sig, conn, pal, slots } = bindSignature(state, node, row);
    if (sig === row.bindSig) {
      if (conn && row.colorBox) updateColorBox(row, conn);
      return;
    }
    const hadFocus = row.bindline.contains(document.activeElement);
    row.bindSig = sig;
    row.conn = conn;
    row.meter = null;
    row.meterW = '';
    row.colorBox = null;
    if (row.spec.type === 'color') {
      if (conn) row.element.dataset.bound = pal ? 'palette' : 'signal';
      else delete row.element.dataset.bound;
    }
    if (!conn) {
      row.control.setBound(null);
      row.control.setLive(null);
      // replaceChildren null'u atlamaz ("null" metni yazar): yalnız var olan düğmeler
      row.bindline.replaceChildren(
        ...[el('button', {
          type: 'button',
          className: 'st-bind',
          textContent: 'Bağla',
          'aria-label': `${row.label} için bağla`,
          'aria-haspopup': 'dialog',
          onclick: () => openMenu(row.key),
        }),
        slots?.length
          ? el('button', {
              type: 'button',
              className: 'st-bind st-bind-palette',
              textContent: 'Palet ▾',
              title: 'Palete bağla',
              'aria-label': `${row.label} için palete bağla`,
              'aria-haspopup': 'menu',
              onclick: () => openPaletteMenu(row.key),
            })
          : null].filter(Boolean),
      );
    } else if (pal) {
      // Palet bağı (ADR-0037 §3): eşleme yok; kaynak çipi "Palet N" + renk karesi, bağı kaldır; taban seçici devre dışı
      row.control.setBound('palette');
      const text = pal.missing ? 'Palet yok' : pal.label;
      const chip = el(
        'span',
        { className: 'st-palchip', title: pal.missing ? 'Palet düğümü yok' : `${text} yuvasına bağlı` },
        el('i', { className: 'st-palswatch', 'aria-hidden': 'true', style: pal.color ? `background:${pal.color}` : null }),
        el('span', { textContent: text }),
      );
      const remove = el('button', {
        type: 'button',
        className: 'st-btn sm st-palunbind',
        textContent: 'Bağı kaldır',
        'aria-label': `${row.label} palet bağını kaldır`,
        onclick: () => dispatch({ type: 'connection.remove', id: conn.id }, 'Bağ kaldırılamadı'),
      });
      row.bindline.replaceChildren(el('div', { className: 'st-bindbox st-palbox', dataset: { source: 'palet' } }, el('div', { className: 'st-bindbox-head' }, chip, remove)));
    } else {
      const src = state.nodes[conn.from.node];
      const out = registry.entry(src?.type)?.outputs?.[conn.from.output];
      row.control.setBound('signal'); // bağlı satır tek renk (camgöbeği); türe göre renk yok
      const text = signalLabel(sourceLabel(state, registry, conn.from.node), out?.label ?? conn.from.output);
      // `st-chip` sınıfı e2e yardımcısının (button.st-chip) kancasıdır; tür sınıfı (audio/lfo) yok.
      const chip = el('button', {
        type: 'button',
        className: 'st-chip st-bindbox-chip',
        textContent: text,
        title: 'Bağı düzenle',
        'aria-label': `${text}, ${row.label} bağını düzenle`,
        'aria-haspopup': 'dialog',
        onclick: () => openMenu(row.key),
      });
      const bar = el('i');
      const seg = el('span', { className: 'st-bindrange-span' }, bar);
      const desc = el('span', { className: 'st-bind-desc' });
      row.meter = { bar, out: out ?? { min: 0, max: 1 } };
      const head = [el('div', { className: 'st-bindbox-head' }, chip)];
      if (row.spec.type === 'color') {
        // A→B uç seçicileri + OKLab önizleme şeridi (ADR-0037 §3); aralık/yumuşatma/eğri/ters sayıdaki menüden (chip)
        const strip = el('span', { className: 'st-bindstrip', 'aria-hidden': 'true' });
        const picker = (i, name) =>
          createColor({
            nodeId: node.id,
            key: `${row.key}:${i}`,
            spec: row.spec,
            label: `${row.label} ${name}`,
            value: conn.map.colors?.[i] ?? node.params[row.key],
            compact: true,
            onCommit: (hex, coalesceKey) => setColorEnd(node, row, i, hex, coalesceKey),
          });
        const a = picker(0, 'başlangıç rengi (A)');
        const b = picker(1, 'bitiş rengi (B)');
        head.push(el('div', { className: 'st-bindcolors' }, a.element, strip, b.element));
        row.colorBox = { a, b, strip, seg, desc, css: '', sig: '' };
      }
      row.bindline.replaceChildren(
        el(
          'div',
          { className: 'st-bindbox', dataset: { source: src?.type ?? '' } },
          ...head,
          el('span', { className: 'st-bindrange', 'aria-hidden': 'true' }, seg),
          desc,
        ),
      );
      if (row.colorBox) updateColorBox(row, conn);
      else updateMapView(row, conn, seg, desc);
    }
    if (hadFocus) focusBindControl(row.key);
  }

  /** Aralık çizgisi dilimi + eşleme özeti (sayı ve renk ortak). Değişmedikçe DOM'a yazılmaz. */
  function updateMapView(row, conn, seg, desc) {
    const { from, to } = rangeSpan(conn.map, row.spec);
    const left = `${from.toFixed(1)}%`;
    const width = `${(to - from).toFixed(1)}%`;
    if (seg.style.left !== left) seg.style.left = left;
    if (seg.style.width !== width) seg.style.width = width;
    const text = describeMap(conn.map, mapSpec(row.spec), config, settings);
    if (desc.textContent !== text) desc.textContent = text;
  }

  /** Renk bağlı kutusu: uç seçiciler, önizleme şeridi, aralık, özet; kutu yeniden kurulmadan eşitlenir. */
  function updateColorBox(row, conn) {
    const box = row.colorBox;
    const colors = conn.map.colors;
    if (colors) {
      box.a.set(colors[0]);
      box.b.set(colors[1]);
      const css = colorStripCss(conn.map, settings.bind.stripStops);
      if (css !== box.css) box.strip.style.background = box.css = css;
    }
    updateMapView(row, conn, box.seg, box.desc);
  }

  /** A (0) ya da B (1) ucu değişti: `connection.setMap` `colors` yaması (geri al: seçici oturumu başına tek adım). */
  function setColorEnd(node, row, index, hex, coalesceKey) {
    const c = connectionFor(store.state, node.id, row.key);
    if (!c?.map?.colors) return;
    const colors = [...c.map.colors];
    colors[index] = hex;
    dispatch({ type: 'connection.setMap', id: c.id, map: { colors } }, `${row.label} bağ rengi değiştirilemedi`, coalesceKey);
  }

  function buildSignalOutputs(node, entry) {
    const token = signalColorOf(node.type, settings);
    const items = [];
    const list = el('div', { className: 'st-outputs', role: 'list', 'aria-label': 'Çıkışlar' });
    for (const [key, out] of Object.entries(entry.outputs)) {
      const value = el('span', { className: 'val', textContent: '—' });
      const bar = el('i');
      const item = el(
        'div',
        { className: 'st-output', role: 'listitem', dataset: { output: key } },
        el('span', { className: 'lab', textContent: out.label ?? key }),
        value,
        el('span', { className: 'st-meter', 'aria-hidden': 'true' }, bar),
      );
      if (token) item.style.setProperty('--c', `var(--${token})`);
      list.append(item);
      items.push({ key, out, value, bar, text: '', width: '' });
    }
    return { element: el('div', { className: 'st-group' }, el('div', { className: 'st-group-h', textContent: 'Çıkışlar' }), list), items };
  }

  function buildAudioSource() {
    if (!audio) return null;
    const fileInput = el('input', { type: 'file', accept: 'audio/*', hidden: true, className: 'st-file' });
    const status = el('span', { className: 'st-audio-status', role: 'status' });
    let message = '';
    const run = (p) =>
      Promise.resolve(p).then((r) => {
        message = r && !r.ok && !r.canceled && r.error?.message ? r.error.message : '';
        sync();
      });
    const seg = createSegmented({
      label: 'Ses kaynağı',
      options: AUDIO_SOURCES,
      value: audio.source,
      onCommit: (v) => {
        if (v === 'mic') run(audio.useMic());
        else if (v === 'file') fileInput.click();
        else run(audio.stop());
      },
    });
    fileInput.addEventListener('change', () => {
      const f = fileInput.files?.[0];
      fileInput.value = '';
      if (f) run(audio.useFile(f));
    });
    function sync() {
      seg.set(audio.status === 'off' ? 'none' : audio.source);
      const st = audio.status;
      let text = st === 'off' ? 'Ses kapalı' : `${AUDIO_SOURCE_NAME[audio.source] ?? audio.source} · ${AUDIO_STATUS[st] ?? st}`;
      const err = message || ((st === 'error' || st === 'denied') && audio.error?.message) || '';
      if (err) text += ` · ${err}`;
      if (status.textContent !== text) status.textContent = text;
      status.dataset.status = st;
    }
    const unsub = typeof audio.subscribe === 'function' ? audio.subscribe(sync) : null;
    sync();
    const element = el(
      'div',
      { className: 'st-param st-audio-source', dataset: { param: '$source' } },
      el('span', { className: 'lab', textContent: 'Kaynak' }),
      el('div', { className: 'st-param-control' }, seg.element, fileInput),
      status,
    );
    return { element, sync, dispose: () => unsub?.() };
  }

  /**
   * Tetikle/Sıfırla düğmeleri (F8b2): `commands.supports(id)` operatörün desteklediği eylemler için, parametre listesinin
   * üstünde; destek yoksa (ya da örnek henüz hazır değilse) hiç kurulmaz. `disabled` durumu `commands.canTrigger/canReset`
   * ile UI saatinde eşitlenir (hazır değil / devre dışı → disabled). Graph'a yazmaz (history değişmez).
   */
  function buildActions(node) {
    const sup = commands?.supports?.(node.id);
    if (!sup) return null;
    const defs = [
      sup.trigger && { action: 'trigger', label: 'Tetikle', can: commands.canTrigger, run: commands.trigger },
      sup.reset && { action: 'reset', label: 'Sıfırla', can: commands.canReset, run: commands.reset },
    ].filter((d) => d && typeof d.can === 'function' && typeof d.run === 'function');
    if (!defs.length) return null;
    const items = defs.map((d) => {
      const button = el('button', {
        type: 'button',
        className: 'st-btn sm',
        textContent: d.label,
        dataset: { action: d.action },
        onclick: () => {
          if (d.can(node.id)) void d.run(node.id);
        },
      });
      return { ...d, button, disabled: null };
    });
    const element = el('div', { className: 'st-inspector-actions', role: 'group', 'aria-label': 'Eylemler' }, ...items.map((i) => i.button));
    return {
      element,
      sync() {
        for (const it of items) {
          const off = !it.can(node.id);
          if (off !== it.disabled) it.button.disabled = it.disabled = off;
        }
      },
    };
  }

  /**
   * fx "Hedef" grubu (ADR-0042 §8): Tüm çıktı / Seçili nesneler segmenti + nesne onay listesi (`targetListState`).
   * Her değişiklik tek `node.setTargets` (tek geri al). "Seçili nesneler"e geçişte başlangıç kümesi boş `[]`: Inspector'da
   * seçili olan fx'in kendisidir (hedeflenecek bir "mevcut seçim" yok); kullanıcı satırları işaretler, boşken uyarı görünür.
   * Onay satırları kimlik dizisi değişmedikçe yerinde güncellenir (Space ile işaretlerken odak kaybolmaz).
   */
  function buildTargetSection(node) {
    const fxId = node.id;
    const set = (targets, what) => dispatch({ type: 'node.setTargets', id: fxId, targets }, what);
    const seg = createSegmented({
      label: 'Hedef',
      options: [{ value: 'all', label: 'Tüm çıktı' }, { value: 'sel', label: 'Seçili nesneler' }],
      value: Array.isArray(node.targets) ? 'sel' : 'all',
      onCommit: (v) => {
        const cur = own(store.state.nodes, fxId);
        if (!cur) return;
        if (v === 'all') { if (Array.isArray(cur.targets)) set(null, 'Hedef değiştirilemedi'); } else if (!Array.isArray(cur.targets)) set([], 'Hedef değiştirilemedi');
      },
    });
    seg.element.dataset.testid = 'fx-target-mode';
    seg.element.querySelectorAll('button').forEach((b) => { b.dataset.testid = `fx-target-mode-${b.dataset.value}`; });
    const segRow = el('div', { className: 'st-param st-param-inline', dataset: { param: '$target' } }, el('span', { className: 'lab', textContent: 'Uygula' }), seg.element);
    const list = el('div', { className: 'st-target-list', role: 'group', 'aria-label': 'Hedef nesneler', dataset: { testid: 'fx-target-list' } });
    const warnText = el('span', { textContent: 'Hedef yok: efekt hiçbir şeye uygulanmıyor' });
    const applyAll = el('button', { type: 'button', className: 'st-btn', textContent: 'Tüm çıktıya uygula', dataset: { testid: 'fx-target-all' }, onclick: () => { set(null, 'Hedef değiştirilemedi'); group.querySelector('[data-testid="fx-target-mode-all"]')?.focus(); } });
    const warn = el('div', { className: 'st-hint st-hint-fx st-target-warn', role: 'status', hidden: true, dataset: { testid: 'fx-target-warn' } }, warnText, applyAll);
    const group = el('details', { className: 'st-group grp st-target', dataset: { group: 'hedef', testid: 'fx-target' } }, el('summary', { className: 'st-group-h' }, el('span', { className: 'grp-title', textContent: 'Hedef' }), el('span', { className: 'grp-target-label', dataset: { testid: 'fx-target-label' } })), segRow, list, warn);
    group.open = true;
    const count = group.querySelector('.grp-target-label');
    const rowsById = new Map();
    let ids = '';
    const toggle = (id, on) => {
      const cur = own(store.state.nodes, fxId);
      if (!cur) return;
      const base = Array.isArray(cur.targets) ? cur.targets : [];
      const next = on ? [...base.filter((t) => t !== id), id] : base.filter((t) => t !== id);
      return set(next, 'Hedef değiştirilemedi');
    };
    function sync(state) {
      const cur = own(state.nodes, fxId);
      if (!cur) return;
      const sel = Array.isArray(cur.targets);
      seg.set(sel ? 'sel' : 'all');
      const items = targetListState(state, registry, fxId, config.fx?.maxTargets);
      const key = items.map((r) => r.id).join('|');
      if (key !== ids) {
        ids = key;
        rowsById.clear();
        list.replaceChildren(...items.map((r) => {
          const input = el('input', { type: 'checkbox', className: 'st-check', dataset: { testid: 'fx-target-item', target: r.id } });
          input.addEventListener('change', () => {
            if (!toggle(r.id, input.checked)?.ok) input.checked = !input.checked; // reddedildi: kutu duruma geri döner
          });
          const name = el('span', { className: 'st-target-name', textContent: r.label });
          const hint = el('span', { className: 'st-target-hint', hidden: true });
          const row = el('label', { className: 'st-target-row', dataset: { target: r.id } }, input, name, hint);
          rowsById.set(r.id, { input, name, hint, row });
          return row;
        }));
      }
      for (const r of items) {
        const e = rowsById.get(r.id);
        if (e.input.checked !== r.checked) e.input.checked = r.checked;
        e.input.disabled = r.disabled;
        e.row.dataset.disabled = String(r.disabled);
        e.row.title = r.hint;
        if (e.name.textContent !== r.label) e.name.textContent = r.label;
        if (e.hint.textContent !== r.hint) e.hint.textContent = r.hint;
        e.hint.hidden = r.hint === '';
      }
      list.hidden = !sel;
      if (items.length === 0 && sel) list.dataset.empty = 'true'; else delete list.dataset.empty;
      warn.hidden = !(sel && cur.targets.length === 0);
      const lab = targetLabel(state, cur);
      if (count.textContent !== lab.text) count.textContent = lab.text;
      count.dataset.warn = String(lab.warn);
    }
    sync(store.state);
    return { element: group, sync, dispose() { seg.dispose(); } };
  }

  function build(state) {
    closeMenu();
    view?.dispose();
    view = null;
    const id = selection.get();
    const node = id ? own(state.nodes, id) : undefined;
    if (!node) {
      element.replaceChildren(emptyState());
      element.dataset.node = '';
      return;
    }
    element.dataset.node = node.id;
    const entry = registry.entry(node.type);
    const name = el('strong', { className: 'st-inspector-name', textContent: node.name });
    const header = el(
      'div',
      { className: 'st-panel-h' },
      name,
      el('small', { textContent: entry ? entry.name.toLocaleLowerCase('tr') : node.type }),
    );
    const enabled = createToggle({
      label: 'Görünür',
      value: node.enabled,
      onCommit: (v) => dispatch({ type: 'node.setEnabled', id: node.id, enabled: v }, 'Görünürlük değiştirilemedi'),
    });
    const enabledRow = el(
      'div',
      { className: 'st-param st-param-inline', dataset: { param: '$enabled' } },
      el('span', { className: 'lab', textContent: 'Görünür' }),
      enabled.element,
    );
    const body = el('div', { className: 'st-inspector-body' }, enabledRow);
    const rows = new Map();
    const parts = { outputs: null, audio: null, palet: null, target: null, surface: null };
    if (node.kind === 'object' || node.kind === 'fx') {
      parts.surface = createSurfaceSelector({ store, registry, nodeId: node.id, platform });
      body.append(parts.surface.element);
    }
    const actions = buildActions(node);
    if (actions) body.append(actions.element);
    if (node.kind === 'fx') {
      parts.target = buildTargetSection(node);
      body.append(parts.target.element);
    }

    if (!entry) {
      body.append(el('p', { className: 'st-hint', textContent: `"${node.type}" operatörü yüklü değil; düğüm korunuyor, düzenlenemez.` }));
    } else {
      // Ses Kaynak seçicisi: manifest `needs` 'audio' içeren her düğümde (ses sinyali, görselleştirici); sinyal çıkışları yalnız sinyalde
      if (needsAudio(registry.get(node.type))) {
        parts.audio = buildAudioSource();
        if (parts.audio) body.append(parts.audio.element);
      }
      if (node.kind === 'signal' && Object.keys(entry.outputs).length) {
        parts.outputs = buildSignalOutputs(node, entry);
        body.append(parts.outputs.element);
      }
      const { basic, advanced } = groupKeys(entry);
      const section = (keys) =>
        keys.map((k) => {
          const row = buildParamRow(node, k, entry.specs[k]);
          if (row) rows.set(k, row);
          return row?.element ?? null;
        });
      if (node.type === config.palette?.type) {
        // Palet düğümü (ADR-0037 §1): renk şeridi, sayı, ön ayar, count kadar renk satırı, eşleme anahtarı (kendi düzeni)
        parts.palet = buildPaletSection(node, basic.filter((k) => k !== 'onAyar'), section);
        body.append(parts.palet.strip, parts.palet.group);
      } else {
        if (basic.length) body.append(buildGroup('temel', 'Temel', section(basic).filter(Boolean)));
        if (advanced.length) body.append(buildGroup('gelismis', 'Gelişmiş', section(advanced).filter(Boolean)));
      }
    }
    // fx (ADR-0030): `config.fx.maxActive` aşıldıysa tek ipucu satırı (aktif sayısı graph'tan; render'dan bilgi beklenmez)
    const fxHint = node.kind === 'fx' ? el('p', { className: 'st-hint st-hint-fx', hidden: true, dataset: { hint: 'fx-limit' }, role: 'status' }) : null;
    if (fxHint) body.append(fxHint);
    element.replaceChildren(header, body);
    view = {
      id: node.id,
      fxHint,
      type: node.type,
      name,
      enabled,
      rows,
      parts,
      actions,
      enabledRow,
      assetRev: '',
      dispose() {
        for (const r of rows.values()) r.control.dispose();
        enabled.dispose();
        parts.audio?.dispose();
        parts.target?.dispose();
        parts.surface?.dispose();
      },
    };
    for (const row of rows.values()) {
      renderBindline(state, node, row);
      if (row.spec.type === 'node') syncNodeRef(state, node, row);
    }
    syncAssets(state, true);
    syncFxHint(state);
    syncPalet(node);
    tick();
  }

  /**
   * Palet bölümü (palet-model.js): üstte renk şeridi (c1..c<count> hücreleri), grup içinde `mix`, `count`, ön ayar seçici
   * ("Özel": renkler hiçbir ön ayara uymuyorsa), `c1..c<count>` renk satırları (count dışı gizli, veri silinmez), diğerleri
   * (`eslestir`). `section(keys)` satırları kurar ve `rows`'a yazar.
   */
  function buildPaletSection(node, keys, section) {
    const colorKeys = keys.filter((k) => /^c\d+$/.test(k));
    const lead = keys.filter((k) => k === 'mix' || k === 'count');
    const rest = keys.filter((k) => !colorKeys.includes(k) && !lead.includes(k));
    const cells = Array.from({ length: config.palette.maxColors }, () => el('i', { className: 'st-palstrip-cell' }));
    const strip = el('div', { className: 'st-palstrip', role: 'img', 'aria-label': 'Palet renkleri' }, ...cells);
    const preset = createSelect({
      label: 'Ön ayar',
      options: presetOptions(),
      value: CUSTOM_PRESET,
      onCommit: (id) => {
        if (id === CUSTOM_PRESET) return;
        const cmd = presetCommand(node.id, id);
        if (cmd) dispatch(cmd, 'Ön ayar uygulanamadı');
      },
    });
    const presetRow = el('div', { className: 'st-param', dataset: { param: 'onAyar', kind: 'preset' } }, el('span', { className: 'lab', textContent: 'Ön ayar' }), el('div', { className: 'st-param-control' }, preset.element));
    const head = section(lead).filter(Boolean);
    const colors = section(colorKeys);
    const tail = section(rest).filter(Boolean);
    const group = buildGroup('temel', 'Palet', [...head, presetRow, ...colors.filter(Boolean), ...tail]);
    return { strip, group, cells, preset, colorKeys, colorEls: colors, sig: '', colorSig: '' };
  }

  /** Palet görünümünü eşitler: şerit hücreleri, ön ayar seçimi, count dışı satırların gizlenmesi (yalnız değişince DOM'a yazar). */
  function syncPalet(node) {
    const p = view?.parts.palet;
    if (!p) return;
    const colors = activeColors(node.params);
    const sig = colors.join(',');
    if (sig !== p.sig) {
      p.sig = sig;
      p.cells.forEach((cell, i) => {
        cell.hidden = i >= colors.length;
        cell.style.background = colors[i] ?? '';
      });
      p.preset.set(matchPreset(node.params));
    }
    p.colorEls.forEach((elm, i) => {
      if (!elm) return;
      const hide = !slotVisible(node.params, i);
      if (elm.hidden !== hide) elm.hidden = hide;
    });
  }

  function syncFxHint(state) {
    const hint = view?.fxHint;
    if (!hint) return;
    const text = fxLimitHint(state, config.fx?.maxActive, registry) ?? '';
    if (hint.textContent !== text) hint.textContent = text;
    hint.hidden = text === '';
  }

  // --- eşitleme ---------------------------------------------------------------------------------------------------

  /** Katman seçiliyse katman görünümünü kurar/eşitler; true: katman görünümü aktif (düğüm eşitlemesi atlanır). */
  function syncLayer() {
    const lid = visionModel?.selected?.() ?? null;
    if (!lid) return false;
    if (layerView?.id !== lid) {
      closeMenu();
      view?.dispose();
      view = null;
      layerView?.dispose();
      layerView = createVisionInspector({ visionModel, config, id: lid });
      element.replaceChildren(layerView.element);
      element.dataset.node = '';
      element.dataset.layer = lid;
    } else layerView.sync();
    return true;
  }

  /** Yüzey seçiliyse yüzey görünümünü kurar/eşitler; true: yüzey görünümü aktif (düğüm eşitlemesi atlanır). */
  function syncSurface(state) {
    const sid = selection.getSurface?.() ?? null;
    if (!sid || !(state.surfaces ?? []).some((x) => x.id === sid)) return false;
    if (surfaceView?.id !== sid) {
      closeMenu();
      view?.dispose();
      view = null;
      surfaceView?.dispose();
      setPattern(null); // başka yüzeye geçişte önceki yüzeyin test deseni kapanır
      surfaceView = createSurfaceInspector({ store, config, id: sid, platform, testPattern });
      element.replaceChildren(surfaceView.element);
      element.dataset.node = '';
      element.dataset.surface = sid;
    } else surfaceView.sync(state);
    return true;
  }

  function sync(state, force = false) {
    if (syncSurface(state)) return;
    if (surfaceView) {
      surfaceView.dispose();
      surfaceView = null;
      setPattern(null); // yüzey görünümünden çıkış: projektördeki test deseni kapanır (hizalama görünümü F20b2'de desen tutar)
      delete element.dataset.surface;
      force = true;
    }
    if (syncLayer()) return;
    if (layerView) {
      layerView.dispose();
      layerView = null;
      delete element.dataset.layer;
      force = true;
    }
    const id = selection.get();
    const node = id ? own(state.nodes, id) : undefined;
    if (force || !view !== !node || (node && (view.id !== node.id || view.type !== node.type))) {
      build(state);
      return;
    }
    if (!node) return;
    if (view.name.textContent !== node.name) view.name.textContent = node.name;
    view.enabled.set(node.enabled);
    for (const row of view.rows.values()) {
      if (row.spec.type === 'asset') continue; // varlık satırı syncAssets'te (tablo + durum + ilerleme birlikte)
      if (row.spec.type === 'node') {
        syncNodeRef(state, node, row);
        continue;
      }
      row.control.set(node.params[row.key]);
      renderBindline(state, node, row);
    }
    syncAssets(state, true);
    syncFxHint(state);
    syncPalet(node);
    view.parts.target?.sync(state);
    view.parts.surface?.sync(state);
    menu?.refresh(state);
  }

  /** Varlık satırları: değer + künye tablosu + render durumu + içe aktarma ilerlemesi. `force` yoksa yalnız revizyon değişince. */
  function syncAssets(state, force = false) {
    if (!view) return;
    const rev = `${assetsView?.revision ?? 0}:${importer?.revision ?? 0}`;
    if (!force && rev === view.assetRev) return;
    view.assetRev = rev;
    const node = own(state.nodes, view.id);
    if (!node) return;
    for (const row of view.rows.values()) {
      if (row.spec.type !== 'asset') continue;
      row.control.update({
        value: node.params[row.key],
        table: state.assets,
        status: assetsView?.status?.(view.id) ?? null,
        pending: importer?.pending?.(view.id, row.key) ?? null,
      });
    }
  }

  /** UI saati: bağlı satırların çözülmüş değeri ve seviye çubukları, sinyal çıkışları. */
  function tick() {
    if (!view) return;
    if (!view.actions && commands?.supports) {
      // Örnek sonradan hazır olduysa (varlık yüklendi) düğmeler geç kurulur
      const node = own(store.state.nodes, view.id);
      const late = node ? buildActions(node) : null;
      if (late) {
        view.actions = late;
        view.enabledRow.after(late.element);
      }
    }
    view.actions?.sync();
    syncAssets(store.state);
    if (bodySources?.status) {
      // beden kaynağı durumu (ucuz arama): yalnız değişince satır eşitlenir
      const st = bodySources.status(view.id) ?? null;
      for (const row of view.rows.values()) {
        if (row.spec.type !== 'node' || row.status === st) continue;
        const node = own(store.state.nodes, view.id);
        if (node) syncNodeRef(store.state, node, row);
      }
    }
    if (!signals) return;
    let resolved = null;
    let resolvedRead = false;
    for (const row of view.rows.values()) {
      if (!row.conn) continue;
      if (!resolvedRead) {
        resolved = signals.resolved(view.id);
        resolvedRead = true;
      }
      row.control.setLive(resolved ? resolved[row.key] : null);
      if (row.meter) {
        const outs = signals.outputs(row.conn.from.node);
        const w = `${(outputLevel(outs ? outs[row.conn.from.output] : NaN, row.meter.out) * 100).toFixed(1)}%`;
        if (w !== row.meterW) row.meter.bar.style.width = row.meterW = w;
      }
    }
    const outputs = view.parts.outputs;
    if (outputs) {
      const outs = signals.outputs(view.id);
      for (const it of outputs.items) {
        const v = outs ? outs[it.key] : NaN;
        const text = typeof v === 'number' && Number.isFinite(v) ? formatValue({ type: 'number', min: it.out.min, max: it.out.max }, v, settings) : '—';
        if (text !== it.text) it.value.textContent = it.text = text;
        const w = `${(outputLevel(v, it.out) * 100).toFixed(1)}%`;
        if (w !== it.width) it.bar.style.width = it.width = w;
      }
    }
  }

  // --- bağlama menüsü ---------------------------------------------------------------------------------------------

  function focusBindControl(key) {
    const row = view?.rows.get(key);
    const target = row?.bindline?.querySelector('button');
    target?.focus();
  }

  function closeMenu() {
    if (!menu) return;
    const m = menu;
    menu = null;
    quietClose = true;
    try {
      m.close('closed');
    } finally {
      quietClose = false;
    }
  }

  function openMenu(key) {
    if (!view) return;
    const row = view.rows.get(key);
    if (!row) return;
    closeMenu();
    const nodeId = view.id;
    const m = createBindMenu({
      store,
      nodeId,
      param: key,
      spec: row.spec,
      label: row.label,
      config,
      settings,
      onClose: () => {
        if (menu === m) menu = null;
        if (!quietClose && view?.id === nodeId) focusBindControl(key);
      },
    });
    menu = m;
    row.element.after(m.element);
    m.focus();
  }

  /** "Palete bağla" listesi (bind/palette-menu.js): satırın altında açılır; menü yuvasını bağlama menüsüyle paylaşır. */
  function openPaletteMenu(key) {
    if (!view) return;
    const row = view.rows.get(key);
    if (!row) return;
    closeMenu();
    const nodeId = view.id;
    const m = createPaletteMenu({
      store,
      nodeId,
      param: key,
      label: row.label,
      config,
      onClose: () => {
        if (menu === m) menu = null;
        if (!quietClose && view?.id === nodeId) focusBindControl(key);
      },
    });
    if (m.empty) return;
    menu = m;
    row.element.after(m.element);
    m.focus();
  }

  // --- abonelikler ------------------------------------------------------------------------------------------------

  disposers.push(store.subscribe(({ state, origin }) => {
    if (curPattern() !== null) setPattern(origin === 'load' ? null : reconcileTestPattern(curPattern(), state));
    sync(state, origin === 'load');
  }));
  // Test deseni başka yerden (Yüzeyler görünümü T) değişince yüzey bölümündeki düğme durumu eşitlenir
  const unpat = surfaceTools?.subscribeTestPattern?.(() => surfaceView?.sync(store.state));
  if (typeof unpat === 'function') disposers.push(unpat);
  const unsel = selection.subscribe(() => {
    // Karşılıklı dışlama: yüzey ↔ Vision katmanı seçimi (vision.js katman ↔ düğüm için aynısını yapar)
    if (selection.getSurface?.() && visionModel?.selected?.()) visionModel.select(null);
    sync(store.state);
  });
  if (typeof unsel === 'function') disposers.push(unsel);
  if (ui && typeof ui.tick === 'function') {
    const untick = ui.tick(tick);
    if (typeof untick === 'function') disposers.push(untick);
  }
  if (visionModel?.subscribe) {
    disposers.push(visionModel.subscribe(() => {
      if (visionModel.selected?.() && selection.getSurface?.()) selection.setSurface(null);
      sync(store.state);
    }));
  }
  sync(store.state, true);

  return {
    element,
    /** Panel görünür oldu (dockview): durumu yeniden eşitler. */
    onShow() {
      sync(store.state);
      tick();
    },
    dispose() {
      for (const d of disposers.splice(0)) d();
      closeMenu();
      view?.dispose();
      view = null;
      layerView?.dispose();
      layerView = null;
      surfaceView?.dispose();
      surfaceView = null;
      setPattern(null);
      element.replaceChildren();
    },
  };
}
