// lab/fx/run.mjs: T88 sürücüsü. Kullanım (studio/ kökünden): node lab/fx/run.mjs
// Vite dev (kök = studio/, ayrı port) → headless Chromium (e2e ile aynı WebGPU bayrakları) → /lab/fx/ → window.lab.ready → .tmp/sonuc.json
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { e2e } from '../../test/e2e/e2e.config.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const PORT = Number(process.env.STUDIO_LAB_FX_PORT) || 5298; // dev 5280, e2e 5299, legacy 5199
const server = await createServer({ configFile: false, root, logLevel: 'warn', server: { port: PORT, strictPort: true, host: '127.0.0.1' } });
await server.listen();
const browser = await chromium.launch({ headless: e2e.launch.headless, channel: e2e.launch.channel, args: e2e.launch.args });
let result;
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const lines = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') lines.push(`${m.type()}: ${m.text()}`.slice(0, 200)); });
  page.on('pageerror', (e) => lines.push(`pageerror: ${e.message}`.slice(0, 200)));
  await page.goto(`http://127.0.0.1:${PORT}/lab/fx/${process.argv.includes('--e') ? '?only=e' : ''}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.lab, null, { timeout: 30000 });
  result = await Promise.race([page.evaluate(() => window.lab.ready), new Promise((r) => setTimeout(() => r({ fatal: 'zaman aşımı (240 s)' }), 240000))]);
  result.pageConsole = [...new Set(lines)].slice(0, 20);
} finally {
  await browser.close();
  await server.close();
}
mkdirSync(join(here, '.tmp'), { recursive: true });
writeFileSync(join(here, '.tmp/sonuc.json'), JSON.stringify(result, null, 2));
if (result.fatal) { console.log('FATAL', result.fatal); process.exit(1); }
const f = (o) => (o.exception ? `EXC ${o.exception.slice(0, 50)}` : `max=${o.max} near=${o.maxNear} far=${o.maxFar} bad=${o.bad} neg=${o.neg} ms=${o.ms ?? '-'}`);
for (const c of result.cases ?? []) {
  console.log(`${c.id.padEnd(20)} sınıf=${c.class.padEnd(5)} siyah:${f(c.black)} | tek:${f(c.scene)} | zincir4(${c.chain4}) sahne:${f(c.chain4Scene)} siyah:max=${c.chain4Black.max ?? c.chain4Black.exception} | err=${[...c.scene.errs, ...c.black.errs, ...c.chain4Scene.errs, ...c.chain4Black.errs].length}${c.directional !== undefined ? ` yönlü=${c.directional}` : ''}`);
}
if (result.f8) {
  console.log('f8', f(result.f8.scene), '| siyah', result.f8.black.max, '8bit', result.f8_8bit.max8);
  console.log('hepsi', f(result.all.scene), '| siyah', result.all.black.max, '8bit', result.all_8bit.max8);
}
if (result.allNoBleach) console.log('hepsi-bleachsiz', f(result.allNoBleach), '| bleach+dotScreensiz', f(result.allNoBleachDot));
console.log('resize', JSON.stringify(result.resize));
console.log('sayfa konsolu', JSON.stringify(result.pageConsole));
