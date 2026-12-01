// E19, E22, E23 (K4, K5, K10, K19): Electron üretim modu (studio://app, dist/), çevrimdışı, güvenlik tabanı. Yalnız electron projesi.
// Üretim modunda window.gommage yok: hazır olma dataset.studioReady, backend dataset.studioBackend, çıktı ekran görüntüsünden.
import { test, expect } from '@playwright/test';
import { sceneWith } from '../helpers/seed.js';
import { openProduction, clickMenu, menuLabel, waitForProjector } from '../helpers/electron.js';
import { expectCornersBlack, torsoPatchAt, report } from '../helpers/f3.js';
import { decodePng } from '../helpers/pixels.js';
import { e2e } from '../e2e.config.js';

const E = e2e.electron;
const twoDisplays = { STUDIO_FAKE_DISPLAYS: JSON.stringify(E.fakeDisplays.two) };

/** Menüden projektörü açar, bağlanmasını bekler. */
async function openProjectorFromMenu(app) {
  expect(await menuLabel(app, 'projector-toggle'), 'menü öğesi').toBe('Projektör penceresini aç');
  expect(await clickMenu(app, 'projector-toggle'), 'projector-toggle menü öğesi bulunamadı').toBe(true);
  const pop = await waitForProjector(app, e2e.timeouts.popup);
  await pop.waitForSelector('body.connected', { timeout: e2e.timeouts.popup });
  return pop;
}

