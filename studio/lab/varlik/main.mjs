// lab/varlik/main.mjs — T10b spike Electron ana betiği (uygulamaya girmez; electron/main.js'e dokunmaz).
// Şemalar: spike://app (üretimdeki studio://app benzeri sayfa kökü; CSP meta etiketi ?csp= ile seçilir) ve
// varlik://depo/<ad> (ADR-0020 §3: GET/HEAD, tek aralık 206, akış). Aynı sayfa http://localhost:<port>'tan da
// sunulur (geliştirme kipi origin'i). İstek günlüğü ve IPC ölçümleri globalThis.spike'ta (Playwright okur).
// Sınama düğmeleri (yalnız spike): varlik URL'sinde ?acao=origin|none|star (ACAO başlığı) ve ?via=stream|netfetch.
import { app, BrowserWindow, ipcMain, net, protocol } from 'electron';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open, readFile, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pageDir = join(here, 'page');
const mediaDir = join(here, '.tmp');
const threeDir = join(here, '../../node_modules/three');

// Üretim CSP'si (vite.config.js CSP) + ADR-0020 §4 ekleri. nowasm: 'wasm-unsafe-eval' yok (negatif kontrol).
const base = {
  'default-src': "'self'",
  'script-src': "'self' 'wasm-unsafe-eval'",
  'style-src': "'self' 'unsafe-inline'",
  'img-src': "'self' data: blob: varlik:",
  'media-src': "'self' blob: varlik:",
  'font-src': "'self' data:",
  'connect-src': "'self' blob: data: varlik:",
  'worker-src': "'self' blob:",
  'object-src': "'none'",
  'base-uri': "'none'",
  'form-action': "'none'",
};
const cspFor = (kind) => {
  if (kind === 'off') return null;
  const p = { ...base };
  if (kind === 'nowasm') p['script-src'] = "'self'";
  return Object.entries(p).map(([k, v]) => `${k} ${v}`).join('; ');
};

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm',
  '.webm': 'video/webm', '.mp4': 'video/mp4', '.png': 'image/png', '.glb': 'model/gltf-binary',
  '.bin': 'application/octet-stream',
};
const mimeOf = (f) => MIME[extname(f).toLowerCase()] ?? 'application/octet-stream';

const spike = (globalThis.spike = { log: [], ipc: { chunks: 0, bytes: 0 }, httpOrigin: null });

/** Sayfa dosyası: /three/** → node_modules/three (çıplak 'three' içe aktarması göreli yola çevrilir), gerisi page/. */
async function pageFile(urlPath, query) {
  let rel = decodeURIComponent(urlPath);
  if (rel === '/' || rel === '') rel = '/index.html';
  const [root, sub] = rel.startsWith('/three/') ? [threeDir, rel.slice('/three/'.length)] : [pageDir, rel.slice(1)];
  const file = normalize(join(root, sub));
  if (!file.startsWith(root + sep)) return null;
  let body = await readFile(file).catch(() => null);
  if (!body) return null;
  if (file.endsWith('.js') && root === threeDir) {
    body = Buffer.from(String(body).replace(/from\s+'three'/g, "from '/three/build/three.module.js'"));
  }
  if (file.endsWith('.html')) {
    const csp = cspFor(query.get('csp') ?? 'on');
    const meta = csp ? `<meta http-equiv="Content-Security-Policy" content="${csp}">` : '';
    body = Buffer.from(String(body).replace('<!--CSP-->', meta));
  }
  return { body, type: mimeOf(file) };
}

