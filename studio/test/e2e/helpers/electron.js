// Electron yardımcıları (T9a): başlatma, ana süreç sorguları, taklit diyaloglar, kapanış. Kabuk (electron/main.js)
// değiştirilmez; her şey Playwright _electron + ortam değişkenleri ile yapılır (test-studio skill'i, Electron bölümü).
import { _electron } from '@playwright/test';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { e2e } from '../e2e.config.js';
import { shell } from '../../../electron/config.js';

const require = createRequire(import.meta.url);

/** Electron ikilisinin yolu (`require('electron')` yol string'i döndürür). */
export const electronPath = () => require('electron');

/**
 * Uygulamayı başlatır. Varsayılan: kendi geçici userData klasörü (localStorage/dosya sızıntısı yok); close() siler.
 * `userData` verilirse o klasör kullanılır ve close() SİLMEZ (kapat → aynı userData ile aç, E41).
 * ELECTRON_RUN_AS_NODE silinir (Playwright #44272). Chromium anahtarları STUDIO_E2E_SWITCHES ile kabuğa gider.
 * @param {{env?: Record<string,string>, args?: string[], userData?: string, documentsDir?: string, switches?: string[], autosaveText?: string}} [opts]
 * @returns {Promise<{app: import('@playwright/test').ElectronApplication, mainErrors: string[], mainLogs: string[], userData: string, documentsDir: string, exited: Promise<number|null>, close: () => Promise<void>}>}
 */
export async function launchElectron({ env = {}, args = [], userData: given, documentsDir: givenDocs, switches = [], autosaveText } = {}) {
  const owned = !given;
  const ownedDocs = !givenDocs;
  const documentsDir = givenDocs ?? mkdtempSync(join(tmpdir(), 'studio-e2e-docs-'));
  const userData = given ?? mkdtempSync(join(tmpdir(), 'studio-e2e-'));
  if (autosaveText !== undefined) {
    // Önceden yazılmış otomatik kayıt (bozuk dosya senaryosu, hazır proje): userData/projeler/<autosaveName>
    mkdirSync(join(userData, shell.files.dir), { recursive: true });
    writeFileSync(join(userData, shell.files.dir, shell.files.autosaveName), autosaveText);
  }
  const procEnv = { ...process.env };
  delete procEnv.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({
    executablePath: electronPath(),
    // --force-device-scale-factor / --force-color-profile CLI argümanı olarak GEÇMELİ: STUDIO_E2E_SWITCHES (app.commandLine,
    // 'ready' öncesi) DPR için geç kalıyor (T7 ölçümü: DPR 2). Switches env'i yine de verilir (kabuk yan yolu).
    args: [e2e.electron.main, ...e2e.electron.args, ...args],
    cwd: e2e.appRoot,
    timeout: e2e.electron.launchTimeoutMs,
    env: {
      ...procEnv,
      STUDIO_E2E: '1',
      STUDIO_URL: 'about:blank',
      STUDIO_USER_DATA: userData,
      STUDIO_DOCUMENTS_DIR: documentsDir, // gerçek ~/Documents'a asla yazılmaz (ADR-0039)
      // sRGB anahtarı AÇIKÇA: Playwright'ın kendi --force-color-profile'ı Electron'a geçmez
      STUDIO_E2E_SWITCHES: JSON.stringify([...e2e.electron.args, ...switches]),
      ...env,
    },
  });
  const mainErrors = [];
  const mainLogs = [];
  let buf = '';
  const onData = (d) => {
    buf += String(d);
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const line of lines) {
      mainLogs.push(line);
      if (line.includes(e2e.electron.mainErrorTag)) mainErrors.push(`[ana süreç] ${line.trim()}`);
    }
  };
  const proc = app.process();
  proc.stdout?.on('data', onData);
  proc.stderr?.on('data', onData);
  const exited = new Promise((res) => proc.once('exit', (code) => res(code)));
  const close = async () => {
    try {
      await Promise.race([app.close(), new Promise((_, rej) => setTimeout(() => rej(new Error('close zaman aşımı')), e2e.electron.closeTimeoutMs))]);
    } catch {
      proc.kill();
    }
    if (owned) rmSync(userData, { recursive: true, force: true, maxRetries: 3 });
    if (ownedDocs) rmSync(documentsDir, { recursive: true, force: true, maxRetries: 3 });
  };
  return { app, mainErrors, mainLogs, userData, documentsDir, exited, close };
}

/** Kontrol penceresinin içerik boyutunu ayarlar (Chromium projesinin viewport'uyla aynı: 1280×720). */
export async function sizeControlWindow(app, size = null) {
  const { width, height } = size ?? e2e.electron.contentSize;
  await app.evaluate((_electron, [w, h]) => globalThis.studioShell.controlWindow.setContentSize(w, h), [width, height]);
}

/** Sürüm bilgisi. */
export async function versions(app) {
  return app.evaluate(() => ({ chrome: process.versions.chrome, electron: process.versions.electron }));
}

/** Ana süreçteki studioShell durumundan JSON-uyumlu bir alan okur ('projector', 'switches', 'timings', 'projectsDir'). */
export async function shellState(app, key) {
  return app.evaluate((_e, k) => globalThis.studioShell[k], key);
}

/** Pencere güvenliği (K25): kontrol penceresinin webPreferences'ı + preload'ın açtığı window.studioHost anahtarları. */
export async function controlPrefs(app) {
  return app.evaluate(() => {
    const wp = globalThis.studioShell.controlWindow.webContents.getLastWebPreferences();
    return { contextIsolation: wp.contextIsolation, nodeIntegration: wp.nodeIntegration, sandbox: wp.sandbox };
  });
}
export const studioHostKeys = (page) => page.evaluate(() => Object.keys(window.studioHost ?? {}).sort());

