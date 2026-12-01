// remoteServer.js — yerel kumanda sunucusu (T3, ADR-0007 kanıtı). Node http + ws.
// Yalnız GET / → telefon sayfası (başka yol 404, başka yöntem 405). WebSocket yükseltmesi yalnız / üzerinde ve
// ?t=<token> ile (≥128 bit rastgele, base64url); token yoksa/yanlışsa 401. Mesaj biçimi kanıt içindir (protokol değil):
//   telefon → { type:'merhaba', t } | { type:'ping', t }      stüdyo → { type:'pong', t }
// Dayanıklılık: bozuk URL → 400; kalp atışı (ws ping/pong, yanıtsız istemci terminate); istemci başına mesaj hız sınırı.
// Olaylar: 'clients' (sayı), 'message' ({ type, t, clientId, at }), 'error'.
import { EventEmitter } from 'node:events';
import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { shell } from '../config.js';

const electronDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PLACEHOLDER = '__PHONE_CONFIG__';

/** @param {number} bytes @returns {string} base64url, bytes*8 bit */
export const makeToken = (bytes = shell.remote.tokenBytes) => randomBytes(bytes).toString('base64url');

function tokensEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * @param {object} [opts] varsayılanlar electron/config.js `remote`'tan
 * @param {number} [opts.port] 0 = rastgele
 * @param {string} [opts.host]
 * @param {string} [opts.pageFile] telefon sayfası (mutlak yol)
 * @param {string} [opts.token]
 */
