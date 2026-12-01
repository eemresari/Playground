// lab/vision/run.mjs: T1 spike sürücüsü. Kullanım (studio/ kökünden): node lab/vision/run.mjs [chromium|electron|all] [hızlı]
// setup → vite build → Chromium (yerel http, başlık CSP) ve Electron (studio:// + izin işleyicisi) ölçümleri → .tmp/sonuc-<hedef>.json
import { _electron, chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize, sep } from 'node:path';
import { build } from 'vite';
import { CSP } from '../../vite.config.js';
import { fixtures, here, setup, tmp } from './setup.mjs';

const require = createRequire(import.meta.url);
const target = process.argv[2] ?? 'all';
const quick = process.argv.includes('hızlı');
const SEC = quick ? 4 : 10;
const dist = join(here, '.tmp/dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.css': 'text/css' };

console.log('setup', setup());
await build({ configFile: join(here, 'vite.config.js'), logLevel: 'warn' });

// --- yerel http sunucusu (Chromium); /csp-prod/ öneki → CSP başlığı ---
const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const csp = p.startsWith('/csp/');
  if (csp) p = p.slice(4);
  if (p.endsWith('/')) p += 'index.html';
  const f = normalize(join(dist, p));
  if (!f.startsWith(dist + sep)) { res.writeHead(403).end(); return; }
  readFile(f, (e, b) => {
    if (e) { res.writeHead(404).end(); return; }
    const h = { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' };
    if (csp) h['content-security-policy'] = CSP;
    res.writeHead(200, h).end(b);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

const q = (o) => new URLSearchParams(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]))).toString();

async function measure(page, url) {
  const msgs = [];
  const onC = (m) => { if (m.type() === 'error' || m.type() === 'warning') msgs.push(`${m.type()}: ${m.text()}`.slice(0, 240)); };
  page.on('console', onC);
  page.on('pageerror', (e) => msgs.push(`pageerror: ${e.message}`.slice(0, 240)));
  await page.goto(url);
  await page.waitForFunction(() => window.lab, null, { timeout: 15000 });
  const r = await Promise.race([page.evaluate(() => window.lab.ready), new Promise((res) => setTimeout(() => res({ fatal: 'zaman aşımı (90 s)' }), 90000))]);
  page.off('console', onC);
  r.console = msgs.slice(0, 8);
  return r;
}

const flagsFor = (file) => ['--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${file}`];
const R = {};
const short = (r) => JSON.stringify(r).slice(0, 4000);

async function chromiumRuns() {
  const out = (R.chromium = {});
  const launch = (file, extra = []) => chromium.launch({
    channel: 'chromium', headless: true,
    args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-fake-ui-for-media-stream', ...flagsFor(file), ...extra],
  });
  let browser = await launch(fixtures.body);
  out.version = browser.version();
  const page = async () => { const c = await browser.newContext({ viewport: { width: 1280, height: 720 } }); return c.newPage(); };
  // (d) kabul: body (1280x720 kompozit), hand, portre ham
  for (const k of ['body', 'hand', 'portrait']) {
    await browser.close();
    browser = await launch(fixtures[k]);
    out[`camera_${k}`] = await measure(await page(), `${origin}/index.html?${q({ mode: 'camera' })}`);
    console.log('chromium camera', k, short(out[`camera_${k}`].camera));
  }
  await browser.close();
  browser = await launch(fixtures.portrait);
  out.camera_portrait_bare = await measure(await page(), `${origin}/index.html?${q({ mode: 'camera', bare: 1 })}`);
  console.log('chromium camera portrait bare', short(out.camera_portrait_bare.camera));
  await browser.close();
  browser = await launch(fixtures.body);
  // (b) worker kurulumu: CSP yok / üretim CSP başlığı; GPU / CPU; module (useModule) / klasik wasm yükleyici
  for (const [name, path, extra] of [
    ['worker_gpu_nocsp', '/index.html', { delegate: 'GPU' }],
    ['worker_gpu_csp', '/csp/index.html', { delegate: 'GPU' }],
    ['worker_cpu_csp', '/csp/index.html', { delegate: 'CPU' }],
    ['worker_gpu_csp_nomodule', '/csp/index.html', { delegate: 'GPU', useModule: 0 }],
    ['worker_gpu_csp_nobust', '/csp/index.html', { delegate: 'GPU', bust: 0 }],
  ]) {
    out[name] = await measure(await page(), `${origin}${path}?${q({ mode: 'workerinit', ...extra })}`);
    console.log('chromium', name, short({ ready: out[name].ready, we: out[name].workerErrors, c: out[name].console }));
  }
  // (a) ölçümler (body fikstürü; render + vision)
  for (const [name, mode, extra] of [
    ['off', 'off', {}], ['main', 'main', {}], ['worker', 'worker', {}], ['off2', 'off', {}],
    ['main_ayni_kare', 'main', { handOffset: 0 }], ['main_tum_kareler', 'main', { poseEvery: 1, handEvery: 1, handOffset: 0 }],
    ['main_cpu', 'main', { delegate: 'CPU' }],
    ['main_kucuk320', 'main', { segW: 320 }], ['main_kucuk480', 'main', { segW: 480 }],
    ['off_agir', 'off', { load: 3000 }], ['worker_agir', 'worker', { load: 3000 }], // main_agir: 90 s içinde bitmedi (zaman aşımı), listeden çıkarıldı
  ]) {
    if (quick && !['off', 'main', 'worker'].includes(name)) continue;
    if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) continue;
    out[name] = await measure(await page(), `${origin}/csp/index.html?${q({ mode, seconds: SEC, ...extra })}`);
    console.log('chromium', name, short({ r: out[name].render, v: out[name].vision?.totalMs, w: out[name].workerReady?.type, f: out[name].fatal }));
    writeFileSync(join(tmp, 'sonuc-chromium.json'), JSON.stringify(out, null, 1));
  }
  await browser.close();
  browser = await launch(fixtures.hand);
  out.main_hand = await measure(await page(), `${origin}/csp/index.html?${q({ mode: 'main', seconds: Math.min(SEC, 5) })}`);
  await browser.close();
  writeFileSync(join(tmp, 'sonuc-chromium.json'), JSON.stringify(out, null, 1));
}

