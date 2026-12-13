// ipc.js — preload (window.studioHost) ↔ ana süreç IPC işleyicileri (ADR-0016 §3). Electron nesneleri parametreyle
// gelir (ipcMain, dialog): Vitest'te sahteleriyle sınanabilir; e2e diyalogları `dialog.showSaveDialog` vb. değiştirerek
// taklit eder (çağrı anında nesneden okunur).
// Kurallar: kanal listesi sabit (config.ipc.channels) · gönderen kontrol penceresinin ana çerçevesi + uygulama origin'i ·
// metin boyutu config'te · renderer yol göndermez, yalnız metin ve önerilen ad; son kaydedilen yol pencere başına
// ana süreçte tutulur · yanıtlar { ok: true, value } | { ok: false, error } (Türkçe mesaj).
// Açılan dosyanın yolu "mevcut proje" ancak renderer yüklemeyi onaylayınca (projectOpened + tek kullanımlık belirteç)
// olur: ayrıştırılamayan dosya (yeni sürüm, bozuk) sonraki Kaydet'te diyalogsuz üstüne yazılmaz.
import { join } from 'node:path';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { readRecent, recordRecent, renameRecentFile, parseMeta, pathKey } from './recent.js';
import { existingNamesIn, inLibrary, uniqueName } from './library.js';
import { keepCorruptSync, readText, readTextSync, renameSyncRetry, writeAtomic, writeAtomicSync } from './files.js';
import { readLink, writeLink, deleteLink } from './link.js';
import { assetDecl, assetErrorResponse, assetIds, checkText, confirmChoice, confirmOptions, displayChoice, displayList, displayName, notifyArgs, openedToken, sanitizeFileName, saveOptions, savePath, senderAllowed } from './ipcRules.js';

/**
 * @param {object} deps
 * @param {import('electron').IpcMain} deps.ipcMain
 * @param {import('electron').Dialog} deps.dialog
 * @param {object} deps.shell electron/config.js
 * @param {{ projectsDir: string, documentsDir: string, libraryDir?: string, recentFile?: string }} deps.paths recentFile verilmezse
 *   <projectsDir>/../son-projeler.json (userData); libraryDir verilmezse <documentsDir>/<files.projectsFolder> (ADR-0039)
 * @param {() => import('electron').BrowserWindow|null} deps.getControlWindow
 * @param {object} deps.originRules isAppOrigin kuralları
 * @param {(msg: string) => void} deps.log
 * @param {(msg: string) => void} deps.fail
 * @param {ReturnType<import('./assets.js').createAssetStore>} [deps.assets] varlık deposu (verilmezse varlık kanalları
 *   kurulmaz; eski testler ve depo olmadan çalışan kabuk)
 * @param {{ idPattern: string, maxHasIds: number }} [deps.assetRules]
 * @param {{ read: () => { displays: object[], primaryId: number, activeId: number|null }, select: (id: number) => void }} [deps.displays]
 *   projektör ekranı (verilmezse displaysList/projectorDisplaySet kurulmaz; F8b2 T25b)
 * @param {ReturnType<import('./lyrics.js').createLyricsService>} [deps.lyrics] lirik servisi (ADR-0041; verilmezse lirik
 *   kanalları kurulmaz). Yanıtlarda dosya yolu yok.
 */
