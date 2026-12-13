// platform/index.js — platform adaptörü seçimi (ADR-0016 §3). main.js çağırır ve çekirdeğe enjekte eder; çekirdek
// (core/**) bu klasörü içe aktarmaz.
// Arayüz: { kind, autosave: { read, write, flush, keepCorrupt }, project: { open, save, reset, opened, recent, openRecent }, notify,
// onBeforeClose, settings: { get, set }, confirmUnsaved({ name }) → 'save'|'discard'|'cancel', setDirty(bool) }
// (F6 T5 eki: settings kullanıcı ayarı, proje dosyası değil; confirmUnsaved yalnız Yeni/Aç'ta sorulur; setDirty macOS
// belge noktası. ADR yüzüne ek: project.reset — yeni projede Electron'un tuttuğu son yolu unutturur;
// project.opened — açılan dosya yüklenince onu mevcut proje yapar (yüklenemezse çağrılmaz); onBeforeClose —
// kapanışta otomatik kayıt boşaltması için tek kanca. F12d: project.recent() → [{ path, name, tur, at }] (tarayıcıda
// []), project.openRecent(path) → open() ile aynı { name, text, token } (tarayıcıda hata).)
// F15a (ADR-0036; yalnız Electron, tarayıcıda YOK): project.link() → { name, text } | null (açılışta otomatik kayıt bağı;
// yol dönmez), project.autoWrite(text) → { status: 'written'|'nofile'|'lost', skipped?, lost? } (diyalogsuz dosya yazımı).
// F8b2 T25b: displays: { list() → [{ id, label, width, height, primary, active }], select(id) → { ok }, onChange(fn) →
// unsubscribe } | null (tarayıcıda null; projektör ekranı seçimi yalnız Electron).
// F18 (ADR-0041): lyrics: { nowPlaying() → { state, track?, positionMs? }, get(track) → { status, synced?, plain? },
// cacheInfo() → { files, bytes }, cacheClear() } — Electron'da ana süreç (Spotify AppleScript + LRCLIB + önbellek), tarayıcıda
// 'unsupported'.
// F6b (ADR-0020 §2): assets: { import(file, { accept, onProgress? }) → { id, kind, name, mime, bytes } (ret:
// AssetError { code, message }), has(ids) → string[], url(id) → string|null, release(id), releaseAll() }. Tarayıcı
// IndexedDB + blob:, Electron parçalı IPC + varlik://depo/<id>. Görsel boyutu iki adaptörde de import'tan önce ölçülür.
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
