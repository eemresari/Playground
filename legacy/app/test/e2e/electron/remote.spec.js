// E26, E27 (K10, K11): yerel kumanda sunucusu + QR + telefon "merhaba" sayfası (ADR-0007 kanıtı). Yalnız electron projesi.
// Telefon = ayrı Chromium (390×844, dokunmatik öykünme); QR = QR penceresi ekran görüntüsü → jsqr.
import { test, expect, chromium } from '@playwright/test';
import { connect } from 'node:net';
import { request } from 'node:http';
import jsQR from 'jsqr';
import WebSocket from 'ws';
import { launchElectron, clickMenu } from '../helpers/electron.js';
import { collectConsole } from '../helpers/console.js';
import { decodePng } from '../helpers/pixels.js';
import { report } from '../helpers/f3.js';
import { e2e } from '../e2e.config.js';

const E = e2e.electron;
const R = E.remote;
const HOST = E.remoteHost;
const PORT = E.remotePort;

/** Port açık mı: 'open' | 'refused' (başka hata → fırlatır). */
function probePort(port = PORT, host = HOST) {
  return new Promise((resolve, reject) => {
    const s = connect({ host, port });
    s.once('connect', () => { s.destroy(); resolve('open'); });
    s.once('error', (e) => (e.code === 'ECONNREFUSED' ? resolve('refused') : reject(e)));
  });
}

async function launchRemote() {
  return launchElectron({ env: { STUDIO_REMOTE_HOST: HOST, STUDIO_REMOTE_PORT: String(PORT) } });
}

/** Menüden kumandayı açar; QR penceresini ve sunucu durumunu döner. */
async function openRemote(app) {
  const winP = app.waitForEvent('window', { timeout: e2e.timeouts.popup });
  expect(await clickMenu(app, 'remote'), 'menüde "remote" (Telefon kumandası…) öğesi yok').toBe(true);
  const qr = await winP;
  await qr.waitForSelector('body[data-ready="1"]', { timeout: e2e.timeouts.popup });
  const info = await app.evaluate(() => { const r = globalThis.studioShell.remote; return { running: r.running, url: r.url, urls: r.urls, token: r.token, port: r.port, error: r.error }; });
  return { qr, info };
}

async function phoneBrowser(playwrightChromium) {
  const u = e2e.launch;
  return playwrightChromium.launch({ headless: u.headless, channel: u.channel, args: u.args });
}

