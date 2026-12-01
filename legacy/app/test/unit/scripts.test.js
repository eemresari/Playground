// U-SCR / K14: script'ler platform bağımsız (ADR-0009): kabuk komutu, .sh/.bat yok; yollar path ile.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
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

// F3 K20 / U-SCR: Electron kabuğu ve paketleme dosyaları da kabuk komutu içermez.
function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const f = join(dir, n);
    return statSync(f).isDirectory() ? walk(f) : [f];
  });
}
const electronFiles = walk(resolve(root, 'electron')).filter((f) => /\.(js|mjs|cjs)$/.test(f));
const extraFiles = [resolve(root, 'electron-builder.config.mjs'), resolve(root, 'scripts/paketle.mjs')];
const noComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
const rel = (f) => f.slice(root.length + 1);

describe('scripts: Electron kabuğu ve paketleme (U-SCR, K20)', () => {
  it('K20 U-SCR-4 taranan dosya kümesi boş değil: electron/**, electron-builder.config.mjs, scripts/paketle.mjs', () => {
    expect(electronFiles.length).toBeGreaterThanOrEqual(8);
    expect(electronFiles.map(rel)).toEqual(expect.arrayContaining(['electron/main.js', 'electron/run.mjs', 'electron/preload.cjs']));
    for (const f of extraFiles) expect(existsSync(f), f).toBe(true);
  });

  it('K20 U-SCR-5 hiçbirinde `shell: true` yok (spawn/exec kabuksuz)', () => {
    for (const f of [...electronFiles, ...extraFiles]) {
      const src = noComments(readFileSync(f, 'utf8'));
      expect(/\bshell\s*:\s*true\b/.test(src), `${rel(f)}: shell: true`).toBe(false);
    }
  });

  it('K20 U-SCR-6 alt süreç çağrıları (exec/execSync/spawn...) kabuk komutu dizesi içermez', () => {
    let callCount = 0;
    for (const f of [...electronFiles, ...extraFiles]) {
      const src = noComments(readFileSync(f, 'utf8'));
      // exec / execSync dizeyle çağrıldığında kabukta çalışır: bu iki işlev hiç kullanılmaz
      // (RegExp.prototype.exec ve 'executeJavaScript' sayılmaz: çağrı noktadan sonra gelmez / tam ad eşleşir)
      expect(/(?<![.\w])(?:exec|execSync)\s*\(/.test(src), `${rel(f)}: exec/execSync (kabuk)`).toBe(false);
      expect(/\b(?:child_process|childProcess|cp)\.exec(?:Sync)?\s*\(/.test(src), `${rel(f)}: child_process.exec`).toBe(false);
      const imp = /import\s*\{([^}]*)\}\s*from\s*['"](?:node:)?child_process['"]/.exec(src);
      if (imp) expect(/\bexec(?:Sync)?\b/.test(imp[1]), `${rel(f)}: exec içe aktarılıyor`).toBe(false);
      const calls = [...src.matchAll(/\b(?:execFile|execFileSync|spawn|spawnSync|fork)\s*\(\s*(['"`])([^'"`]*)\1/g)];
      callCount += calls.length;
      for (const m of calls) expect(violations(m[2]), `${rel(f)}: ${m[0]}`).toEqual([]);
    }
    expect(callCount).toBeGreaterThanOrEqual(0);
  });

  it('K20 U-SCR-7 run.mjs spawn\'ı kabuksuz: komut değişkenle verilir, argümanlar dizi', () => {
    const src = noComments(readFileSync(resolve(root, 'electron/run.mjs'), 'utf8'));
    expect(src).toMatch(/\bspawn\(\s*electronPath\s*,\s*\[/);
    expect(src).not.toMatch(/\bshell\s*:/);
  });

  it('K20 U-SCR-8 kabuk betiği dosyası (.sh/.bat/.cmd/.ps1) çağrılmaz, mutlak/ters bölülü yol yok', () => {
    for (const f of [...electronFiles, ...extraFiles]) {
      const src = noComments(readFileSync(f, 'utf8'));
      expect(/['"`][^'"`\n]*\.(sh|bat|cmd|ps1)['"`]/.test(src), `${rel(f)}: kabuk betiği`).toBe(false);
      expect(/['"`](?:[A-Za-z]:\\|\/Users\/|\/home\/)/.test(src), `${rel(f)}: mutlak yol`).toBe(false);
    }
  });

  it('K20 U-SCR-9 node:fs kullanan dosyalar yolları node:path ile birleştirir', () => {
    for (const f of [...electronFiles, ...extraFiles]) {
      const src = readFileSync(f, 'utf8');
      if (/node:fs/.test(src)) expect(/node:path/.test(src), `${rel(f)}: node:path yok`).toBe(true);
    }
  });

  it('K20 U-SCR-10 package.json: studio, studio:dev, paketle script\'leri Node ile; main Electron girişi', () => {
    for (const n of ['studio', 'studio:dev', 'paketle']) expect(pkg.scripts[n], n).toMatch(/^node /);
    expect(pkg.main).toBe('electron/main.js');
    expect(pkg.scripts['test:e2e:electron']).toBeTruthy();
  });
});

// F4 K23 / U-SCR: yeni script'ler (make-test-audio, fetch-lab-fixtures, fetch-models eki) ve lab npm script'leri.
describe('scripts: F4 yeni script\'ler (U-SCR, K23)', () => {
  const f4 = ['make-test-audio.mjs', 'fetch-lab-fixtures.mjs', 'fetch-models.mjs', 'make-lab-atlas.mjs'];

  it('K23 U-SCR-11 F4 script\'leri var ve taranan kümede', () => {
    const files = readdirSync(scriptsDir);
    for (const f of f4) expect(files, f).toContain(f);
  });

  it('K23 U-SCR-12 F4 script\'leri alt süreç, kabuk betiği ve mutlak yol kullanmaz; yollar path ile, lab/config.js göreli içe aktarılır', () => {
    for (const f of f4) {
      const src = noComments(readFileSync(resolve(scriptsDir, f), 'utf8'));
      expect(/child_process/.test(src), `${f}: child_process`).toBe(false); // indirme fetch ile, üretim saf Node
      expect(/\bshell\s*:/.test(src), `${f}: shell`).toBe(false);
      expect(/\b(?:exec|execSync|spawn|spawnSync|execFile|execFileSync)\s*\(/.test(src), `${f}: alt süreç çağrısı`).toBe(false);
      expect(/['"`][^'"`\n]*\.(sh|bat|cmd|ps1)['"`]/.test(src), `${f}: kabuk betiği`).toBe(false);
      expect(/['"`](?:[A-Za-z]:\\|\/Users\/|\/home\/)/.test(src), `${f}: mutlak yol`).toBe(false);
      expect(/['"`][^'"`\n]*\\[^'"`\n]*['"`]/.test(src.replace(/\\[nrt0'"`\\$]/g, '')), `${f}: ters bölülü yol`).toBe(false);
      if (/node:fs/.test(src)) expect(/node:path/.test(src), `${f}: node:path yok`).toBe(true);
      if (/make-test-audio|fetch-lab-fixtures/.test(f)) expect(src, `${f}: lab/config.js`).toMatch(/from\s+['"]\.\.\/lab\/config\.js['"]/);
    }
  });

  it('K23 U-SCR-13 lab npm script\'leri tanımlı, kabuksuz ve beklenen komutlara bağlı', () => {
    expect(pkg.scripts.lab).toBe('vite --open /lab/');
    expect(pkg.scripts['test:lab']).toBe('vitest run lab && playwright test test/e2e/lab');
    expect(pkg.scripts['fetch-lab-fixtures']).toBe('node scripts/fetch-lab-fixtures.mjs');
    for (const n of ['lab', 'test:lab', 'fetch-lab-fixtures']) expect(violations(pkg.scripts[n]), n).toEqual([]);
    // npm test lab testlerini de koşar: vitest include'u (vite.config.js) lab/**/*.lab.test.js içerir (U-LAB-ISO-3 ayrıca doğrular)
    expect(pkg.scripts.test).toBe('vitest run');
  });
});