export function registerIpc({ ipcMain, dialog, shell, paths, getControlWindow, originRules, log, fail, assets = null, assetRules = null, displays = null, lyrics = null }) {
  const C = shell.ipc.channels;
  const { maxBytes } = shell.ipc;
  const { extension: ext, renameRetry: retry } = shell.files;
  const autosaveFile = join(paths.projectsDir, shell.files.autosaveName);
  const linkFile = join(paths.projectsDir, shell.files.linkName);
  const libraryDir = paths.libraryDir ?? join(paths.documentsDir, shell.files.projectsFolder);
  const recentFile = paths.recentFile ?? join(paths.projectsDir, '..', shell.files.recentName);
  const recentOpts = { turler: shell.files.recentTurler, max: shell.files.recentMax, retry, log };
  const filters = [{ name: shell.files.filterName, extensions: [ext] }];
  const lastPath = new Map(); // webContents.id → son açılan/kaydedilen yol (renderer görmez)
  const pendingOpen = new Map(); // webContents.id → { token, file, text }: okundu, renderer onayı bekleniyor
  const dirtyById = new Map(); // webContents.id → renderer'ın son bildirdiği kirli bayrağı (documentEdited yansıması)
  const ok = (value = null) => ({ ok: true, value });
  const err = (error) => ({ ok: false, error });

  const readLinkFile = () => readLink(linkFile, { maxBytes: shell.files.linkMaxBytes });

  // Aynı dosyaya eşzamanlı yazım olmasın: yol başına promise zinciri (önceki hata sonrakini engellemez).
  const writeQueues = new Map();
  function queuedWrite(file, text) {
    const key = pathKey(file);
    const run = (writeQueues.get(key) ?? Promise.resolve()).catch(() => {}).then(() => writeAtomic(file, text, { retry }));
    const tail = run.catch(() => {});
    writeQueues.set(key, tail);
    tail.then(() => { if (writeQueues.get(key) === tail) writeQueues.delete(key); });
    return run;
  }

  // Pencere başına tek işlem zinciri (ADR-0039): create/rename/autoWrite/save yazımı sıralı; rename uçuştayken gelen autoWrite
  // yeni yolu görür ('lost' dönmez). Önceki hata sonrakini engellemez.
  const chains = new Map(); // webContents.id → son işlemin kuyruğu
  function serial(id, fn) {
    const run = (chains.get(id) ?? Promise.resolve()).then(fn);
    const tail = run.catch(() => {});
    chains.set(id, tail);
    tail.then(() => { if (chains.get(id) === tail) chains.delete(id); });
    return run;
  }
  const nameRules = { defaultName: shell.files.defaultName, maxLength: shell.files.nameMaxLength };

  const ensureDir = () => mkdirSync(paths.projectsDir, { recursive: true });

  /** Son projeler listesine yazar (en üste). Hata projeyi bozmaz. */
  function remember(file, text) {
    const meta = parseMeta(text, recentOpts.turler);
    recordRecent(recentFile, { path: file, name: meta.name || displayName(file, ext), tur: meta.tur, at: Date.now() }, recentOpts);
  }

  /**
   * Bağ ve yuva tutarlı kalsın (ADR-0036): proje dosyası kaydedildi/açıldı → bağ bu yolu gösterir ve kurtarma yuvası
   * aynı metni taşır. Hata projeyi bozmaz (kayıt zaten başarılı); günlüğe yazılır.
   */
  function syncLink(file, text) {
    try {
      ensureDir();
      writeAtomicSync(autosaveFile, text, { retry });
      writeLink(linkFile, file, { retry });
    } catch (e) {
      log(`otomatik kayıt bağı yazılamadı: ${e.message}`);
    }
  }

  /** Dosyayı okuyup açılışı onay bekleyene koyar (projectOpen ve projectOpenRecent ortak yolu). */
  async function loadForOpen(event, file) {
    const r = await readText(file, maxBytes);
    if (!r.ok) return err(r.error);
    const token = randomUUID();
    pendingOpen.set(event.sender.id, { token, file, text: r.text });
    return ok({ name: displayName(file, ext), text: r.text, token });
  }

  function controlWindow() {
    const w = getControlWindow();
    return w && !w.isDestroyed() ? w : null;
  }

  /** Diyaloğu kontrol penceresine bağlı açar (pencere yoksa bağımsız). Çağrı anında `dialog`'dan okunur (e2e taklidi). */
  function withWindow(method, options) {
    const win = controlWindow();
    return win ? dialog[method](win, options) : dialog[method](options);
  }

  function allowed(event) {
    const win = controlWindow();
    const frame = event.senderFrame;
    return senderAllowed(
      { isControl: Boolean(win) && event.sender === win.webContents, isMainFrame: Boolean(frame) && frame.parent === null, frameUrl: frame?.url },
      originRules,
    );
  }

  /** invoke işleyicisi: gönderen denetimi + hata yakalama. */
  const handle = (channel, fn) => {
    ipcMain.handle(channel, async (event, ...args) => {
      if (!allowed(event)) {
        log(`IPC reddedildi (gönderen): ${channel}`);
        return err('İzin verilmeyen gönderen.');
      }
      try {
        return await fn(event, ...args);
      } catch (e) {
        fail(`${channel}: ${e.message}`);
        return err(e.message);
      }
    });
  };

  // --- Otomatik kayıt: userData/projeler/otomatik-kayit.studyo. Yazımlar eşzamanlı (sıralı; kapanış boşaltmasıyla
  // yarışmaz). Dosya küçük; ana süreç birkaç ms bloklanır.
  handle(C.autosaveRead, () => {
    const r = readTextSync(autosaveFile, maxBytes);
    return r.ok ? ok(r.text) : err(r.error);
  });

  handle(C.autosaveWrite, (_e, text) => {
    const bad = checkText(text, maxBytes);
    if (bad) return err(bad);
    ensureDir();
    writeAtomicSync(autosaveFile, text, { retry });
    return ok();
  });

  ipcMain.on(C.autosaveFlush, (event, text) => {
    if (!allowed(event)) {
      log(`IPC reddedildi (gönderen): ${C.autosaveFlush}`);
      event.returnValue = err('İzin verilmeyen gönderen.');
      return;
    }
    const bad = checkText(text, maxBytes);
    if (bad) {
      event.returnValue = err(bad);
      return;
    }
    try {
      ensureDir();
      writeAtomicSync(autosaveFile, text, { retry });
      event.returnValue = ok();
    } catch (e) {
      fail(`${C.autosaveFlush}: ${e.message}`);
      event.returnValue = err(e.message);
    }
  });

  handle(C.autosaveKeepCorrupt, (_e, text) => {
    const bad = checkText(text, maxBytes);
    if (bad) return err(bad);
    ensureDir();
    const kept = keepCorruptSync(autosaveFile, text, { retry });
    log(`bozuk otomatik kayıt saklandı: ${kept}`);
    return ok();
  });

  // --- Proje dosyaları: native diyaloglar ana süreçte; renderer'a yol gitmez.
  handle(C.projectOpen, async (event) => {
    const prev = lastPath.get(event.sender.id);
    const res = await withWindow('showOpenDialog', {
      title: 'Proje aç',
      ...(prev ? { defaultPath: prev } : { defaultPath: paths.documentsDir }),
      properties: ['openFile'],
      filters,
    });
    if (res.canceled || !res.filePaths?.length) return ok(null);
    return loadForOpen(event, res.filePaths[0]);
  });

  // Son projeler (ADR-0034 §6): var olan dosyalar, en yeni başta. Açma yalnız listedeki yolu kabul eder.
  // current: gönderenin açık projesi (yol renderer'a yeni bir yerden çıkmaz; yalnız bayrak).
  handle(C.projectRecent, (event) => {
    const cur = lastPath.get(event.sender.id);
    const curKey = cur ? pathKey(cur) : null;
    return ok(readRecent(recentFile, recentOpts).map((e) => ({ ...e, current: curKey !== null && pathKey(e.path) === curKey })));
  });
  handle(C.projectOpenRecent, async (event, path) => {
    if (typeof path !== 'string' || path === '') return err('Geçersiz proje yolu.');
    const entry = readRecent(recentFile, recentOpts).find((e) => pathKey(e.path) === pathKey(path));
    if (!entry) return err('Bu proje son projeler listesinde yok.');
    return loadForOpen(event, entry.path);
  });

  // Renderer açılan metni ayrıştırıp yükledi: yol artık mevcut proje (Kaydet diyalogsuz buraya yazar).
  // lastPath değişimi pencere zincirinden geçer (uçuştaki create/rename sonradan eski yolu geri koymasın).
  handle(C.projectOpened, (event, token) => {
    const id = event.sender.id;
    const p = pendingOpen.get(id);
    pendingOpen.delete(id);
    return serial(id, () => {
      const file = openedToken(p, token);
      if (file) {
        lastPath.set(id, file);
        remember(file, p.text);
        syncLink(file, p.text);
      }
      return ok(Boolean(file));
    });
  });

  handle(C.projectSave, async (event, text, opts) => {
    const bad = checkText(text, maxBytes);
    if (bad) return err(bad);
    const { as, suggestedName } = saveOptions(opts);
    const id = event.sender.id;
    let chosen = null; // diyalogdan seçilen yol (diyalog zincirin dışında: uzun sürebilir)
    // "mevcut proje var mı" kararı zincirde taze okunur (uçuştaki create/rename/reset sonrası); diyalog zincirin dışında.
    const cur = as ? lastPath.get(id) : await serial(id, () => lastPath.get(id));
    if (as || !cur) {
      const file = cur;
      const name = sanitizeFileName(suggestedName, nameRules);
      const dir = file ? join(file, '..') : paths.documentsDir;
      const res = await withWindow('showSaveDialog', {
        title: as ? 'Farklı kaydet' : 'Kaydet',
        defaultPath: join(dir, `${name}.${ext}`),
        filters,
        properties: ['createDirectory', 'showOverwriteConfirmation'],
      });
      if (res.canceled || !res.filePath) return ok(null);
      const p = savePath(res.filePath, ext, existsSync);
      if (p.error) return err(p.error);
      chosen = p.file;
    }
    return serial(id, async () => {
      const file = chosen ?? lastPath.get(id); // diyalogsuz yolda zincir içinde taze okunur (rename sonrası yeni yol)
      if (!file) return err('Kaydedilecek proje dosyası yok.');
      await queuedWrite(file, text);
      lastPath.set(id, file);
      remember(file, text);
      syncLink(file, text);
      return ok({ name: displayName(file, ext) });
    });
  });

  // Açılışta otomatik kayıt bağı (ADR-0036): bağdaki dosya duruyorsa mevcut proje olur ve yalnız { name, text } döner
  // (yol renderer'a gitmez). Bağ hiç yok → null. Bağ vardı ama dosya yok/okunamaz → bağ silinir, { lost: true }
  // (renderer yuvayı dosyaya yeniden yaratmaz; ADR-0036).
  handle(C.projectLink, (event) => {
    const id = event.sender.id;
    return serial(id, async () => {
      const file = readLinkFile();
      if (!file) return ok(null);
      const r = await readText(file, maxBytes);
      if (!r.ok) {
        deleteLink(linkFile);
        lastPath.delete(id);
        return ok({ lost: true });
      }
      lastPath.set(id, file);
      // newer: diskteki dosya kurtarma yuvasından yeni mi (dışarıdan değişti; yuva yoksa false). Yol gitmez.
      let newer = false;
      try {
        newer = existsSync(autosaveFile) && statSync(file).mtimeMs > statSync(autosaveFile).mtimeMs;
      } catch { /* stat başarısız → false */ }
      return ok({ name: displayName(file, ext), text: r.text, newer });
    });
  });

  // Dosyaya otomatik yazım: diyalog ASLA açılmaz. Mevcut proje yoksa 'nofile'; dosya diskte yoksa bağ düşer ('lost',
  // dosya yeniden yaratılmaz); aksi halde atomik yazar ('written').
  handle(C.projectAutoWrite, (event, text) => {
    const bad = checkText(text, maxBytes);
    if (bad) return err(bad);
    const id = event.sender.id;
    return serial(id, async () => {
      const file = lastPath.get(id);
      if (!file) return ok({ status: 'nofile', skipped: true });
      if (!existsSync(file)) {
        lastPath.delete(id);
        deleteLink(linkFile);
        return ok({ status: 'lost', lost: true });
      }
      try {
        await queuedWrite(file, text);
      } catch (e) {
        log(`dosyaya otomatik yazım başarısız: ${e.message}`); // ayrıntı (yol içerebilir) yalnız ana süreç günlüğünde
        return err('Proje dosyasına yazılamadı.');
      }
      remember(file, text);
      return ok({ status: 'written' });
    });
  });

  // --- Proje kütüphanesi (ADR-0039): Belgeler/<projectsFolder>. Yanıtlarda yol yok, yalnız ad.
  // nextName: salt okunur; "<base> N" (en küçük boş N).
  handle(C.projectNextName, (_e, base) => {
    const names = existingNamesIn(libraryDir, ext);
    return ok({ name: uniqueName((n) => names.has(n), typeof base === 'string' ? base : '', { numbered: true, ...nameRules }) });
  });

  // create: kütüphanede yeni dosya (ad çakışırsa sıra eki) + mevcut proje + son projeler + bağ/yuva.
  handle(C.projectCreate, (event, text, opts) => {
    const bad = checkText(text, maxBytes);
    if (bad) return err(bad);
    const { suggestedName } = saveOptions(opts);
    const id = event.sender.id;
    return serial(id, async () => {
      try {
        mkdirSync(libraryDir, { recursive: true });
        const names = existingNamesIn(libraryDir, ext);
        const name = uniqueName((n) => names.has(n), suggestedName, { numbered: false, ...nameRules });
        const file = join(libraryDir, `${name}.${ext}`);
        await queuedWrite(file, text);
        lastPath.set(id, file);
        remember(file, text);
        syncLink(file, text);
        return ok({ name });
      } catch (e) {
        log(`proje dosyası yaratılamadı: ${e.message}`);
        return err('Proje dosyası yaratılamadı.');
      }
    });
  });

  // rename: yalnız kütüphane klasöründeki mevcut proje dosyası (kullanıcının başka yerdeki dosyasına dokunulmaz).
  // Çakışmada sıra eki (kendi adı çakışma sayılmaz); yalnız harf farkı doğrudan rename.
  handle(C.projectRename, (event, name) => {
    const id = event.sender.id;
    return serial(id, async () => {
      const cur = lastPath.get(id);
      if (!cur || !inLibrary(cur, libraryDir) || !existsSync(cur)) return ok({ renamed: false });
      const curName = displayName(cur, ext);
      const wanted = sanitizeFileName(typeof name === 'string' ? name : '', nameRules);
      if (wanted === curName) return ok({ renamed: false, name: curName });
      const names = existingNamesIn(libraryDir, ext);
      const key = (n) => n.normalize('NFC').toLowerCase();
      names.delete(key(curName)); // kendi adı çakışma değil
      const target = key(wanted) === key(curName) ? wanted : uniqueName((n) => names.has(n), wanted, { numbered: false, ...nameRules });
      const next = join(libraryDir, `${target}.${ext}`);
      try {
        renameSyncRetry(cur, next, { retry });
      } catch (e) {
        log(`proje dosyası yeniden adlandırılamadı: ${e.message}`);
        return err('Proje dosyası yeniden adlandırılamadı.');
      }
      lastPath.set(id, next);
      try {
        writeLink(linkFile, next, { retry });
      } catch (e) {
        log(`otomatik kayıt bağı yazılamadı: ${e.message}`);
      }
      const shown = (typeof name === 'string' ? name.trim() : '').slice(0, shell.files.nameMaxLength) || target; // son projelerde ad = meta.name
      renameRecentFile(recentFile, cur, next, shown, recentOpts);
      return ok({ renamed: true, name: target });
    });
  });

  handle(C.projectReset, (event) => {
    const id = event.sender.id;
    pendingOpen.delete(id);
    return serial(id, () => {
      lastPath.delete(id);
      deleteLink(linkFile);
      return ok();
    });
  });

  // Kaydedilmemiş değişiklik: yerel diyalog (Kaydet / Kaydetme / Vazgeç). Çağrı anında dialog'dan okunur (e2e taklidi).
  handle(C.confirmUnsaved, async (_e, name) => {
    const cfg = shell.ipc.confirmUnsaved;
    const res = await withWindow('showMessageBox', confirmOptions(name, cfg, shell.files.defaultName));
    return ok(confirmChoice(res?.response, cfg));
  });

  // macOS: pencere başlığındaki "belge değişti" noktası (diğer platformlarda setDocumentEdited işlemsizdir)
  // Ana süreç bayrağı yansıtır (F9 T39): kapanış onayı kararı renderer'a sormadan bu değerle verilir.
  handle(C.documentEdited, (e, dirty) => {
    dirtyById.set(e.sender.id, dirty === true);
    const w = controlWindow();
    if (typeof w?.setDocumentEdited === 'function') w.setDocumentEdited(dirty === true); // @platform darwin
    return ok();
  });

  handle(C.notify, async (_e, level, message) => {
    const a = notifyArgs(level, message, shell.ipc);
    if (a.level === 'error') {
      fail(a.message);
      await withWindow('showMessageBox', { type: 'error', title: shell.appName, message: a.message });
    } else {
      log(`${a.level === 'warn' ? 'uyarı' : 'bilgi'}: ${a.message}`);
    }
    return ok();
  });

  // --- Varlıklar (ADR-0020 §2): parçalı içe aktarma. Oturum gönderen webContents'e bağlı (başka pencere süremez,
  // pencere kapanınca forget() iptal eder). Yanıtta yol yok: { session } · { received } · künye · bool · kimlikler.
  if (assets) {
    const assetHandle = (channel, fn) =>
      handle(channel, async (event, ...args) => {
        try {
          return ok(await fn(event, ...args));
        } catch (e) {
          if (!e?.code) fail(`${channel}: ${e?.message}`);
          return assetErrorResponse(e);
        }
      });
    assetHandle(C.assetImportBegin, (event, decl) => assets.begin(assetDecl(decl), event.sender.id));
    assetHandle(C.assetImportChunk, (event, session, data) => assets.chunk(session, data, event.sender.id));
    assetHandle(C.assetImportEnd, (event, session) => assets.end(session, event.sender.id));
    assetHandle(C.assetImportAbort, (event, session) => assets.abort(session, event.sender.id));
    assetHandle(C.assetHas, (_e, ids) => {
      const list = assetIds(ids, { idPattern: assetRules.idPattern, max: assetRules.maxHasIds });
      if (!list) throw Object.assign(new Error('Geçersiz varlık kimliği listesi.'), { code: 'io' });
      return assets.check ? assets.check(list) : assets.has(list); // diskte doğrulanmış (silinen dosya düşer)
    });
  }

  // --- Ana → renderer komutları (ör. kapanışta 'flush'): yanıtı (commandDone) bekler, zaman aşımında da çözülür.
  let nextId = 0;
  const pending = new Map();
  ipcMain.on(C.commandDone, (event, id) => {
    if (!allowed(event)) return;
    const done = pending.get(id);
    if (done) done(true);
  });

  /**
   * @returns {Promise<boolean>} true: renderer bitirdi · false: zaman aşımı ya da pencere yok
   */
  function sendCommand(win, name, timeoutMs) {
    if (!win || win.isDestroyed()) return Promise.resolve(false);
    const id = ++nextId;
    return new Promise((resolve) => {
      const timer = setTimeout(() => finish(false), timeoutMs);
      function finish(v) {
        clearTimeout(timer);
        pending.delete(id);
        resolve(v);
      }
      pending.set(id, finish);
      win.webContents.send(C.command, { id, name });
    });
  }

  /** Pencere kapanınca yol unutulur, varlık içe aktarma oturumları iptal edilir (geçici dosyalar silinir). */
  function forget(webContentsId) {
    lastPath.delete(webContentsId);
    pendingOpen.delete(webContentsId);
    dirtyById.delete(webContentsId);
    assets?.abortAll(webContentsId).catch((e) => fail(`varlık oturumları iptal edilemedi: ${e.message}`));
  }

  // --- Projektör ekranı (F8b2 T25b): liste yalnız { id, label, width, height, primary, active }; seçimde kimlik listeyle doğrulanır
  if (displays) {
    handle(C.displaysList, () => {
      const { displays: list, primaryId, activeId } = displays.read();
      return ok(displayList(list, primaryId, activeId));
    });
    handle(C.projectorDisplaySet, (_e, id) => {
      const picked = displayChoice(id, displays.read().displays);
      if (picked === null) return err('Ekran bulunamadı.');
      displays.select(picked);
      return ok();
    });
  }

  // --- Lirik (ADR-0041): ağ ve işletim sistemi erişimi yalnız ana süreçte; yanıt yalnız veri (yol yok)
  if (lyrics) {
    handle(C.lyricsNowPlaying, async () => ok(await lyrics.nowPlaying()));
    handle(C.lyricsGet, async (_e, track) => ok(await lyrics.getLyrics(track)));
    handle(C.lyricsCache, async () => ok(await lyrics.cacheInfo()));
    handle(C.lyricsCacheClear, async () => ok(await lyrics.cacheClear()));
  }

  /** Ekran listesi/etkin ekran değişti: kontrol penceresine bildirir (yük yok; renderer displaysList ile yeniden okur). */
  function notifyDisplaysChanged() {
    const win = controlWindow();
    if (!win) return;
    try {
      win.webContents.send(C.displaysChanged);
    } catch (err) {
      console.warn('[ipc] displaysChanged gönderilemedi:', err?.message ?? err); // rebuildMenu düşmesin
    }
  }

  /** Kontrol penceresinin yansıyan kirli bayrağı (F9 T39). Pencere yoksa false. */
  function isDirty() {
    const win = controlWindow();
    return Boolean(win) && dirtyById.get(win.webContents.id) === true;
  }

  /** Sayfa yeniden yükleniyor: eski bayrak geçersiz (yeni sayfa kendi durumunu bildirir). */
  function resetDirty(webContentsId) {
    dirtyById.delete(webContentsId);
  }

  /** Kapanış diyaloğu: mevcut confirmUnsaved düğmeleri. Proje adı ana süreçte yalnız dosya yolundan bilinir. */
  async function askUnsaved() {
    const win = controlWindow();
    const file = win ? lastPath.get(win.webContents.id) : null;
    const name = file ? displayName(file, ext) : shell.files.defaultName;
    const cfg = shell.ipc.confirmUnsaved;
    const res = await withWindow('showMessageBox', confirmOptions(name, cfg, shell.files.defaultName));
    return confirmChoice(res?.response, cfg);
  }

  return { sendCommand, forget, autosaveFile, notifyDisplaysChanged, isDirty, resetDirty, askUnsaved };
}
