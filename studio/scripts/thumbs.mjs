// thumbs.mjs: Kütüphane önizleme görselleri (`src/operators/<id>/thumb.webp`) üretir (F12c iskelet, ADR-0032).
// Yalnız elle çalıştırılır, testte koşmaz. Çıktı zinciri: thumb.webp → manifest thumb.svg → yer tutucu
// (registry `thumbUrl`, Kütüphane v2). Bu fazda render çağrısı yok (TODO, F13a): fx'i örnek görselde headless
// Chromium'da (WebGPU) render edip `canvas.toBlob('image/webp')` ile kaydedecek.
// Platformdan bağımsız Node (ADR-0009): `npm run thumbs -- [--only <id>] [--out <klasör>] [--dry]`.
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const studioRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OPERATORS_DIR = join(studioRoot, 'src', 'operators');
export const THUMB_NAME = 'thumb.webp';

/** Komut satırı: `--only <id>` (tek operatör), `--out <klasör>` (varsayılan operatör klasörü), `--dry`. */
export function parseArgs(argv) {
  const opts = { only: null, out: null, dry: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry') opts.dry = true;
    else if (a === '--only') opts.only = argv[++i] ?? null;
    else if (a === '--out') opts.out = argv[++i] ?? null;
    else throw new Error(`Bilinmeyen argüman: ${a}`);
  }
  return opts;
}

/** Operatör kimlikleri: `index.js`'i olan, `_` ile başlamayan klasörler (alfabetik). */
export function listOperators(dir = OPERATORS_DIR) {
  return readdirSync(dir)
    .filter((name) => !name.startsWith('_'))
    .filter((name) => statSync(join(dir, name)).isDirectory() && existsSync(join(dir, name, 'index.js')))
    .sort();
}

/** Çıktı yolu kuralı: `<out ya da src/operators/<id>>/thumb.webp` (`--out` verilirse `<out>/<id>.webp`). */
export function thumbPath(id, out = null) {
  return out ? join(resolve(out), `${id}.webp`) : join(OPERATORS_DIR, id, THUMB_NAME);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const ids = listOperators();
  if (opts.only && !ids.includes(opts.only)) throw new Error(`Operatör yok: ${opts.only}`);
  const targets = opts.only ? [opts.only] : ids;
  for (const id of targets) {
    const path = thumbPath(id, opts.out);
    console.log(`${id} → ${relative(studioRoot, path)}`);
  }
  if (opts.dry) {
    console.log(`${targets.length} operatör (--dry, yazılmadı)`);
    return;
  }
  // TODO(F13a): Vite build + Playwright Chromium (WebGPU) ile her operatörü örnek görselde bir kare render et,
  // `canvas.toBlob('image/webp')` → thumbPath. Saf siyah zemin ve yüz koruma platformda kalır.
  console.error('Render henüz yok (F13a). Yalnız --dry çalışır.');
  process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
