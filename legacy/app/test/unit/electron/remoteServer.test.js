// U-EL-WS (K11): yerel kumanda sunucusu, gerçek ws istemcisi, rastgele port (127.0.0.1).
import { describe, it, expect, afterEach } from 'vitest';
import { request } from 'node:http';
import { connect, createServer as netServer } from 'node:net';
import { WebSocket } from 'ws';
import { createRemoteServer, makeToken } from '../../../electron/lib/remoteServer.js';

const servers = [];
async function boot(opts = {}) {
  const s = createRemoteServer({ port: 0, host: '127.0.0.1', ...opts });
  servers.push(s);
  const { port, token } = await s.start();
  return { s, port, token };
}
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.stop()));
});

function http(port, { method = 'GET', path = '/' } = {}) {
  return new Promise((ok, fail) => {
    const req = request({ host: '127.0.0.1', port, method, path }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', fail);
    req.end();
  });
}

/** Ham yükseltme: path'i olduğu gibi gönderir (ws kütüphanesi normalize etmesin). Durum kodunu döner. */
function rawUpgrade(port, path) {
  return new Promise((ok, fail) => {
    const sock = connect(port, '127.0.0.1', () => {
      sock.write(
        `GET ${path} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
          `Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n`,
      );
    });
    let buf = '';
    sock.on('data', (d) => {
      buf += d.toString();
      if (buf.includes('\r\n')) {
        sock.destroy();
        ok(Number(/^HTTP\/1\.1 (\d{3})/.exec(buf)?.[1]));
      }
    });
    sock.on('error', fail);
    sock.on('close', () => ok(Number(/^HTTP\/1\.1 (\d{3})/.exec(buf)?.[1] ?? 0)));
  });
}

function open(port, query) {
  return new Promise((ok, fail) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/${query ?? ''}`);
    ws.once('open', () => ok(ws));
    ws.once('error', fail);
    ws.once('unexpected-response', (_req, res) => fail(Object.assign(new Error(`HTTP ${res.statusCode}`), { status: res.statusCode })));
  });
}
const nextMessage = (ws) => new Promise((ok) => ws.once('message', (d) => ok(JSON.parse(d.toString()))));
const nextEvent = (emitter, name) => new Promise((ok) => emitter.once(name, ok));

describe('remoteServer (U-EL-WS, K11)', () => {
  it('K11 U-EL-WS-1 GET / -> 200, text/html, sayfa içeriği (yer tutucu doldurulmuş)', async () => {
    const { port } = await boot();
    const r = await http(port);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/^text\/html/);
    expect(r.body.toLowerCase()).toContain('<!doctype html');
    expect(r.body).not.toContain('__PHONE_CONFIG__');
    expect(r.headers['content-security-policy']).toContain("connect-src 'self'");
  });

  it('K11 U-EL-WS-2 başka yollar 404, POST / 405 (dosya sızdırmaz)', async () => {
    const { port } = await boot();
    for (const path of ['/../package.json', '/electron/main.js', '/package.json', '/phone.html', '/%2e%2e/package.json']) {
      const r = await http(port, { path });
      expect(r.status, path).toBe(404);
      expect(r.body).not.toContain('"name"');
      expect(r.body).not.toContain('import ');
    }
    expect((await http(port, { method: 'POST' })).status).toBe(405);
    expect((await http(port, { method: 'DELETE' })).status).toBe(405);
  });

  it('K11 U-EL-WS-3 token yok/yanlış -> yükseltme reddedilir (401); yanlış yol 404', async () => {
    const { port, token } = await boot();
    await expect(open(port)).rejects.toMatchObject({ status: 401 });
    await expect(open(port, '?t=yanlis')).rejects.toMatchObject({ status: 401 });
    await expect(open(port, `?t=${token}x`)).rejects.toMatchObject({ status: 401 });
    await expect(open(port, `?t=${token.slice(0, -1)}`)).rejects.toMatchObject({ status: 401 });
    expect(await rawUpgrade(port, '/baska?t=' + token)).toBe(404);
    expect(await rawUpgrade(port, '/')).toBe(401);
  });

  it('K11 U-EL-WS-4 doğru token: merhaba olayı tetiklenir, ping -> pong (t korunur)', async () => {
    const { s, port, token } = await boot();
    const clientsSeen = nextEvent(s, 'clients');
    const ws = await open(port, `?t=${token}`);
    expect(await clientsSeen).toBe(1);

    const got = nextEvent(s, 'message');
    ws.send(JSON.stringify({ type: 'merhaba', t: 123 }));
    const m = await got;
    expect(m).toMatchObject({ type: 'merhaba', t: 123 });
    expect(typeof m.clientId).toBe('number');

    const pong = nextMessage(ws);
    ws.send(JSON.stringify({ type: 'ping', t: 777.5 }));
    expect(await pong).toEqual({ type: 'pong', t: 777.5 });

    // bozuk/bilinmeyen mesajlar sunucuyu düşürmez
    ws.send('json-degil');
    ws.send(JSON.stringify({ type: 'bilinmeyen' }));
    const pong2 = nextMessage(ws);
    ws.send(JSON.stringify({ type: 'ping', t: 1 }));
    expect(await pong2).toEqual({ type: 'pong', t: 1 });

    const closed = nextEvent(s, 'clients');
    ws.close();
    expect(await closed).toBe(0);
  });

  it('K11 U-EL-WS-4b istemci sayısı sınırı: maxClients aşılınca 503', async () => {
    const { port, token } = await boot({ maxClients: 1 });
    const a = await open(port, `?t=${token}`);
    await expect(open(port, `?t=${token}`)).rejects.toMatchObject({ status: 503 });
    a.close();
  });

  it('K11 U-EL-WS-5 stop() sonrası port kapalı, running=false, istemciler düşer', async () => {
    const { s, port, token } = await boot();
    const ws = await open(port, `?t=${token}`);
    const closed = new Promise((ok) => ws.once('close', ok));
    expect(s.running).toBe(true);
    await s.stop();
    await closed;
    expect(s.running).toBe(false);
    await expect(http(port)).rejects.toMatchObject({ code: 'ECONNREFUSED' });
    await s.stop(); // ikinci stop zararsız
  });

  it('K11 U-EL-WS-5b başlamadan önce porta bağlantı yok (menüden açılmadan)', async () => {
    const s = createRemoteServer({ port: 0, host: '127.0.0.1' });
    servers.push(s);
    expect(s.running).toBe(false);
    expect(s.port).toBe(0);
  });

  it('K11 U-EL-WS-6 token >= 128 bit base64url, iki sunucuda farklı', async () => {
    const a = await boot();
    const b = await boot();
    for (const t of [a.token, b.token]) {
      expect(t).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(t.length).toBeGreaterThanOrEqual(22);
      expect(Buffer.from(t, 'base64url').length).toBeGreaterThanOrEqual(16);
    }
    expect(a.token).not.toBe(b.token);
    expect(a.port).not.toBe(b.port);
    expect(makeToken()).not.toBe(makeToken());
    expect(Buffer.from(makeToken(32), 'base64url').length).toBe(32);
  });

  it('K11 U-EL-WS-7 gönderilen token sunucudaki ile aynı (start dönüşü = server.token)', async () => {
    const { s, token } = await boot({ token: 'sabit-token-1234567890abc' });
    expect(token).toBe('sabit-token-1234567890abc');
    expect(s.token).toBe(token);
  });

  it('K11 U-EL-WS-8 loopback RTT: 50 ping p50 ölçülür ve < 100 ms (kabul eşiği e2e\'de; burada akıl denetimi)', async () => {
    const { port, token } = await boot();
    const ws = await open(port, `?t=${token}`);
    const rtts = [];
    for (let i = 0; i < 50; i++) {
      const t0 = performance.now();
      const p = nextMessage(ws);
      ws.send(JSON.stringify({ type: 'ping', t: i }));
      const m = await p;
      expect(m.t).toBe(i);
      rtts.push(performance.now() - t0);
    }
    rtts.sort((a, b) => a - b);
    expect(rtts[25]).toBeLessThan(100);
    ws.close();
  });

  // --- F3 otomatik düzeltme turu 1 ---------------------------------------------------------------------------
  /** Ham HTTP isteği: ilk durum kodunu döner (0 = yanıt yok / bağlantı koptu). */
  function rawHttp(port, requestLine) {
    return new Promise((ok) => {
      const sock = connect(port, '127.0.0.1', () => sock.write(`${requestLine}\r\nHost: x\r\n\r\n`));
      let buf = '';
      sock.on('data', (d) => {
        buf += d.toString();
        sock.destroy();
      });
      sock.on('error', () => {});
      sock.on('close', () => ok(Number(/^HTTP\/1\.1 (\d{3})/.exec(buf)?.[1] ?? 0)));
    });
  }

  it('K11 U-EL-WS-9 bozuk istek hedefi (`//`, `//a b`) 400 döner, süreç ve sunucu ayakta kalır', async () => {
    const { s, port } = await boot();
    const errors = [];
    s.on('error', (e) => errors.push(e));
    const crashes = [];
    const onCrash = (e) => crashes.push(e);
    process.on('uncaughtException', onCrash);
    try {
      expect(await rawHttp(port, 'GET // HTTP/1.1')).toBe(400);
      expect(await rawHttp(port, 'GET //a b HTTP/1.1')).toBe(400);
      expect(await rawHttp(port, 'GET http://[::1 HTTP/1.1')).toBe(400);
      await new Promise((r) => setTimeout(r, 30));
    } finally {
      process.off('uncaughtException', onCrash);
    }
    expect(crashes).toEqual([]);
    expect((await http(port)).status).toBe(200);
  });

  it('K11 U-EL-WS-9b bozuk yükseltme hedefi 400; yarım kalan/kopan soket süreci düşürmez', async () => {
    const { port } = await boot();
    expect(await rawUpgrade(port, '//')).toBe(400);
    const sock = connect(port, '127.0.0.1');
    sock.on('error', () => {});
    sock.write('GET / HTT'); // yarım istek
    sock.destroy();
    await new Promise((r) => setTimeout(r, 30));
    expect((await http(port)).status).toBe(200);
  });

  /** Boş bir port bul (kapatıp numarayı döner). */
  const freePort = () =>
    new Promise((ok) => {
      const n = netServer();
      n.listen(0, '127.0.0.1', () => {
        const { port } = n.address();
        n.close(() => ok(port));
      });
    });
  /** Port gerçekten boş mu: bağlanabilirsek evet (EADDRINUSE → false). */
  const canBind = (port) =>
    new Promise((ok) => {
      const n = netServer();
      n.once('error', () => ok(false));
      n.listen(port, '127.0.0.1', () => n.close(() => ok(true)));
    });

  it('K11 U-EL-WS-10 stop(), start()\'ın dosya okuma/dinleme aşamasında çağrılırsa sunucu açık kalmaz (port serbest)', async () => {
    for (const delay of [0, 1, 3]) {
      const port = await freePort();
      const s = createRemoteServer({ port, host: '127.0.0.1' });
      servers.push(s);
      const started = s.start().then(
        () => 'ok',
        (e) => e.code,
      );
      if (delay) await new Promise((r) => setTimeout(r, delay));
      await s.stop();
      const outcome = await started;
      expect(['ok', 'ESTOPPED'], `delay ${delay}`).toContain(outcome);
      expect(s.running, `delay ${delay}`).toBe(false);
      expect(await canBind(port), `delay ${delay}: port dolu kaldı (EADDRINUSE)`).toBe(true);
    }
  });

  it('K11 U-EL-WS-10b stop() sonrası aynı nesne yeniden başlatılabilir; eşzamanlı ikinci start() reddedilir', async () => {
    const s = createRemoteServer({ port: 0, host: '127.0.0.1' });
    servers.push(s);
    const first = s.start();
    await expect(s.start()).rejects.toThrow(/zaten/);
    await first;
    await s.stop();
    const again = await s.start();
    expect((await http(again.port)).status).toBe(200);
  });

  it('K11 U-EL-WS-11 kalp atışı: pong vermeyen istemci terminate edilir, yanıtlayan kalır', async () => {
    const { s, port, token } = await boot({ heartbeatMs: 40 });
    const dead = new WebSocket(`ws://127.0.0.1:${port}/?t=${token}`, { autoPong: false });
    const alive = new WebSocket(`ws://127.0.0.1:${port}/?t=${token}`);
    await Promise.all([new Promise((r) => dead.once('open', r)), new Promise((r) => alive.once('open', r))]);
    expect(s.clientCount()).toBe(2);
    const closed = new Promise((r) => dead.once('close', r));
    await closed; // 2 aralık içinde kapatılmalı
    await new Promise((r) => setTimeout(r, 100)); // alive'ın birkaç turdan sonra hâlâ bağlı olduğunu doğrula
    expect(alive.readyState).toBe(WebSocket.OPEN);
    expect(s.clientCount()).toBe(1);
    alive.close();
  });

  it('K11 U-EL-WS-12 mesaj hız sınırı: pencere başına limit üstü mesajlar yok sayılır (yanıt ve olay yok)', async () => {
    const { s, port, token } = await boot({ maxMessagesPerSec: 5 });
    const ws = await open(port, `?t=${token}`);
    const events = [];
    s.on('message', (m) => events.push(m));
    const pongs = [];
    ws.on('message', (d) => pongs.push(JSON.parse(d.toString())));
    for (let i = 0; i < 30; i++) ws.send(JSON.stringify({ type: 'ping', t: i }));
    await new Promise((r) => setTimeout(r, 150));
    expect(events.length).toBe(5);
    expect(pongs.length).toBe(5);
    expect(ws.readyState).toBe(WebSocket.OPEN); // yok sayılır, bağlantı kesilmez
    ws.close();
  });
});
