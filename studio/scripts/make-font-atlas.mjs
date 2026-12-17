// MSDF font atlası üretir (msdf-bmfont-xml, devDependency; tek seferlik, derleme anı: çalışma anında ağ ve üretim yok).
// Girdi: assets-src/fonts/*.ttf (+ OFL.txt). Çıktı: public/fonts/msdf/<atlas>.{json,png} (repoya işlenir).
// Sayılar src/operators/text/config.js `atlas` ve `fonts`. Platformdan bağımsız Node: `node scripts/make-font-atlas.mjs [anahtar...]`.
// Türkçe glifler (config `atlas.required`) atlasta yoksa HATA verir; kaynakta olmayan ek karakterler uyarı.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import generateBMFont from 'msdf-bmfont-xml';
import { textConfig } from '../src/operators/text/config.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// opentype.js msdf-bmfont-xml'in bağımlılığı (kendi dependency'miz değil): ayrıştırıcıyı onun yanından çöz
const requireFromGenerator = createRequire(createRequire(import.meta.url).resolve('msdf-bmfont-xml'));
const opentype = requireFromGenerator('opentype.js');

/** Atlas karakter kümesi (ASCII aralığı + ek). */
export function atlasCharset(a = textConfig.atlas) {
  let s = '';
  for (let c = a.asciiFrom; c <= a.asciiTo; c++) s += String.fromCharCode(c);
  return [...new Set([...s, ...a.extra])].join('');
}

/**
 * Kaynak fontun cmap'inde olmayan karakterler. msdf-bmfont-xml eksik glifi sessizce .notdef kutusuyla doldurur;
 * bu yüzden kapsam kontrolü üretilmiş JSON'dan değil kaynak fonttan yapılır.
 * @param {Buffer} ttf
 * @param {string} charset
 */
export function missingInFont(ttf, charset) {
  const font = opentype.parse(ttf.buffer.slice(ttf.byteOffset, ttf.byteOffset + ttf.byteLength));
  return [...new Set([...charset])].filter((ch) => font.charToGlyphIndex(ch) === 0);
}

/**
 * Üretilmiş BMFont JSON'unda hangi karakterler yok (id = kod noktası).
 * @param {{ chars: { id: number }[] }} json
 * @param {string} charset
 */
export function missingChars(json, charset) {
  const have = new Set(json.chars.map((c) => c.id));
  return [...new Set([...charset])].filter((ch) => !have.has(ch.codePointAt(0)));
}

/** @returns {Promise<{ id: string, json: string, png: string, chars: number, missingExtra: string[] }>} */
export function makeAtlas(fontKey, { cfg = textConfig } = {}) {
  const f = cfg.fonts[fontKey];
  const a = cfg.atlas;
  const src = resolve(root, a.sourceDir, f.source);
  if (!existsSync(src)) return Promise.reject(new Error(`font yok: ${src}`));
  const outDir = resolve(root, a.outDir);
  mkdirSync(outDir, { recursive: true });
  const jsonPath = resolve(outDir, `${f.atlas}.json`);
  const pngPath = resolve(outDir, `${f.atlas}.png`);
  const ttf = readFileSync(src);
  const missingSrc = missingInFont(ttf, atlasCharset(a));
  const missingRequired = missingSrc.filter((ch) => a.required.includes(ch));
  if (missingRequired.length) {
    return Promise.reject(new Error(`${f.atlas}: Türkçe glif eksik: ${missingRequired.join(' ')} (kaynak: ${basename(src)})`));
  }
  // Kaynakta olmayan ek karakterler atlasa girmez (.notdef kutusu çizilmesin); metinde "eksik karakter" olarak atlanır
  const charset = [...atlasCharset(a)].filter((ch) => !missingSrc.includes(ch)).join('');
  return new Promise((res, rej) => {
    generateBMFont(
      ttf,
      {
        filename: pngPath, // Buffer girdisinde zorunlu; dizin + ad buradan alınır
        outputType: 'json',
        fieldType: 'msdf',
        charset,
        fontSize: f.fontSize ?? a.fontSize,
        distanceRange: a.distanceRange,
        textureSize: a.textureSize,
        fontPadding: [a.padding, a.padding, a.padding, a.padding],
        smartSize: false,
      },
      (err, textures, font) => {
        if (err) return rej(err);
        try {
          if (textures.length !== 1) throw new Error(`${f.atlas}: ${textures.length} sayfa (tek sayfa beklenir; textureSize ya da fontSize küçült)`);
          const json = JSON.parse(typeof font.data === 'string' ? font.data : font.data.toString());
          const notGenerated = missingChars(json, charset);
          if (notGenerated.length) throw new Error(`${f.atlas}: üretilen JSON'da yok: ${notGenerated.join(' ')}`);
          json.pages = [basename(pngPath)];
          writeFileSync(jsonPath, JSON.stringify(json));
          writeFileSync(pngPath, textures[0].texture);
          res({ id: f.atlas, json: jsonPath, png: pngPath, chars: json.chars.length, missingExtra: missingSrc });
        } catch (e) {
          rej(e);
        }
      },
    );
  });
}

/** @param {{ cfg?: object, only?: string[] }} [opts] `only`: yalnız bu font anahtarları (boş = hepsi) */
export async function makeAllAtlases(opts) {
  const out = [];
  const keys = Object.keys((opts?.cfg ?? textConfig).fonts);
  const unknown = (opts?.only ?? []).filter((k) => !keys.includes(k));
  if (unknown.length) throw new Error(`bilinmeyen font anahtarı: ${unknown.join(', ')}`);
  for (const key of keys) if (!opts?.only?.length || opts.only.includes(key)) out.push(await makeAtlas(key, opts));
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  // Argümanlar: font anahtarları (örn. `node scripts/make-font-atlas.mjs vt323 doto`); yoksa hepsi
  makeAllAtlases({ only: process.argv.slice(2) }).then(
    (all) => {
      for (const r of all) {
        const warn = r.missingExtra.length ? ` (kaynakta yok, atlasa girmedi: ${r.missingExtra.join(' ')})` : '';
        console.log(`[make-font-atlas] ${r.id}: ${r.chars} glif → ${r.json}${warn}`);
      }
    },
    (e) => {
      console.error('[make-font-atlas]', e.message ?? e);
      process.exit(1);
    },
  );
}