export function createRemoteServer(opts = {}) {
  const c = shell.remote;
  const port = opts.port ?? c.port;
  const host = opts.host ?? c.bindHost;
  const pageFile = opts.pageFile ?? resolve(electronDir, c.phonePage);
  const tokenParam = opts.tokenParam ?? c.tokenParam;
  const maxClients = opts.maxClients ?? c.maxClients;
  const phoneConfig = opts.phoneConfig ?? c.phone;
  const token = opts.token ?? makeToken(opts.tokenBytes ?? c.tokenBytes);
  const heartbeatMs = opts.heartbeatMs ?? c.heartbeatMs;
  const maxMessagesPerSec = opts.maxMessagesPerSec ?? c.maxMessagesPerSec;

  const emitter = new EventEmitter();
  /** @type {import('node:http').Server|null} */
  let server = null;
  /** @type {WebSocketServer|null} */
  let wss = null;
  let html = '';
  let nextId = 1;
  let epoch = 0; // stop() her çağrıda artırır; start() bekleme aşamalarından sonra değişmişse vazgeçer (yarış)
  /** @type {Promise<any>|null} */
  let starting = null;
  /** @type {ReturnType<typeof setInterval>|null} */
  let heartbeat = null;
  let state = { port: 0, host };

  const clients = new Set();
  const publishClients = () => emitter.emit('clients', clients.size);

  function onRequest(req, res) {
    let pathname;
    try {
      pathname = new URL(req.url ?? '/', 'http://x').pathname;
    } catch {
      res.writeHead(400, { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' }).end('Geçersiz istek');
      return;
    }
    const base = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
    if (pathname !== '/') {
      res.writeHead(404, { ...base, 'content-type': 'text/plain; charset=utf-8' }).end('Bulunamadı');
      return;
    }
    if (req.method !== 'GET') {
      res.writeHead(405, { ...base, allow: 'GET', 'content-type': 'text/plain; charset=utf-8' }).end('Yöntem yok');
      return;
    }
    res
      .writeHead(200, {
        ...base,
        'content-type': 'text/html; charset=utf-8',
        // Sayfa yalnız kendi origin'ine bağlanır (K10: dış istek yok)
        'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'",
      })
      .end(html);
  }

  function reject(socket, code, text) {
    socket.on('error', () => {});
    socket.write(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    socket.destroy();
  }

  function onUpgrade(req, socket, head) {
    socket.on('error', () => {}); // kopan soket süreci düşürmesin
    let url;
    try {
      url = new URL(req.url ?? '/', 'http://x');
    } catch {
      return reject(socket, 400, 'Bad Request');
    }
    if (url.pathname !== '/') return reject(socket, 404, 'Not Found');
    const given = url.searchParams.get(tokenParam);
    if (!given || !tokensEqual(given, token)) return reject(socket, 401, 'Unauthorized');
    if (clients.size >= maxClients) return reject(socket, 503, 'Service Unavailable');
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  }

  function onConnection(ws) {
    const clientId = nextId++;
    clients.add(ws);
    publishClients();
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });
    // İstemci başına hız sınırı: 1 sn'lik pencerede en çok maxMessagesPerSec mesaj; aşanı yok sayılır
    let windowStart = Date.now();
    let inWindow = 0;
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      const now = Date.now();
      if (now - windowStart >= 1000) {
        windowStart = now;
        inWindow = 0;
      }
      if (++inWindow > maxMessagesPerSec) return;
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return; // geçersiz JSON yok sayılır
      }
      if (!msg || typeof msg.type !== 'string') return;
      if (msg.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', t: msg.t }));
        emitter.emit('message', { type: 'ping', t: msg.t, clientId, at: Date.now() });
      } else if (msg.type === 'merhaba') {
        emitter.emit('message', { type: 'merhaba', t: msg.t, clientId, at: Date.now() });
      }
    });
    ws.on('close', () => {
      clients.delete(ws);
      publishClients();
    });
    ws.on('error', (e) => emitter.emit('error', e));
  }

  /** Kalp atışı: her aralıkta ws ping; önceki ping'e pong gelmemişse terminate (ölü/asılı istemci sayıdan düşer). */
  function startHeartbeat() {
    if (!(heartbeatMs > 0)) return;
    heartbeat = setInterval(() => {
      for (const ws of clients) {
        if (ws.isAlive === false) {
          ws.terminate();
          continue;
        }
        ws.isAlive = false;
        try {
          ws.ping();
        } catch {
          ws.terminate();
        }
      }
    }, heartbeatMs);
    heartbeat.unref?.();
  }

  async function doStart(my) {
    const raw = await readFile(pageFile, 'utf8');
    if (my !== epoch) throw Object.assign(new Error('sunucu başlamadan durduruldu'), { code: 'ESTOPPED' });
    html = raw.replace(PLACEHOLDER, JSON.stringify(phoneConfig).replace(/</g, '\\u003c'));
    const s = createServer(onRequest);
    const w = new WebSocketServer({ noServer: true, maxPayload: opts.maxPayloadBytes ?? c.maxPayloadBytes });
    server = s;
    wss = w;
    w.on('connection', onConnection);
    s.on('upgrade', onUpgrade);
    s.on('clientError', (_e, socket) => {
      if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      else socket.destroy();
    });
    await new Promise((ok, fail) => {
      const onErr = (e) => fail(e);
      s.once('error', onErr);
      s.listen(port, host, () => {
        s.off('error', onErr);
        s.on('error', (e) => emitter.emit('error', e));
        ok();
      });
    }).catch((e) => {
      if (server === s) {
        server = null;
        wss = null;
      }
      throw e;
    });
    if (my !== epoch || server !== s) {
      // stop() dinleme sürerken çağrıldı: soketi kapat, açık bırakma (sonraki açılış EADDRINUSE olmasın)
      if (server === s) {
        server = null;
        wss = null;
      }
      w.close();
      await new Promise((done) => s.close(() => done()));
      throw Object.assign(new Error('sunucu başlamadan durduruldu'), { code: 'ESTOPPED' });
    }
    state = { port: s.address().port, host };
    startHeartbeat();
    return { port: state.port, token };
  }

  async function start() {
    if (server || starting) throw new Error('sunucu zaten çalışıyor');
    const p = doStart(epoch);
    starting = p;
    try {
      return await p;
    } finally {
      if (starting === p) starting = null;
    }
  }

  async function stop() {
    epoch++;
    if (starting) await starting.catch(() => {}); // bekleyen start kendini kapatır; dönünce port serbest
    if (heartbeat) {
      clearInterval(heartbeat);
      heartbeat = null;
    }
    if (!server) return;
    const s = server;
    const w = wss;
    server = null;
    wss = null;
    for (const ws of clients) ws.terminate();
    clients.clear();
    w.close();
    await new Promise((done) => {
      s.close(() => done());
      s.closeAllConnections?.();
    });
    publishClients();
  }

  Object.defineProperties(emitter, {
    token: { value: token, enumerable: true },
    port: { get: () => state.port, enumerable: true },
    running: { get: () => server !== null, enumerable: true },
  });
  return Object.assign(emitter, { start, stop, clientCount: () => clients.size });
}
