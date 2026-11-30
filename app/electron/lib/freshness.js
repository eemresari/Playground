// freshness.js — run.mjs (ve T7a global-setup) için: dist/ güncel mi, modeller var mı (saf fs; Electron'suz).
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** Dosya ya da klasördeki (özyinelemeli) en yeni mtime (ms). Yoksa 0. */
export function newestMtime(path) {
  if (!existsSync(path)) return 0;
  const st = statSync(path);
  if (!st.isDirectory()) return st.mtimeMs;
  let newest = st.mtimeMs;
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    newest = Math.max(newest, newestMtime(join(path, entry.name)));
  }
  return newest;
}

/**
 * dist/ yeniden derlenmeli mi: dist/index.html yok ya da girdilerden (src/, public/, index.html, vite.config.js)
 * herhangi biri ondan yeni.
 * @returns {{ stale: boolean, reason: string }}
 */
export function distStatus(appRoot, { distDir, index, inputs }) {
  const distIndex = resolve(appRoot, distDir, index);
  if (!existsSync(distIndex)) return { stale: true, reason: `${distDir}/${index} yok` };
  const built = statSync(distIndex).mtimeMs;
  for (const input of inputs) {
    if (newestMtime(resolve(appRoot, input)) > built) return { stale: true, reason: `${input} daha yeni` };
  }
  return { stale: false, reason: 'güncel' };
}

/** Eksik model dosyaları (app/ köküne göre yollar). */
export function missingModels(appRoot, paths) {
  return paths.filter((p) => !existsSync(resolve(appRoot, p)));
}