/** Tek aralık: bytes=a-b | a- | -n → { start, end } ya da null (geçersiz/çoklu). */
function parseRange(h, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(h ?? '');
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start;
  let end;
  if (m[1] === '') { start = Math.max(0, size - Number(m[2])); end = size - 1; }
  else { start = Number(m[1]); end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
  return start <= end && start < size ? { start, end } : null;
}

async function varlikHandler(request) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  const range = request.headers.get('range');
  const acao = url.searchParams.get('acao') ?? 'origin';
  const via = url.searchParams.get('via') ?? 'stream';
  const entry = { url: url.pathname + url.search, method: request.method, origin, range, status: 0, via };
  spike.log.push(entry);
  const name = url.pathname.slice(1);
  const cors = {};
  if (acao === 'origin' && origin) cors['access-control-allow-origin'] = origin;
  if (acao === 'star') cors['access-control-allow-origin'] = '*';
  const done = (res) => { entry.status = res.status; return res; };
  if (url.host !== 'depo' || !/^[a-z0-9.-]+$/.test(name)) return done(new Response('Bulunamadı', { status: 404 }));
  if (request.method !== 'GET' && request.method !== 'HEAD') return done(new Response(null, { status: 405 }));
  const file = join(mediaDir, name);
  const st = await stat(file).catch(() => null);
  if (!st) return done(new Response('Bulunamadı', { status: 404, headers: cors }));
  const type = mimeOf(file);

  if (via === 'netfetch') {
    // Yedek (ADR-0020): aralığı Chromium'un file:// yükleyicisine bırak
    const headers = range ? { range } : {};
    const r = await net.fetch(pathToFileURL(file).href, { headers });
    const h = new Headers(r.headers);
    for (const [k, v] of Object.entries(cors)) h.set(k, v);
    h.set('content-type', type);
    h.set('accept-ranges', 'bytes');
    return done(new Response(r.body, { status: r.status, headers: h }));
  }

  const common = { 'content-type': type, 'accept-ranges': 'bytes', ...cors };
  if (range) {
    const r = parseRange(range, st.size);
    if (!r) return done(new Response(null, { status: 416, headers: { ...common, 'content-range': `bytes */${st.size}` } }));
    entry.span = [r.start, r.end];
    const body = request.method === 'HEAD' ? null : Readable.toWeb(createReadStream(file, { start: r.start, end: r.end }));
    return done(new Response(body, { status: 206, headers: { ...common, 'content-length': String(r.end - r.start + 1),
      'content-range': `bytes ${r.start}-${r.end}/${st.size}` } }));
  }
  const body = request.method === 'HEAD' ? null : Readable.toWeb(createReadStream(file));
  return done(new Response(body, { status: 200, headers: { ...common, 'content-length': String(st.size) } }));
}

protocol.registerSchemesAsPrivileged([
  { scheme: 'spike', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
  { scheme: 'varlik', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
]);

// S6: içe aktarma IPC'si (8 MB parça; ana süreç SHA-256 + dosyaya yazar, üretimdeki T11b işinin karşılığı)
const sessions = new Map();
ipcMain.handle('imp-begin', async () => {
  const id = Math.random().toString(36).slice(2);
  const file = join(tmpdir(), `varlik-spike-${id}.part`);
  sessions.set(id, { fh: await open(file, 'w'), hash: createHash('sha256'), bytes: 0, file });
  return id;
});
ipcMain.handle('imp-chunk', async (_e, id, chunk) => {
  const s = sessions.get(id);
  s.hash.update(chunk);
  await s.fh.write(chunk);
  s.bytes += chunk.byteLength;
  spike.ipc.chunks += 1;
  return s.bytes;
});
ipcMain.handle('imp-end', async (_e, id) => {
  const s = sessions.get(id);
  await s.fh.close();
  await rm(s.file, { force: true });
  sessions.delete(id);
  return { bytes: s.bytes, sha256: s.hash.digest('hex') };
});
ipcMain.handle('ping', () => performance.now());

app.whenReady().then(async () => {
  protocol.handle('spike', async (request) => {
    const u = new URL(request.url);
    const f = await pageFile(u.pathname, u.searchParams);
    return f ? new Response(f.body, { headers: { 'content-type': f.type } }) : new Response('Bulunamadı', { status: 404 });
  });
  protocol.handle('varlik', varlikHandler);

  // Geliştirme kipi origin'i (http://localhost)
  const server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://localhost');
    const f = await pageFile(u.pathname, u.searchParams);
    if (!f) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': f.type });
    res.end(f.body);
  });
  await new Promise((r) => server.listen(0, 'localhost', r));
  spike.httpOrigin = `http://localhost:${server.address().port}`;

  const win = new BrowserWindow({
    width: 800, height: 600, show: true, backgroundColor: '#000000',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false,
      preload: join(here, 'preload.cjs') },
  });
  spike.win = win;
  // Playwright hemen kendi adresine gider; ilk yüklemenin ERR_ABORTED'ı beklenen durum
  await win.loadURL('spike://app/index.html').catch(() => {});
});
app.on('window-all-closed', () => app.quit());
