// Electron yardımcıları (F3 T7a): başlatma, ana süreç sorguları, ana süreç hata toplama.
// Kabuk (electron/main.js) değiştirilmez; her şey Playwright _electron + env ile yapılır.
import { _electron } from '@playwright/test';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { e2e } from '../e2e.config.js';
import { collectConsole } from './console.js';
import { installSeedAndScene } from './seed.js';
import { config } from '../../../src/config.js';

const require = createRequire(import.meta.url);

/** Electron ikilisinin yolu (`require('electron')` yol string'i döndürür). */
export const electronPath = () => require('electron');

/** Kabuğa geçen Chromium anahtarları (sahte kamera): STUDIO_E2E_SWITCHES JSON dizisi (yolda boşluk olabilir). */
export const fakeCameraSwitches = () =>
  JSON.stringify([...e2e.fakeCameraArgs, `--use-file-for-fake-video-capture=${e2e.paths.fakeVideo}`]);

/**
 * Uygulamayı başlatır. Her çağrı kendi geçici userData klasörünü kullanır (localStorage/izin sızıntısı yok); close() siler.
 * @param {{env?: Record<string,string>, args?: string[]}} [opts]
 * @returns {{app: import('@playwright/test').ElectronApplication, mainErrors: string[], mainLogs: string[], userData: string, close: () => Promise<void>}}
 */
export async function launchElectron({ env = {}, args = [] } = {}) {
  const userData = mkdtempSync(join(tmpdir(), 'studio-e2e-'));
  const procEnv = { ...process.env };
  delete procEnv.ELECTRON_RUN_AS_NODE; // Playwright #44272: ortamda 1 ise "Process failed to launch!"
  const app = await _electron.launch({
    executablePath: electronPath(),
    args: [e2e.electron.main, ...e2e.electron.args, ...args],
    cwd: e2e.appRoot,
    timeout: e2e.electron.launchTimeoutMs,
    env: {
      ...procEnv,
      STUDIO_E2E: '1',
      STUDIO_URL: 'about:blank',
      STUDIO_USER_DATA: userData,
      STUDIO_E2E_SWITCHES: fakeCameraSwitches(),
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
  const close = async () => {
    try {
      await Promise.race([app.close(), new Promise((_, rej) => setTimeout(() => rej(new Error('close zaman aşımı')), e2e.electron.closeTimeoutMs))]);
    } catch {
      proc.kill();
    }
    rmSync(userData, { recursive: true, force: true, maxRetries: 3 });
  };
  return { app, mainErrors, mainLogs, userData, close };
}

/** Kontrol penceresinin içerik boyutunu ayarlar (Chromium projesinin viewport'uyla aynı: 1280×720). */
export async function sizeControlWindow(app) {
  const { width, height } = e2e.electron.contentSize;
  await app.evaluate((_electron, [w, h]) => globalThis.studioShell.controlWindow.setContentSize(w, h), [width, height]);
}

/** Sürüm bilgisi (Playwright browser.version() karşılığı). */
export async function versions(app) {
  return app.evaluate(() => ({ chrome: process.versions.chrome, electron: process.versions.electron }));
}

/** Ana süreçteki studioShell durumundan JSON-uyumlu bir alan okur (ör. 'switches', 'timings'). */
export async function shellState(app, key) {
  return app.evaluate((_e, k) => globalThis.studioShell[k], key);
}

// --- F3 T7b: üretim modu, menü, projektör penceresi, ana süreç sorguları ---------------------------------------------
/** Uygulama menüsünde id'li öğeyi tıklar (ana süreç). */
export async function clickMenu(app, id) {
  return app.evaluate(({ Menu }, itemId) => {
    const item = Menu.getApplicationMenu()?.getMenuItemById(itemId);
    if (!item) return false;
    item.click();
    return true;
  }, id);
}

/** Menüdeki öğenin etiketi (yoksa null). */
export async function menuLabel(app, id) {
  return app.evaluate(({ Menu }, itemId) => Menu.getApplicationMenu()?.getMenuItemById(itemId)?.label ?? null, id);
}

/** Projektör penceresini (output.html) yoklayarak bekler; page döner. */
export async function waitForProjector(app, timeoutMs, exclude = null) {
  const t0 = Date.now();
  for (;;) {
    const w = app.windows().find((x) => x !== exclude && x.url().includes('output.html'));
    if (w) return w;
    if (Date.now() - t0 > timeoutMs) throw new Error(`projektör penceresi ${timeoutMs} ms içinde açılmadı`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

/**
 * Üretim modu (studio://app): STUDIO_URL=about:blank ile açılır, init script'ler kurulur, sonra studio://'a gidilir
 * (kabuk dosyaları ve protokol dev sunucusuz). window.gommage yok → hazır olma dataset.studioReady ile.
 * @param {{env?:object, scene?:object, query?:string, onRequest?:(r:import('@playwright/test').Request)=>void}} [opts]
 */
export async function openProduction({ env = {}, scene, query = '', onRequest } = {}) {
  const el = await launchElectron({ env });
  const context = el.app.context();
  const errors = collectConsole(context);
  if (onRequest) context.on('request', onRequest);
  if (scene) {
    await context.addInitScript(({ key, json }) => {
      // sahne yalnız uygulama sayfalarında (studio://), projektör penceresinde değil
      if (location.protocol !== 'studio:' || location.pathname.endsWith('output.html')) return;
      localStorage.setItem(key, json);
    }, { key: config.scene.storageKey, json: JSON.stringify(scene) });
  }
  await installSeedAndScene(context, null);
  const page = await el.app.firstWindow();
  await sizeControlWindow(el.app);
  const t0 = Date.now();
  await page.goto(`${e2e.electron.productionUrl}${query ? `?${query}` : ''}`);
  await page.waitForFunction(() => document.documentElement.dataset.studioReady === '1', null, { timeout: e2e.timeouts.ready });
  return { ...el, context, page, errors, readyMs: Date.now() - t0 };
}
