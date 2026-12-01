// Tohumlu Math.random ve ön yükleme (addInitScript). Uygulama kodu değişmez.
import { config } from '../../../src/config.js';
import { e2e } from '../e2e.config.js';

/** Sayfa betiği: Math.random yerine mulberry32. Her sayfa yüklemesinde aynı diziyle başlar. */
function seedScript(seed) {
  let a = seed >>> 0;
  Math.random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sayfa betiği: tarayıcı otomatik kaydını (localStorage) kurar. Yalnız uygulama sayfasında; `once` ise ilk yüklemede. */
function autosaveScript({ key, text, once }) {
  if (location.pathname.endsWith('projector.html')) return;
  if (location.protocol !== 'http:' && location.protocol !== 'studio:') return; // about:blank'ta localStorage yok
  if (once) {
    const flag = `${key}.e2e-seeded`;
    if (sessionStorage.getItem(flag)) return;
    sessionStorage.setItem(flag, '1');
  }
  localStorage.setItem(key, text);
}

/** Context'e tohum ekler. Sayfa açılmadan önce çağrılmalı. */
export async function installSeed(context) {
  await context.addInitScript(seedScript, e2e.seed);
}

/**
 * Tarayıcı otomatik kaydını önceden yazar (E40: bozuk kayıt, hazır proje). `once: true` → yalnız ilk yükleme (yeniden
 * yükleme testinde uygulamanın kendi yazdığı kaydı ezmesin).
 * @param {import('@playwright/test').BrowserContext} context
 * @param {string} text otomatik kayıt metni (proje dosyası JSON'u ya da bozuk metin)
 */
export async function presetAutosave(context, text, { once = true } = {}) {
  await context.addInitScript(autosaveScript, { key: config.autosave.storageKey, text, once });
}
