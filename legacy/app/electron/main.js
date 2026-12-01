// electron/main.js — Electron ana süreci (F3 kanıt kabuğu, ESM). Mevcut uygulamayı (src/) değiştirmeden açar.
// Bölümler: 1 başlangıç ayarları (anahtarlar, protokol) · 2 güvenlik (gezinme, window.open, izinler) ·
// 3 özel protokol (dist/) · 4 kontrol penceresi + hazır olma · 5 projektör ekranı + menü (T2) · 6 yaşam döngüsü.
// Kancalar: projectorWindowOptions, studioShell (menü: studioShell.menu.addItem — T3 'Telefon kumandası…' buradan).
// Sayılar electron/config.js'te. Kullanım: npm run studio | studio:dev (run.mjs başlatır).
import { app, BrowserWindow, Menu, protocol, screen, session, systemPreferences } from 'electron';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shell } from './config.js';
import { effectiveEnv, isAppOrigin, mediaCheckOk, mediaTypesOk, isProjectorOpen, mimeFor, resolveAppFile, startUrl, validStartUrl } from './lib/appUrl.js';
import { chooseDisplay, frameFor, needsReopen, onDisplaysChanged } from './lib/displays.js';
import { parseSwitches } from './lib/switches.js';
import { createRemoteController } from './remote.js';

const tStart = performance.now(); // ms, süreç başlangıcına göre (Node performance zaman kökeni)
const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(appRoot, shell.protocol.distDir);
const smoke = process.argv.includes('--smoke');
// Paketli sürümde (app.isPackaged) geliştirme/test değişkenleri yok sayılır: tek başlangıç origin'i studio://app
const env = effectiveEnv(process.env, app.isPackaged, shell.devEnv);
const e2e = env.STUDIO_E2E === '1';
const START = startUrl(env, shell.protocol, shell.security.loopbackHosts);
const originRules = { protocol: shell.protocol, start: START, loopbackHosts: shell.security.loopbackHosts };

const ms = () => Math.round(performance.now() - tStart);
const log = (...a) => console.log('[studio]', ...a);
const fail = (...a) => console.error('[studio:error]', ...a);
if (env.STUDIO_URL?.trim() && !validStartUrl(env.STUDIO_URL, shell.security.loopbackHosts)) {
  fail(`STUDIO_URL reddedildi (yalnız loopback http(s) ya da about:blank): ${env.STUDIO_URL}`);
}

/** Test ve sonraki görevler için ana süreç durumu (Playwright electronApp.evaluate ile okunur). */
const studioShell = (globalThis.studioShell = {
  startUrl: START,
  controlWindow: null,
  projectorWindow: null,
  // T2: son projektör açılışı/yerleşimi → { displayId, mode, bounds (İSTENEN), frame, fake }. Pencere açılmadan null.
  projector: null,
  lastDisplayAction: null, // T2: son onDisplaysChanged sonucu
  timings: {}, // { window, ready } ms
  switches: [],
});

// --- 1. Başlangıç ayarları (app 'ready' öncesi) ------------------------------------------------------------
app.setName(shell.appName);
if (env.STUDIO_USER_DATA) app.setPath('userData', env.STUDIO_USER_DATA);

for (const [name, value] of [...shell.switches, ...parseSwitches(env[shell.switchesEnv])]) {
  if (value === undefined) app.commandLine.appendSwitch(name);
  else app.commandLine.appendSwitch(name, value);
  studioShell.switches.push(value === undefined ? name : `${name}=${value}`);
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: shell.protocol.scheme,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true },
  },
]);

// --- 2. Güvenlik tabanı (K19) ------------------------------------------------------------------------------
/**
 * Projektör penceresi seçenekleri (T2): ekran seçimi (chooseDisplay), siyah zemin, projektör ekranında çerçevesiz +
 * ekran sınırları, tek/ana ekranda çerçeveli 1280×720. Uygulamanın window.open konum/boyut özellikleri yerine
 * seçilen ekran geçer. UYARI: webPreferences (sandbox/nodeIntegration/contextIsolation) burada ASLA ayarlanmaz;
 * opener'dan farklıysa Electron çocuğu ayrı süreçte açar ve window.open() null döner (çizim kopar).
 */
