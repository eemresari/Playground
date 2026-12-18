// Yerel fontlar: lisansı dağıtıma izin vermeyen (kişisel kullanım) fontların MSDF atlasını yalnız bu makinede üretir.
// Girdi: assets-local/fonts/fonts.json + font dosyaları (git dışı). Çıktı (git dışı): public/fonts/msdf/local-<anahtar>.{json,png}
// ve src/operators/_shared/local-fonts.json (metin ve parçacık operatörleri Vite glob ile okur; dosya yoksa liste boş kalır).
// Türkçe zorunluluğu yok: eksik karakter metinde atlanır. `shapes: true` fontun glifleri parçacık şekli olarak da sunulur.
// `allGlyphs: true` fontun tüm görünür gliflerini atlasa koyar (sembol fontları); `exclude` bu karakterleri dışarıda bırakır.
// Kullanım: `npm run fonts:local` (platformdan bağımsız Node).
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { textConfig } from '../src/operators/text/config.js';
import { atlasCharset, makeAtlas } from './make-font-atlas.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = 'assets-local/fonts';
const MANIFEST_OUT = resolve(root, 'src/operators/_shared/local-fonts.json');
const PREFIX = 'local-';
const FONT_SIZES = [72, 56, 44]; // atlas tek sayfaya sığmazsa sıradakiyle yeniden dener

const requireFromGenerator = createRequire(createRequire(import.meta.url).resolve('msdf-bmfont-xml'));
const opentype = requireFromGenerator('opentype.js');

/** Fontun çizimi olan tüm karakterleri (boşluk dahil değil). */
function visibleChars(file) {
  const b = readFileSync(file);
  const font = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const map = font.tables.cmap.glyphIndexMap;
  return Object.keys(map)
    .map(Number)
    .filter((cp) => cp > 32 && map[cp] > 0 && font.glyphs.get(map[cp]).path.commands.length > 0)
    .map((cp) => String.fromCodePoint(cp))
    .join('');
}

async function main() {
  const manifestPath = resolve(root, SRC_DIR, 'fonts.json');
  const outDir = resolve(root, textConfig.atlas.outDir);
  if (!existsSync(manifestPath)) {
    writeFileSync(MANIFEST_OUT, JSON.stringify({ fonts: {}, shapes: {} }, null, 2));
    console.log(`[fonts:local] ${SRC_DIR}/fonts.json yok; yerel font listesi boş.`);
    return;
  }
  const entries = JSON.parse(readFileSync(manifestPath, 'utf8')).fonts ?? {};
  // Eski yerel atlasları temizle (manifestten çıkarılan font listede kalmasın)
  for (const f of readdirSync(outDir)) if (f.startsWith(PREFIX)) rmSync(resolve(outDir, f));

  const out = { fonts: {}, shapes: {} };
  for (const [key, e] of Object.entries(entries)) {
    if (!/^[a-z0-9]+$/.test(key)) throw new Error(`geçersiz anahtar: ${key} (yalnız küçük harf ve rakam)`);
    if (textConfig.fonts[key]) throw new Error(`${key}: yerleşik bir fontla aynı anahtar`);
    const src = resolve(root, SRC_DIR, e.source);
    const exclude = new Set([...(e.exclude ?? '')]);
    const base = e.allGlyphs ? ' ' + visibleChars(src) : atlasCharset();
    const charset = [...new Set([...base])].filter((ch) => !exclude.has(ch)).join('');
    const atlas = `${PREFIX}${key}`;
    const cfgFor = (chars, fontSize) => ({
      ...textConfig,
      fonts: { [key]: { atlas, source: e.source, fontSize } },
      atlas: { ...textConfig.atlas, sourceDir: SRC_DIR, asciiFrom: 1, asciiTo: 0, extra: chars, required: '' },
    });
    let res = null;
    let lastErr = null;
    for (const fontSize of FONT_SIZES) {
      try {
        res = await makeAtlas(key, { cfg: cfgFor(charset, fontSize) });
        break;
      } catch (err) {
        lastErr = err;
        if (!/sayfa/.test(String(err?.message))) break; // sığmama dışındaki hata: yeniden deneme anlamsız
      }
    }
    if (!res) {
      // msdfgen bazı glif konturlarını ayrıştıramaz ("Parse error"); o karakteri fonts.json `exclude`'a ekle
      const hint = /Parse error/.test(String(lastErr?.message)) ? ' (bozuk glif: fonts.json `exclude` ile çıkar)' : '';
      throw new Error(`${atlas}: ${lastErr?.message ?? lastErr}${hint}`);
    }
    out.fonts[key] = { label: e.label, weight: 400, atlas };
    if (e.shapes) out.shapes[key] = { label: e.label.split(' · ')[0], atlas };
    console.log(`[fonts:local] ${atlas}: ${res.chars} glif${e.shapes ? ' (parçacık şekli)' : ''}`);
  }
  writeFileSync(MANIFEST_OUT, JSON.stringify(out, null, 2));
  console.log(`[fonts:local] ${Object.keys(out.fonts).length} font → ${MANIFEST_OUT}`);
}

main().catch((e) => {
  console.error('[fonts:local]', e?.message ?? e);
  process.exit(1);
});