test.describe('Telefon kumandası', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E26 QR → telefon → Bağlandı → Merhaba → 50 ping RTT (K11)', async ({}, testInfo) => {
    const el = await launchRemote();
    const errors = collectConsole(el.app.context());
    let browser;
    try {
      expect(await probePort(), 'menüden önce port kapalı olmalı').toBe('refused');
      const { qr, info } = await openRemote(el.app);
      expect(info.error, 'sunucu hatası').toBe('');
      expect(info.running, 'sunucu çalışmıyor').toBe(true);
      expect(info.port, 'sabit port').toBe(PORT);
      expect(info.token, `token ≥ ${R.tokenMinLength} karakter base64url`).toMatch(new RegExp(`^[A-Za-z0-9_-]{${R.tokenMinLength},}$`));

      // QR: ekran görüntüsü → jsqr → kabuğun bildirdiği URL
      const path = testInfo.outputPath('E26-qr-penceresi.png');
      const buf = await qr.screenshot({ path });
      await testInfo.attach('E26-qr-penceresi', { path, contentType: 'image/png' });
      const img = decodePng(buf);
      const code = jsQR(new Uint8ClampedArray(img.data), img.w, img.h);
      expect(code, 'QR çözülemedi').not.toBeNull();
      expect(code.data, 'QR içeriği kabuğun URL\'si olmalı').toBe(info.url);
      expect(info.url.startsWith(`http://${HOST}:${PORT}/?t=`)).toBe(true);

      // Telefon: ayrı Chromium, mobil öykünme
      browser = await phoneBrowser(chromium);
      const ctx = await browser.newContext({ viewport: R.phoneViewport, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
      const phoneReqs = [];
      ctx.on('request', (r) => phoneReqs.push(r.url()));
      const phone = await ctx.newPage();
      const phoneErrors = [];
      phone.on('pageerror', (e) => phoneErrors.push(`pageerror: ${e.message}`));
      phone.on('console', (m) => { if (m.type() === 'error') phoneErrors.push(`console.error: ${m.text()}`); });
      const t0 = Date.now();
      await phone.goto(`${info.url}&n=${R.pings}`);
      await phone.waitForSelector('body[data-state="baglandi"]', { timeout: R.connectedMs });
      const connectMs = Date.now() - t0;
      await phone.screenshot({ path: testInfo.outputPath('E26-telefon.png') });
      await testInfo.attach('E26-telefon', { path: testInfo.outputPath('E26-telefon.png'), contentType: 'image/png' });

      // Merhaba → QR penceresinde görünür
      await expect(qr.locator('#istemci'), 'bağlı telefon sayısı').toHaveText('1', { timeout: R.helloMs });
      const tHello = Date.now();
      await phone.click('#merhaba');
      await expect(qr.locator('#mesajlar'), 'Merhaba QR penceresinde görünmedi').toContainText(/merhaba/i, { timeout: R.helloMs });
      const helloMs = Date.now() - tHello;
      await qr.screenshot({ path: testInfo.outputPath('E26-qr-merhaba.png') });
      await testInfo.attach('E26-qr-merhaba', { path: testInfo.outputPath('E26-qr-merhaba.png'), contentType: 'image/png' });

      // 50 ping RTT
      await phone.waitForFunction((n) => window.__remote.rtt.n >= n, R.pings, { timeout: R.pingTimeoutMs });
      const rtt = await phone.evaluate(() => ({ n: window.__remote.rtt.n, p50: window.__remote.rtt.p50, p95: window.__remote.rtt.p95 }));
      const server = await el.app.evaluate(() => { const r = globalThis.studioShell.remote; return { pings: r.pings, clients: r.clients, messages: r.messages.length }; });
      report(testInfo, 'E26_remote', { connectMs, helloMs, rtt: { n: rtt.n, p50: +rtt.p50.toFixed(2), p95: +rtt.p95.toFixed(2) }, serverPings: server.pings, qrDecoded: true, tokenLength: info.token.length });
      expect(rtt.n, 'ping sayısı').toBeGreaterThanOrEqual(R.pings);
      expect(rtt.p50, `RTT p50 ${rtt.p50.toFixed(2)} ms ≤ ${R.rttP50MaxMs}`).toBeLessThanOrEqual(R.rttP50MaxMs);
      expect(server.pings, 'stüdyo ping sayısı').toBeGreaterThanOrEqual(R.pings);
      expect(phoneErrors, 'telefon sayfası konsol hatası').toEqual([]);
      expect([...errors, ...el.mainErrors], 'stüdyo konsol hatası').toEqual([]);
    } finally {
      await browser?.close();
      await el.close();
    }
  });

  test('E27 kumanda sunucusu: önce kapalı, token zorunlu, 404/405, dış istek 0, QR penceresi kapanınca port kapanır (K10, K11)', async ({}, testInfo) => {
    const el = await launchRemote();
    let browser;
    try {
      expect(await probePort(), 'menüden önce porta bağlantı başarısız olmalı').toBe('refused');
      const { qr, info } = await openRemote(el.app);
      expect(await probePort(), 'menüden sonra port açık').toBe('open');
      const base = `http://${HOST}:${PORT}`;
      const http = (method, path) => new Promise((resolve, reject) => {
        const req = request({ host: HOST, port: PORT, method, path, headers: { connection: 'close' } }, (res) => { res.resume(); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers })); });
        req.on('error', reject);
        req.end();
      });
      const wsStatus = (url) => new Promise((resolve) => {
        const ws = new WebSocket(url);
        ws.on('unexpected-response', (_req, res) => { resolve(res.statusCode); ws.terminate(); });
        ws.on('open', () => { resolve('open'); ws.close(); });
        ws.on('error', () => {});
      });
      const statuses = {
        'GET /': (await http('GET', '/')).status,
        'GET /?t=<token>': (await http('GET', `/?t=${info.token}`)).status,
        'GET /bilinmeyen': (await http('GET', '/bilinmeyen')).status,
        'GET /../package.json': (await http('GET', '/../package.json')).status,
        'GET /electron/main.js': (await http('GET', '/electron/main.js')).status,
        'POST /': (await http('POST', '/')).status,
        'WS token yok': await wsStatus(`ws://${HOST}:${PORT}/`),
        'WS yanlış token': await wsStatus(`ws://${HOST}:${PORT}/?t=yanlis`),
        'WS doğru token': await wsStatus(`ws://${HOST}:${PORT}/?t=${info.token}`),
      };
      console.log(`[E27] ${JSON.stringify(statuses)}`);
      expect(statuses['GET /'], 'sayfa (GET /)').toBe(200);
      expect(statuses['GET /bilinmeyen']).toBe(404);
      expect(statuses['GET /../package.json']).toBe(404);
      expect(statuses['GET /electron/main.js']).toBe(404);
      expect(statuses['POST /']).toBe(405);
      expect(statuses['WS token yok'], 'token yok → reddedilmeli').toBe(401);
      expect(statuses['WS yanlış token'], 'yanlış token → reddedilmeli').toBe(401);
      expect(statuses['WS doğru token']).toBe('open');

      // Telefon sayfası yalnız sunucu origin'ine istek atar (+ CSP başlığı bunu zorlar)
      browser = await phoneBrowser(chromium);
      const ctx = await browser.newContext({ viewport: R.phoneViewport, isMobile: true, hasTouch: true });
      const reqs = [];
      ctx.on('request', (r) => reqs.push(r.url()));
      const phone = await ctx.newPage();
      const resp = await phone.goto(info.url);
      await phone.waitForSelector('body[data-state="baglandi"]', { timeout: R.connectedMs });
      const csp = resp.headers()['content-security-policy'] ?? '';
      const outside = reqs.filter((u) => !u.startsWith(base + '/'));
      expect(reqs.length, 'gözlemci telefon sayfası isteğini görmedi: kontrol anlamsız').toBeGreaterThan(0);
      expect(outside, 'sunucu origin\'i dışına giden istekler').toEqual([]);
      expect(csp, 'CSP başlığı (connect-src \'self\')').toContain("connect-src 'self'");
      await browser.close();
      browser = null;

      // QR penceresi kapanınca sunucu durur, port kapanır
      await el.app.evaluate(() => globalThis.studioShell.closeRemote());
      const t0 = Date.now();
      let state = 'open';
      while (Date.now() - t0 < R.closedTimeoutMs) {
        state = await probePort();
        if (state === 'refused') break;
        await new Promise((r) => setTimeout(r, R.closedPollMs));
      }
      const closedMs = Date.now() - t0;
      expect(state, `QR penceresi kapandıktan ${R.closedTimeoutMs} ms sonra port hâlâ açık`).toBe('refused');
      expect(await el.app.evaluate(() => globalThis.studioShell.remote.running), 'studioShell.remote.running').toBe(false);
      report(testInfo, 'E27_remote', { statuses, phoneRequests: reqs.length, closedMs });
      expect(el.mainErrors, 'ana süreç [studio:error]').toEqual([]);
      void qr;
    } finally {
      await browser?.close();
      await el.close();
    }
  });
});
