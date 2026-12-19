// lab/surface/run.mjs: Y1 sürücüsü. Kullanım (studio/ kökünden): node lab/surface/run.mjs [--only=abce]
// Vite dev (ayrı port) → headless Chromium (e2e ile aynı WebGPU bayrakları) → /lab/surface/ → window.lab.ready → .tmp/surface.json
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { e2e } from '../../test/e2e/e2e.config.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const PORT = Number(process.env.STUDIO_LAB_SURFACE_PORT) || 5297; // dev 5280, e2e 5299, lab/fx 5298
const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const server = await createServer({ configFile: false, root, logLevel: 'warn', server: { port: PORT, strictPort: true, host: '127.0.0.1' } });
await server.listen();
const browser = await chromium.launch({ headless: e2e.launch.headless, channel: e2e.launch.channel, args: e2e.launch.args });
let result;
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const lines = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') lines.push(`${m.type()}: ${m.text()}`.slice(0, 240)); });
  page.on('pageerror', (e) => lines.push(`pageerror: ${e.message}`.slice(0, 240)));
  await page.goto(`http://127.0.0.1:${PORT}/lab/surface/${onlyArg ? `?only=${onlyArg.slice(7)}` : ''}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.lab, null, { timeout: 30000 });
  result = await Promise.race([page.evaluate(() => window.lab.ready), new Promise((r) => setTimeout(() => r({ fatal: 'zaman aşımı (300 s)' }), 300000))]);
  result.pageConsole = [...new Set(lines)].slice(0, 20);
} finally {
  await browser.close();
  await server.close();
}
mkdirSync(join(here, '.tmp'), { recursive: true });
writeFileSync(join(here, '.tmp/surface.json'), JSON.stringify(result, null, 2));
if (result.fatal) console.log('FATAL', result.fatal);
for (const k of ['b', 'a', 'c', 'e']) if (result[k]) console.log(k, JSON.stringify(result[k]));
console.log('sayfa konsolu', JSON.stringify(result.pageConsole));
process.exit(result.fatal ? 1 : 0);
