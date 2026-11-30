// run.mjs — stüdyoyu tek komutla açar (ADR-0009: yalnız Node; kabuk komutu yok, spawn kabuksuz).
//   npm run studio            üretim: dist/ eksik ya da eskiyse Vite ile derler, Electron'u studio://app ile açar
//   npm run studio:dev        geliştirme: Vite dev server (localhost, tarayıcı açmaz) + Electron
//   npm run studio -- --smoke açılır, hazır olunca "[studio] hazır <ms>" yazar ve 0 ile çıkar (K18)
// Modeller yoksa indirmez, "npm run fetch-models" der.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shell } from './config.js';
import { distStatus, missingModels } from './lib/freshness.js';

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mainJs = resolve(appRoot, 'electron/main.js');
const argv = process.argv.slice(2);
const dev = argv.includes('--dev');
const passthrough = argv.filter((a) => a !== '--dev'); // --smoke vb. Electron ana sürecine gider

const say = (msg) => console.log(`[studio] ${msg}`);
const die = (msg) => {
  console.error(`[studio:error] ${msg}`);
  process.exit(1);
};

// 1. Modeller (çevrimdışı çalışma: indirme yalnız fetch-models ile, bilerek)
const missing = missingModels(appRoot, shell.requiredModels);
if (missing.length) die(`model eksik: ${missing.join(', ')}. Önce bir kez: npm run fetch-models`);

// 2. Electron ikilisi. electron 45'in kurulum script'i yok: ikili ilk `require('electron')`ta indirilir (bir kez).
const electronPath = await resolveElectron();

// 3. Uygulama: dev server ya da güncel dist/
let server = null;
let url;
if (dev) {
  const { createServer } = await import('vite');
  server = await createServer({
    root: appRoot,
    server: { host: shell.dev.host, port: shell.dev.port, strictPort: true, open: false },
  });
  try {
    await server.listen();
  } catch (e) {
    die(`dev server açılamadı (port ${shell.dev.port} dolu olabilir): ${e.message}`);
  }
  url = server.resolvedUrls?.local?.[0] ?? `http://${shell.dev.host}:${shell.dev.port}/`;
  say(`dev server: ${url}`);
} else {
  const st = distStatus(appRoot, { distDir: shell.protocol.distDir, index: shell.protocol.index, inputs: shell.buildInputs });
  if (st.stale) {
    say(`derleniyor (${st.reason})…`);
    const { build } = await import('vite');
    const t = performance.now();
    await build({ root: appRoot, logLevel: 'warn' });
    say(`derlendi ${Math.round(performance.now() - t)} ms`);
  }
}

// 4. Electron (kabuksuz)
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE; // bazı ortamlar (editör terminalleri) bunu ayarlar → Electron Node gibi çalışır
if (dev) env.STUDIO_URL = url;
const child = spawn(electronPath, [mainJs, ...passthrough], { cwd: appRoot, env, stdio: 'inherit' });

const stop = () => {
  if (!child.killed) child.kill();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

child.on('error', (e) => die(`Electron başlatılamadı: ${e.message}`));
child.on('exit', async (code, signal) => {
  if (server) await server.close();
  process.exit(code ?? (signal ? 1 : 0));
});

async function resolveElectron() {
  const require = createRequire(import.meta.url);
  let pkgDir;
  try {
    pkgDir = dirname(require.resolve('electron/package.json'));
  } catch {
    die('electron paketi yok. Önce: npm install');
  }
  const pathTxt = resolve(pkgDir, 'path.txt');
  const installed = existsSync(pathTxt) && existsSync(resolve(pkgDir, 'dist', readFileSync(pathTxt, 'utf8')));
  if (!installed) say('Electron ikilisi indiriliyor (ilk açılış, bir kez; internet gerekir)…');
  try {
    return (await import('electron')).default;
  } catch (e) {
    die(`Electron ikilisi kurulamadı: ${e.message}\n  Elle: node node_modules/electron/install.js`);
  }
}
