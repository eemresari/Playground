// app.js: uygulama çerçevesi (F6 T2). Tasarım: Sahne görünümü A · Üç panel + Önizleme 1 (docs/design/README.md).
// Üst çubuk (Playground · proje adı · kirli "•"; Projektör ve Ses durum ışıkları; kısa durum iletisi), dock kökü
// (dockview-core 8.11.0, ADR-0015), panellerin kaydı, tek UI saati (`ui.tick`, config.ui.liveHz) ve seçim.
// Kapsam dışı (F6-plan): görünüm segmenti, Tetikle/Karart, Kamera/Maske/Kumanda ışıkları, açılır (popout) paneller.
//
// Paneller arası sözleşme (F6-plan §1): her panel fabrikası
//   createXPanel({ store, registry, selection, signals, commands, config, platform, ui, ... }) → { element, dispose(), onShow?() }
// `ui`: { tick(fn) → bırak } (canlı güncellemeler panelin kendi requestAnimationFrame'i yerine buradan).
// T2 ekleri (yalnız kendi panelleri okur): canvas, render ({ frames }), projector (window.studio.projector yüzü).
// Viewport (`onizleme`) ve projektör kartı (`projektor`) burada kurulur; diğerleri `panels` ile verilir (main.js).
//
// Config (T6 src/config.js'e taşır): config.ui.layout (layout.js), config.ui.liveHz, config.ui.statsWindow,
// config.ui.statusMs, config.ui.appTitle, config.ui.titleSeparator, config.ui.viewport.statsMs.
import * as dockviewNs from 'dockview-core/dist/dockview-core.js';
import { el, setAttr, setText } from './dom.js';
import { createSelection } from './selection.js';
import {
  CORE_PANELS, PANEL_IDS, PANEL_TITLES, PIN_KEYS, defaultLayoutPlan, defaultPins, loadLayout, sanitizePins, saveLayout,
  wrapLayout,
} from './layout.js';
import { createViewportPanel } from './panels/viewport.js';
import { createProjectorPanel } from './panels/projector.js';
import { createSettingsDialog } from './settings-dialog.js';

// dockview-core 8.11.0'da CSS yalnız UMD girişinde (JS ile <style> enjekte eder; T0 spike A). UMD, ESM içe
// aktarımında adları ya kökte ya `default` altında verir.
const { createDockview } = dockviewNs.createDockview ? dockviewNs : dockviewNs.default;

/** Dock tema sınıfı (dock.css, T1). */
export const DOCK_THEME_CLASS = 'dockview-theme-playground';

/**
 * Sıralı örneklerin p-yüzdeliği (yakın sıra). Boşsa 0.
 * @param {number[]} samples
 * @param {number} p 0..1
 */
export function percentile(samples, p) {
  if (!samples.length) return 0;
  const s = [...samples].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))];
}

/**
 * Tek UI saati: tek requestAnimationFrame döngüsü, abonelere en çok `hz` kez/s. Her turun süresi ölçülür
 * (son `statsWindow` tur; `stats().p95Ms`, K16 bütçesi). Ortam işlevleri enjekte edilebilir (Node'da sınanır).
 * @param {{ hz: number, statsWindow: number, now?: () => number, request?: (cb: (t: number) => void) => number,
 *   cancel?: (id: number) => void }} o
 */
export function createUiClock({
  hz,
  statsWindow,
  now = () => globalThis.performance.now(),
  request = (cb) => globalThis.requestAnimationFrame(cb),
  cancel = (id) => globalThis.cancelAnimationFrame(id),
}) {
  const interval = 1000 / hz;
  const subs = new Set();
  const samples = [];
  let raf = 0;
  let last = -Infinity;
  let ticks = 0;
  let disposed = false;

  function run(t) {
    raf = 0;
    if (disposed) return;
    if (t - last >= interval - 1) {
      // rAF zaman damgası titrer; 1 ms pay hz'yi ekran tazelemesinin tam katında tutar
      last = t;
      ticks++;
      const t0 = now();
      for (const fn of [...subs]) {
        try {
          fn(t);
        } catch (err) {
          console.error('[studio] UI saati aboneliği hata verdi:', err);
        }
      }
      samples.push(now() - t0);
      if (samples.length > statsWindow) samples.shift();
    }
    if (subs.size) raf = request(run);
  }

  return {
    /**
     * Aboneyi ekler (`fn(nowMs)`), döngü gerekiyorsa başlar.
     * @returns {() => void} aboneliği kaldırır
     */
    tick(fn) {
      subs.add(fn);
      if (!raf && !disposed) raf = request(run);
      return () => {
        subs.delete(fn);
      };
    },
    /** { p95Ms, ticks, subscribers } */
    stats: () => ({ p95Ms: percentile(samples, 0.95), ticks, subscribers: subs.size }),
    dispose() {
      disposed = true;
      if (raf) cancel(raf);
      raf = 0;
      subs.clear();
    },
  };
}