let forcedChoice = null;
function projectorWindowOptions(/* details */) {
  const { displays, primaryId, fake } = readDisplays();
  // Yeniden açılışta (çerçeve değişimi) taşıma kararındaki yerleşim aynen geçer; tek seferlik
  const choice = forcedChoice ?? chooseDisplay(displays, primaryId, projectorPref, shell.projector);
  forcedChoice = null;
  const frame = frameFor(choice.mode);
  studioShell.projector = { displayId: choice.displayId, mode: choice.mode, bounds: { ...choice.bounds }, frame, fake };
  const { x, y, width, height } = choice.bounds;
  return {
    backgroundColor: shell.projector.backgroundColor,
    title: shell.projector.title,
    autoHideMenuBar: true,
    useContentSize: true, // istenen boyut içerik boyutu olsun (macOS başlık çubuğu hariç)
    x,
    y,
    width,
    height,
    frame,
    ...(choice.mode === 'fullscreen' ? { fullscreen: true } : {}),
  };
}

app.on('web-contents-created', (_e, contents) => {
  // Uygulama origin'i dışına gezinme yok (dış bağlantı, yönlendirme)
  const guard = (e, url) => {
    if (!isAppOrigin(url, originRules)) {
      e.preventDefault();
      log(`gezinme engellendi: ${url}`);
    }
  };
  contents.on('will-navigate', (e) => guard(e, e.url));
  contents.on('will-redirect', (e) => guard(e, e.url));
  // Alt çerçeveler (iframe) de uygulama origin'iyle sınırlı. htmlSource iframe'i aynı origin'dedir; boş çerçevenin
  // kendi başlangıç sayfası (about:blank / about:srcdoc) geçer.
  contents.on('will-frame-navigate', (e) => {
    if (e.isMainFrame) return; // ana çerçeveyi will-navigate zaten denetler
    if (e.url === 'about:blank' || e.url === 'about:srcdoc') return;
    guard(e, e.url);
  });

  // window.open: yalnız projektör sayfası + pencere adı; gerisi kapalı
  contents.setWindowOpenHandler((details) => {
    if (isProjectorOpen(details, contents.getURL(), shell.projector)) {
      return { action: 'allow', overrideBrowserWindowOptions: projectorWindowOptions(details) };
    }
    log(`window.open engellendi: ${details.url} (${details.frameName || 'adsız'})`);
    return { action: 'deny' };
  });

  contents.on('did-create-window', (win, details) => {
    if (details.frameName !== shell.projector.windowName) return;
    studioShell.projectorWindow = win;
    rebuildMenu();
    win.on('closed', () => {
      if (studioShell.projectorWindow === win) studioShell.projectorWindow = null;
      rebuildMenu();
    });
  });

  contents.on('render-process-gone', (_ev, d) => fail(`renderer süreci bitti: ${d.reason} (${d.exitCode})`));
  contents.on('did-fail-load', (_ev, code, desc, url, isMainFrame) => {
    if (isMainFrame && code !== -3) fail(`yüklenemedi: ${url} (${code} ${desc})`); // -3: iptal (gezinme)
  });
  contents.on('console-message', (ev) => {
    if (ev.level === 'error') console.error('[studio:renderer]', ev.message);
  });
});

function installPermissionHandlers(ses) {
  const allowed = new Set(shell.security.allowPermissions);
  ses.setPermissionRequestHandler((contents, permission, callback, details) => {
    const url = details?.requestingUrl || contents.getURL();
    let ok = allowed.has(permission) && isAppOrigin(url, originRules);
    // Kamera evet, mikrofon hayır: mediaTypes boş/tanımsızsa reddet
    if (ok && permission === 'media') ok = mediaTypesOk(details?.mediaTypes);
    if (!ok) log(`izin reddedildi: ${permission} (${url})`);
    callback(ok);
  });
  ses.setPermissionCheckHandler((_contents, permission, requestingOrigin, details) => {
    if (!allowed.has(permission) || !isAppOrigin(requestingOrigin, originRules)) return false;
    // media denetiminde yalnız video (mevcut ihtiyaç: kamera); ses ya da türü belirsiz → hayır
    if (permission === 'media') return mediaCheckOk(details?.mediaType);
    return true;
  });
}

// --- 3. Özel protokol: dist/ --------------------------------------------------------------------------------
function installProtocol(ses) {
  ses.protocol.handle(shell.protocol.scheme, async (request) => {
    const file = resolveAppFile(distDir, request.url, shell.protocol);
    if (!file) return new Response('Bulunamadı', { status: 404 });
    try {
      const body = await readFile(file);
      return new Response(body, { headers: { 'content-type': mimeFor(file, shell.protocol.mime) } });
    } catch {
      log(`404: ${request.url}`);
      return new Response('Bulunamadı', { status: 404 });
    }
  });
}

