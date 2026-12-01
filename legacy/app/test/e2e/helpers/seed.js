// Tohumlu Math.random ve sahne kurulumu (addInitScript). Uygulama kodu değişmez.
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

/** Sayfa betiği: sahne JSON'unu localStorage'a yazar (kontrol sayfasında; projektör penceresinde değil). */
function sceneScript({ key, json }) {
  if (location.protocol !== 'http:' || location.pathname.endsWith('output.html')) return; // about:blank'ta localStorage yok
  localStorage.setItem(key, json);
}

/**
 * Tam sahne kaydı (v3). Verilmeyen alanlar uygulamada varsayılan kalır (postfx eksikse varsayılan).
 * @param {{layers?: {id:string, enabled?:boolean, opacity?:number, params?:object}[], postfx?:object, platform?:object}} s
 */
export function sceneWith({ layers, postfx, platform } = {}) {
  const scene = { app: 'gommage-projection', version: 3, date: 'e2e' };
  if (layers) scene.layers = layers.map((l) => ({ enabled: true, opacity: 1, ...l }));
  if (postfx) scene.postfx = postfx;
  if (platform) scene.platform = platform;
  return scene;
}

/** Context'e tohum (ve varsa sahne) ekler. Sayfa açılmadan önce çağrılmalı. */
export async function installSeedAndScene(context, scene) {
  await context.addInitScript(seedScript, e2e.seed);
  if (scene) await context.addInitScript(sceneScript, { key: config.scene.storageKey, json: JSON.stringify(scene) });
}
