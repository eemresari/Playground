// remote.js — telefon kumandasının Electron tarafı (T3): QR penceresi + sunucu yaşam döngüsü.
// Sunucu menüden açılınca başlar, QR penceresi kapanınca durur. main.js yalnız createRemoteController'ı çağırır:
//   const remote = createRemoteController({ studioShell, log, fail });  menü: click → remote.open()
// Test/T7a kancası: globalThis.studioShell.remote (running, urls, url, token, port, clients, messages, window).
import { BrowserWindow, ipcMain } from 'electron';
import { networkInterfaces } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shell } from './config.js';
import { lanCandidates } from './lib/lan.js';
import { qrSvg, svgDataUri } from './lib/qr.js';
import { createRemoteServer } from './lib/remoteServer.js';

const electronDir = dirname(fileURLToPath(import.meta.url));
const pad = (n) => String(n).padStart(2, '0');
const clock = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

export function createRemoteController({ studioShell, log, fail }) {
  const c = shell.remote;
  let win = null;
  let server = null;
  let state = emptyState();

  function emptyState() {
    return { url: '', others: [], qrSrc: '', clients: 0, pings: 0, messages: [], error: '' };
  }

  const publish = () => {
    studioShell.remote = {
      running: !!server?.running,
      url: state.url,
      urls: [state.url, ...state.others].filter(Boolean),
      token: server?.token ?? null,
      port: server?.port ?? null,
      clients: state.clients,
      messages: state.messages,
      pings: state.pings,
      error: state.error,
      window: win,
    };
    if (win && !win.isDestroyed()) win.webContents.send('remote:state', state);
  };

  ipcMain.handle('remote:get-state', (event) => (win && event.sender === win.webContents ? state : emptyState()));

  async function start() {
    const portEnv = process.env[c.portEnv];
    const port = portEnv !== undefined && portEnv !== '' ? Number(portEnv) : c.port;
    const srv = (server = createRemoteServer({ port }));
    server.on('clients', (n) => {
      state.clients = n;
      publish();
    });
    server.on('message', (m) => {
      if (m.type === 'ping') state.pings++;
      else {
        state.messages = [{ time: clock(new Date(m.at)), text: `Telefondan: ${m.type} (#${m.clientId})` }, ...state.messages].slice(0, c.recentMessages);
      }
      publish();
    });
    server.on('error', (e) => fail(`kumanda sunucusu: ${e.message}`));
    try {
      const { port: actual, token } = await srv.start();
      if (server !== srv) return; // bu arada kapatıldı (stop çağrısı start'ı beklerken)
      const hosts = lanCandidates(networkInterfaces(), process.env, { hostEnv: c.hostEnv, virtualPattern: c.virtualInterfacePattern });
      const urls = hosts.map((h) => `http://${h.address}:${actual}/?${c.tokenParam}=${token}`);
      state.url = urls[0] ?? '';
      state.others = urls.slice(1);
      state.error = urls.length ? '' : 'Yerel ağ adresi bulunamadı (Wi-Fi/Ethernet bağlı mı?).';
      if (state.url) {
        const qr = svgDataUri(await qrSvg(state.url, c.qr));
        if (server !== srv) return;
        state.qrSrc = qr;
      }
      log(`kumanda sunucusu :${actual} (${hosts.map((h) => `${h.address} ${h.iface}`).join(', ') || 'ağ yok'})`);
    } catch (e) {
      if (e.code === 'ESTOPPED' || server !== srv) return; // pencere start sürerken kapandı: hata değil
      state.error = e.code === 'EADDRINUSE' ? `Port ${port} kullanımda.` : `Sunucu başlamadı: ${e.message}`;
      fail(`kumanda: ${state.error}`);
      server = null;
      srv.stop().catch(() => {});
    }
  }

  async function stop() {
    const s = server;
    server = null;
    state = emptyState();
    if (s) await s.stop().catch(() => {});
    publish();
    log('kumanda sunucusu durdu');
  }

  async function open() {
    if (win && !win.isDestroyed()) {
      win.focus();
      return;
    }
    state = emptyState();
    win = new BrowserWindow({
      width: c.window.width,
      height: c.window.height,
      backgroundColor: c.window.backgroundColor,
      title: c.window.title,
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        preload: resolve(electronDir, c.preload),
      },
    });
    const w = win;
    w.on('closed', () => {
      if (win === w) win = null;
      stop().catch((e) => fail(`kumanda durdurma: ${e.message}`));
    });
    await Promise.all([start(), w.loadFile(resolve(electronDir, c.page))]);
    if (!w.isDestroyed()) publish();
  }

  studioShell.openRemote = open;
  studioShell.closeRemote = () => win?.close();
  publish();
  return { open, stop };
}
