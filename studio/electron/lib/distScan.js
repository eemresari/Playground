// distScan.js: paket derlemesinde test kancası dizgesi kalmadığını denetler (K18). Saf fs; Electron'suz → Vitest ile test edilir.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** `\b` sınırlı arama deseni: `readOutput` aranınca `readOutputs` ya da `setFaceSource` eşleşmez. */
const wordRe = (w) => new RegExp(`(?<![A-Za-z0-9_$])${w.replace(/[$]/g, '\\$')}(?![A-Za-z0-9_$])`);

/**
 * `dir` altındaki (özyinelemeli) .js/.mjs dosyalarda verilen sözcükleri arar.
 * @param {string} dir
 * @param {string[]} words
 * @returns {{ file: string, word: string }[]} bulgular (dir'e göreli dosya yolu, "/" ayracı)
 */
export function findWords(dir, words) {
  const res = words.map((w) => [w, wordRe(w)]);
  const found = [];
  const walk = (d, rel) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(p, r);
      else if (/\.m?js$/.test(e.name)) {
        const text = readFileSync(p, 'utf8');
        for (const [word, re] of res) if (re.test(text)) found.push({ file: r, word });
      }
    }
  };
  walk(dir, '');
  return found;
}
