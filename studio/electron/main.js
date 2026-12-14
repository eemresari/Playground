// electron/main.js — Electron ana süreci (ESM). F3 kabuğundan (legacy/app/electron/main.js) evrildi, ADR-0016.
// Bölümler: 1 başlangıç ayarları · 2 güvenlik (gezinme, window.open, izinler) · 3 özel protokol (dist/) ·
// 3b varlık deposu + varlik:// protokolü (ADR-0020) · 4 kontrol penceresi (preload: window.studioHost) + hazır olma + kapanışta otomatik kayıt boşaltma ·
// 5 projektör ekranı + menü · 6 yaşam döngüsü.
// Kabuk → uygulama: DOM seçicisi yok; menü sayfadaki window.studio API'sini çağırır (config.studioApi).
// Uygulama → kabuk: preload (studioHost) → IPC (lib/ipc.js). Sayılar electron/config.js'te.
// Kullanım: npm run studio | studio:dev (run.mjs başlatır).
import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, screen, session } from 'electron';
import { execFile } from 'node:child_process';
import * as fsp from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shell } from './config.js';
import { config as appConfig } from '../src/config.js';
import { createAssetStore } from './lib/assets.js';
import { createAssetHandler } from './lib/assetProtocol.js';
import { effectiveEnv, isAppOrigin, isProjectorOpen, mediaCheckOk, mediaTypesOk, mimeFor, resolveAppFile, startUrl, validStartUrl } from './lib/appUrl.js';
import { chooseDisplay, frameFor, needsReopen, onDisplaysChanged } from './lib/displays.js';
import { afterConfirm, decideClose, decideQuit, flushThenClose } from './lib/closing.js';
import { registerIpc } from './lib/ipc.js';
import { createLyricsService } from './lib/lyrics.js';
import { editableFocusScript, readyProbeScript, studioCallScript, studioQueryScript, textSelectionScript } from './lib/studioApi.js';
import { buildReport, createNetCounter, formatReport, probePaths, probeScript } from './lib/smokeProbe.js';
import { parseSwitches } from './lib/switches.js';
import { fitWindowSize } from './lib/window-size.js';

const tStart = performance.now(); // ms, süreç başlangıcına göre
const electronDir = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(electronDir, '..');
const distDir = resolve(appRoot, shell.protocol.distDir);
const smoke = process.argv.includes('--smoke');
// Paketli sürümde (app.isPackaged) geliştirme/test değişkenleri yok sayılır: tek başlangıç origin'i studio://app
const env = effectiveEnv(process.env, app.isPackaged, shell.devEnv);
const e2e = env.STUDIO_E2E === '1';
const START = startUrl(env, shell.protocol, shell.security.loopbackHosts);
// Paketli sürümde loopback origin'leri uygulama sayılmaz (appUrl.isAppOrigin)
const originRules = { protocol: shell.protocol, start: START, loopbackHosts: shell.security.loopbackHosts, packaged: app.isPackaged };

const ms = () => Math.round(performance.now() - tStart);
const log = (...a) => console.log('[studio]', ...a);
const fail = (...a) => console.error('[studio:error]', ...a);
if (env.STUDIO_URL?.trim() && !validStartUrl(env.STUDIO_URL, shell.security.loopbackHosts)) {
  fail(`STUDIO_URL reddedildi (yalnız loopback http(s) ya da about:blank): ${env.STUDIO_URL}`);
}

/** Test için ana süreç durumu (Playwright electronApp.evaluate ile okunur). */
const studioShell = (globalThis.studioShell = {
  startUrl: START,
  controlWindow: null,
  projectorWindow: null,
  // son projektör açılışı/yerleşimi → { displayId, mode, bounds (İSTENEN), frame, fake }. Pencere açılmadan null.
  projector: null,
  lastDisplayAction: null, // son onDisplaysChanged sonucu
  timings: {}, // { window, ready } ms
  switches: [],
  projectsDir: null, // userData/projeler (ready sonrası)
  assetsDir: null, // userData/varliklar (ready sonrası; e2e depo denetimi)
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
  // Varlık deposu (ADR-0020 §3): salt okunur, akışlı, aralıklı; corsEnabled → <img crossOrigin> / doku yüklemesi
  {
    scheme: shell.assets.scheme,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
  },
]);

