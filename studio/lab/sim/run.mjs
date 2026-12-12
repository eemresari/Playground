// lab/sim/run.mjs: F13d G0b sürücüsü. Kullanım (studio/ kökünden): node lab/sim/run.mjs [--only=regex]
// Vite dev (ayrı port) → headless Chromium (e2e ile aynı WebGPU bayrakları) → /lab/sim/ → window.lab.ready → .tmp/sonuc.json
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { e2e } from '../../test/e2e/e2e.config.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const PORT = Number(process.env.STUDIO_LAB_SIM_PORT) || 5297;
const only = (process.argv.find((a) => a.startsWith('--only=')) ?? '').slice(7);
const server = await createServer({ configFile: false, root, logLevel: 'warn', server: { port: PORT, strictPort: true, host: '127.0.0.1' } });
await server.listen();
const browser = await chromium.launch({ headless: e2e.launch.headless, channel: e2e.launch.channel, args: e2e.launch.args });
let result;
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const lines = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') lines.push(`${m.type()}: ${m.text()}`.slice(0, 240)); });
  page.on('pageerror', (e) => lines.push(`pageerror: ${e.message}`.slice(0, 240)));
  await page.goto(`http://127.0.0.1:${PORT}/lab/sim/${only ? `?only=${encodeURIComponent(only)}` : ''}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.lab, null, { timeout: 30000 });
  result = await Promise.race([page.evaluate(() => window.lab.ready), new Promise((r) => setTimeout(() => r({ fatal: 'zaman aşımı (560 s)' }), 560000))]);
  result.pageConsole = [...new Set(lines)].slice(0, 20);
} finally {
  await browser.close();
  await server.close();
}
mkdirSync(join(here, '.tmp'), { recursive: true });
writeFileSync(join(here, '.tmp/sonuc.json'), JSON.stringify(result, null, 2));
if (result.fatal) { console.log('FATAL', result.fatal); process.exit(1); }
for (const r of result.rows ?? []) {
  console.log(`${r.id.padEnd(34)} ${String(r.size).padEnd(12)} ms=${String(r.ms).padEnd(7)} fps=${String(r.fps).padEnd(7)} ${r.extra ?? ''} ${r.errs?.length ? 'ERR:' + r.errs[0] : ''}`);
}
console.log('meta', JSON.stringify(result.meta));
console.log('piksel', JSON.stringify(result.pixels));
console.log('sayfa konsolu', JSON.stringify(result.pageConsole));
