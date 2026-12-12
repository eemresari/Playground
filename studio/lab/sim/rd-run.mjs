// lab/sim/rd-run.mjs: reaksiyonDifuzyon WebGPU doğrulama sürücüsü. Kullanım (studio/): node lab/sim/rd-run.mjs [--only=mercan,mitoz]
import { chromium } from '@playwright/test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { e2e } from '../../test/e2e/e2e.config.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const only = (process.argv.find((a) => a.startsWith('--only=')) ?? '').slice(7);
const server = await createServer({ configFile: false, root, logLevel: 'warn', server: { port: 5298, strictPort: true, host: '127.0.0.1' } });
await server.listen();
const browser = await chromium.launch({ headless: e2e.launch.headless, channel: e2e.launch.channel, args: e2e.launch.args });
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const lines = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') lines.push(`${m.type()}: ${m.text()}`.slice(0, 240)); });
  page.on('pageerror', (e) => lines.push(`pageerror: ${e.message}`.slice(0, 240)));
  await page.goto(`http://127.0.0.1:5298/lab/sim/rd.html?${only ? `only=${only}&` : ''}${process.argv.includes('--body') ? 'body=1' : ''}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.lab, null, { timeout: 60000 });
  const r = await Promise.race([page.evaluate(() => window.lab.ready), new Promise((res) => setTimeout(() => res({ fatal: 'zaman aşımı' }), 300000))]);
  for (const row of r.rows ?? []) console.log(JSON.stringify(row));
  if (r.fatal) console.log('FATAL', r.fatal);
  console.log('konsol', JSON.stringify([...new Set(lines)].slice(0, 10)));
} finally {
  await browser.close();
  await server.close();
}
