// U-SCR / K14: script'ler platform bağımsız (ADR-0009): kabuk komutu, .sh/.bat yok; yollar path ile.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const scriptsDir = resolve(root, 'scripts');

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

describe('scripts (platform bağımsızlığı)', () => {
  it('U-SCR-0 desenlerin kendisi çalışıyor (olumlu örnekler yakalanır, olumsuz örnekler geçer)', () => {
    expect(violations('rm -rf dist')).toContain('rm');
    expect(violations('cp a b')).toContain('cp');
    expect(violations('export FOO=1 && vite')).toContain('export');
    expect(violations('set FOO=1 && vite')).toContain('set VAR=');
    expect(violations('FOO=1 vite')).toContain('satır içi ortam (VAR=x komut)');
    expect(violations('bash run.sh')).toContain('.sh');
    expect(violations('run.bat')).toContain('.bat');
    expect(violations('node scripts/copy-wasm.mjs')).toEqual([]);
    expect(violations('vite --host')).toEqual([]);
    expect(violations('vitest run')).toEqual([]);
    expect(violations('playwright test --update-snapshots')).toEqual([]);
  });

  it('U-SCR-1 package.json script\'leri kabuk komutu içermez', () => {
    const entries = Object.entries(pkg.scripts ?? {});
    expect(entries.length).toBeGreaterThan(0);
    for (const [name, cmd] of entries) {
      expect(violations(cmd), `scripts.${name} = "${cmd}"`).toEqual([]);
    }
  });

  it('U-SCR-1b zorunlu komutlar tanımlı: test ve test:e2e', () => {
    expect(pkg.scripts.test).toBe('vitest run');
    expect(pkg.scripts['test:e2e']).toBeTruthy();
  });

  it('U-SCR-2 scripts/*.mjs: kabuk komutu çalıştırmaz, .sh/.bat/.cmd/.ps1 çağırmaz, yollar path ile', () => {
    const files = readdirSync(scriptsDir).filter((f) => f.endsWith('.mjs'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const src = readFileSync(resolve(scriptsDir, f), 'utf8');
      // Alt süreç çağrılarının komut dizeleri
      const calls = [...src.matchAll(/\b(?:exec|execSync|execFile|execFileSync|spawn|spawnSync)\s*\(\s*(['"`])([^'"`]*)\1/g)];
      for (const m of calls) expect(violations(m[2]), `${f}: ${m[0]}`).toEqual([]);
      expect(/\bshell\s*:\s*true\b/.test(src), `${f}: shell: true`).toBe(false);
      expect(/\.(sh|bat|cmd|ps1)\b/.test(src.replace(/\/\/.*$/gm, '')), `${f}: kabuk betiği dosyası`).toBe(false);
      // Sert kodlu mutlak ya da ters bölülü yol yok
      expect(/['"`](?:[A-Za-z]:\\|\/Users\/|\/home\/)/.test(src), `${f}: mutlak yol`).toBe(false);
      // Yol birleştirme path ile (dosya sistemi kullanan script'lerde)
      if (/node:fs/.test(src)) expect(/node:path/.test(src), `${f}: node:path kullanmıyor`).toBe(true);
    }
  });

  it('U-SCR-3 scripts/ klasöründe kabuk betiği yok, postinstall Node ile', () => {
    // Not: kökteki baslat.bat (Windows çift-tık başlatıcı) npm script'i değildir; plan kapsamı package.json
    // script'leri ve scripts/*.mjs. Bu yüzden köke bakılmaz.
    expect(existsSync(scriptsDir)).toBe(true);
    expect(readdirSync(scriptsDir).filter((f) => /\.(sh|bat|cmd|ps1)$/.test(f))).toEqual([]);
    expect(pkg.scripts.postinstall).toMatch(/^node /);
  });
});
