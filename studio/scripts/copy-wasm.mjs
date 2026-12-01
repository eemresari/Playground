// copy-wasm.mjs: MediaPipe tasks-vision wasm'ını kurulu pakettan public/mediapipe/wasm/'a kopyalar (ADR-0021 §5; CDN yok).
// legacy/app/scripts/copy-wasm.mjs'ten evrildi. Hedef dosyalar git'te yok sayılır (.gitignore public/mediapipe/); Vite public/'i
// bayt bayt dist/'e kopyalar, studio:// ek MIME gerektirmez (F8 T1 e). Çağıranlar: npm predev/prebuild, postinstall ve vite.config.js
// eklentisi (e2e webServer `npx vite` ve global-setup `build()` npm kancalarını çalıştırmaz; copy-decoders ile aynı gerekçe).
// Aynı boyut ve daha yeni değişiklik zamanındaki dosya atlanır. Platformdan bağımsız Node (ADR-0009): `node scripts/copy-wasm.mjs`.
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { config } from '../src/config.js';

const studioRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Kaynak klasör (studio/ köküne göre). */
export const WASM_SOURCE = join('node_modules', '@mediapipe', 'tasks-vision', 'wasm');

/**
 * @param {string} [root] studio/ kökü
 * @returns {{ copied: string[], skipped: string[], target: string }}
 * @throws kaynak klasör yoksa (paket kurulu değil)
 */
export function copyWasm(root = studioRoot) {
  const src = join(root, WASM_SOURCE);
  if (!existsSync(src)) throw new Error(`MediaPipe wasm bulunamadı: ${src} (npm install?)`);
  const target = join(root, 'public', ...config.models.wasmPath.split('/'));
  mkdirSync(target, { recursive: true });
  const copied = [];
  const skipped = [];
  for (const name of readdirSync(src)) {
    const from = join(src, name);
    const a = statSync(from);
    if (!a.isFile()) continue;
    const to = join(target, name);
    const b = existsSync(to) ? statSync(to) : null;
    if (b && b.size === a.size && b.mtimeMs >= a.mtimeMs) {
      skipped.push(name);
      continue;
    }
    copyFileSync(from, to);
    copied.push(name);
  }
  return { copied, skipped, target };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { copied, skipped, target } = copyWasm();
    console.log(`[copy-wasm] ${copied.length ? copied.join(', ') : 'güncel'}${skipped.length ? ` (atlanan: ${skipped.length})` : ''} → ${target}`);
  } catch (e) {
    console.error(`[copy-wasm] ${e.message}`);
    process.exit(1);
  }
}
