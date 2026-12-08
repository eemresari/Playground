// app.js: uygulama çerçevesi (F6 T2). Tasarım: Sahne görünümü A · Üç panel + Önizleme 1 (docs/design/README.md).
// Üst çubuk (Playground · proje adı · kirli "•"; Projektör çipi (açılır kart, F12b T6) ve Ses ışığı; kısa durum iletisi), solda 48 px rail
// (dockview dışı; F12b T3, ADR-0032: Sahne/Kütüphane/Vision bölümlerini açar-katlar, Kurulum/Ayarlar diyalog açar),
// dock kökü (dockview-core 8.11.0, ADR-0015), panellerin kaydı, tek UI saati (`ui.tick`, config.ui.liveHz) ve seçim.
// Kapsam dışı (F6-plan): görünüm segmenti, Tetikle/Karart, Kamera/Maske/Kumanda ışıkları, açılır (popout) paneller.
//
// Paneller arası sözleşme (F6-plan §1): her panel fabrikası
//   createXPanel({ store, registry, selection, signals, commands, config, platform, ui, ... }) → { element, dispose(), onShow?() }
// `ui`: { tick(fn) → bırak } (canlı güncellemeler panelin kendi requestAnimationFrame'i yerine buradan).
// T2 ekleri (yalnız kendi panelleri okur): canvas, render ({ frames }), projector (window.studio.projector yüzü).
// Viewport (`onizleme`) burada kurulur; diğerleri `panels` ile verilir (main.js). Projektör kartı artık dock paneli değil:
// `projectorCard` (dock dışı örnek; elemanı üst çubuk çipinin açılır kartında durur).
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
import { createProjectorChip, createProjectorPanel } from './panels/projector.js';
import { createSettingsDialog } from './settings-dialog.js';
import { createWorkspaceModel } from './workspace-model.js';
import { addOperator } from './panels/library.js';
import { createPalette, createShortcutCard, paletteItems } from './palette.js';
import { SHORTCUT_HELP, detectMac } from './shortcuts.js';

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
 *   F8b2: kurulum sihirbazı (ui/setup/wizard.js; main.js kurar). Rail'deki "Kurulum" düğmesi açar; `deps.setupWizard` olarak paneller de görür.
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
    const node = el('span', { className: 'st-status', dataset: { light: name } }, led, 'Ses');
    return { node, led };
  };
  const projChip = createProjectorChip({ projector: getProjector, blackout });
  disposers.push(() => projChip.dispose());
  const audioLightEl = light('ses');
  // Ayarlar (F8b1 T22): Görünüm › Vision paneli düzeni; yalnız Vision modeli verilmişse
  const settingsDialog = visionModel ? createSettingsDialog({ visionModel, config }) : null;
  const bar = el(
    'header',
    { className: 'app-bar' },
    el('div', { className: 'app-brand' }, el('span', { className: 'app-title', textContent: ui.appTitle }), versionTag(), projectName, dirtyMark),
    el('div', { className: 'app-spacer', style: 'flex:1 1 0' }),
    statusMsg,
    projChip.element,
    el('div', { className: 'app-lights', role: 'group', 'aria-label': 'Durum' }, audioLightEl.node),
  );
  // Rail (F12b T3): çalışma alanı modeli (açık bölümler, şerit; kullanıcı ayarı `playground.workspace`) + düğmeler.
  const workspace = createWorkspaceModel(L, platform?.settings ?? null, visionModel ? null : ['scene', 'library']);
  const railButton = (name, icon, props = {}) =>
    el('button', { type: 'button', className: 'rail-btn', title: name, 'aria-label': name, dataset: { tip: name }, ...props }, railIcon(icon));
  const sectionBtns = new Map();
  const sectionDefs = [['scene', 'Sahne', 'scene'], ['library', 'Kütüphane', 'lib'], ...(visionModel ? [['vision', 'Vision', 'vision']] : [])];
  for (const [id, name, icon] of sectionDefs) {
    sectionBtns.set(id, railButton(name, icon, { 'aria-pressed': 'false', dataset: { tip: name, rail: id }, onclick: () => workspace.toggle(id) }));
  }
  // Mevcut sınıflar (`btn app-setup` / `btn app-settings`) korunur: e2e ve odak dönüşü bunlara dayanır.
  const setupBtn = setupWizard
    ? railButton('Kurulum', 'setup', { className: 'btn rail-btn app-setup', 'aria-haspopup': 'dialog', onclick: () => setupWizard.open(setupBtn) })
    : null;
  const settingsBtn = settingsDialog
    ? railButton('Ayarlar', 'set', { className: 'btn rail-btn app-settings', 'aria-haspopup': 'dialog', onclick: () => settingsDialog.open(settingsBtn) })
    : null;
  const rail = el(
    'nav',
    { className: 'rail', 'aria-label': 'Paneller' },
    el('div', { className: 'rail-group' }, ...sectionBtns.values(), setupBtn),
    el('div', { className: 'rail-group' }, settingsBtn),
  );
  rail.style.width = `${L.railWidth}px`;
  const syncRail = () => {
    for (const [id, btn] of sectionBtns) btn.setAttribute('aria-pressed', String(workspace.isOpen(id)));
  };
  disposers.push(workspace.subscribe(syncRail));
  syncRail();

  // Sahne modu (F12b T7, ADR-0032 §3): paneller/rail/üst çubuk gizlenir, önizleme tüm alanı alır. İpucu önizleme kutusunda durur.
  const sceneHint = el('div', { className: 'scene-hint', role: 'status', hidden: true, textContent: 'Tab: çık' });
  let scenePre = null; // mod girişinde saklanan kutular (PIN_KEYS); null = mod uygulanmamış
  const captureScenePre = () => {
    if (!workspace.sceneMode || scenePre) return;
    flushSave(); // bekleyen gecikmeli düzen kaydı (mod kaydı askıya alır): gruplar gizlenmeden, bir kez hemen yazılır
    scenePre = currentPins(); // girişte, gruplar gizlenmeden önce
  };
  disposers.push(workspace.subscribe(captureScenePre));

  // Düzen için en az satır içi stil: dock kalan yüksekliği doldurur (dockview kapsayıcısının boyutu olmalı).
  const dockHost = el('div', { className: 'app-dock', style: 'position:relative;flex:1 1 auto;min-height:0;min-width:0' });
  const main = el('div', { className: 'app-main', style: 'display:flex;flex:1 1 auto;min-height:0;min-width:0' }, rail, dockHost);
  root.classList.add('app');
  root.style.display = 'flex';
  root.style.flexDirection = 'column';
  // Komut paleti + kısayol kartı (F12c T7, ADR-0032 §6): öğeler her açılışta kayıttan okunur (operatör kümesi değişebilir).
  const shortcutCard = createShortcutCard(SHORTCUT_HELP, { isMac: detectMac() });
  const runPaletteItem = (item) => {
    // Sahne modunda paneller gizli: panel/ekle önce modu kapatır (aksi halde sessizce işe yaramaz)
    if ((item.kind === 'add' || item.kind === 'panel') && workspace.sceneMode) workspace.exitSceneMode();
    if (item.kind === 'add') {
      // Kütüphane "Sahneye ekle" yolunun aynısı (library.js addOperator); sonra Sahne açık kalır/açılır.
      if (addOperator({ store, selection, platform }, item.target) && config.ui.library?.returnToScene) workspace.open('scene');
    } else if (item.kind === 'panel') {
      workspace.open(item.target); // açıksa açık kalır
    } else if (item.target === 'settings') settingsDialog?.open(settingsBtn);
    else if (item.target === 'setup') setupWizard?.open(setupBtn);
    else if (item.target === 'shortcuts') shortcutCard.open();
    else if (item.target === 'sceneMode') workspace.toggleSceneMode();
  };
  const palette = createPalette({
    getItems: () => {
      const known = new Set(workspace.sectionIds());
      const items = paletteItems({
        manifests: store.registry.list(),
        sections: sectionDefs.filter(([id]) => known.has(id)).map(([id, name]) => ({ id, label: name })),
      });
      return items.filter((it) => !(it.target === 'settings' && !settingsDialog) && !(it.target === 'setup' && !setupWizard));
    },
    onRun: runPaletteItem,
  });
  root.replaceChildren(...[bar, main, settingsDialog?.element, setupWizard?.element, palette.element, shortcutCard.element].filter(Boolean));
  if (settingsDialog) disposers.push(() => settingsDialog.dispose());
  if (setupWizard) disposers.push(() => setupWizard.dispose());
  disposers.push(() => palette.dispose(), () => shortcutCard.dispose());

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
    projChip.sync();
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
    workspace,
  });
  // Projektör kartı içeriği (F12b T3): dock'ta değil; durum/karartma abonelikleri çalışsın diye kurulur, T6 elemanını çipin kartına bağlar.
  let projectorCard = null;
  try {
    projectorCard = createProjectorPanel(deps);
    projChip.setCard(projectorCard.element);
    disposers.push(() => projectorCard?.dispose());
  } catch (err) {
    console.error('[studio] projektör kartı kurulamadı:', err);
  }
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
        if (name === 'onizleme') {
          host.style.position ||= 'relative';
          host.append(sceneHint);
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

  /** Her grupta tek panel var, paneller kendi başlığını taşır: dockview sekme şeridi gizlenir (T1 spike: IHeader.hidden). */
  function hideHeaders() {
    for (const g of dock.groups) if (g.header && !g.header.hidden) g.header.hidden = true;
  }
  /** Sol grup (`sahne`): genişlik = açık bölümlerin toplamı; hiçbiri açık değilse (ya da sahne modunda) gizli. */
  function syncLeft() {
    const g = dock.getPanel('sahne')?.group;
    if (!g) return;
    const w = workspace.leftWidth();
    const keep = withStrip(currentPins()); // dockview boşluğu komşulara oranlı dağıtır: sağ sütun ve şerit önceki kutusuna geri sabitlenir
    g.api.setVisible(w > 0);
    pinBoxes(w > 0 ? { ...keep, 'sahne.width': w } : { ...keep, 'sahne.width': 0 });
  }

  /** Şerit (`sinyaller`) en küçük yüksekliği kapalı boyuta indirilir (dockview varsayılanı 100 px); yükseklik workspace'ten okunur. */
  function stripConstraints() {
    pinGroup('sinyaller.height')?.api.setConstraints({ minimumHeight: L.stripClosed });
  }
  /** Sabitlenecek kutular: mevcut boyutlar, şerit yüksekliği workspace'ten (sahne modunda 0 → dokunulmaz). */
  function withStrip(pins) {
    const h = workspace.stripHeight();
    return h > 0 ? { ...pins, 'sinyaller.height': h } : pins;
  }
  function syncStrip() {
    stripConstraints();
    pinBoxes(withStrip(currentPins()));
  }

  /**
   * Sahne modu uygulaması: `sahne`, `inspector`, `sinyaller` grupları gizlenir (içerik de: gizli grubun 1 px taşması görünmesin);
   * çıkışta ÖNCE hepsi görünür kılınır, SONRA kutular sabitlenir (gizli grupta pinBoxes `shares` önbelleğini bozmasın).
   */
  const SCENE_GROUPS = ['sahne', 'inspector', 'sinyaller'];
  let hintTimer = 0;
  let sceneApplied = false;
  function syncSceneMode() {
    const on = workspace.sceneMode;
    if (on === sceneApplied) return;
    sceneApplied = on;
    rail.style.display = on ? 'none' : '';
    // Üst çubukta çip, boşluk ve durum iletisi (uyarı/hata) kalır; marka ve ışıklar gizlenir
    for (const child of bar.children) {
      const keep = child.contains(projChip.element) || child === statusMsg || child.classList.contains('app-spacer');
      child.style.display = on && !keep ? 'none' : '';
    }
    clearTimeout(hintTimer);
    sceneHint.hidden = !on;
    delete sceneHint.dataset.fade;
    const groups = SCENE_GROUPS.map((id) => dock.getPanel(id)?.group).filter(Boolean);
    if (on) {
      root.dataset.sceneMode = '1';
      for (const g of groups) {
        g.api.setVisible(false);
        g.element.style.display = 'none';
      }
      hintTimer = setTimeout(() => (sceneHint.dataset.fade = '1'), L.sceneHintMs);
    } else {
      delete root.dataset.sceneMode;
      for (const g of groups) g.element.style.display = '';
      for (const g of groups) g.api.setVisible(g.panels?.some((p) => p.id === 'sahne') ? workspace.leftWidth() > 0 : true);
      const pre = scenePre;
      scenePre = null;
      stripConstraints();
      pinBoxes(withStrip(pre ?? {}));
    }
  }
  // Tek abone, sabit sıra: önce sahne modu (görünürlük), sonra sol grup ve şerit sabitleme. Modda grupları sabitlemeyi atla.
  disposers.push(
    workspace.subscribe(() => {
      syncSceneMode();
      if (workspace.sceneMode) return;
      syncLeft();
      syncStrip();
    }),
  );
  disposers.push(() => clearTimeout(hintTimer));

  function applyDefault() {
    const plan = defaultLayoutPlan(L);
    for (const p of plan.panels) dock.addPanel(p);
    hideHeaders();
    stripConstraints();
    pinBoxes(withStrip({ ...defaultPins(L), 'sahne.width': workspace.leftWidth() || defaultPins(L)['sahne.width'] }));
    dock.getPanel('onizleme')?.api.setActive();
    syncLeft();
  }

  const missingCore = () => CORE_PANELS.filter((id) => !dock.getPanel(id));
  const persistLayout = (force = false) => (force === true || !workspace.sceneMode) && saveLayout(platform?.settings, L, dock.toJSON(), currentPins());

  let restoring = false;
  function resetLayout({ persist = true } = {}) {
    workspace.exitSceneMode(); // sıfırlanan düzen sahne modunda kalmasın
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
        else {
          stripConstraints();
          pinBoxes(withStrip(sanitizePins(layout.pins) ?? {}));
        }
      } catch (err) {
        warn = `kayıtlı panel düzeni açılamadı (${err?.message ?? err})`;
      } finally {
        restoring = false;
      }
      if (warn) resetLayout({ persist: false });
      else {
        hideHeaders();
        syncLeft();
      }
    } else resetLayout({ persist: false });
    if (warn) console.warn(`[studio] ${warn}; varsayılan düzen kullanıldı.`);
  }

  // Kalıcılık: düzen değişince gecikmeli yazılır. Çekirdek panel herhangi bir yoldan kaybolursa düzen sıfırlanır.
  let saveTimer = 0;
  /** Bekleyen gecikmeli kaydı hemen yazar (sahne modu girişi). */
  function flushSave() {
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    saveTimer = 0;
    persistLayout(true);
  }
  const layoutSub = dock.onDidLayoutChange(() => {
    if (restoring || workspace.sceneMode) return; // sahne modunda kayıt askıda
    if (missingCore().length) {
      console.warn(`[studio] çekirdek panel kapatılamaz (${missingCore().join(', ')}); düzen sıfırlandı.`);
      queueMicrotask(() => resetLayout());
      return;
    }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = 0;
      persistLayout();
    }, L.saveDelayMs);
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
    /** Çalışma alanı modeli (rail bölümleri, şerit, sahne modu; ui/workspace-model.js). */
    workspace,
    /** Komut paleti / kısayol kartı açıcıları (main.js `openPalette` / `openShortcuts` kısayollarına bağlar). */
    openPalette: () => palette.open(),
    openShortcuts: () => shortcutCard.open(),
    /** Projektör kartı içeriği (dock dışı; T6 çipin kartına bağlar) ya da null. */
    projectorCard,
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

const RAIL_ICONS = {
  scene: ['M12 3 3 8l9 5 9-5-9-5Z', 'm3 13 9 5 9-5'],
  lib: ['M5.5 4h5a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 10.5 12h-5A1.5 1.5 0 0 1 4 10.5v-5A1.5 1.5 0 0 1 5.5 4Z', 'M13.5 4h5A1.5 1.5 0 0 1 20 5.5v5a1.5 1.5 0 0 1-1.5 1.5h-5a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 13.5 4Z',
    'M5.5 13h5a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 4 19.5v-5A1.5 1.5 0 0 1 5.5 13Z', 'M13.5 13h5a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5h-5a1.5 1.5 0 0 1-1.5-1.5v-5a1.5 1.5 0 0 1 1.5-1.5Z'],
  vision: ['M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z', 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z'],
  setup: ['M5 4h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z', 'M8 20h8M12 16v4'],
  set: ['M4 7h9M17 7h3M4 17h3M11 17h9', 'M17 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z', 'M11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z'],
};

/** Rail düğmesi ikonu (24×24 çizgi, `currentColor`; maket `#i-*` simgeleri). Görsel cila T8. */
function railIcon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'ic');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.6');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of RAIL_ICONS[name] ?? []) {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}
