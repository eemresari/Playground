// lab/sim/solver-check.mjs: sivi solver WebGPU doğrulaması. Kullanım (studio/ kökünden): node lab/sim/solver-check.mjs
import { chromium } from '@playwright/test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { e2e } from '../../test/e2e/e2e.config.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = Number(process.env.STUDIO_LAB_SIM_PORT) || 5298;
const server = await createServer({ configFile: false, root, logLevel: 'warn', server: { port: PORT, strictPort: true, host: '127.0.0.1' } });
await server.listen();
const browser = await chromium.launch({ headless: e2e.launch.headless, channel: e2e.launch.channel, args: e2e.launch.args });
let res;
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  await page.goto(`http://127.0.0.1:${PORT}/lab/sim/solver-check.html`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.check, null, { timeout: 30000 });
  res = await Promise.race([page.evaluate(() => window.check), new Promise((r) => setTimeout(() => r({ fatal: 'zaman aşımı' }), 240000))]);
} finally { await browser.close(); await server.close(); }
console.log(JSON.stringify(res, null, 1));