/** Ses sağlayıcısı durumu → ışık sınıfı. */
export function audioLight(status) {
  if (status === 'running') return 'ok';
  if (status === 'starting') return 'warn';
  if (status === 'denied' || status === 'error') return 'danger';
  return 'off';
}

const AUDIO_TEXT = { off: 'kapalı', starting: 'başlıyor', running: 'çalışıyor', denied: 'izin verilmedi', error: 'hata' };

/**
 * Uygulama çerçevesini kurar.
 * @param {object} o
 * @param {HTMLElement} o.root uygulama kökü (#app)
 * @param {object} o.store ADR-0017 store
 * @param {object} o.config platform config
 * @param {Record<string, Function>} o.commands kullanıcı komutları (main.js)
 * @param {object} o.platform platform adaptörü (settings, notify…)
 * @param {{ resolved(id: string): object|null, outputs(id: string): object|null }} [o.signals] köprünün salt okunur görünümü
 * @param {HTMLCanvasElement} o.canvas önizleme canvas'ı (renderer'a verilmiş olan)
 * @param {{ readonly frames: number }} [o.render] renderer (kare sayacı)
 * @param {object | (() => object|null)} [o.projector] window.studio.projector yüzü (open, close, connected, message, size?)
 * @param {{ get(): boolean, toggle(): boolean, subscribe(fn: (on: boolean) => void): () => void }} [o.blackout] F9 T37: render çekirdeğinin
 *   karartma yüzü (Projektör kartı `deps.blackout`; önizleme üstünde KARARTMA rozeti, önizleme kendisi karartılmaz)
 * @param {{ status: string, subscribe(fn: Function): () => void }} [o.audio] ses sağlayıcısı (ışık için)
 * @param {Partial<Record<'onizleme'|'sahne'|'sinyaller'|'inspector', (deps: object) => { element: HTMLElement, dispose(): void,
 *   onShow?(): void }>>} [o.panels] T3 panel fabrikaları
 * @param {{ get(): string|null, set(id: string|null): boolean, subscribe(fn: Function): () => void, dispose?(): void }}
 *   [o.selection] verilmezse burada kurulur
 * @param {object} [o.visionModel] F8b1: ui/vision-model.js örneği (paneller `deps.visionModel`)
 * @param {{ element: HTMLElement, setView: Function, tick: Function, stats: Function }} [o.overlay] F8b1: 2B overlay (viewport `deps.overlay.element`)
 * @param {() => object} [o.visionStats] F8b1: vision.stats() (Vision paneli alt metni; salt okunur)
 * @param {{ element: HTMLDialogElement, open(opener?: HTMLElement|null): void, close(): void, isOpen(): boolean, dispose(): void }} [o.setupWizard]
 *   F8b2: kurulum sihirbazı (ui/setup/wizard.js; main.js kurar). Üst çubukta "Kurulum" düğmesi açar; `deps.setupWizard` olarak paneller de görür.
 */
