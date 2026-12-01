// `npm run studio -- --smoke` süreç çıkışı (K26): node electron/run.mjs --smoke; stdout'ta "[studio] hazır <ms> ms".
// ELECTRON_RUN_AS_NODE silinir. Zaman aşımında süreç öldürülür.
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { e2e } from '../e2e.config.js';

/** @returns {Promise<{code:number|null, ms:number, readyMs:number|null, out:string, timedOut:boolean}>} */
export function runSmoke({ timeoutMs = e2e.electron.smoke.timeoutMs } = {}) {
  return new Promise((res) => {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const t0 = Date.now();
    const child = spawn(process.execPath, [resolve(e2e.appRoot, 'electron/run.mjs'), '--smoke'], { cwd: e2e.appRoot, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);
    child.on('exit', (code) => {
      clearTimeout(timer);
      const m = e2e.electron.smoke.pattern.exec(out);
      res({ code, ms: Date.now() - t0, readyMs: m ? Number(m[1]) : null, out, timedOut });
    });
  });
}
