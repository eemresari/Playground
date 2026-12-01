// freshness.js — run.mjs (ve e2e global-setup) için: dist/ güncel mi (saf fs; Electron'suz).
// legacy/app/electron/lib/freshness.js'ten kopyalandı; model denetimi (missingModels) bu fazda gereksiz, çıkarıldı.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { shell } from '../config.js';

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

/** Vite kipi → derleme türü: packMode ('paket') ise 'paket', değilse 'production' (dev/test/varsayılan: kancalar açık). */
export const buildKind = (viteMode, packMode) => (viteMode === packMode ? packMode : 'production');

/** dist/ içindeki kip damgası ({ mode }) ya da null (yok/bozuk). */
export function readStamp(appRoot, { distDir, stampFile }) {
  try {
    const m = JSON.parse(readFileSync(resolve(appRoot, distDir, stampFile), 'utf8'))?.mode;
    return typeof m === 'string' ? m : null;
  } catch {
    return null;
  }
}

/**
 * dist/ yeniden derlenmeli mi: dist/index.html yok ya da girdilerden (src/, public/, index.html, projector.html,
 * vite.config.js) herhangi biri ondan yeni ya da kip damgası beklenen kiple uyuşmuyor.
 * `mode` beklenen kip: 'production' (varsayılan: e2e global-setup, kancalar açık derleme) | 'paket' | 'any' (run.mjs:
 * `npm run studio` her iki kiple çalışır, denetlenmez). Damga yok (eski dist) → eşleşmez, yeniden derlenir.
 * @returns {{ stale: boolean, reason: string }}
 */
export function distStatus(appRoot, { distDir, index, inputs, mode = 'production', stampFile = shell.build.stampFile }) {
  const distIndex = resolve(appRoot, distDir, index);
  if (!existsSync(distIndex)) return { stale: true, reason: `${distDir}/${index} yok` };
  if (mode !== 'any') {
    const have = readStamp(appRoot, { distDir, stampFile });
    if (have !== mode) return { stale: true, reason: `derleme kipi ${have ?? 'bilinmiyor'}, beklenen ${mode}` };
  }
  const built = statSync(distIndex).mtimeMs;
  for (const input of inputs) {
    if (newestMtime(resolve(appRoot, input)) > built) return { stale: true, reason: `${input} daha yeni` };
  }
  return { stale: false, reason: 'güncel' };
}