test.describe('Electron üretim modu', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E19 üretim modu: studioReady, webgpu, menüden projektör, gövde yanıyor, köşeler 0, konsol temiz (K4, K5)', async ({}, testInfo) => {
    const app = await openProduction({ scene: sceneWith(e2e.scenes.gommageLit), query: 'testmask=1' });
    try {
      const d = await app.page.evaluate(() => ({ ready: document.documentElement.dataset.studioReady, backend: document.documentElement.dataset.studioBackend, url: location.href }));
      expect(d.url, 'üretim modu protokolü').toMatch(/^studio:\/\/app\//);
      expect(d.ready).toBe('1');
      expect(d.backend, 'dataset.studioBackend').toBe('webgpu');
      const gpu = await app.page.evaluate(async () => { const a = await navigator.gpu?.requestAdapter(); return a ? { vendor: a.info?.vendor, architecture: a.info?.architecture, fallback: a.info?.isFallbackAdapter ?? a.isFallbackAdapter ?? null } : null; });
      expect(gpu, 'navigator.gpu adaptörü yok').not.toBeNull();
      expect(gpu.architecture, 'yazılımsal adaptör').not.toBe('swiftshader');
      expect(gpu.fallback).not.toBe(true);

      const pop = await openProjectorFromMenu(app.app);
      expect(await menuLabel(app.app, 'projector-toggle'), 'açıkken menü etiketi').toBe('Projektör penceresini kapat');
      await app.page.waitForTimeout(e2e.waits.settleMs);
      const path = testInfo.outputPath('E19-popup.png');
      const buf = await pop.screenshot({ path });
      await testInfo.attach('E19-popup', { path, contentType: 'image/png' });
      const img = decodePng(buf);
      const body = torsoPatchAt(img, 0, e2e.thresholds.torsoControlPatch);
      console.log(`[E19] studio:// ${gpu.vendor}/${gpu.architecture} gövde luma=${body.luma.toFixed(1)}`);
      expect(body.luma, `gövde yaması luma ${body.luma.toFixed(1)}: üretim modunda ışık çizilmemiş`).toBeGreaterThanOrEqual(e2e.thresholds.torsoLumaMin);
      expectCornersBlack(img, 'E19');

      // K5: konsol/pageerror, ana süreç [studio:error], izin reddi
      const denied = app.mainLogs.filter((l) => l.includes('izin reddedildi'));
      expect(denied, 'reddedilen izin (izin listesi boş olmalı)').toEqual([]);
      expect([...app.errors, ...app.mainErrors], 'konsolda error/pageerror/[studio:error] olmamalı').toEqual([]);
      report(testInfo, 'E19_production', { readyAfterGotoMs: app.readyMs, backend: d.backend, adapter: `${gpu.vendor}/${gpu.architecture}` });
    } finally {
      await app.close();
    }
  });

  test('E22 çevrimdışı: açılış + 3 s boyunca tüm istekler uygulama origin\'inde (K10)', async ({}, testInfo) => {
    const seen = [];
    const app = await openProduction({ onRequest: (r) => seen.push(r.url()) });
    try {
      await openProjectorFromMenu(app.app); // projektör sayfası da kapsansın
      await app.page.waitForTimeout(E.network.observeMs);
      const net = seen.filter((u) => !/^(data|blob|about):/.test(u));
      const appOrigin = (u) => /^studio:\/\/app(\/|$)/.test(u);
      const outside = net.filter((u) => !appOrigin(u));
      // pozitif kontrol: gözlemci studio:// isteklerini görüyor (yoksa "dış istek 0" yanlış-geçer)
      expect(net.length, 'gözlemci hiç ağ isteği görmedi: kontrol anlamsız').toBeGreaterThan(0);
      expect(net.some((u) => u.endsWith('/index.html') || u === 'studio://app/'), 'index.html isteği görülmedi').toBe(true);
      expect(net.some((u) => u.includes('output.html')), 'projektör sayfası (output.html) isteği görülmedi').toBe(true);
      expect(outside, 'uygulama origin\'i dışına giden istekler').toEqual([]);
      // gözlemcinin dış isteği yakalayabildiğini kanıtla (ulaşılamaz .invalid adres; gerçek trafik oluşmaz)
      const before = seen.length;
      await app.page.evaluate((u) => fetch(u).catch(() => {}), E.network.controlUrl);
      await app.page.waitForTimeout(300);
      expect(seen.slice(before).some((u) => u.startsWith(E.network.controlUrl)), 'gözlemci dış isteği yakalamadı').toBe(true);
      report(testInfo, 'E22_requests', { total: net.length, outside: outside.length, sample: net.slice(0, 3) });
      expect([...app.errors.filter((e) => !e.includes('studio-e2e-kontrol.invalid') && !/Failed to fetch|ERR_NAME_NOT_RESOLVED|net::ERR/.test(e)), ...app.mainErrors], 'konsol hatası').toEqual([]);
    } finally {
      await app.close();
    }
  });

  test('E23 güvenlik tabanı: webPreferences, dış gezinme ve izinsiz window.open engellenir (K19)', async ({}, testInfo) => {
    const app = await openProduction({ env: twoDisplays });
    try {
      await openProjectorFromMenu(app.app);
      const prefs = await app.app.evaluate(() => {
        const pick = (w) => { const p = w.webContents.getLastWebPreferences(); return { contextIsolation: p.contextIsolation, nodeIntegration: p.nodeIntegration, sandbox: p.sandbox }; };
        return { control: pick(globalThis.studioShell.controlWindow), projector: pick(globalThis.studioShell.projectorWindow) };
      });
      expect(prefs.control, 'kontrol penceresi webPreferences').toEqual(E.security.prefs);
      expect(prefs.projector, 'projektör penceresi webPreferences').toEqual(E.security.prefs);
      const globals = await app.page.evaluate(() => [typeof require, typeof process, typeof module, typeof Buffer]);
      expect(globals, 'sayfada Node nesneleri (require/process/module/Buffer) tanımsız olmalı').toEqual(['undefined', 'undefined', 'undefined', 'undefined']);

      // izinsiz window.open: pencere sayısı artmaz, null döner
      const winsBefore = app.app.windows().length;
      const opened = await app.page.evaluate((u) => { const w = window.open(u, 'e2e-dis'); return w === null ? 'null' : 'pencere'; }, E.security.externalUrl);
      await app.page.waitForTimeout(E.security.settleMs);
      expect(opened, 'izinsiz window.open null dönmeli').toBe('null');
      expect(app.app.windows().length, 'izinsiz window.open pencere açtı').toBe(winsBefore);
      expect(app.mainLogs.some((l) => l.includes('window.open engellendi')), 'ana süreç window.open engelini kaydetmedi').toBe(true);

      // dış URL'ye gezinme engellenir (sayfa studio://app'te kalır)
      const urlBefore = app.page.url();
      await app.page.evaluate((u) => { setTimeout(() => { location.href = u; }, 0); }, E.security.externalUrl);
      await app.page.waitForTimeout(E.security.settleMs);
      expect(app.page.url(), 'dış URL\'ye gezinildi').toBe(urlBefore);
      expect(app.mainLogs.some((l) => l.includes('gezinme engellendi')), 'ana süreç gezinme engelini kaydetmedi').toBe(true);
      expect(app.app.windows().length, 'pencere sayısı').toBe(winsBefore);
      report(testInfo, 'E23_security', { prefs: prefs.control, projector: prefs.projector, windowOpen: opened });
      expect([...app.errors, ...app.mainErrors], 'konsol hatası').toEqual([]);
    } finally {
      await app.close();
    }
  });
});
