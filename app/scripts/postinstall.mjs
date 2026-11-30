// postinstall.mjs — npm install sonrası (ADR-0009: Node, kabuksuz).
//  1. copy-wasm: MediaPipe wasm'ı public/ altına kopyalar. ZORUNLU: başarısızsa npm install düşer.
//  2. Electron ikilisi: node_modules/electron/install.js varsa denenir. Ağ yok / paket yok (--omit=dev) / indirme
//     hatası kurulumu DÜŞÜRMEZ: uyarı yazılır, çıkış kodu 0 ("npm run studio ilk açılışta indirir").
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @param {object} [io] test için değiştirilebilir
 * @returns {{ code: number, warnings: string[] }}
 */
export function runPostinstall({
  root: r = root,
  run = (script) => spawnSync(process.execPath, [script], { cwd: r, stdio: 'inherit' }),
  exists = existsSync,
  warn = (m) => console.warn(m),
} = {}) {
  const warnings = [];
  const w = (m) => {
    warnings.push(m);
    warn(m);
  };

  const wasm = run(resolve(r, 'scripts/copy-wasm.mjs'));
  if (wasm.status !== 0) return { code: wasm.status ?? 1, warnings };

  const installJs = resolve(r, 'node_modules/electron/install.js');
  if (!exists(installJs)) {
    w('[postinstall] electron paketi yok (--omit=dev?): ikili kurulumu atlandı. Stüdyo için: npm install');
    return { code: 0, warnings };
  }
  let res;
  try {
    res = run(installJs);
  } catch (e) {
    res = { status: 1, error: e };
  }
  if (res.status !== 0 || res.error) {
    w('[postinstall] Electron ikilisi indirilemedi (ağ yok olabilir). npm run studio ilk açılışta indirir.');
  }
  return { code: 0, warnings };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(runPostinstall().code);
}
