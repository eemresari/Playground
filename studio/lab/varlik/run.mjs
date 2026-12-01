// lab/varlik/run.mjs — T10b spike sürücüsü: medyayı üretir, Electron'u (main.mjs) Playwright _electron ile açar,
// S1–S7'yi koşar, sonucu JSON olarak yazdırır (.tmp/sonuc.json). Kullanım (studio/ kökünden): node lab/varlik/run.mjs
import { _electron, chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeMedia, mediaDir } from './make-media.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
await makeMedia();

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const app = await _electron.launch({
  executablePath: require('electron'),
  args: [join(here, 'main.mjs'), '--force-device-scale-factor=1', '--force-color-profile=srgb', '--autoplay-policy=no-user-gesture-required'],
  cwd: join(here, '../..'),
  env,
});
const proc = app.process();
proc.stderr.on('data', (d) => process.stderr.write(`[ana] ${d}`));
const page = await app.firstWindow();
const consoleLines = [];
page.on('console', (m) => consoleLines.push(`${m.type()}: ${m.text()}`.slice(0, 300)));
page.on('pageerror', (e) => consoleLines.push(`pageerror: ${e.message}`));

const R = { versions: await app.evaluate(() => ({ electron: process.versions.electron, chrome: process.versions.chrome })) };
const httpOrigin = await app.evaluate(() => globalThis.spike.httpOrigin);
const go = async (url) => {
  await page.goto(url);
  await page.waitForFunction(() => window.spike?.ready === true, null, { timeout: 10000 });
};
const log = () => app.evaluate(() => globalThis.spike.log.splice(0));

// --- S1/S2/S4 (üretim benzeri origin, üretim CSP'si) ---
await go('spike://app/index.html?csp=on');
R.S1_app = await page.evaluate(() => window.spike.video('clip.webm'));
R.S1_app_log = await log();
R.S2_app = await page.evaluate(() => window.spike.image());
R.S2_app_noacao = await page.evaluate(() => window.spike.image('?acao=none'));
R.S2_app_star = await page.evaluate(() => window.spike.image('?acao=star'));
R.S2_app_log = await log();
R.S2_app_probe = await page.evaluate(() => window.spike.corsProbe());
R.S2_app_probe_log = (await log()).map(({ url, origin, status }) => ({ url, origin, status }));
R.S1_big = await page.evaluate(() => window.spike.video('big.webm'));
R.S1_big_log = (await log()).map(({ method, range, status, span }) => ({ method, range, status, span }));
R.S4_electron = { canPlay: await page.evaluate(() => window.spike.canPlay()), play: await page.evaluate(() => window.spike.video('clip.mp4')) };
await log();
R.S7 = await page.evaluate(() => window.spike.limits());

// --- S1 yedek yolu (net.fetch) bilgi için ---
R.S1_app_netfetch = await page.evaluate(() => window.spike.video('clip.webm', '?via=netfetch'));
R.S1_app_netfetch_log = (await log()).slice(0, 6);

// --- S3 CSP: wasm-unsafe-eval ile / olmadan ---
await go('spike://app/index.html?csp=on');
R.S3_with = await page.evaluate(() => window.spike.codecs());
await go('spike://app/index.html?csp=nowasm');
R.S3_without = await page.evaluate(() => window.spike.codecs());
await log();

// --- S5 setInputFiles + sentetik bırakma ---
await go('spike://app/index.html?csp=on');
await page.setInputFiles('#file', join(mediaDir, 'color.png'));
await page.waitForFunction(() => window.spike.fileEvents.length > 0, null, { timeout: 5000 }).catch(() => {});
R.S5_drop = await page.evaluate(() => window.spike.syntheticDrop());
R.S5_events = await page.evaluate(() => window.spike.fileEvents);

// --- S6 IPC ---
R.S6 = await page.evaluate(() => window.spike.ipc(256, 8));

// --- S1/S2 geliştirme origin'i (http://localhost, CSP yok) ---
await go(`${httpOrigin}/index.html?csp=off`);
R.S1_dev = await page.evaluate(() => window.spike.video('clip.webm'));
R.S1_dev_log = (await log()).slice(0, 4);
R.S2_dev = await page.evaluate(() => window.spike.image());
R.S2_dev_noacao = await page.evaluate(() => window.spike.image('?acao=none'));
R.S2_dev_log = (await log()).slice(0, 4);
R.S2_dev_probe = await page.evaluate(() => window.spike.corsProbe());
await log();

R.console = consoleLines.slice(0, 40);
await app.close();

// --- S4 Playwright Chromium ---
const br = await chromium.launch({ channel: 'chromium', headless: true });
const bp = await br.newPage();
R.S4_chromium = { version: br.version(), canPlay: await bp.evaluate(() => {
  const v = document.createElement('video');
  return { mp4: v.canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"'), webmVp9: v.canPlayType('video/webm; codecs="vp9"') };
}) };
// Gerçek oynatma: mp4 baytları blob: URL olarak
const mp4b64 = readFileSync(join(mediaDir, 'clip.mp4')).toString('base64');
R.S4_chromium.play = await bp.evaluate(async (b64) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const v = document.createElement('video');
  v.muted = true;
  v.src = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
  const r = await Promise.race([
    new Promise((res) => v.addEventListener('loadeddata', () => res('loadeddata'), { once: true })),
    new Promise((res) => v.addEventListener('error', () => res(`error ${v.error?.code} ${v.error?.message}`), { once: true })),
    new Promise((res) => setTimeout(() => res('zaman aşımı'), 5000)),
  ]);
  if (r !== 'loadeddata') return r;
  await v.play();
  await new Promise((res) => setTimeout(res, 400));
  return { currentTime: v.currentTime, size: [v.videoWidth, v.videoHeight] };
}, mp4b64);
await br.close();

writeFileSync(join(mediaDir, 'sonuc.json'), JSON.stringify(R, null, 2));
console.log(JSON.stringify(R, null, 1));