/** Menüde id'li öğeyi tıklar (ana süreç). */
export async function clickMenu(app, id) {
  return app.evaluate(({ Menu }, itemId) => {
    const item = Menu.getApplicationMenu()?.getMenuItemById(itemId);
    if (!item) return false;
    item.click();
    return true;
  }, id);
}

/** Projektör penceresini (projector.html) yoklayarak bekler; page döner. */
export async function waitForProjector(app, timeoutMs, exclude = null) {
  const t0 = Date.now();
  for (;;) {
    const w = app.windows().find((x) => x !== exclude && x.url().includes('projector.html'));
    if (w) return w;
    if (Date.now() - t0 > timeoutMs) throw new Error(`projektör penceresi ${timeoutMs} ms içinde açılmadı`);
    await new Promise((r) => setTimeout(r, e2e.electron.startup.pollMs));
  }
}

// --- Taklit diyaloglar (K24): gerçek Belgeler klasörüne yazılmasın, native pencere açılmasın ------------------------
// ipc.js diyaloğu çağrı anında `dialog[method]`'dan okur; burada ana süreçte yerine konur. Kuyruk: her çağrı bir
// sonraki yanıtı tüketir; kuyruk boşsa İPTAL döner (test beklemediği diyaloğu fark etsin: `calls`).
/**
 * @param {import('@playwright/test').ElectronApplication} app
 * Kurulumdan sonra `mockDialogs.queueSave(app, path)`, `queueOpen(app, path)`; çağrı kaydı: `dialogCalls(app)`.
 */
export async function mockDialogs(app) {
  await app.evaluate(({ dialog }) => {
    const g = globalThis;
    g.__e2eDialog = { save: [], open: [], message: [], calls: [] };
    const take = (q) => (q.length ? q.shift() : null);
    dialog.showSaveDialog = async (...a) => {
      const opts = a[a.length - 1];
      g.__e2eDialog.calls.push({ type: 'save', defaultPath: opts?.defaultPath ?? null, title: opts?.title ?? null });
      const p = take(g.__e2eDialog.save);
      return p ? { canceled: false, filePath: p } : { canceled: true };
    };
    dialog.showOpenDialog = async (...a) => {
      const opts = a[a.length - 1];
      g.__e2eDialog.calls.push({ type: 'open', defaultPath: opts?.defaultPath ?? null, title: opts?.title ?? null });
      const p = take(g.__e2eDialog.open);
      return p ? { canceled: false, filePaths: [p] } : { canceled: true, filePaths: [] };
    };
    dialog.showMessageBox = async (...a) => {
      const opts = a[a.length - 1];
      g.__e2eDialog.calls.push({ type: 'message', message: opts?.message ?? null, buttons: opts?.buttons ?? null });
      // Kuyruk boşsa: kaydedilmemiş değişiklik diyaloğunda (0 Kaydet, 1 Kaydetme, 2 Vazgeç) 1 = Kaydetme, ki kirli projede
      // test close() takılmasın (F9 T39 kapanış onayı); diğer mesaj kutularında 0 (eski davranış).
      const dflt = Array.isArray(opts?.buttons) && opts.buttons.includes('Kaydetme') ? 1 : 0;
      return { response: g.__e2eDialog.message.length ? g.__e2eDialog.message.shift() : dflt, checkboxChecked: false };
    };
  });
}
export const queueSave = (app, path) => app.evaluate((_e, p) => globalThis.__e2eDialog.save.push(p), path);
export const queueOpen = (app, path) => app.evaluate((_e, p) => globalThis.__e2eDialog.open.push(p), path);
/** Sonraki showMessageBox yanıtı (düğme indeksi). K14: 0 Kaydet, 1 Kaydetme (discard), 2 Vazgeç (cancel). */
export const queueMessage = (app, index) => app.evaluate((_e, i) => globalThis.__e2eDialog.message.push(i), index);
export const dialogCalls = (app) => app.evaluate(() => globalThis.__e2eDialog.calls);

/**
 * Kontrol penceresini kapatır (kapanışta 'flush' → otomatik kayıt boşaltma, R8) ve süreç çıkışını bekler.
 * Döner: süreç çıkış kodu. Süreç çıkmazsa zaman aşımında hata fırlatır.
 */
export async function closeControlWindow(el) {
  await el.app.evaluate(() => globalThis.studioShell.controlWindow.close());
  return Promise.race([
    el.exited,
    new Promise((_, rej) => setTimeout(() => rej(new Error(`kontrol penceresi kapanınca süreç ${e2e.electron.close.exitTimeoutMs} ms içinde çıkmadı`)), e2e.electron.close.exitTimeoutMs)),
  ]);
}

/**
 * Otomatik dosya kaydını (ADR-0036; ayar `playground.autosave.toFile`) açar/kapatır: renderer localStorage'ı (platform.settings).
 * Ana oturum her yazımda ayarı okur, yeniden başlatma gerekmez. E67/E119 gibi "kaydet → değiştir → kapat" beklentisi olan
 * testler `false` yazar: yoksa değişiklik 2 sn sonra dosyaya yazılır ve eski beklenti (dosya değişmez/kirli kalır) bozulur.
 */
export const setFileAutosave = (page, on) => page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), ['playground.autosave.toFile', on]);