// --- 4. Kontrol penceresi + hazır olma -------------------------------------------------------------------------
async function ensureCameraAccess() {
  // macOS: sistem kamera izni (TCC). Sahte kamera / e2e'de sorma.
  if (process.platform !== 'darwin' || e2e) return;
  if (studioShell.switches.some((s) => s.startsWith('use-fake-device-for-media-stream'))) return;
  const status = systemPreferences.getMediaAccessStatus('camera');
  if (status === 'not-determined') await systemPreferences.askForMediaAccess('camera');
  else if (status === 'denied' || status === 'restricted') {
    log('kamera izni yok: Sistem Ayarları › Gizlilik ve Güvenlik › Kamera');
  }
}

function createControlWindow() {
  const win = new BrowserWindow({
    width: shell.window.width,
    height: shell.window.height,
    minWidth: shell.window.minWidth,
    minHeight: shell.window.minHeight,
    backgroundColor: shell.window.backgroundColor,
    title: shell.appName,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false, // R4: motor bu pencerenin rAF'ında döner
      // preload yok: uygulama penceresi Node/IPC görmez (kabuk sayfaları için electron/preload.cjs)
    },
  });
  win.once('ready-to-show', () => {
    studioShell.timings.window = ms();
    win.show();
  });
  win.on('closed', () => {
    studioShell.controlWindow = null;
  });
  studioShell.controlWindow = win;
  return win;
}

/** dataset.studioReady'i yoklar. Hazır → '[studio] hazır <ms>'; hata kutusu/zaman aşımı → [studio:error]. */
function watchReady(win) {
  const deadline = performance.now() + shell.ready.timeoutMs;
  const probe = `(() => { const d = document.documentElement.dataset;
    return { ready: d.studioReady === '1', backend: d.studioBackend || '', fatal: document.querySelector('.fatal')?.textContent || '' }; })()`;
  return new Promise((done) => {
    const tick = async () => {
      if (win.isDestroyed()) return done(false);
      let s = null;
      try {
        s = await win.webContents.executeJavaScript(probe);
      } catch {
        /* gezinme sürüyor */
      }
      if (s?.ready) {
        studioShell.timings.ready = ms();
        log(`hazır ${studioShell.timings.ready} ms · ${s.backend} · Chromium ${process.versions.chrome} · Electron ${process.versions.electron}`);
        return done(true);
      }
      if (s?.fatal) {
        fail(`uygulama hatası: ${s.fatal}`);
        return done(false);
      }
      if (performance.now() > deadline) {
        fail(`${shell.ready.timeoutMs} ms içinde hazır olmadı`);
        return done(false);
      }
      setTimeout(tick, shell.ready.pollMs);
    };
    tick();
  });
}

// --- 5. Projektör ekranı + uygulama menüsü (T2) ---------------------------------------------------------------
let projectorPref = shell.projector.preferredDisplayId; // menüden seçilen ekran kimliği çalışma süresince config'i geçer
let lastDisplays = [];
const isDev = Boolean(env.STUDIO_URL) && START !== 'about:blank' && START === env.STUDIO_URL.trim();

/** Ekran listesi. STUDIO_E2E=1 iken STUDIO_FAKE_DISPLAYS (JSON) gerçek ekranların yerine geçer. */
function readDisplays() {
  const raw = e2e ? env[shell.fakeDisplaysEnv] : '';
  if (raw) {
    try {
      const list = JSON.parse(raw);
      if (Array.isArray(list) && list.length) {
        const primaryId = (list.find((d) => d.primary) ?? list[0]).id;
        return { displays: list, primaryId, fake: true };
      }
    } catch (e) {
      fail(`${shell.fakeDisplaysEnv} okunamadı: ${e.message}`);
    }
  }
  const displays = screen.getAllDisplays().map((d) => ({ id: d.id, bounds: { ...d.bounds }, label: d.label || '', scaleFactor: d.scaleFactor }));
  return { displays, primaryId: screen.getPrimaryDisplay().id, fake: false };
}

/** Açık projektör penceresini yeni yerleşime oturtur (çerçeve oluşturulurken sabitlenir, sonradan değişmez). */
function applyPlacement(win, { bounds, mode }) {
  if (win.isDestroyed()) return;
  if (win.isFullScreen()) win.setFullScreen(false);
  win.setBounds(bounds);
  if (mode === 'fullscreen') win.setFullScreen(true);
}

/**
 * Kapanan projektörü yeniden açar. Opener sayfası `window.closed`'ı bir an geç görebilir (düğme o sürede yalnız
 * eski pencereye odaklanır): pencere görünene dek düğme config.projector.reopen aralıklarıyla yeniden tıklanır.
 */
