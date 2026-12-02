// duman-paket.mjs — `npm run test:paket` (F9 T42; K74–K79). Paketli macOS .app'i Node child_process ile sınar
// (Playwright paketli Electron'u süremez: fuse). Paket yoksa "atlandı" (çıkış 0). Yalnız Node, kabuk komutu yok (ADR-0009).
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, lstatSync, openSync, readSync, closeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shell } from '../electron/config.js';
import { config as appConfig } from '../src/config.js';
import { asarEntry, isAscii, missingPlistKeys, parsePlistStrings, readAsarHeader, requiredFiles } from './lib/paket-content.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'release');
const results = [];
const check = (id, ok, detail) => {
  results.push({ id, ok });
  console.log(`[paket] ${ok ? 'GEÇTİ' : 'DÜŞTÜ'} ${id}: ${detail}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findApp() {
  if (!existsSync(out)) return null;
  for (const e of readdirSync(out, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const a = readdirSync(join(out, e.name)).find((n) => n.endsWith('.app'));
    if (a) return join(out, e.name, a);
  }
  return null;
}
function dirSize(p) {
  const st = lstatSync(p);
  return st.isDirectory() ? readdirSync(p).reduce((s, n) => s + dirSize(join(p, n)), 0) : st.size;
}
function readAsarHead(file) {
  const fd = openSync(file, 'r');
  try {
    const pre = Buffer.alloc(16);
    readSync(fd, pre, 0, 16, 0);
    const buf = Buffer.alloc(16 + pre.readUInt32LE(12));
    readSync(fd, buf, 0, buf.length, 0);
    return readAsarHeader(buf);
  } finally {
    closeSync(fd);
  }
}

const app = findApp();
if (!app) {
  console.log('[paket] ATLANDI: release/ altında .app yok (önce `npm run paketle`)');
  process.exit(0);
}
const exe = join(app, 'Contents', 'MacOS', readdirSync(join(app, 'Contents', 'MacOS'))[0]);

// --- K74 içerik ---
const appName = app.split('/').pop();
check('K74 ad ASCII', isAscii(appName), appName);
check('K74 boyut', true, `${(dirSize(app) / 1e6).toFixed(0)} MB`);
const plistBuf = readFileSync(join(app, 'Contents', 'Info.plist'));
const plist = parsePlistStrings(plistBuf);
if (!plist) check('K74 Info.plist', false, 'ikili plist; yalnız XML destekli (elle doğrula)');
else {
  const miss = missingPlistKeys(plist);
  check('K74 Info.plist izin metinleri', miss.length === 0, miss.length ? `eksik: ${miss.join(', ')}` : 'kamera + mikrofon dolu');
}
const asarFile = join(app, 'Contents', 'Resources', 'app.asar');
const header = readAsarHead(asarFile);
const m = appConfig.models;
const need = requiredFiles({
  distDir: shell.protocol.distDir,
  index: shell.protocol.index,
  projectorPage: shell.projector.page,
  wasmPath: m.wasmPath,
  wasmFile: shell.smoke.probe.wasmFile,
  modelPath: m[shell.smoke.probe.modelKey].path,
  dracoDir: appConfig.assets.decoders.dracoDir,
  dracoFile: shell.smoke.probe.dracoFile,
});
const missing = need.filter((p) => !asarEntry(header, p));
check('K74 asar içeriği', missing.length === 0, missing.length ? `eksik: ${missing.join(', ')}` : `${need.length} dosya var`);

// --- süreç yardımcıları ---
const tmpDirs = [];
const kids = new Set();
const mkUser = () => {
  const d = mkdtempSync(join(tmpdir(), 'pg-paket-'));
  tmpDirs.push(d);
  return d;
};
const start = (args, extraEnv = {}) => {
  const p = spawn(exe, args, { env: { ...process.env, ...extraEnv }, stdio: ['ignore', 'pipe', 'pipe'] });
  p.out = '';
  p.t0 = performance.now();
  p.stdout.on('data', (d) => (p.out += d));
  p.stderr.on('data', () => {});
  p.exited = new Promise((r) => p.on('exit', (code) => ((p.code = code), (p.dt = performance.now() - p.t0), r(code))));
  kids.add(p);
  return p;
};
const killAll = () => {
  for (const p of kids) if (p.exitCode === null && p.signalCode === null) p.kill('SIGKILL');
};
process.on('exit', killAll);
const withTimeout = (p, ms) => Promise.race([p.exited, sleep(ms).then(() => 'timeout')]);

try {
  // --- K75–K77, K79 duman ---
  const sm = start(['--smoke', `--user-data-dir=${mkUser()}`], { STUDIO_URL: 'http://example.com' });
  const code = await withTimeout(sm, 40_000);
  const lines = sm.out.split('\n').filter((l) => l.startsWith(shell.smoke.reportPrefix));
  let rep = null;
  try {
    rep = JSON.parse(lines[0].slice(shell.smoke.reportPrefix.length));
  } catch {}
  const secs = ((sm.dt ?? 40000) / 1000).toFixed(1);
  check('K75 çıkış 0, ≤30 s, tek [smoke] satırı', code === 0 && sm.dt <= 30_000 && lines.length === 1, `kod=${code} ${secs} s satır=${lines.length}`);
  check('K76 ok:true', rep?.ok === true, `ok=${rep?.ok} failed=${JSON.stringify(rep?.failed)}`);
  check('K77 packaged + studio:// (STUDIO_URL yok sayıldı)', rep?.packaged === true && String(rep?.startUrl).startsWith('studio://'), `packaged=${rep?.packaged} startUrl=${rep?.startUrl}`);
  check('K79 netRequests 0', rep?.netRequests === 0, `netRequests=${rep?.netRequests} netSchemes=${JSON.stringify(rep?.netSchemes)}`);
  if (rep) console.log(`[paket] özet: webgpu=${rep.webgpu} h264=${rep.h264} fps=${rep.fps} fpsMin=${rep.fpsMin} warnings=${JSON.stringify(rep.warnings ?? [])} elapsedMs=${rep.elapsedMs} wasm=${JSON.stringify(rep.wasm)} model=${JSON.stringify(rep.model)} draco=${JSON.stringify(rep.draco)} varlik=${JSON.stringify(rep.varlik)}`);
  else console.log(`[paket] ham çıktı: ${sm.out.slice(0, 400)}`);

  // --- K78 tek örnek ---
  const ud = mkUser();
  const first = start([`--user-data-dir=${ud}`]);
  // SingletonLock kırık bir symlink (hedef "host-pid"): existsSync hedefi izler ve false döner, lstat bağın kendisine bakar
  const hasLock = () => {
    try {
      lstatSync(join(ud, 'SingletonLock'));
      return true;
    } catch {
      return false;
    }
  };
  for (let i = 0; i < 100 && !hasLock(); i++) await sleep(100);
  await sleep(3000); // ana süreç kilidi almış ve pencereyi kuruyor olmalı
  const second = start([`--user-data-dir=${ud}`]);
  const c2 = await withTimeout(second, 8000);
  const alive = first.exitCode === null && first.signalCode === null;
  check('K78 ikinci örnek ≤5 s kendiliğinden çıkar (0), ilk yaşar', c2 === 0 && second.dt <= 5000 && alive, `ikinci kod=${c2} ${((second.dt ?? 8000) / 1000).toFixed(2)} s, ilk yaşıyor=${alive}`);
  // farklı userData: birlikte çalışır
  const other = start([`--user-data-dir=${mkUser()}`]);
  await sleep(4000);
  const both = other.exitCode === null && first.exitCode === null;
  check('K78b farklı userData birlikte çalışır', both, `ikisi yaşıyor=${both}`);
} finally {
  killAll();
  await sleep(500);
  for (const d of tmpDirs) rmSync(d, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.ok);
console.log(`[paket] ${results.length - failed.length}/${results.length} geçti`);
process.exit(failed.length ? 1 : 0);
