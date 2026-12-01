// F8 vision e2e yardımcıları (T15a): sahte kamera dosyası yolu/bayrakları, fikstür varlığı, sinyal bekleme/istatistik.
// Sayılar e2e.config.js `vision`. `@playwright/test` içe aktarmaz.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { e2e } from '../e2e.config.js';

const V = e2e.vision;

/** Fikstürün mutlak yolu ('body' | 'hand'); dosya yoksa anlaşılır hata (üretim komutuyla). */
export function visionFixture(name) {
  const file = V.fixtures[name];
  if (!file) throw new Error(`bilinmeyen vision fikstürü: ${name} (e2e.config.js vision.fixtures: ${Object.keys(V.fixtures)})`);
  const p = resolve(e2e.appRoot, V.dir, file);
  if (!existsSync(p)) throw new Error(`vision fikstürü yok: ${p}\n  Üret: node scripts/make-vision-fixtures.mjs`);
  return p;
}
export const hasVisionFixture = (name) => !!V.fixtures[name] && existsSync(resolve(e2e.appRoot, V.dir, V.fixtures[name]));

/** Chromium başlatma bayrakları (sahte kamera + dosya). Chromium projesinde `launchOptions.args`'a eklenir. */
export const fakeCameraArgs = (name) => [...V.fakeCameraFlags, `${V.fileFlag}=${visionFixture(name)}`];
/** Electron: izin istemi bayrağı OLMADAN (kabuğun izin işleyicisi sınanır, bkz. e2e.config.js); yalnız cihaz + dosya. */
export const fakeCameraElectronArgs = (name) => [V.fakeCameraFlags[0], `${V.fileFlag}=${visionFixture(name)}`];

/** `fn` truthy dönene dek sayfada yoklar (presentMs). Dönen değer ya da null (zaman aşımı). */
export async function pollUntil(page, fn, arg, { timeoutMs = V.waits.presentMs, pollMs = V.waits.pollMs } = {}) {
  const t0 = Date.now();
  for (;;) {
    const v = await page.evaluate(fn, arg);
    if (v) return { value: v, ms: Date.now() - t0 };
    if (Date.now() - t0 >= timeoutMs) return { value: null, ms: Date.now() - t0 };
    await page.waitForTimeout(pollMs);
  }
}

/** Örnek dizisi istatistiği: { n, mean, sigma, min, max } (K7: sabit görüntüde σ ≤ 0,02). */
export function stats(xs) {
  const n = xs.length;
  if (!n) return { n: 0, mean: NaN, sigma: NaN, min: NaN, max: NaN };
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  const sigma = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  return { n, mean, sigma, min: Math.min(...xs), max: Math.max(...xs) };
}

/** `read()` (sayfada değer döndüren fonksiyon) `stableMs` boyunca örneklenir; sayısal alanlar için ayrı istatistik döner. */
export async function sampleSignal(page, read, arg, { durationMs = V.waits.stableMs, pollMs = V.waits.pollMs } = {}) {
  const rows = [];
  const t0 = Date.now();
  while (Date.now() - t0 < durationMs) {
    const r = await page.evaluate(read, arg);
    if (r && typeof r === 'object') rows.push(r);
    await page.waitForTimeout(pollMs);
  }
  const out = {};
  for (const k of rows.length ? Object.keys(rows[0]) : []) {
    const xs = rows.map((r) => r[k]).filter((v) => typeof v === 'number' && Number.isFinite(v));
    if (xs.length) out[k] = stats(xs);
  }
  return out;
}