async function reopenProjector() {
  const { attempts, intervalMs } = shell.projector.reopen;
  for (let i = 0; i < attempts; i++) {
    if (!(await clickOpenButton())) return false;
    await new Promise((r) => setTimeout(r, intervalMs));
    if (studioShell.projectorWindow && !studioShell.projectorWindow.isDestroyed()) return true;
  }
  return false;
}

/**
 * Açık projektör penceresini yeni yerleşime taşır. Çerçeve değişecekse (borderless ↔ windowed: ekran söküldü/takıldı,
 * menüden ana ekran seçildi) pencere kapatılıp aynı yerleşimle yeniden açılır (openProjector yolu; opener bağlantısını
 * uygulama kendi kurar). Dönüş: 'reopen' | 'move'.
 */
function relocateProjector(win, choice) {
  if (needsReopen(studioShell.projector?.frame, choice.mode)) {
    log(`projektör çerçevesi değişiyor (${studioShell.projector.mode} → ${choice.mode}): pencere yeniden açılıyor`);
    win.once('closed', () => {
      forcedChoice = choice;
      reopenProjector().then((ok) => {
        forcedChoice = null; // window.open işleyicisi tükettiyse zaten null; engellendiyse bayat kalmasın
        if (!ok) fail('projektör yeniden açılamadı');
      });
    });
    win.close();
    return 'reopen';
  }
  applyPlacement(win, choice);
  studioShell.projector = { ...studioShell.projector, displayId: choice.displayId, mode: choice.mode, bounds: { ...choice.bounds } };
  return 'move';
}

/** Kontrol penceresindeki projektör düğmesini tıklar (uygulama kodu değişmez; seçici config'te). */
async function clickOpenButton() {
  const win = studioShell.controlWindow;
  if (!win || win.isDestroyed()) return false;
  const sel = JSON.stringify(shell.projector.openButtonSelector);
  try {
    return await win.webContents.executeJavaScript(
      `(() => { const b = document.querySelector(${sel}); if (!b) return false; b.click(); return true; })()`,
      true, // userGesture: window.open için gerekli
    );
  } catch (e) {
    fail(`projektör düğmesi tıklanamadı: ${e.message}`);
    return false;
  }
}

function openProjector() {
  return clickOpenButton();
}

function closeProjector() {
  const win = studioShell.projectorWindow;
  if (win && !win.isDestroyed()) win.close();
}

function toggleProjector() {
  if (studioShell.projectorWindow) closeProjector();
  else openProjector();
}

/** Menüden ekran seçimi: sonraki açılışlar için tercih; pencere açıksa oraya taşır. */
function setProjectorDisplay(id) {
  projectorPref = id;
  const win = studioShell.projectorWindow;
  if (win && !win.isDestroyed()) {
    const { displays, primaryId } = readDisplays();
    const choice = chooseDisplay(displays, primaryId, projectorPref, shell.projector);
    relocateProjector(win, choice);
  }
  rebuildMenu();
}

/** Ekran eklendi/çıkarıldı/ölçüsü değişti. Test için studioShell.refreshDisplays() ile de tetiklenir. */
function handleDisplaysChanged() {
  const { displays, primaryId } = readDisplays();
  const win = studioShell.projectorWindow && !studioShell.projectorWindow.isDestroyed() ? studioShell.projectorWindow : null;
  const current = win && studioShell.projector ? { displayId: studioShell.projector.displayId, mode: studioShell.projector.mode } : null;
  const action = onDisplaysChanged(lastDisplays, displays, current, primaryId, shell.projector);
  lastDisplays = displays;
  studioShell.lastDisplayAction = action;
  if (action.type === 'move' && win) {
    log(`projektör ekranı değişti → ${action.displayId} (${action.mode})`);
    relocateProjector(win, action);
  }
  rebuildMenu();
  return action;
}

const menuExtras = []; // dışarıdan eklenen "Stüdyo" menüsü öğeleri (T3: Telefon kumandası…)

function displayLabel(d, i, primaryId) {
  const size = `${d.bounds.width}×${d.bounds.height}`;
  return `Ekran ${i + 1}${d.label ? ` · ${d.label}` : ''} · ${size}${d.id === primaryId ? ' (ana)' : ''}`;
}

