// Lab (D5 metin): DM Mono'dan Türkçe glifli MSDF atlası üretir (msdf-bmfont-xml, dev-time; kabuk komutu yok).
// Girdi: test/fixtures/generated/lab/font/DMMono-Regular.ttf (scripts/fetch-lab-fixtures.mjs). Çıktı: dmmono-tr.json + dmmono-tr.png (gitignore'lu).
// Sayılar lab/nesneler/config.js `nesneler.atlas`. Kullanım: node scripts/make-lab-atlas.mjs  ya da  import { makeLabAtlas }.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import generateBMFont from 'msdf-bmfont-xml';
import { nesneler } from '../lab/nesneler/config.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const atlasPaths = () => ({
  font: resolve(root, nesneler.atlas.font),
  json: resolve(root, `${nesneler.atlas.out}.json`),
  png: resolve(root, `${nesneler.atlas.out}.png`),
});

/** @returns {Promise<{json:string, png:string, chars:number}>} */
export function makeLabAtlas() {
  const a = nesneler.atlas;
  const p = atlasPaths();
  if (!existsSync(p.font)) throw new Error(`font yok: ${p.font} (önce: npm run fetch-lab-fixtures)`);
  let charset = '';
  for (let c = a.asciiFrom; c <= a.asciiTo; c++) charset += String.fromCharCode(c);
  charset += a.extra;
  const outDir = dirname(p.json);
  mkdirSync(outDir, { recursive: true });
  const stem = basename(p.json, '.json');
  return new Promise((res, rej) => {
    generateBMFont(
      readFileSync(p.font),
      {
        filename: resolve(outDir, `${stem}.png`), // Buffer girdisinde zorunlu; dizin + ad buradan alınır
        outputType: 'json',
        fieldType: 'msdf',
        charset,
        fontSize: a.fontSize,
        distanceRange: a.distanceRange,
        textureSize: a.textureSize,
        fontPadding: [a.padding, a.padding, a.padding, a.padding],
        smartSize: false,
      },
      (err, textures, font) => {
        if (err) return rej(err);
        // msdf-bmfont-xml yazılan dosyaları geri verir; adlandırma sürüme göre değişebilir: sayfa PNG'sini ve JSON'u sabit ada çek.
        const pngs = textures.map((t) => t.filename);
        try {
          const jsonFile = font.filename;
          const jsonData = JSON.parse(typeof font.data === 'string' ? font.data : font.data.toString());
          jsonData.pages = [basename(p.png)];
          writeFileSync(p.json, JSON.stringify(jsonData));
          writeFileSync(p.png, textures[0].texture);
          res({ json: p.json, png: p.png, chars: jsonData.chars.length, pages: pngs, jsonFile });
        } catch (e) {
          rej(e);
        }
      },
    );
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  makeLabAtlas().then(
    (r) => console.log(`[make-lab-atlas] ${r.chars} glif → ${r.json}`),
    (e) => {
      console.error('[make-lab-atlas]', e);
      process.exit(1);
    },
  );
}
