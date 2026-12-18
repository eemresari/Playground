// app.js: uygulama çerçevesi (F6 T2). Tasarım: Sahne görünümü A · Üç panel + Önizleme 1 (docs/design/README.md).
// Üst çubuk (F14a T5, ADR-0035 §1/§3; yükseklik --topbar-h): proje adı + "Kaydedilmedi", mod grubu Kurulum/Sahne/Canlı, düz metin cihazlar
// (Kamera, Ses (açılır cihaz menüsü), Projektör (çip + açılır kart)), fps, Karart, Ayarlar. Rail yok (F14b, ADR-0035): dock
// kökü tek sağ (ya da sol) sütun taşır; Sahne/Kütüphane/Vision bölümü `sahne` panelinin başlığındaki segmentten seçilir (scene.js),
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
  CORE_PANELS, PANEL_IDS, PANEL_TITLES, PIN_KEYS, columnConstraints, defaultLayoutPlan, defaultPins, loadLayout, sanitizePins,
  saveLayout, wrapLayout,
} from './layout.js';
import { defaultPanelState, setWidth, setSide, toggleHidden, applyPreset } from './panel-layout-model.js';
import { createViewportPanel, frameRate } from './panels/viewport.js';
import { blackoutButtonView, createProjectorChip, createProjectorPanel } from './panels/projector.js';
import { createAudioMenu } from './audio-menu.js';
import { cameraToggleView, deviceTextView, fpsText as formatFps, topbarModeView, sceneExitView, projectRenameValue } from './topbar-model.js';
import { createSettingsDialog } from './settings-dialog.js';
import { createWorkspaceModel } from './workspace-model.js';
import { createShortcutCard, paletteItems } from './palette.js';
import { createLibraryDock, dockSide } from './library-dock.js';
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
 * @param {object} [o.importer] createImportController sonucu (Kütüphane yan panelindeki bırakma alanı)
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
 *   F8b2: kurulum sihirbazı (ui/setup/wizard.js; main.js kurar). Üst çubuktaki "Kurulum" modu açar; `deps.setupWizard` olarak paneller de görür.
 * @param {object | null} [o.audioDevices] F14a: ui/audio-devices-model.js örneği (üst çubuk "Ses: ..." metni ve cihaz menüsü)
 * @param {{ status: string, subscribe(fn: Function): () => void, start?(): Promise<unknown>, stop?(): unknown } | null} [o.camera] F14a: kamera girişi
 *   (üst çubuk "Kamera: ..."; start/stop varsa tıklanınca açar/kapatır)
 * @param {object | null} [o.lyrics] F18: lirik sağlayıcısı (Ayarlar "Lirik" kutusu; status, enabled, offsetMs, setSettings)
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
  importer = null,
  dropRouter = null,
  setupWizard = null,
  audioDevices = null,
  camera = null,
  lyrics = null,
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
  const projectName = el('span', {
    className: 'app-project', role: 'button', tabIndex: 0, title: 'Tıkla: yeniden adlandır',
    'aria-description': 'Proje adı. Yeniden adlandırmak için Enter ya da tıkla', 'data-testid': 'project-name',
  });
  // Projeler ekranına dönüş (giriş ekranı: son projeler, yeni proje, dosyadan aç; ⌘N ile aynı)
  const projectsBtn = commands?.showStart
    ? el('button', { type: 'button', className: 'btn app-projects', textContent: 'Projeler', title: 'Projeler ekranı (⌘N)', 'data-testid': 'projects-button',
        onclick: () => void commands.showStart() })
    : null;
  const dirtyMark = el('span', { className: 'app-dirty', textContent: 'Kaydedilmedi', hidden: true });
  const statusMsg = el('span', { className: 'app-message', role: 'status', 'aria-live': 'polite' });
  const projChip = createProjectorChip({ projector: getProjector, blackout });
  disposers.push(() => projChip.dispose());
  // Ayarlar (F8b1 T22): Görünüm › Vision paneli düzeni; yalnız Vision modeli verilmişse
  const settingsDialog = visionModel ? createSettingsDialog({ visionModel, config, platform, lyrics }) : null;
  // Cihaz metinleri (düz metin; renk yalnız sorunda, data-tone): Kamera, Ses (menü düğmesi), Projektör (çip)
  // Kamera düğmesi (kayıtlı aygıtla aç / kapat; ADR-0021: kendiliğinden açılmaz, bu kullanıcı eylemi). start yoksa düz metin.
  const cameraText = camera?.start
    ? el('button', {
        type: 'button',
        className: 'app-dev app-camera',
        'data-testid': 'camera-toggle',
        onclick: () => {
          const v = cameraToggleView(camera.status ?? 'off');
          Promise.resolve(v.action === 'stop' ? camera.stop() : camera.start()).catch(() => {}); // sonuç durum aboneliğiyle görünür
        },
      })
    : el('span', { className: 'app-dev app-camera' });
  const audioMenu = audioDevices ? createAudioMenu({ model: audioDevices, config }) : null;
  if (audioMenu) disposers.push(() => audioMenu.dispose());
  const audioText = audioMenu ? null : el('span', { className: 'app-dev app-audio' });
  const fpsText = el('span', { className: 'app-fps', textContent: '— fps' });
  // Mod grubu (segment, aria-pressed): Kurulum = sihirbazı açar · Sahne = normal çalışma alanı · Canlı = sahne modu (Tab)
  const modeBtn = (id, label, props = {}) => el('button', { type: 'button', className: 'app-mode', textContent: label, 'aria-pressed': 'false', dataset: { mode: id }, ...props });
  const setupBtn = setupWizard
    ? modeBtn('setup', 'Kurulum', { className: 'app-mode btn app-setup', 'aria-haspopup': 'dialog', onclick: () => setupWizard.open(setupBtn) })
    : null;
  const sceneBtn = modeBtn('scene', 'Sahne', { onclick: () => workspace.exitSceneMode() });
  const liveBtn = modeBtn('live', 'Canlı', { onclick: () => workspace.enterSceneMode() });
  const modeGroup = el('div', { className: 'app-modes st-seg', role: 'group', 'aria-label': 'Mod' }, setupBtn, sceneBtn, liveBtn);
  const blackoutBtn = el('button', {
    type: 'button',
    className: 'app-blackout',
    onclick: () => blackout?.toggle(),
  });
  blackoutBtn.disabled = !blackout;
  const settingsBtn = settingsDialog
    ? el('button', { type: 'button', className: 'btn app-settings', title: 'Ayarlar', 'aria-label': 'Ayarlar', 'aria-haspopup': 'dialog', onclick: () => settingsDialog.open(settingsBtn) }, barIcon('set'))
    : null;
  const bar = el(
    'header',
    { className: 'app-bar' },
    el('div', { className: 'app-brand' }, projectsBtn, projectName, dirtyMark, versionTag()),
    modeGroup,
    el('div', { className: 'app-spacer', style: 'flex:1 1 0' }),
    statusMsg,
    el('div', { className: 'app-devices', role: 'group', 'aria-label': 'Cihazlar' }, cameraText, audioMenu?.element ?? audioText, projChip.element),
    fpsText,
    blackoutBtn,
    settingsBtn,
  );
  // Çalışma alanı modeli (F14b: açık bölüm, şerit, panel düzeni durumu; kullanıcı ayarı `playground.workspace`).
  const workspace = createWorkspaceModel(L, platform?.settings ?? null); // F14c2: bölüm kavramı yok (Kütüphane katmanda, Vision Maske görünümünde); eski kayıttaki `section` yok sayılır
  // Sahne moduna girişte durum donar (`setPanel` mod içinde false): bekleyen sash genişliği girişten ÖNCE modele yazılır.
  const enterScene = workspace.enterSceneMode;
  workspace.enterSceneMode = () => {
    captureColumnWidth();
    return enterScene();
  };
  // Sahne modu (F12b T7, ADR-0032 §3): paneller/üst çubuk gizlenir, önizleme tüm alanı alır. İpucu önizleme kutusunda durur.
  const sceneHint = el('div', { className: 'scene-hint', role: 'status', hidden: true, textContent: 'Tab: çık' });
  // Canlı'dan fareyle çıkış (F14b2 B6): yalnız bu (kontrol) pencerenin DOM'unda; Tab akışına girmez, klavye çıkışı sürer.
  const sceneExit = el('button', { className: 'scene-exit', type: 'button', tabIndex: -1, hidden: true, textContent: 'Sahne', 'aria-label': 'Sahne moduna dön', onclick: () => workspace.exitSceneMode() });
  let exitTimer = 0;
  let exitLastMove = null;
  let exitHover = false;
  const syncSceneExit = () => {
    clearTimeout(exitTimer);
    const v = sceneExitView({ sceneMode: workspace.sceneMode, lastMoveAt: exitLastMove, now: Date.now(), hideMs: L.sceneExitHideMs, hover: exitHover });
    sceneExit.hidden = v.hidden;
    if (v.faded) {
      sceneExit.dataset.fade = '1';
      sceneExit.setAttribute('aria-hidden', 'true');
    } else {
      delete sceneExit.dataset.fade;
      sceneExit.removeAttribute('aria-hidden');
    }
    if (!v.hidden && !v.faded && !exitHover) exitTimer = setTimeout(syncSceneExit, Math.max(0, exitLastMove + L.sceneExitHideMs - Date.now()));
  };
  const onExitMove = () => {
    if (!workspace.sceneMode) return;
    exitLastMove = Date.now();
    syncSceneExit();
  };
  const onExitEnter = () => { exitHover = true; syncSceneExit(); };
  const onExitLeave = () => { exitHover = false; exitLastMove = Date.now(); syncSceneExit(); };
  sceneExit.addEventListener('pointerenter', onExitEnter);
  sceneExit.addEventListener('pointerleave', onExitLeave);
  root.addEventListener('pointermove', onExitMove);
  let scenePre = null; // mod girişinde saklanan kutular (PIN_KEYS); null = mod uygulanmamış
  const captureScenePre = () => {
    if (!workspace.sceneMode || scenePre) return;
    flushSave(); // bekleyen gecikmeli düzen kaydı (mod kaydı askıya alır): gruplar gizlenmeden, bir kez hemen yazılır
    scenePre = currentPins(); // girişte, gruplar gizlenmeden önce
  };
  disposers.push(workspace.subscribe(captureScenePre));

  // Düzen için en az satır içi stil: dock kalan yüksekliği doldurur (dockview kapsayıcısının boyutu olmalı).
  const dockHost = el('div', { className: 'app-dock', style: 'position:relative;flex:1 1 auto;min-height:0;min-width:0' });
  if (workspace.panel().hidden) dockHost.dataset.columnHidden = '1'; // karar 1: gizli sütunda yatay dolgu 0 (app.css); ilk ölçümden önce
  const main = el('div', { className: 'app-main', style: 'display:flex;flex:1 1 auto;min-height:0;min-width:0' }, dockHost);
  root.classList.add('app');
  root.style.display = 'flex';
  root.style.flexDirection = 'column';
  // Kütüphane yan paneli + kısayol kartı (F15b2, ADR-0038; F12c T7): panel başlangıçta kurulur; komutlar her açılışta okunur.
  const shortcutCard = createShortcutCard(SHORTCUT_HELP, { isMac: detectMac() });
  const runPaletteItem = (item) => {
    if (item.target === 'settings') settingsDialog?.open(settingsBtn);
    else if (item.target === 'setup') setupWizard?.open(setupBtn);
    else if (item.target === 'shortcuts') shortcutCard.open();
    else if (item.target === 'sceneMode') workspace.toggleSceneMode();
  };
  const libraryDock = createLibraryDock({
    libraryDeps: { store, registry: store.registry, selection, platform, importer, dropRouter },
    config,
    workspace,
    getCommands: () => paletteItems().filter((it) => !(it.target === 'settings' && !settingsDialog) && !(it.target === 'setup' && !setupWizard)),
    onRun: runPaletteItem,
  });
  root.replaceChildren(...[bar, main, settingsDialog?.element, setupWizard?.element, shortcutCard.element, sceneExit].filter(Boolean));
  // Panel dock'un kardeşi, Sahne sütununun karşı yanında (sağdaki Sahne → solda): ray dış kenarda. `⌘\` ve hazır düzenler panele dokunmaz.
  let dockPlacedSide = null;
  function placeLibraryDock() {
    const side = dockSide(workspace.panel().side);
    if (side === dockPlacedSide) return;
    dockPlacedSide = side;
    libraryDock.setSide(side);
    if (side === 'left') dockHost.before(libraryDock.rail, libraryDock.element);
    else dockHost.after(libraryDock.element, libraryDock.rail);
  }
  placeLibraryDock();
  disposers.push(workspace.subscribe(placeLibraryDock));
  if (settingsDialog) disposers.push(() => settingsDialog.dispose());
  if (setupWizard) disposers.push(() => setupWizard.dispose());
  disposers.push(() => libraryDock.dispose(), () => shortcutCard.dispose());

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

  // Proje adını satır içi düzenle (F16b T11, ADR-0039 §4): çift tık / odakta Enter·F2 → input; Enter/blur kaydeder (tek
  // `project.rename`), Esc vazgeçer. Canlı modda açılmaz. Dosya adı main.js'te meta.name'i izleyerek kendiliğinden değişir.
  let nameInput = null;
  let cancelNameEdit = () => {};
  function startNameEdit() {
    if (nameInput || workspace.sceneMode) return;
    const input = el('input', {
      type: 'text', className: 'app-project-input', value: store.state.meta.name, 'aria-label': 'Proje adı',
      maxLength: config.project.nameMaxLength, 'data-testid': 'project-name-input',
    });
    nameInput = input;
    let done = false;
    const finish = (commit) => {
      if (done) return;
      done = true;
      const focusWasIn = document.activeElement === input;
      const name = commit ? projectRenameValue(input.value, store.state.meta.name, config.project.nameMaxLength) : null;
      nameInput = null;
      cancelNameEdit = () => {};
      if (input.isConnected) input.replaceWith(projectName);
      if (name) {
        const r = store.dispatch({ type: 'project.rename', name });
        if (!r.ok) status(`Yeniden adlandırılamadı: ${r.error.message}`, 'warn');
      }
      if (focusWasIn && !workspace.sceneMode) projectName.focus();
    };
    cancelNameEdit = () => finish(false);
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.isComposing || e.keyCode === 229) return; // IME aday seçimi sürerken Enter/Esc kompozisyona aittir
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
    projectName.replaceWith(input);
    input.focus();
    input.select();
  }
  projectName.addEventListener('click', startNameEdit);
  projectName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); startNameEdit(); }
  });
  disposers.push(workspace.subscribe(() => { if (workspace.sceneMode) cancelNameEdit(); }), () => cancelNameEdit());

  // Üst çubuk durumu: kamera/ses/projektör metni, fps, mod düğmeleri, Karart. Metinler yalnız değişince yazılır (setText/setAttr).
  const setTone = (node, tone) => setAttr(node, 'data-tone', tone);
  let lastFrames = render?.frames ?? 0;
  let lastFpsT = 0;
  function syncFps(now) {
    if (lastFpsT && now - lastFpsT < ui.viewport.statsMs) return;
    const frames = render?.frames ?? 0;
    const rate = lastFpsT ? frameRate(frames - lastFrames, now - lastFpsT) : null;
    lastFpsT = now;
    lastFrames = frames;
    setText(fpsText, formatFps(rate));
  }
  function syncModes() {
    const v = topbarModeView({ sceneMode: workspace.sceneMode, setupOpen: setupWizard?.isOpen() ?? false });
    if (setupBtn) setAttr(setupBtn, 'aria-pressed', String(v.setup));
    setAttr(sceneBtn, 'aria-pressed', String(v.scene));
    setAttr(liveBtn, 'aria-pressed', String(v.live));
  }
  function syncBlackout() {
    const v = blackoutButtonView(blackout ? blackout.get() : false);
    setText(blackoutBtn, v.label);
    setAttr(blackoutBtn, 'title', v.title);
    setAttr(blackoutBtn, 'aria-pressed', String(v.pressed));
    blackoutBtn.classList.toggle('is-active', v.pressed);
  }
  function syncLights(now = performance.now()) {
    projChip.sync();
    setTone(projChip.chip, projChip.chip.dataset.state === 'warn' ? 'warn' : null);
    if (camera) {
      const c = deviceTextView('Kamera', camera.status ?? 'off');
      setText(cameraText, c.text);
      setTone(cameraText, c.tone);
      if (camera.start) {
        const t = cameraToggleView(camera.status ?? 'off');
        setAttr(cameraText, 'title', t.title);
        setAttr(cameraText, 'aria-pressed', String(t.pressed));
      }
    } else if (!cameraText.hidden) cameraText.hidden = true;
    const s = audio?.status ?? 'off';
    const a = deviceTextView('Ses', s, audioMenu ? audioDevices.state.inputLabel : null, audio?.source ?? null, audio?.silent === true);
    const audioNode = audioMenu?.button ?? audioText; // sorunda cihaz adı yerine durum yazılır; menü yine açılır
    setTone(audioNode, a.tone);
    setText(audioNode, a.text);
    syncFps(now);
    syncModes();
  }
  disposers.push(clock.tick(syncLights)); // projektör durumu yoklamayla değişir (aboneliği yok)
  if (audio?.subscribe) disposers.push(audio.subscribe(() => syncLights()));
  if (camera?.subscribe) disposers.push(camera.subscribe(() => syncLights()));
  disposers.push(workspace.subscribe(syncModes));
  if (blackout?.subscribe) disposers.push(blackout.subscribe(syncBlackout));
  syncBlackout();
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
    onLayoutAction: (action) => handleLayoutAction(action), // F14b: önizleme "Düzen ▾" menüsü olayları → applyPanelState
    setupWizard,
    workspace,
    openAdd: (from) => libraryDock.open(from), // Sahne panelinin "Ekle" düğmesi: paneli açar ve aramaya odaklanır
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
        if (name === 'onizleme') pushLayoutState(); // yeniden kurulan (taraf değişimi/sıfırlama) önizlemede "Düzen" menüsü durumu hemen doğru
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
  // Gizli grubun (Odak/gizli sütun/sahne modu) son görünür kutusu: gizliyken grup boyutu anlamsızdır, geri açılışta bu uygulanır (B1 #6).
  const lastBox = {};
  // Karar 2 (F14b2): Kütüphane/Vision açıkken Sahne grubu geçici büyür; kullanıcının Sahne/Inspector sınırı (pin) `lastBox`'ta kalır, kayda büyütülmüş yükseklik yazılmaz.
  let grown = false;
  /** `live`: gerçek (büyütülmüş) kutular, yeniden ölçeklemede korunur · aksi: kalıcı pinler (büyütülmüşken Sahne yüksekliği = kullanıcının pini). */
  function currentPins(live = false) {
    const out = {};
    for (const key of PIN_KEYS) {
      const g = pinGroup(key);
      if (!g) continue;
      const v = g.api[key.split('.')[1]];
      if (g.isVisible === false || !(v > 0)) {
        if (lastBox[key] > 0) out[key] = lastBox[key];
        continue;
      }
      if (grown && key === 'sahne.height') {
        out[key] = live || !(lastBox[key] > 0) ? v : lastBox[key];
        continue;
      }
      out[key] = v;
      lastBox[key] = v;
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
      if (!g || g.isVisible === false || !(target > 0) || done.has(`${g.id}.${axis}`)) continue; // gizli grup: boyutu anlamsız, shares bozulmasın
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
  /**
   * Sütun (`sahne` üst + `inspector` alt): iki grup aynı genişliği paylaşır (`sahne` grubu taşır). Genişlik modelden (`panel().width`),
   * gizli durumda (`panel().hidden`) iki grup da gizlenir; açılışta dockview dikey oranı kaybettiği için (B1 #6) Sahne/Inspector sınırı
   * `lastBox`'tan, genişlik modelden yeniden yazılır.
   */
  const COLUMN_IDS = ['sahne', 'inspector'];
  const columnGroups = () => COLUMN_IDS.map((id) => dock.getPanel(id)?.group).filter(Boolean);
  function syncColumn() {
    const groups = columnGroups();
    if (!groups.length) return;
    captureColumnWidth(); // sash sürüklemesi debounce'u beklemeden modele işlensin (eski genişlik geri pinlenmesin)
    const { hidden, width } = workspace.panel();
    const keep = withStrip(currentPins(true)); // dockview boşluğu komşulara oranlı dağıtır: şerit ve Sahne/Inspector sınırı önceki kutusuna geri sabitlenir
    for (const g of groups) if (g.isVisible === hidden) g.api.setVisible(!hidden);
    if (!hidden) pinBoxes({ ...keep, 'sahne.width': workspace.panel().width });
  }
  /** Sütun genişliği kısıtı (kutu 260-480; dockview kısıtı gap payıyla). */
  function columnConstraintsApply() {
    const c = columnConstraints(L);
    for (const g of columnGroups()) g.api.setConstraints(c);
  }
  /** Sütun kenarı sürüklenince (kıstırılmış) genişlik modele yazılır ve kalıcı olur; programatik değişimler bu noktada oturmuştur. */
  let dragging = false; // fare dockview içinde basılı (sash sürüklemesi)
  let widthDirty = false; // sürükleme sırasında düzen değişti: genişlik henüz modele yazılmadı
  function captureColumnWidth() {
    if (!widthDirty) return; // yalnız kullanıcı sürüklemesi; programatik boyut değişimi modeli ezmesin
    widthDirty = false;
    const g = dock.getPanel('sahne')?.group;
    const panel = workspace.panel();
    if (!g || panel.hidden || g.isVisible === false || !(g.api.width > 0)) return;
    const next = setWidth(panel, g.api.width);
    if (next.width !== panel.width) workspace.setPanel(next);
  }

  /** Şerit (`sinyaller`) en küçük yüksekliği kapalı boyuta indirilir (dockview varsayılanı 100 px); yükseklik workspace'ten okunur. */
  function stripConstraints() {
    pinGroup('sinyaller.height')?.api.setConstraints({ minimumHeight: L.stripClosed });
  }
  /** Tüm kısıtlar (şerit en küçük yüksekliği + sütun genişliği); `fromJSON`/sahne modu çıkışı sonrası yeniden uygulanır. */
  function applyConstraints() {
    stripConstraints();
    columnConstraintsApply();
  }
  /** Sabitlenecek kutular: mevcut boyutlar, şerit yüksekliği workspace'ten (sahne modunda 0 → dokunulmaz). */
  function withStrip(pins) {
    const h = workspace.stripHeight();
    return h > 0 ? { ...pins, 'sinyaller.height': h } : pins;
  }
  /** Şerit görünürlüğü hazır düzenin `strip` alanından (false → grup gizli; sinyal akışı sürer, yalnız görünüm); boyut kapalı/açık kullanıcı durumundan. */
  function syncStrip() {
    const g = pinGroup('sinyaller.height');
    if (g && g.isVisible !== workspace.panel().strip) g.api.setVisible(workspace.panel().strip);
    stripConstraints();
    pinBoxes(withStrip(currentPins(true)));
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
    // Üst çubukta çip (Projektör), boşluk ve durum iletisi (uyarı/hata) kalır; marka, mod grubu, cihazlar, fps, Karart, Ayarlar gizlenir.
    // Cihaz grubu gizlenirken çip kardeşleriyle birlikte kalmak zorunda: çipi taşıyan grup görünür, çip dışındaki cihaz metinleri gizlenir.
    for (const child of bar.children) {
      const keep = child.contains(projChip.element) || child === statusMsg || child.classList.contains('app-spacer');
      child.style.display = on && !keep ? 'none' : '';
    }
    for (const dev of bar.querySelectorAll('.app-devices > :not(.chip-wrap)')) dev.style.display = on ? 'none' : '';
    if (on) audioMenu?.close(false); // Canlı'ya girerken cihaz menüsü açık kalmasın
    clearTimeout(hintTimer);
    exitLastMove = null; // mod değişince düğme gizli başlar; ilk pointermove ile görünür
    exitHover = false;
    syncSceneExit();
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
      sceneBtn.focus(); // Canlı'dan çıkınca odak Sahne düğmesine döner (gövdeye düşmez)
      for (const g of groups) g.element.style.display = '';
      const column = new Set(columnGroups());
      const hidden = workspace.panel().hidden;
      const stripG = dock.getPanel('sinyaller')?.group;
      for (const g of groups) g.api.setVisible(column.has(g) ? !hidden : g === stripG ? workspace.panel().strip : true);
      const pre = scenePre;
      scenePre = null;
      applyConstraints();
      // B1 #6: setVisible(true) dikey oranı kaybettirir; kutular (genişlik modelden) yeniden yazılır
      pinBoxes(withStrip({ ...(pre ?? {}), 'sahne.width': workspace.panel().width }));
    }
  }
  // --- panel düzeni durumu (F14b2 B4b) -----------------------------------------------------------------------------------
  // Tek kapı: `applyPanelState(next)` workspace'e yazar; dock'u workspace aboneliği günceller (aşağıdaki abone: taraf → clear + yeniden kurma,
  // yatay dolgu, sütun genişliği/gizli, şerit görünürlüğü, bölüm büyütmesi), ardından Düzen menüsü durumu ve kayıt.
  let appliedSide = workspace.panel().side;
  const layoutStateOf = () => {
    const p = workspace.panel();
    return { preset: p.preset, side: p.side, columnHidden: p.hidden };
  };
  function pushLayoutState() {
    instances.get('onizleme')?.setLayoutState?.(layoutStateOf());
  }
  /** Taraf değişimi: dockview grubu taşımak dikey oranı korumaz (B1) → `clear()` + `defaultLayoutPlan({side})` + pinlerin geri yazımı. */
  function syncSide() {
    const panel = workspace.panel();
    if (panel.side === appliedSide || !dock.getPanel('onizleme')) return;
    const pins = currentPins(); // kalıcı pinler (büyütülmüşse kullanıcının Sahne/Inspector sınırı); genişlik modelden
    const was = restoring;
    restoring = true;
    try {
      widthDirty = false;
      dock.clear();
      if (hostW > 0) dock.layout(hostW, hostH, true); // B1: clear sonrası zorunlu
      for (const p of defaultLayoutPlan(L, panel).panels) dock.addPanel(p);
      hideHeaders();
      applyConstraints();
      pinBoxes(withStrip({ ...pins, 'sahne.width': panel.width }));
      dock.getPanel('onizleme')?.api.setActive();
    } finally {
      restoring = was;
    }
    appliedSide = panel.side;
  }
  /** Karar 1: sütun gizliyken `.app-dock` yatay dolgusu 0 (app.css `data-column-hidden`); değişince dockview yeniden ölçülür. */
  function syncPadding() {
    const on = workspace.panel().hidden;
    if ((dockHost.dataset.columnHidden === '1') === on) return;
    if (on) dockHost.dataset.columnHidden = '1';
    else delete dockHost.dataset.columnHidden;
    measureDock();
  }
  /**
   * Karar 2: Maske görünümünde (Vision katman listesi) Sahne grubu sütun yüksekliğinin `sectionGrowRatio` oranına (kullanıcının pininden küçükse pin) büyür,
   * Sahne görünümüne dönünce pine iner. Geçicidir: pin (`lastBox`) ve kayıt değişmez. Büyütülmüşken sınırı elle sürüklemek pini değiştirmez
   * (sürükleme o oturum için görünür kalır, bir sonraki senkronda büyütme hedefi yeniden uygulanır).
   */
  function syncGrow() {
    const sg = dock.getPanel('sahne')?.group;
    const ig = dock.getPanel('inspector')?.group;
    if (!sg || !ig) return;
    const want = !workspace.sceneMode && !workspace.panel().hidden && visionModel?.view() === 'mask';
    if (!want) {
      if (!grown) return;
      grown = false;
      if (lastBox['sahne.height'] > 0) pinBoxes({ 'sahne.height': lastBox['sahne.height'] });
      return;
    }
    if (!grown) {
      currentPins(); // grown=false iken çağrı: lastBox, kullanıcının güncel sınırına işlenir
      grown = true;
    }
    if (sg.isVisible === false || ig.isVisible === false) return;
    const total = sg.api.height + ig.api.height;
    pinBoxes({ 'sahne.height': Math.max(lastBox['sahne.height'] ?? 0, Math.round(total * L.panel.sectionGrowRatio)) });
  }
  /** Düzen eylemi (önizleme "Düzen ▾" menüsü, ⌘\): sahne modunda yok sayılır. */
  function handleLayoutAction(action) {
    if (!action || workspace.sceneMode) return;
    const cur = workspace.panel();
    if (action.type === 'preset') applyPanelState(applyPreset(cur, action.id));
    else if (action.type === 'side') {
      applyPanelState(setSide(cur, action.side));
      // clear() ile eski düğme DOM'dan çıktı: odak yeni önizlemenin Düzen düğmesine. dockview içeriği aynı turda
      // belgeye bağlamayabilir; bir kare sonra (bağlıysa) odaklanır.
      requestAnimationFrame(() => instances.get('onizleme')?.focusLayoutButton?.());
    }
    else if (action.type === 'toggleColumn') applyPanelState(toggleHidden(cur));
  }
  function applyPanelState(next) {
    if (workspace.sceneMode) return false;
    widthDirty = false; // programatik durum, bekleyen sash işaretini geçersiz kılar (eski DOM genişliği modeli ezmesin)
    workspace.setPanel(next); // abone dock'u günceller ve Düzen menüsü durumunu iter
    pushLayoutState();
    persistLayout();
    return true;
  }

  // Tek abone, sabit sıra: önce sahne modu (görünürlük), sonra sol grup ve şerit sabitleme. Modda grupları sabitlemeyi atla.
  disposers.push(
    workspace.subscribe(() => {
      syncSceneMode();
      if (workspace.sceneMode || restoring) return; // `restoring`: resetLayout kendi kurulumunu yapar
      syncSide(); // taraf değiştiyse düzen yeniden kurulur (iç içe tüm senkronları yapar)
      syncPadding();
      syncColumn();
      syncStrip();
      syncGrow();
      pushLayoutState();
    }),
  );
  // Maske görünümüne girip çıkınca (sağ sütunda katman listesi) Sahne grubu büyür/pine iner. Yalnız görünüm değişince.
  if (visionModel) {
    let lastView = visionModel.view();
    disposers.push(visionModel.subscribe(() => {
      const v = visionModel.view();
      if (v === lastView) return;
      lastView = v;
      if (!workspace.sceneMode && !restoring) syncGrow();
    }));
  }
  disposers.push(() => clearTimeout(hintTimer));
  disposers.push(() => {
    clearTimeout(exitTimer);
    root.removeEventListener('pointermove', onExitMove);
  });

  function applyDefault() {
    const panel = workspace.panel();
    const plan = defaultLayoutPlan(L, panel);
    for (const p of plan.panels) dock.addPanel(p);
    hideHeaders();
    applyConstraints();
    const pins = defaultPins(L, panel);
    for (const k of PIN_KEYS) lastBox[k] = pins[k];
    pinBoxes(withStrip(pins));
    dock.getPanel('onizleme')?.api.setActive();
    syncColumn();
  }

  const missingCore = () => CORE_PANELS.filter((id) => !dock.getPanel(id));
  const persistLayout = (force = false) => (force === true || !workspace.sceneMode) && saveLayout(platform?.settings, L, dock.toJSON(), currentPins());

  let restoring = false;
  function resetLayout({ persist = true } = {}) {
    workspace.exitSceneMode(); // sıfırlanan düzen sahne modunda kalmasın
    restoring = true;
    try {
      if (persist) workspace.setPanel(defaultPanelState()); // kullanıcı "Düzeni sıfırla": genişlik/taraf da varsayılana
      widthDirty = false;
      dock.clear();
      if (hostW > 0) dock.layout(hostW, hostH, true); // B1: clear sonrası zorunlu (yoksa dock 480 px'e çöker)
      applyDefault();
    } finally {
      restoring = false;
    }
    appliedSide = workspace.panel().side;
    syncPadding();
    syncStrip();
    grown = false;
    syncGrow();
    pushLayoutState();
    if (persist) persistLayout();
    return { ok: true };
  }

  // Kapsayıcı boyutu: dockview'a elle bildirilir; yan sütunlar ve şerit önceki kutularını korur (Önizleme esner).
  let hostW = 0;
  let hostH = 0;
  function relayout(w, h, force = false) {
    if (!(w > 0 && h > 0)) return;
    if (!force && w === hostW && h === hostH) return;
    const pins = hostW > 0 ? currentPins(true) : null;
    hostW = w;
    hostH = h;
    dock.layout(w, h, true);
    pinBoxes(pins);
    if (grown) syncGrow(); // pencere boyutu değişti: büyütme hedefi sütun yüksekliğine göre yeniden
  }
  // dockview'un kök öğesi (tema sınıflı, dolgulu; dockview kendi gözlemcisinde de bunun contentRect'ini kullanır)
  const dockEl = dockHost.firstElementChild ?? dockHost;
  /** İçerik kutusunu (ResizeObserver contentRect ile aynı ölçü: dolgu hariç) ölçüp dockview'u zorla yeniden boyutlar. */
  function measureDock() {
    const cs = getComputedStyle(dockEl);
    const w = dockEl.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const h = dockEl.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    relayout(Math.round(w), Math.round(h), true);
  }
  measureDock();
  const ro = new ResizeObserver((entries) => {
    const box = entries[entries.length - 1].contentRect;
    relayout(Math.round(box.width), Math.round(box.height));
  });
  ro.observe(dockEl);
  disposers.push(() => ro.disconnect());

  /** Sütunun önizlemeye göre tarafı (yerleşimden okunur; ikisi de görünür değilse null). */
  function columnSide() {
    const a = dock.getPanel('sahne')?.group.element.getBoundingClientRect();
    const b = dock.getPanel('onizleme')?.group.element.getBoundingClientRect();
    if (!a || !b || !(a.width > 0) || !(b.width > 0)) return null;
    return a.left < b.left ? 'left' : 'right';
  }

  // Açılış: kayıtlı düzen ya da varsayılan. Bozuk kayıt → varsayılan + tek uyarı (K10).
  {
    const { layout, warning } = loadLayout(platform?.settings, L);
    let warn = warning;
    if (layout) {
      restoring = true;
      try {
        dock.fromJSON(layout.dock);
        if (hostW > 0) dock.layout(hostW, hostH, true); // B1: fromJSON sonrası zorunlu
        if (missingCore().length) warn = `kayıtlı panel düzeni eksik (${missingCore().join(', ')})`;
        else {
          applyConstraints();
          const pins = sanitizePins(layout.pins) ?? {};
          Object.assign(lastBox, pins);
          pinBoxes(withStrip({ ...pins, 'sahne.width': workspace.panel().width })); // genişlik modelden
        }
      } catch (err) {
        warn = `kayıtlı panel düzeni açılamadı (${err?.message ?? err})`;
      } finally {
        restoring = false;
      }
      // Kayıtlı sütun tarafı model ile uyuşmuyorsa (ör. kayıtlardan biri silindi) düzen sessizce varsayılandan kurulur.
      const sideMismatch = !warn && columnSide() !== null && columnSide() !== workspace.panel().side;
      if (warn || sideMismatch) resetLayout({ persist: false });
      else {
        hideHeaders();
        syncColumn();
        syncStrip(); // kayıtlı hazır düzen: şerit görünürlüğü
        syncGrow(); // açılışta Maske görünümündeyse Sahne grubu büyük açılır
        pushLayoutState();
      }
    } else resetLayout({ persist: false });
    if (warn) console.warn(`[studio] ${warn}; varsayılan düzen kullanıldı.`);
  }

  // Kalıcılık: düzen değişince gecikmeli yazılır. Çekirdek panel herhangi bir yoldan kaybolursa düzen sıfırlanır.
  let saveTimer = 0;
  /** Bekleyen gecikmeli kaydı hemen yazar (sahne modu girişi). */
  function flushSave() {
    captureColumnWidth();
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    saveTimer = 0;
    persistLayout(true);
  }
  const onPointerDown = (e) => { dragging = Boolean(e.target?.closest?.('.dv-sash')); }; // yalnız sash sürüklemesi genişliği modele yazar (menü/düğme tıklaması eski DOM genişliğini modele geri yazmasın)
  const onPointerUp = () => {
    if (dragging) widthDirty = true; // dockview düzen olayını bırakmadan sonra verebilir: bırakışta da işaretle (değişmediyse capture no-op)
    dragging = false;
  };
  dockHost.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('pointerup', onPointerUp, true);
  window.addEventListener('pointercancel', onPointerUp, true);
  disposers.push(() => {
    dockHost.removeEventListener('pointerdown', onPointerDown, true);
    window.removeEventListener('pointerup', onPointerUp, true);
    window.removeEventListener('pointercancel', onPointerUp, true);
  });
  const layoutSub = dock.onDidLayoutChange(() => {
    if (restoring || workspace.sceneMode) return; // sahne modunda kayıt askıda
    if (dragging) widthDirty = true;
    if (missingCore().length) {
      console.warn(`[studio] çekirdek panel kapatılamaz (${missingCore().join(', ')}); düzen sıfırlandı.`);
      queueMicrotask(() => resetLayout());
      return;
    }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = 0;
      captureColumnWidth(); // sütun sash'ı sürüklendiyse genişlik modele yazılır (kalıcı)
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
    /** Çalışma alanı modeli (şerit, panel düzeni, sahne modu; ui/workspace-model.js). */
    workspace,
    /** Kütüphane paneli ⌘K aç/kapa (Canlı'da etkisiz) / kısayol kartı açıcıları (main.js `openPalette` / `openShortcuts` kısayollarına bağlar) ve panel yüzü. */
    openPalette: () => libraryDock.toggle(null, { fromKey: true }),
    libraryDock,
    openShortcuts: () => shortcutCard.open(),
    /** Projektör kartı içeriği (dock dışı; T6 çipin kartına bağlar) ya da null. */
    projectorCard,
    /** Panel düzeni durumu uygula (hazır düzen/taraf/gizli/genişlik; panel-layout-model.js çıktısı). Sahne modunda false. */
    applyPanelState,
    /** ⌘\: yan sütunu gizle/göster (sahne modunda yok sayılır). */
    toggleColumn: () => handleLayoutAction({ type: 'toggleColumn' }),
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

const BAR_ICONS = {
  set: ['M4 7h9M17 7h3M4 17h3M11 17h9', 'M17 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z', 'M11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z'],
};

/** Üst çubuk düğmesi ikonu (24×24 çizgi, `currentColor`). */
function barIcon(name) {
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
  for (const d of BAR_ICONS[name] ?? []) {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}
