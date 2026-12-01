// postinstall.mjs — npm install sonrası (ADR-0009: Node, kabuksuz). Üç adım, hiçbiri kurulumu DÜŞÜRMEZ (uyarı + çıkış 0):
//  1. Electron ikilisi: node_modules/electron/install.js varsa denenir ("npm run studio ilk açılışta indirir").
//  2. copy-wasm: MediaPipe wasm → public/mediapipe/wasm (ADR-0021 §5; vite eklentisi/predev de kopyalar).
//  3. fetch-models: MediaPipe modelleri → public/models (SHA-256 doğrulamalı; ağ yoksa uyarıyla geçer, "npm run fetch-models").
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
  const attempt = (script) => {
    try {
      return run(script);
    } catch (e) {
      return { status: 1, error: e };
    }
  };

  const installJs = resolve(r, 'node_modules/electron/install.js');
  if (!exists(installJs)) {
    w('[postinstall] electron paketi yok (--omit=dev?): ikili kurulumu atlandı. Stüdyo için: npm install');
  } else {
    const res = attempt(installJs);
    if (res.status !== 0 || res.error) {
      w('[postinstall] Electron ikilisi indirilemedi (ağ yok olabilir). npm run studio ilk açılışta indirir.');
    }
  }

  const wasm = attempt(resolve(r, 'scripts/copy-wasm.mjs'));
  if (wasm.status !== 0 || wasm.error) w('[postinstall] MediaPipe wasm kopyalanamadı. Sonra: node scripts/copy-wasm.mjs (vision wasm olmadan açılmaz).');

  const models = attempt(resolve(r, 'scripts/fetch-models.mjs'));
  if (models.status !== 0 || models.error) w('[postinstall] MediaPipe modelleri indirilemedi (ağ yok olabilir). Sonra: npm run fetch-models');
  return { code: 0, warnings };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(runPostinstall().code);
}