// --- 2. Güvenlik tabanı ------------------------------------------------------------------------------------
/**
 * Projektör penceresi seçenekleri: ekran seçimi (chooseDisplay), siyah zemin, projektör ekranında çerçevesiz +
 * ekran sınırları, tek/ana ekranda çerçeveli pencere. UYARI: webPreferences (preload, sandbox, nodeIntegration,
 * contextIsolation) burada ASLA ayarlanmaz; opener'dan farklıysa Electron çocuğu ayrı süreçte açar ve window.open()
 * null döner (çizim kopar). F5 R1 denemesi: preload'lu opener'da popup aynı süreçte açılıyor, WebGPU çizimi geçiyor.
 */
let forcedChoice = null;
function projectorWindowOptions() {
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
  // Alt çerçeveler (iframe) de uygulama origin'iyle sınırlı; boş çerçevenin başlangıç sayfası geçer.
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
    // Mikrofon ve kamera evet (ADR-0019 §4, ADR-0021): mediaTypes yalnız audio/video içermiyorsa (ör. ekran) reddet
    if (ok && permission === 'media') ok = mediaTypesOk(details?.mediaTypes);
    if (!ok) log(`izin reddedildi: ${permission} (${url})`);
    callback(ok);
  });
  ses.setPermissionCheckHandler((_contents, permission, requestingOrigin, details) => {
    if (!allowed.has(permission) || !isAppOrigin(requestingOrigin, originRules)) return false;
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

// --- 3b. Varlık deposu + varlik:// (ADR-0020 §2–§3) ---------------------------------------------------------------
// İçerik adresli depo userData/varliklar/; renderer dosyayı parçalı IPC ile verir (lib/ipc.js), varlik://depo/<sha256>
// ile okur. Protokol işleyicisi yalnız depo dizinindeki kimlikleri sunar (yol yok, yol geçişi imkânsız).
let assetStore = null;

async function installAssets(ses) {
  const root = join(app.getPath('userData'), shell.assets.dir);
  studioShell.assetsDir = root;
  assetStore = createAssetStore({
    root,
    tempDir: shell.assets.tempDir,
    retry: shell.assets.renameRetry,
    idleMs: shell.assets.sessionIdleMs,
  });
  try {
    const n = await assetStore.init();
    log(`varlık deposu: ${n} varlık`);
  } catch (e) {
    fail(`varlık deposu açılamadı: ${e.message}`);
  }
  ses.protocol.handle(
    shell.assets.scheme,
    createAssetHandler({
      lookup: assetStore.lookup,
      allowOrigin: (origin) => isAppOrigin(origin, originRules),
      mime: shell.protocol.mime,
      protocol: { scheme: shell.assets.scheme, host: shell.assets.host },
      chunkBytes: shell.assets.readChunkBytes,
    }),
  );
  studioShell.assets = assetStore; // test kancası (yalnız ana süreç)
}

// --- 4. Kontrol penceresi + hazır olma + kapanış -------------------------------------------------------------
let ipc = null; // registerIpc sonucu (ready sonrası)

function createControlWindow() {
  // Boyut ana ekranın çalışma alanına kıstırılır (ADR-0038: pencere 1440 + Kütüphane paneli; küçük ekranda taşmasın).
  const size = fitWindowSize(shell.window, screen.getPrimaryDisplay().workArea);
  studioShell.windowRequest = size; // test kancası: istenen boyut (macOS Stage Manager gibi OS kısıtları gerçek boyutu daraltabilir)
  const win = new BrowserWindow({
    ...(Number.isFinite(size.x) ? { x: size.x, y: size.y } : {}),
    width: size.width,
    height: size.height,
    minWidth: size.minWidth,
    minHeight: size.minHeight,
    backgroundColor: shell.window.backgroundColor,
    title: shell.appName,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false, // motor bu pencerenin rAF'ında döner (F3 R4)
      preload: join(electronDir, shell.preload), // yalnız window.studioHost (ADR-0016 §3)
    },
  });
  win.once('ready-to-show', () => {
    studioShell.timings.window = ms();
    win.show();
  });

  // Kapanış (R8): pencere kapanmadan renderer'dan otomatik kaydı boşaltması istenir ('flush'); yanıt ya da zaman
  // aşımından sonra gerçekten kapanır. app.quit (Cmd+Q) da bu yoldan geçer.
  // F9 T39: kirli projede önce Kaydet/Kaydetme/Vazgeç sorulur (tek karar noktası bu olay; X, Cmd+W, Cmd+Q aynı yol).
  let flushed = false;
  let closing = false; // diyalog ya da flush sürüyor: eşzamanlı ikinci close yutulur
  const flushClose = () =>
    flushThenClose({
      flush: () => ipc.sendCommand(win, shell.close.flushCommand, shell.close.flushTimeoutMs),
      close: () => {
        flushed = true;
        if (!win.isDestroyed()) win.close();
      },
      timeoutMs: shell.close.flushTimeoutMs,
      log,
      fail,
    });
  const confirmThenClose = async () => {
    let close = false;
    try {
      const choice = await ipc.askUnsaved();
      let savedClean = false;
      if (choice === 'save') {
        // Zaman aşımı yok (kaydet diyaloğu kullanıcıda); yansıyan bayrak temizse kapanır, iptal/hata → açık kalır.
        await callStudio('saveProject');
        // Kesin sonuç renderer'dan (tracker.check); yanıtsızsa temiz sayılmaz (yansıyan bayrak eski olabilir) → açık kalır.
        savedClean = (await queryDirty(win)) === false;
      }
      close = afterConfirm(choice, savedClean) === 'close';
    } catch (e) {
      fail(`kapanış onayı: ${e?.message ?? e}`); // belirsizlikte çalışma kaybedilmez: açık kal
    }
    if (close) return flushClose();
    closing = false;
  };
  // Kirli bayrak kesin olmalı: renderer tracker'ı gecikmeli bildirir (düzenlemeden hemen sonraki kapanışta yansıyan bayrak
  // eski olabilir). Önce renderer'a eşzamanlı denetim yaptırılır; yanıtsızsa kirli sayılır (sormak, iş kaybetmekten iyidir).
  const resolveDirty = async () => {
    if (!shell.close.confirm) return false;
    const live = await queryDirty(win);
    if (typeof live === 'boolean') return live;
    log('kirli denetimi yanıtsız: kirli sayılıyor, onay sorulacak');
    return true;
  };
  const startClose = async () => {
    let dirty = false;
    try {
      dirty = await resolveDirty();
    } catch (e) {
      fail(`kapanış: kirli denetimi: ${e?.message ?? e}`);
      dirty = shell.close.confirm; // belirsizlikte sor
    }
    if (decideClose({ dirty, smoke, forced: false, busy: false }) === 'confirm') confirmThenClose();
    else flushClose();
  };
  win.on('close', (e) => {
    if (flushed || smoke) return;
    e.preventDefault();
    if (decideClose({ dirty: false, smoke, forced: false, busy: closing }) === 'ignore') return; // eşzamanlı ikinci close
    closing = true;
    startClose();
  });
  const wcId = win.webContents.id;
  // Yarım kalan varlık içe aktarmaları: sayfa yeniden yüklenir/gezinirse ya da renderer çökerse o pencerenin
  // oturumları iptal (geçici dosyalar silinir, maxSessions dolu kalmaz). Pencere kapanışı ipc.forget'te.
  const abortImports = (why) => {
    assetStore?.abortAll(wcId).then((n) => {
      if (n) log(`varlık içe aktarma iptal (${why}): ${n} oturum`);
    }).catch((e) => fail(`varlık oturumları iptal edilemedi: ${e.message}`));
  };
  win.webContents.on('did-start-navigation', (details) => {
    if (details.isMainFrame && !details.isSameDocument) {
      abortImports('gezinme');
      ipc?.resetDirty(wcId);
    }
  });
  win.webContents.on('render-process-gone', () => abortImports('renderer bitti'));
  win.on('closed', () => {
    ipc?.forget(wcId);
    studioShell.controlWindow = null;
    // Projektör kontrol penceresinin canvas'ından beslenir; kontrol kapanınca açık kalmasın
    const p = studioShell.projectorWindow;
    if (p && !p.isDestroyed()) p.close();
  });
  studioShell.controlWindow = win;
  return win;
}

/** dataset.studioReady'i yoklar. Hazır → '[studio] hazır <ms>'; dataset.studioError / zaman aşımı → [studio:error]. */
function watchReady(win) {
  const deadline = performance.now() + shell.ready.timeoutMs;
  return new Promise((done) => {
    const tick = async () => {
      if (win.isDestroyed()) return done(false);
      let s = null;
      try {
        s = await win.webContents.executeJavaScript(readyProbeScript);
      } catch {
        /* gezinme sürüyor */
      }
      if (s?.ready) {
        studioShell.timings.ready = ms();
        log(`hazır ${studioShell.timings.ready} ms · ${s.backend} · Chromium ${process.versions.chrome} · Electron ${process.versions.electron}`);
        return done(true);
      }
      if (s?.error) {
        fail(`uygulama hatası: ${s.error}`);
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

/**
 * Sayfadaki window.studio API'sini çağırır (config.studioApi[name]). userGesture: window.open ve dosya seçici için.
 * @returns {Promise<boolean>} işlev bulundu ve çağrıldı mı
 */
async function callStudio(name) {
  const win = studioShell.controlWindow;
  if (!win || win.isDestroyed()) return false;
  try {
    const found = await win.webContents.executeJavaScript(studioCallScript(shell.studioApi[name]), true);
    if (!found) log(`window.studio.${shell.studioApi[name]} yok (uygulama hazır değil?)`);
    return found;
  } catch (e) {
    fail(`window.studio.${shell.studioApi[name]}: ${e.message}`);
    return false;
  }
}

/**
 * Kontrol penceresinden kesin kirli bayrağı ister (window.studio.commands.checkDirty). Zaman aşımı, işlev yokluğu ya da
 * hata → undefined (çağıran kirli sayar).
 * @returns {Promise<boolean|undefined>}
 */
async function queryDirty(win) {
  if (!win || win.isDestroyed()) return undefined;
  let timer;
  const timeout = new Promise((r) => {
    timer = setTimeout(() => r(undefined), shell.close.dirtyCheckTimeoutMs);
  });
  try {
    const v = await Promise.race([win.webContents.executeJavaScript(studioQueryScript(shell.studioApi.checkDirty), true), timeout]);
    return typeof v === 'boolean' ? v : undefined;
  } catch (e) {
    log(`kirli denetimi yanıtlanmadı (${e?.message ?? e}); kirli sayılır`);
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/** Düzen › Geri al/Yinele: odak düzenlenebilir alandaysa metin geri al (sayfa), değilse graph komutu. */
async function undoRedo(kind) {
  const win = studioShell.controlWindow;
  if (!win || win.isDestroyed()) return;
  let editable = false;
  try {
    editable = await win.webContents.executeJavaScript(editableFocusScript);
  } catch {
    /* sayfa yükleniyor */
  }
  if (editable) win.webContents[kind]();
  else await callStudio(kind);
}

/**
 * Düzen › Kopyala/Yapıştır/Çoğalt (ADR-0043, R7 kalıbı): odak düzenlenebilir alandaysa yerel metin işlemi (copy/paste;
 * Çoğalt için yerel karşılık yok, hiçbir şey yapılmaz), değilse uygulama komutu. Komut her zaman kontrol penceresine gider
 * (projektör odaktayken de).
 * @param {'copySelection'|'pasteClipboard'|'duplicateSelection'} name
 * @param {'copy'|'paste'|null} native
 */
async function editCommand(name, native) {
  const win = studioShell.controlWindow;
  if (!win || win.isDestroyed()) return;
  let editable = false;
  try {
    editable = await win.webContents.executeJavaScript(editableFocusScript);
    // Kopyala: odak alan değilse de seçili düz metin varsa yerel kopya (rol kalktığı için kaybolmasın)
    if (!editable && native === 'copy') editable = await win.webContents.executeJavaScript(textSelectionScript);
  } catch {
    /* sayfa yükleniyor */
  }
  if (editable) {
    if (native) win.webContents[native]();
  } else await callStudio(name);
}

// --- 5. Projektör ekranı + uygulama menüsü ---------------------------------------------------------------------
let projectorPref = shell.projector.preferredDisplayId; // menüden seçilen ekran çalışma süresince config'i geçer
let lastDisplays = [];
const isDev = Boolean(env.STUDIO_URL) && START !== 'about:blank' && START === env.STUDIO_URL.trim();

/** STUDIO_E2E=1 iken STUDIO_FAKE_SPOTIFY (fikstür JSON yolu) → sahte Spotify/LRCLIB (ADR-0041 §12); yoksa/okunamazsa null (gerçek). */
function readFakeLyrics() {
  const file = e2e ? env[shell.lyrics.fakeEnv]?.trim() : '';
  if (!file) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    fail(`${shell.lyrics.fakeEnv} okunamadı: ${e.message}`);
    return null;
  }
}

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
 * Kapanan projektörü yeniden açar. Opener sayfası `window.closed`'ı bir an geç görebilir: pencere görünene dek
 * window.studio.projector.open() config.projector.reopen aralıklarıyla yeniden çağrılır.
 */
async function reopenProjector() {
  const { attempts, intervalMs } = shell.projector.reopen;
  for (let i = 0; i < attempts; i++) {
    if (!(await openProjector())) return false;
    await new Promise((r) => setTimeout(r, intervalMs));
    if (studioShell.projectorWindow && !studioShell.projectorWindow.isDestroyed()) return true;
  }
  return false;
}

/**
 * Açık projektör penceresini yeni yerleşime taşır. Çerçeve değişecekse (borderless ↔ windowed) pencere kapatılıp
 * aynı yerleşimle yeniden açılır (opener bağlantısını uygulama kurar). Dönüş: 'reopen' | 'move'.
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

const openProjector = () => callStudio('projectorOpen');

async function closeProjector() {
  // Önce uygulamaya bildir (bağlantıyı düzgün koparsın); işlev yoksa pencereyi kabuk kapatır
  const win = studioShell.projectorWindow;
  if (!(await callStudio('projectorClose')) && win && !win.isDestroyed()) win.close();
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
    relocateProjector(win, chooseDisplay(displays, primaryId, projectorPref, shell.projector));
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

function displayLabel(d, i, primaryId) {
  const size = `${d.bounds.width}×${d.bounds.height}`;
  return `Ekran ${i + 1}${d.label ? ` · ${d.label}` : ''} · ${size}${d.id === primaryId ? ' (ana)' : ''}`;
}

/** Projektörün bulunduğu (pencere kapalıysa açılınca seçilecek) ekranın kimliği. Menü radio'su ve displaysList aynı değeri kullanır. */
function activeDisplayId(displays, primaryId) {
  return studioShell.projectorWindow && studioShell.projector
    ? studioShell.projector.displayId
    : chooseDisplay(displays, primaryId, projectorPref, shell.projector).displayId;
}

function buildMenuTemplate() {
  const mac = process.platform === 'darwin';
  const { displays, primaryId } = readDisplays();
  const active = activeDisplayId(displays, primaryId);

  const file = [
    { id: 'file-new', label: 'Yeni', accelerator: 'CmdOrCtrl+N', click: () => callStudio('newProject') },
    { id: 'file-open', label: 'Aç…', accelerator: 'CmdOrCtrl+O', click: () => callStudio('openProject') },
    { type: 'separator' },
    { id: 'file-save', label: 'Kaydet', accelerator: 'CmdOrCtrl+S', click: () => callStudio('saveProject') },
    { id: 'file-save-as', label: 'Farklı kaydet…', accelerator: 'Shift+CmdOrCtrl+S', click: () => callStudio('saveProjectAs') },
    ...(mac ? [] : [{ type: 'separator' }, { id: 'quit', label: 'Çık', role: 'quit' }]),
  ];

  // Geri al/Yinele/Kopyala/Yapıştır özel öğe (rol değil): macOS rolü Cmd+Z/C/V'yi metin alanına yönlendirir, graph'a ulaşmaz (R7)
  const edit = [
    { id: 'edit-undo', label: 'Geri al', accelerator: 'CmdOrCtrl+Z', click: () => undoRedo('undo') },
    { id: 'edit-redo', label: 'Yinele', accelerator: mac ? 'Shift+Cmd+Z' : 'Ctrl+Y', click: () => undoRedo('redo') },
    { type: 'separator' },
    { label: 'Kes', role: 'cut' },
    { id: 'edit-copy', label: 'Kopyala', accelerator: 'CmdOrCtrl+C', click: () => editCommand('copySelection', 'copy') },
    { id: 'edit-paste', label: 'Yapıştır', accelerator: 'CmdOrCtrl+V', click: () => editCommand('pasteClipboard', 'paste') },
    { id: 'edit-duplicate', label: 'Çoğalt', accelerator: 'CmdOrCtrl+D', click: () => editCommand('duplicateSelection', null) },
    { label: 'Tümünü seç', role: 'selectAll' },
  ];

  const projector = [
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
  ];

  const view = [
    // Düzeni sıfırla: kabuk yalnız sayfadaki komutu çağırır (varsayılan dock yerleşimi); kısayolu yok
    { id: 'reset-layout', label: 'Düzeni sıfırla', click: () => callStudio('resetLayout') },
    { type: 'separator' },
    { id: 'fullscreen', label: 'Tam ekran', role: 'togglefullscreen' },
    ...(isDev
      ? [
          { type: 'separator' },
          { id: 'reload', label: 'Yeniden yükle', role: 'reload' },
          { id: 'devtools', label: 'Geliştirici araçları', role: 'toggleDevTools' },
        ]
      : []),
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
    { id: 'file', label: 'Dosya', submenu: file },
    { id: 'edit', label: 'Düzen', submenu: edit },
    { id: 'projector', label: 'Projektör', submenu: projector },
    { id: 'view', label: 'Görünüm', submenu: view },
  ];
}

function rebuildMenu() {
  if (!app.isReady()) return;
  Menu.setApplicationMenu(Menu.buildFromTemplate(buildMenuTemplate()));
  ipc?.notifyDisplaysChanged(); // menü radio'su ile renderer'daki ekran listesi birlikte güncel kalır
}

// Test kancaları (yalnız ana süreç nesnesi; renderer'dan erişilemez)
studioShell.menu = { rebuild: rebuildMenu };
studioShell.getDisplays = readDisplays;
studioShell.refreshDisplays = handleDisplaysChanged;
studioShell.openProjector = openProjector;
studioShell.closeProjector = closeProjector;
studioShell.setProjectorDisplay = setProjectorDisplay;
studioShell.callStudio = callStudio;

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
  if (!(await openProjector())) fail('projektör açılamadı (window.studio.projector.open yok)');
}

// --- 5b. --smoke raporu (F9 T41; K75–K79) ------------------------------------------------------------------------
// Hazır olunca (ya da hazır olmadan / zaman aşımında) kontrol penceresinde sonda koşar, stdout'a tek `[smoke] {json}`
// satırı yazar; ok → çıkış 0, aksi halde 1. Yalnız argv ile açılır (paketlide de çalışır); test kancası değil.
let smokeNet = null; // studio:// ve varlik:// dışı istek sayacı (session.webRequest, sayfaya kanca yok)
let smokeDone = false;
const TIMED_OUT = Symbol('smoke-timeout');

function installSmokeNet(ses) {
  const own = [shell.protocol.scheme, shell.assets.scheme].map((x) => `${x}:`);
  smokeNet = createNetCounter(own, shell.smoke.probe.localSchemes);
  ses.webRequest.onBeforeRequest((details, callback) => {
    smokeNet.add(details.url);
    callback({});
  });
}

async function runSmoke(win, ready, timedOut = false) {
  if (smokeDone) return;
  smokeDone = true;
  // Her koşulda çıkılır: gövde beklenmedik biçimde atarsa süreç asılı kalmasın (smokeDone ikinci girişi engeller)
  try {
    await runSmokeBody(win, ready, timedOut);
  } catch (e) {
    fail(`smoke: ${e?.message ?? e}`);
    console.log(formatReport({ ok: false, error: String(e?.message ?? e) }, shell.smoke.reportPrefix));
    app.exit(1);
  }
}

async function runSmokeBody(win, ready, timedOut) {
  const paths = probePaths(appConfig, shell.smoke);
  let probe = null;
  if (ready && !timedOut && !win.isDestroyed()) {
    // Sonda başladıktan sonra da üst sınır geçerli (K75): executeJavaScript takılırsa rapor ok:false + çıkış 1.
    let timer;
    const limit = new Promise((r) => {
      timer = setTimeout(() => r(TIMED_OUT), Math.max(shell.smoke.timeoutMs - ms(), 0));
    });
    try {
      const got = await Promise.race([
        win.webContents.executeJavaScript(
          probeScript({ paths, h264Type: shell.smoke.probe.h264Type, fpsWindowMs: shell.smoke.fpsWindowMs }),
        ),
        limit,
      ]);
      if (got === TIMED_OUT) timedOut = true;
      else probe = got;
    } catch (e) {
      fail(`smoke sondası: ${e.message}`);
    } finally {
      clearTimeout(timer);
    }
  }
  const report = buildReport({
    probe,
    ready,
    timedOut,
    startUrl: START,
    appOrigin: `${shell.protocol.scheme}://${shell.protocol.host}`,
    netRequests: smokeNet?.external ?? 0,
    netSchemes: smokeNet?.schemes ?? {},
    elapsedMs: ms(),
    packaged: app.isPackaged,
    smoke: shell.smoke,
    paths,
  });
  console.log(formatReport(report, shell.smoke.reportPrefix));
  app.exit(report.ok ? 0 : 1);
}

// --- 6. Yaşam döngüsü ----------------------------------------------------------------------------------------
// Tek örnek: ikinci açılış mevcut pencereyi öne getirir ve kendisi kapanır (userData başına; e2e ayrı userData kullanır).
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  log('stüdyo zaten açık: mevcut pencere öne getiriliyor');
  app.quit();
} else {
  // --smoke üst sınırı: sonda ya da hazır olma takılırsa rapor ok:false + çıkış 1 (K75)
  if (smoke) setTimeout(() => runSmoke(studioShell.controlWindow, false, true), shell.smoke.timeoutMs);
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
  // Geliştirme sürümünde Dock simgesi Electron'unkidir; paketli sürüm simgesini .icns'ten alır.
  if (!app.isPackaged && process.platform === 'darwin') app.dock?.setIcon(join(electronDir, '..', 'assets-src', 'icon.png'));
  if (smoke) installSmokeNet(ses);
  installProtocol(ses);
  installPermissionHandlers(ses);
  await installAssets(ses);
  studioShell.projectsDir = join(app.getPath('userData'), shell.files.dir);
  const documentsDir = env.STUDIO_DOCUMENTS_DIR || app.getPath('documents'); // e2e/dev: gerçek Belgeler'e yazmamak için (paketlide yok sayılır)
  const lyrics = createLyricsService({
    exec: promisify(execFile),
    fetch: (url, init) => net.fetch(url, init), // Chromium ağ yığını (sistem proxy'si); yalnız ana süreç
    fs: fsp,
    clock: { now: () => Date.now() },
    userDataDir: join(app.getPath('userData'), shell.lyrics.dir),
    config: shell.lyrics,
    platform: process.platform,
    version: app.getVersion(),
    fake: readFakeLyrics(),
  });
  ipc = registerIpc({
    ipcMain,
    dialog,
    shell,
    paths: {
      projectsDir: studioShell.projectsDir,
      documentsDir,
      libraryDir: join(documentsDir, shell.files.projectsFolder),
      recentFile: join(app.getPath('userData'), shell.files.recentName),
    },
    getControlWindow: () => studioShell.controlWindow,
    originRules,
    log,
    fail,
    assets: assetStore,
    assetRules: { idPattern: shell.ipc.assetIdPattern, maxHasIds: shell.assets.maxHasIds },
    lyrics,
    displays: {
      read: () => {
        const { displays, primaryId } = readDisplays();
        return { displays, primaryId, activeId: activeDisplayId(displays, primaryId) };
      },
      select: setProjectorDisplay,
    },
  });
  studioShell.sendCommand = (name, timeoutMs = shell.close.flushTimeoutMs) => ipc.sendCommand(studioShell.controlWindow, name, timeoutMs);
  installDisplays();

  const win = createControlWindow();
  log(`başlatılıyor: ${START}`);
  win.loadURL(START).catch((e) => fail(`loadURL: ${e.message}`));

  // e2e (about:blank): fixture kendisi gezinir, hazır olmayı test ölçer
  if (START === 'about:blank') return;
  const ok = await watchReady(win);
  if (ok) await autoOpenProjector();
  if (smoke) await runSmoke(win, ok);
});

app.on('window-all-closed', () => app.quit());
// Cmd+Q / menü Çık / app.quit: tüm pencerelere close göndermek yerine yalnız kontrol penceresinin kapanış kararına
// yönlendirilir (Vazgeç → çıktı penceresi dahil hiçbiri kapanmaz). Pencere kapanınca (kontrol `closed` projektörü de
// kapatır) window-all-closed yeniden quit eder; o sırada kontrol penceresi yoktur → 'proceed', döngü olmaz.
app.on('before-quit', (e) => {
  const win = studioShell.controlWindow;
  const action = decideQuit({ smoke, confirm: shell.close.confirm, hasControlWindow: Boolean(win) && !win.isDestroyed() });
  if (action !== 'redirect') return;
  e.preventDefault();
  win.close();
});
// Çıkışta yarım kalan içe aktarma oturumları iptal (geçiciler silinir; kalanı açılışta init() boşaltır)
app.on('will-quit', () => {
  assetStore?.abortAll().catch(() => {});
});