function buildMenuTemplate() {
  const mac = process.platform === 'darwin';
  const { displays, primaryId } = readDisplays();
  const active = studioShell.projectorWindow && studioShell.projector
    ? studioShell.projector.displayId
    : chooseDisplay(displays, primaryId, projectorPref, shell.projector).displayId;

  const studio = [
    {
      id: 'projector-toggle',
      label: studioShell.projectorWindow ? 'Projektör penceresini kapat' : 'Projektör penceresini aç',
      click: toggleProjector,
    },
    {
      id: 'projector-display',
      label: 'Projektör ekranı',
      submenu: displays.map((d, i) => ({
        id: `projector-display-${d.id}`,
        type: 'radio',
        label: displayLabel(d, i, primaryId),
        checked: d.id === active,
        click: () => setProjectorDisplay(d.id),
      })),
    },
    ...menuExtras,
    { type: 'separator' },
    { id: 'fullscreen', label: 'Tam ekran', role: 'togglefullscreen' },
    ...(isDev ? [{ id: 'devtools', label: 'Geliştirici araçları', role: 'toggleDevTools' }] : []),
    ...(mac ? [] : [{ type: 'separator' }, { id: 'quit', label: 'Çık', role: 'quit' }]),
  ];

  return [
    ...(mac
      ? [{
          label: shell.appName,
          submenu: [
            { label: 'Gizle', role: 'hide' },
            { label: 'Diğerlerini gizle', role: 'hideOthers' },
            { label: 'Tümünü göster', role: 'unhide' },
            { type: 'separator' },
            { id: 'quit', label: 'Çık', role: 'quit' },
          ],
        }]
      : []),
    { id: 'studio', label: 'Stüdyo', submenu: studio },
    {
      label: 'Düzen',
      submenu: [
        { label: 'Geri al', role: 'undo' },
        { label: 'Yinele', role: 'redo' },
        { type: 'separator' },
        { label: 'Kes', role: 'cut' },
        { label: 'Kopyala', role: 'copy' },
        { label: 'Yapıştır', role: 'paste' },
        { label: 'Tümünü seç', role: 'selectAll' },
      ],
    },
  ];
}

function rebuildMenu() {
  if (!app.isReady()) return;
  Menu.setApplicationMenu(Menu.buildFromTemplate(buildMenuTemplate()));
}

/** Dışa açık API: menü ve ekran kancaları (T3 / T7a / testler). */
studioShell.menu = {
  /** "Stüdyo" menüsüne öğe ekler (Projektör ekranı'ndan sonra): addItem({ id, label, click }). Menü yeniden kurulur. */
  addItem(item) {
    menuExtras.push(item);
    rebuildMenu();
  },
  rebuild: rebuildMenu,
};
studioShell.getDisplays = readDisplays;
studioShell.refreshDisplays = handleDisplaysChanged;
studioShell.openProjector = openProjector;
studioShell.closeProjector = closeProjector;
studioShell.setProjectorDisplay = setProjectorDisplay;

function installDisplays() {
  lastDisplays = readDisplays().displays;
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, handleDisplaysChanged);
  rebuildMenu();
}

/** İkinci ekran varsa ve config.projector.autoOpen açıksa projektör penceresini açar. */
async function autoOpenProjector() {
  if (!shell.projector.autoOpen || smoke) return;
  const { displays, primaryId } = readDisplays();
  if (chooseDisplay(displays, primaryId, projectorPref, shell.projector).mode === 'windowed') return; // tek ekran
  log('ikinci ekran var: projektör penceresi açılıyor');
  if (!(await clickOpenButton())) fail('projektör düğmesi bulunamadı (config.projector.openButtonSelector)');
}

// --- 6. Yaşam döngüsü ----------------------------------------------------------------------------------------
// Tek örnek: ikinci açılış mevcut pencereyi öne getirir ve kendisi kapanır (userData başına; e2e ayrı userData kullanır).
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  log('stüdyo zaten açık: mevcut pencere öne getiriliyor');
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = studioShell.controlWindow;
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });
}

if (gotLock) app.whenReady().then(async () => {
  const ses = session.defaultSession;
  installProtocol(ses);
  installPermissionHandlers(ses);
  await ensureCameraAccess();
  installDisplays();
  const remote = createRemoteController({ studioShell, log, fail }); // T3: telefon kumandası
  studioShell.menu.addItem({ id: 'remote', label: 'Telefon kumandası…', click: () => remote.open().catch((e) => fail(`kumanda penceresi: ${e.message}`)) });

  const win = createControlWindow();
  log(`başlatılıyor: ${START}`);
  win.loadURL(START).catch((e) => fail(`loadURL: ${e.message}`));

  // e2e (about:blank): fixture kendisi gezinir, hazır olmayı test ölçer
  if (START === 'about:blank') return;
  const ok = await watchReady(win);
  if (ok) await autoOpenProjector();
  if (smoke) app.exit(ok ? 0 : 1);
});

app.on('window-all-closed', () => app.quit());
