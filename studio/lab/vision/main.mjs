// lab/vision/main.mjs: T1 spike Electron ana betiği (uygulamaya girmez; electron/main.js'e dokunmaz).
// studio://app özel protokolü üretimle aynı ayrıcalıklarla (standard, secure, supportFetchAPI, stream, codeCache); .tmp/dist'ten sunar.
// LAB_CSP=prod|none: her yanıta üretim CSP'si başlık olarak (worker betiği dahil; meta'dan daha katı). LAB_PERM=video|deny: izin işleyicisi
// (video: media ['video'] ve ['audio','video'] evet; deny: hepsi hayır). globalThis.lab.permLog işleyicinin gördüğü istekler.
import { app, BrowserWindow, protocol, session } from 'electron';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CSP } from '../../vite.config.js';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, '.tmp/dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.task': 'application/octet-stream', '.tflite': 'application/octet-stream', '.css': 'text/css' };
const lab = (globalThis.lab = { permLog: [], checkLog: [], requests: [] });

protocol.registerSchemesAsPrivileged([{ scheme: 'studio', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);

app.whenReady().then(async () => {
  protocol.handle('studio', async (req) => {
    const u = new URL(req.url);
    let rel = decodeURIComponent(u.pathname);
    if (rel === '/') rel = '/index.html';
    const file = normalize(join(dist, rel));
    if (!file.startsWith(dist + sep)) return new Response('yasak', { status: 403 });
    lab.requests.push(rel);
    try {
      const body = await readFile(file);
      const headers = { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' };
      if (process.env.LAB_CSP === 'prod') headers['content-security-policy'] = CSP;
      return new Response(body, { headers });
    } catch {
      return new Response('yok', { status: 404 });
    }
  });
  const perm = process.env.LAB_PERM ?? 'video';
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb, details) => {
    lab.permLog.push({ permission, mediaTypes: details.mediaTypes ?? null, origin: details.requestingUrl });
    cb((perm === 'video' || perm === 'reqonly') && permission === 'media' && Array.isArray(details.mediaTypes) && details.mediaTypes.length > 0 && details.mediaTypes.every((t) => t === 'video' || t === 'audio'));
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permission, _origin, details) => {
    lab.checkLog.push({ permission, mediaType: details?.mediaType ?? null });
    // reqonly: istek işleyicisi video'ya evet, denetim işleyicisi mevcut üretim kuralı gibi yalnız 'audio' (mediaType 'video'/null → hayır)
    if (perm === 'reqonly') return permission === 'media' && details?.mediaType === 'audio';
    return perm === 'video' && permission === 'media';
  });
  const win = new BrowserWindow({ width: 1280, height: 720, useContentSize: true, backgroundColor: '#000000', webPreferences: { backgroundThrottling: false, sandbox: true, contextIsolation: true } });
  lab.win = win;
  await win.loadURL('about:blank');
});
app.on('window-all-closed', () => app.quit());
