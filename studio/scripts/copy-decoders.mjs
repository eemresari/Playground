// copy-decoders.mjs — Draco çözücüsünü kurulu `three` paketinden public/decoders/draco/'ya kopyalar (ADR-0020 §5).
// Sürüm eşleşmesi kendiliğinden (three 0.181, ADR-0005); dosyalar git'te yok sayılır (.gitignore public/decoders/).
// Çağıranlar: npm `predev`/`prebuild` ve vite.config.js eklentisi (`buildStart` + `configureServer`): e2e webServer
// `npx vite` ve global-setup `build()` npm yaşam döngüsü kancalarını çalıştırmaz (F6b planı §0.3/3).
// Meshopt kopyalanmaz: `meshopt_decoder.module.js` ES modülü olarak içe aktarılır (wasm gömülü).
// Platformdan bağımsız Node (ADR-0009): `node scripts/copy-decoders.mjs`.
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { config } from '../src/config.js';

const studioRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** three paketindeki kaynak klasör (studio/ köküne göre) ve kopyalanan dosyalar. */
export const DRACO_SOURCE = join('node_modules', 'three', 'examples', 'jsm', 'libs', 'draco', 'gltf');
export const DRACO_FILES = ['draco_wasm_wrapper.js', 'draco_decoder.wasm'];

/**
 * Çözücüleri kopyalar. Hedef aynı boyut ve daha yeni değişiklik zamanındaysa dosya atlanır.
 * @param {string} [root] studio/ kökü
 * @returns {{ copied: string[], skipped: string[], target: string }}
 */
export function copyDecoders(root = studioRoot) {
  const src = join(root, DRACO_SOURCE);
  const target = join(root, 'public', ...config.assets.decoders.dracoDir.split('/'));
  mkdirSync(target, { recursive: true });
  const copied = [];
  const skipped = [];
  for (const name of DRACO_FILES) {
    const from = join(src, name);
    if (!existsSync(from)) throw new Error(`Draco çözücüsü bulunamadı: ${from} (npm install?)`);
    const to = join(target, name);
    const a = statSync(from);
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
  const { copied, target } = copyDecoders();
  console.log(`[copy-decoders] ${copied.length ? copied.join(', ') : 'güncel'} → ${target}`);
}