export function mountApp({
  root,
  store,
  config,
  commands,
  platform,
  signals = null,
  canvas,
  render = null,
  projector = null,
  blackout = null,
  audio = null,
  panels = {},
  selection: givenSelection = null,
  visionModel = null,
  overlay = null,
  visionStats = null,
  setupWizard = null,
}) {
  const ui = config.ui;
  const L = ui.layout;
  const disposers = [];
  const selection = givenSelection ?? createSelection({ store });
  if (!givenSelection) disposers.push(() => selection.dispose());
  const clock = createUiClock({ hz: ui.liveHz, statsWindow: ui.statsWindow });
  const uiApi = Object.freeze({ tick: (fn) => clock.tick(fn) });
  const getProjector = () => (typeof projector === 'function' ? projector() : projector);

  // --- üst çubuk ----------------------------------------------------------------------------------------------------
  const projectName = el('span', { className: 'app-project' });
  const dirtyMark = el('span', { className: 'app-dirty', textContent: '•', title: 'Kaydedilmemiş değişiklik', hidden: true });
  const statusMsg = el('span', { className: 'app-message', role: 'status', 'aria-live': 'polite' });
  const light = (name) => {
    const led = el('i', { className: 'st-led off', 'aria-hidden': 'true' });
    const node = el('span', { className: 'st-status', dataset: { light: name } }, led, name === 'projektor' ? 'Projektör' : 'Ses');
    return { node, led };
  };
  const projLight = light('projektor');
  const audioLightEl = light('ses');
  // Ayarlar (F8b1 T22): Görünüm › Vision paneli düzeni; yalnız Vision modeli verilmişse
  const settingsDialog = visionModel ? createSettingsDialog({ visionModel, config }) : null;
  const settingsBtn = settingsDialog
    ? el('button', { type: 'button', className: 'btn app-settings', textContent: 'Ayarlar', 'aria-haspopup': 'dialog', onclick: () => settingsDialog.open(settingsBtn) })
    : null;
  // Kurulum (F8b2 T25a): sihirbazı açar; kendiliğinden açılmaz
  const setupBtn = setupWizard
    ? el('button', { type: 'button', className: 'btn app-setup', textContent: 'Kurulum', 'aria-haspopup': 'dialog', onclick: () => setupWizard.open(setupBtn) })
    : null;
  const bar = el(
    'header',
    { className: 'app-bar' },
    el('div', { className: 'app-brand' }, el('span', { className: 'app-title', textContent: ui.appTitle }), versionTag(), projectName, dirtyMark),
    el('div', { className: 'app-spacer', style: 'flex:1 1 0' }),
    statusMsg,
    setupBtn,
    settingsBtn,
    el('div', { className: 'app-lights', role: 'group', 'aria-label': 'Durum' }, projLight.node, audioLightEl.node),
  );
  // Düzen için en az satır içi stil: dock kalan yüksekliği doldurur (dockview kapsayıcısının boyutu olmalı).
  const dockHost = el('div', { className: 'app-dock', style: 'position:relative;flex:1 1 auto;min-height:0' });
  root.classList.add('app');
  root.style.display = 'flex';
  root.style.flexDirection = 'column';
  root.replaceChildren(...[bar, dockHost, settingsDialog?.element, setupWizard?.element].filter(Boolean));
  if (settingsDialog) disposers.push(() => settingsDialog.dispose());
  if (setupWizard) disposers.push(() => setupWizard.dispose());

  let dirty = false;
  function syncTitle(state = store.state) {
    setText(projectName, state.meta.name);
    const title = `${state.meta.name}${ui.titleSeparator}${ui.appTitle}`;
    if (document.title !== title) document.title = title;
  }
  disposers.push(store.subscribe(({ state }) => syncTitle(state)));
  syncTitle();

  let statusTimer = 0;
  function status(msg, level = 'info') {
    setText(statusMsg, msg);
    statusMsg.dataset.level = level;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => setText(statusMsg, ''), ui.statusMs);
  }
  disposers.push(() => clearTimeout(statusTimer));

  function setLight(l, cls, label) {
    setAttr(l.led, 'class', `st-led ${cls === 'ok' ? '' : cls}`.trim());
    setAttr(l.node, 'title', label);
    l.node.dataset.state = cls;
  }
  function syncLights() {
    const p = getProjector();
    if (p?.connected) setLight(projLight, 'ok', 'Projektör: bağlı');
    else if (p?.message) setLight(projLight, 'warn', `Projektör: ${p.message}`);
    else setLight(projLight, 'off', 'Projektör: kapalı');
    const s = audio?.status ?? 'off';
    setLight(audioLightEl, audioLight(s), `Ses: ${AUDIO_TEXT[s] ?? s}`);
  }
  disposers.push(clock.tick(syncLights)); // projektör durumu yoklamayla değişir (aboneliği yok)
  if (audio?.subscribe) disposers.push(audio.subscribe(syncLights));
  syncLights();

  // --- paneller -------------------------------------------------------------------------------------------------------
  // Çıktı çözünürlüğü (Sahne alt bilgisi "Çıktı · Projektör W×H"): bağlıysa projektör, değilse sanal boyut.
  const output = Object.freeze({
    size() {
      const p = getProjector();
      const s = p?.connected && typeof p.size === 'function' ? p.size() : null;
      return s ? { width: s.w, height: s.h } : { width: config.output.virtualWidth, height: config.output.virtualHeight };
    },
  });
  const deps = Object.freeze({
    store,
    registry: store.registry,
    selection,
    signals,
    commands,
    config,
    platform,
    ui: uiApi,
    canvas,
    render,
    projector: getProjector,
    blackout,
    audio,
    inputs: Object.freeze({ audio }), // Inspector: ses kaynağı segmenti (ADR-0019 §3)
    output,
    visionModel,
    overlay,
    visionStats,
    setupWizard,
  });
  // KARARTMA rozeti (F9 T37, K61): önizleme paneline eklenir; önizleme içeriği karartılmaz. Stil T38'de.
  const blackoutBadges = new Set();
  const syncBadge = (b, on) => {
    if (b.hidden !== !on) b.hidden = !on;
    setText(b, on ? 'KARARTMA' : '');
  };
  if (blackout?.subscribe) {
    disposers.push(blackout.subscribe((on) => blackoutBadges.forEach((b) => syncBadge(b, on))));
  }

  /** Kurulu panel örnekleri (kimlik → örnek): kısayollar (F2 → sahne.startRename) için. */
  const instances = new Map();
  const factories = {
    onizleme: panels.onizleme ?? createViewportPanel, // F9b-1: main.js `dropRouter`'ı sarar
    projektor: createProjectorPanel,
    sahne: panels.sahne,
    sinyaller: panels.sinyaller,
    inspector: panels.inspector,
  };

  /** Dockview içerik oluşturucusu: panel modülünü sarar; kutuya `data-panel` (e2e seçici sözleşmesi). */
  function createComponent({ id, name }) {
    const host = el('div', {
      className: 'pg-panel',
      dataset: { panel: name },
      style: 'height:100%;min-height:0;display:flex;flex-direction:column',
    });
    let inst = null;
    const factory = factories[name];
    if (factory) {
      try {
        inst = factory(deps);
        instances.set(name, inst);
        inst.element.style.flex ||= '1 1 auto';
        inst.element.style.minHeight ||= '0';
        host.append(inst.element);
        if (name === 'onizleme' && blackout) {
          const badge = el('span', { className: 'blackout-badge', role: 'status', 'aria-live': 'polite', hidden: true });
          syncBadge(badge, blackout.get());
          blackoutBadges.add(badge);
          badge.dataset.owner = id;
          host.style.position ||= 'relative';
          host.append(badge);
        }
      } catch (err) {
        console.error(`[studio] panel kurulamadı: ${name}`, err);
        host.append(el('p', { className: 'pg-panel-error', textContent: `Panel açılamadı: ${err?.message ?? err}` }));
      }
    } else if (!PANEL_IDS.includes(name)) {
      console.warn(`[studio] bilinmeyen panel: ${name} (${id})`);
    }
    return {
      element: host,
      init() {},
      onShow: () => inst?.onShow?.(),
      dispose() {
        try {
          inst?.dispose();
        } catch (err) {
          console.error(`[studio] panel bırakılamadı: ${name}`, err);
        }
        if (instances.get(name) === inst) instances.delete(name);
        for (const b of blackoutBadges) if (b.dataset.owner === id) blackoutBadges.delete(b);
        inst = null;
      },
    };
  }

  /** Sekme: yalnız başlık, kapatma düğmesi yok (çekirdek paneller kapatılamaz). */
  function createTabComponent() {
    const label = el('span', { className: 'pg-tab-title' });
    const element = el('div', { className: 'pg-tab' }, label);
    return {
      element,
      init(params) {
        setText(label, params.title ?? PANEL_TITLES[params.api?.id] ?? '');
      },
    };
  }

  const dock = createDockview(dockHost, {
    theme: { name: 'playground', className: DOCK_THEME_CLASS, colorScheme: 'dark', gap: L.gap },
    createComponent,
    createTabComponent,
    defaultTabComponent: 'pg-tab',
    // Popout F6a kapsamı dışında (ADR-0015 "doğrulanacak"); sağ tık menüsü verilmez → kapat/popout yok.
    announcements: false, // dockview'un İngilizce ekran okuyucu duyuruları; Türkçe karşılık F6a'da yok
    // Kapsayıcı boyutu burada izlenir (aşağıdaki ResizeObserver): dockview oranlı ölçekler, yan paneller pencereyle
    // küçülürdü; biz yeniden boyutlandırmada yan sütunları ve şeridi sabit tutarız (pinBoxes).
    disableAutoResizing: true,
  });

  // --- sabit kutular ---------------------------------------------------------------------------------------------------
  // Grup api.width/height görünen kutudur; setSize ise gap payını da içeren boyutu yazar (pay = setSize − kutu).
  // Pay gruba/eksene göre önbelleğe alınır: sabitleme genelde tek setSize'tır. Ölçüm ve yazım aynı görevde (boyama yok).
  const shares = new Map();
  /** Bir PIN_KEYS anahtarının grubu: yalnız ızgaradaki, Önizleme'yi içermeyen grup (yoksa null). */
  function pinGroup(key) {
    const [id] = key.split('.');
    const g = dock.getPanel(id)?.group;
    if (!g || g.api.location?.type !== 'grid') return null;
    if (g.panels?.some((p) => p.id === 'onizleme')) return null;
    return g;
  }
  function currentPins() {
    const out = {};
    for (const key of PIN_KEYS) {
      const g = pinGroup(key);
      if (g) out[key] = g.api[key.split('.')[1]];
    }
    return out;
  }
  function pinBoxes(pins) {
    if (!pins) return;
    const done = new Set();
    for (const key of PIN_KEYS) {
      const target = pins[key];
      const g = pinGroup(key);
      const axis = key.split('.')[1];
      if (!g || !(target > 0) || done.has(`${g.id}.${axis}`)) continue;
      done.add(`${g.id}.${axis}`);
      const shareKey = `${g.id}.${axis}`;
      // En çok L.pinMaxTries deneme: en küçük/en büyük sınırındaki grup hedefe ulaşamaz, döngü yine biter.
      for (let i = 0; i < L.pinMaxTries && Math.abs(g.api[axis] - target) >= L.pinTolerancePx; i++) {
        const x = target + (shares.get(shareKey) ?? 0);
        g.api.setSize({ [axis]: x });
        // Yazılan boyut grubun en küçük/en büyük sınırına kırpılmış olabilir: pay kırpılmış değerden hesaplanır
        const lo = axis === 'width' ? g.minimumWidth : g.minimumHeight;
        const hi = axis === 'width' ? g.maximumWidth : g.maximumHeight;
        const applied = Math.min(Number.isFinite(hi) ? hi : Infinity, Math.max(Number.isFinite(lo) ? lo : 0, x));
        shares.set(shareKey, applied - g.api[axis]);
      }
    }
  }

  function applyDefault() {
    const plan = defaultLayoutPlan(L);
    for (const p of plan.panels) dock.addPanel(p);
    pinBoxes(defaultPins(L));
    dock.getPanel('onizleme')?.api.setActive();
  }

  const missingCore = () => CORE_PANELS.filter((id) => !dock.getPanel(id));
  const persistLayout = () => saveLayout(platform?.settings, L, dock.toJSON(), currentPins());

  let restoring = false;
  function resetLayout({ persist = true } = {}) {
    restoring = true;
    try {
      dock.clear();
      applyDefault();
    } finally {
      restoring = false;
    }
    if (persist) persistLayout();
    return { ok: true };
  }

  // Kapsayıcı boyutu: dockview'a elle bildirilir; yan sütunlar ve şerit önceki kutularını korur (Önizleme esner).
  let hostW = 0;
  let hostH = 0;
  function relayout(w, h, force = false) {
    if (!(w > 0 && h > 0)) return;
    if (!force && w === hostW && h === hostH) return;
    const pins = hostW > 0 ? currentPins() : null;
    hostW = w;
    hostH = h;
    dock.layout(w, h, true);
    pinBoxes(pins);
  }
  // dockview'un kök öğesi (tema sınıflı, dolgulu; dockview kendi gözlemcisinde de bunun contentRect'ini kullanır)
  const dockEl = dockHost.firstElementChild ?? dockHost;
  {
    // İçerik kutusu (ResizeObserver contentRect ile aynı ölçü: dolgu hariç)
    const cs = getComputedStyle(dockEl);
    const w = dockEl.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const h = dockEl.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    relayout(Math.round(w), Math.round(h), true);
  }
  const ro = new ResizeObserver((entries) => {
    const box = entries[entries.length - 1].contentRect;
    relayout(Math.round(box.width), Math.round(box.height));
  });
  ro.observe(dockEl);
  disposers.push(() => ro.disconnect());

  // Açılış: kayıtlı düzen ya da varsayılan. Bozuk kayıt → varsayılan + tek uyarı (K10).
  {
    const { layout, warning } = loadLayout(platform?.settings, L);
    let warn = warning;
    if (layout) {
      restoring = true;
      try {
        dock.fromJSON(layout.dock);
        if (missingCore().length) warn = `kayıtlı panel düzeni eksik (${missingCore().join(', ')})`;
        else pinBoxes(sanitizePins(layout.pins));
      } catch (err) {
        warn = `kayıtlı panel düzeni açılamadı (${err?.message ?? err})`;
      } finally {
        restoring = false;
      }
      if (warn) resetLayout({ persist: false });
    } else resetLayout({ persist: false });
    if (warn) console.warn(`[studio] ${warn}; varsayılan düzen kullanıldı.`);
  }

  // Kalıcılık: düzen değişince gecikmeli yazılır. Çekirdek panel herhangi bir yoldan kaybolursa düzen sıfırlanır.
  let saveTimer = 0;
  const layoutSub = dock.onDidLayoutChange(() => {
    if (restoring) return;
    if (missingCore().length) {
      console.warn(`[studio] çekirdek panel kapatılamaz (${missingCore().join(', ')}); düzen sıfırlandı.`);
      queueMicrotask(() => resetLayout());
      return;
    }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persistLayout, L.saveDelayMs);
  });
  disposers.push(() => {
    layoutSub.dispose();
    clearTimeout(saveTimer);
  });

  return {
    /** dockview api (teşhis ve e2e: panel taşıma). */
    dock,
    /** Kurulu panel örneği (`sahne`, `inspector`…) ya da null. */
    panel: (id) => instances.get(id) ?? null,
    selection,
    ui: uiApi,
    /** Kısa durum iletisi (üst çubuk; config.ui.statusMs sonra silinir). */
    status,
    /** Kaydedilmemiş değişiklik işareti (T5 dirty.js'ten main.js bildirir). */
    setDirty(value) {
      dirty = Boolean(value);
      if (dirtyMark.hidden !== !dirty) dirtyMark.hidden = !dirty;
      root.dataset.dirty = dirty ? '1' : '0';
    },
    get dirty() {
      return dirty;
    },
    /** "Düzeni sıfırla": varsayılan düzen kurulur ve kaydedilir. */
    resetLayout: () => resetLayout(),
    /** Geçerli düzen (kalıcı kayıt zarfı biçiminde). */
    layout: () => wrapLayout(dock.toJSON(), L, currentPins()),
    /** UI saati ölçümü: { p95Ms, ticks, subscribers }. */
    stats: () => clock.stats(),
    dispose() {
      for (const d of disposers.splice(0)) d();
      clock.dispose();
      dock.dispose();
      root.replaceChildren();
    },
  };
}

/** Sürüm etiketi (vite.config.js `__STUDIO_VERSION__`: { version, rev, at }); derleme dışı ortamda (Vitest/node) boş. */
function versionTag() {
  const v = typeof __STUDIO_VERSION__ !== 'undefined' ? __STUDIO_VERSION__ : null;
  if (!v) return null;
  const short = `v${v.version}${v.rev ? ` · ${v.rev}` : ''}`;
  return el('span', { className: 'app-version', textContent: short, title: `Sürüm ${v.version}${v.rev ? ` (${v.rev})` : ''}, derleme ${v.at}`, dataset: { version: v.version } });
}