async function electronRuns() {
  const out = (R.electron = {});
  const launch = async (file, env = {}, extra = []) => {
    const e = { ...process.env, ...env };
    delete e.ELECTRON_RUN_AS_NODE;
    const app = await _electron.launch({
      executablePath: require('electron'),
      args: [join(here, 'main.mjs'), '--force-device-scale-factor=1', '--force-color-profile=srgb', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-webgpu', ...flagsFor(file), ...extra],
      cwd: join(here, '../..'), env: e,
    });
    app.process().stderr.on('data', (d) => { const s = String(d); if (/error|violat/i.test(s) && !/CoreText|DevTools/.test(s)) (out.stderr ??= []).push(s.slice(0, 200)); });
    const page = await app.firstWindow();
    return { app, page };
  };
  const one = async (name, file, env, hashPath, query, extra) => {
    const { app, page } = await launch(file, env, extra);
    if (!out.versions) out.versions = await app.evaluate(() => ({ electron: process.versions.electron, chrome: process.versions.chrome }));
    const hz = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().displayFrequency);
    const r = await measure(page, `studio://app/${hashPath}?${q({ nominalMs: (1000 / (hz || 60)).toFixed(3), ...query })}`);
    r.perm = await app.evaluate(() => ({ req: globalThis.lab.permLog, check: globalThis.lab.checkLog }));
    r.refreshRate = hz;
    out[name] = r;
    await app.close();
    return r;
  };
  // (c) izin: video evet / hayır, fake-ui bayrağı yok
  let r = await one('perm_video_allow', fixtures.body, { LAB_PERM: 'video', LAB_CSP: 'prod' }, 'index.html', { mode: 'camera' });
  console.log('electron perm allow', short({ c: r.camera, p: r.perm }));
  r = await one('perm_video_reqonly', fixtures.body, { LAB_PERM: 'reqonly', LAB_CSP: 'prod' }, 'index.html', { mode: 'camera' });
  console.log('electron perm reqonly', short({ c: r.camera, p: r.perm }));
  r = await one('perm_video_deny', fixtures.body, { LAB_PERM: 'deny', LAB_CSP: 'prod' }, 'index.html', { mode: 'camera' });
  console.log('electron perm deny', short({ c: r.camera, p: r.perm }));
  for (const k of ['hand', 'portrait']) {
    r = await one(`camera_${k}`, fixtures[k], { LAB_CSP: 'prod' }, 'index.html', { mode: 'camera' });
    console.log('electron camera', k, short(r.camera));
  }
  if (process.env.ONLY === 'perm') { writeFileSync(join(tmp, 'sonuc-electron-perm.json'), JSON.stringify(out, null, 1)); return; }
  // (b) worker (studio:// + başlık CSP)
  for (const [name, extra] of [['worker_gpu_csp', { delegate: 'GPU' }], ['worker_cpu_csp', { delegate: 'CPU' }]]) {
    r = await one(name, fixtures.body, { LAB_CSP: 'prod' }, 'index.html', { mode: 'workerinit', ...extra });
    console.log('electron', name, short({ ready: r.ready, we: r.workerErrors, c: r.console }));
  }
  // (a)
  for (const [name, mode, extra] of [['off', 'off', {}], ['main', 'main', {}], ['main_kucuk320', 'main', { segW: 320 }], ['worker', 'worker', {}], ['off2', 'off', {}], ['main_tum_kareler', 'main', { poseEvery: 1, handEvery: 1, handOffset: 0 }]]) {
    if (quick && !['off', 'main', 'worker'].includes(name)) continue;
    r = await one(name, fixtures.body, { LAB_CSP: 'prod' }, 'index.html', { mode, seconds: SEC, ...extra });
    console.log('electron', name, short({ r: r.render, v: r.vision?.totalMs, hz: r.refreshRate }));
  }
  r = await one('main_hand', fixtures.hand, { LAB_CSP: 'prod' }, 'index.html', { mode: 'main', seconds: Math.min(SEC, 5) });
  writeFileSync(join(tmp, 'sonuc-electron.json'), JSON.stringify(out, null, 1));
}

try {
  if (target === 'chromium' || target === 'all') await chromiumRuns();
  if (target === 'electron' || target === 'all') await electronRuns();
} finally {
  server.close();
}
process.exit(0);
