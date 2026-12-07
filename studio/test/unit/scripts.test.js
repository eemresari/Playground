// U-SCR (K4): script'ler (legacy/app/test/unit/scripts.test.js'ten uyarlandı; F4 lab script'leri studio'da yok)
// script'ler platform bağımsız (ADR-0009): kabuk komutu, .sh/.bat yok; yollar path ile.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

// Kabuk komutu desenleri (plan): rm, cp, export, set X=, satır içi ortam, .sh, .bat
const SHELL_PATTERNS = [
  ['rm', /(^|[\s;&|])rm\s/],
  ['cp', /(^|[\s;&|])cp\s/],
  ['export', /(^|[\s;&|])export\s/],
  ['set VAR=', /(^|[\s;&|])set\s+\w+=/],
  ['satır içi ortam (VAR=x komut)', /(^|[;&|]\s*)\w+=\S+\s/],
  ['.sh', /\.sh(\s|$|["'])/],
  ['.bat', /\.bat(\s|$|["'])/],
];
const violations = (cmd) => SHELL_PATTERNS.filter(([, re]) => re.test(cmd)).map(([n]) => n);

const scriptsDir = resolve(root, 'scripts');
const electronFiles = walk(resolve(root, 'electron')).filter((f) => /\.(js|mjs|cjs)$/.test(f));
const extraFiles = [resolve(root, 'electron-builder.config.mjs'), resolve(root, 'scripts/paketle.mjs')];

describe('scripts (platform bağımsızlığı)', () => {

  it('U-SCR-1 package.json script\'leri kabuk komutu içermez', () => {
    const entries = Object.entries(pkg.scripts ?? {});
    expect(entries.length).toBeGreaterThan(0);
    for (const [name, cmd] of entries) {
      expect(violations(cmd), `scripts.${name} = "${cmd}"`).toEqual([]);
    }
  });

});

// F3 K20 / U-SCR: Electron kabuğu ve paketleme dosyaları da kabuk komutu içermez.
function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const f = join(dir, n);
    return statSync(f).isDirectory() ? walk(f) : [f];
  });
}
const noComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
const rel = (f) => f.slice(root.length + 1);

describe('scripts: Electron kabuğu ve paketleme (U-SCR, K20)', () => {

  it('K20 U-SCR-5 hiçbirinde `shell: true` yok (spawn/exec kabuksuz)', () => {
    for (const f of [...electronFiles, ...extraFiles]) {
      const src = noComments(readFileSync(f, 'utf8'));
      expect(/\bshell\s*:\s*true\b/.test(src), `${rel(f)}: shell: true`).toBe(false);
    }
  });

  it('K20 U-SCR-8 kabuk betiği dosyası (.sh/.bat/.cmd/.ps1) çağrılmaz, mutlak/ters bölülü yol yok', () => {
    for (const f of [...electronFiles, ...extraFiles]) {
      const src = noComments(readFileSync(f, 'utf8'));
      expect(/['"`][^'"`\n]*\.(sh|bat|cmd|ps1)['"`]/.test(src), `${rel(f)}: kabuk betiği`).toBe(false);
      expect(/['"`](?:[A-Za-z]:\\|\/Users\/|\/home\/)/.test(src), `${rel(f)}: mutlak yol`).toBe(false);
    }
  });

});
