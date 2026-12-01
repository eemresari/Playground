// platform/index.js — platform adaptörü seçimi (ADR-0016 §3). main.js çağırır ve çekirdeğe enjekte eder; çekirdek
// (core/**) bu klasörü içe aktarmaz.
// Arayüz: { kind, autosave: { read, write, flush, keepCorrupt }, project: { open, save, reset, opened }, notify,
// onBeforeClose } (ADR yüzüne ek: project.reset — yeni projede Electron'un tuttuğu son yolu unutturur;
// project.opened — açılan dosya yüklenince onu mevcut proje yapar (yüklenemezse çağrılmaz); onBeforeClose —
// kapanışta otomatik kayıt boşaltması için tek kanca.)
import { createBrowserPlatform } from './browser.js';
import { createElectronPlatform } from './electron.js';

/**
 * window.studioHost (Electron preload'u) varsa Electron adaptörü, yoksa tarayıcı adaptörü.
 * @param {object} [win] varsayılan globalThis.window
 */
export function selectPlatform(win = globalThis.window) {
  const host = win?.studioHost;
  if (host && typeof host.autosaveRead === 'function') return createElectronPlatform(host);
  return createBrowserPlatform();
}

export { createBrowserPlatform, createElectronPlatform };
