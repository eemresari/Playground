// Studio fixture (T9a): uygulamayı açar (kontrol sayfası, isteğe bağlı projektör), konsolu ve dış ağı toplar.
// Sayfa fabrikası projeye göre (testInfo.project.name): `chromium` → Playwright Chromium bağlamı (projektör = popup),
// `electron` → _electron.launch (kontrol = firstWindow, projektör = ikinci pencere).
// Her test sonunda konsol hatası (error + pageerror + ana süreç [studio:error]) varsa test düşer (zorunlu kontrol).
//
// open() seçenekleri:
//   query     '?' sonrası; varsayılan 'test=1' (test kancaları). '' → kancasız.
//   ready     false → studioReady beklenmez (altyapı denemesi; T7 öncesi). Varsayılan true
//   projector true → açılışta projektörü window.studio.projector.open() ile aç, bağlanmasını bekle
//   autosave  önceden yazılacak otomatik kayıt metni: chromium → localStorage (yalnız ilk yükleme), electron → userData dosyası
//   viewport  { width, height }: kontrol sayfası/penceresi içerik boyutu (varsayılan e2e.viewport 1280×720; arayüz e2e'si 1440×900)
//   prepare   async (context) => void: bağlam kurulunca, ilk gezinmeden önce çağrılır (context.addInitScript için; Electron dev kipinde de önce)
//   electron  yalnız Electron: { mode: 'dev'|'devAuto'|'production', env, displays: 'two'|'one'|[...], userData, dialogs, switches: ['--ad=değer'] }
//             dev (varsayılan): STUDIO_URL=about:blank, fixture Vite 5299'a gider (kabuk projektörü kendisi açmaz)
//             devAuto: STUDIO_URL=Vite adresi, kabuk kendisi açar (ikinci ekranda otomatik projektör, K25)
//             production: dist/ üzerinden studio://app (kabuk kendisi açar; sorgu yok → test kancaları YOK)
import { fakeCameraArgs } from './vision.js';
import { test as base, expect } from '@playwright/test';
import { e2e } from '../e2e.config.js';
import { installSeed, presetAutosave } from './seed.js';
import { collectConsole, collectExternalRequests } from './console.js';
import { gpuInfo } from './gpu.js';
import { decodePng } from './pixels.js';
import { launchElectron, mockDialogs, sizeControlWindow, versions, waitForProjector } from './electron.js';
import { createApi } from './api.js';

export { expect };

/** Hazır olana dek bekler; uygulama studioError bildirirse hemen düşer (zaman aşımını beklemez). */
export async function waitReady(page, timeout = e2e.timeouts.ready) {
  const h = await page.waitForFunction(
    () => {
      const d = document.documentElement.dataset;
      if (d.studioError) return { error: d.studioError };
      return d.studioReady === '1' ? { ready: true } : false;
    },
    null,
    { timeout },
  );
  const r = await h.jsonValue();
  if (r.error) throw new Error(`uygulama hata bildirdi (dataset.studioError): ${r.error}`);
}

export const test = base.extend({
  // F8 (T12): sahte kamera fikstürü adı ('hand' | 'body' | null). Chromium'da başlatma bayrağı olur (worker kapsamlı: dosya başına
  // `test.use({ fakeCamera: 'hand' })`); Electron'da spec `open({ electron: { switches: fakeCameraElectronArgs(ad) } })` verir.
  fakeCamera: [null, { option: true, scope: 'worker' }],

  // Chromium yalnız chromium projesinde başlatılır (yerleşik `browser` fixture'ı Electron projesinde gereksiz Chromium açardı).
  studioBrowser: [
    async ({ playwright, fakeCamera }, use, workerInfo) => {
      if (workerInfo.project.name !== 'chromium') return use(null);
      const u = workerInfo.project.use;
      const lo = { ...u.launchOptions };
      if (fakeCamera) lo.args = [...(lo.args ?? []), ...fakeCameraArgs(fakeCamera)];
      const browser = await playwright.chromium.launch({ headless: u.headless, channel: u.channel, ...lo });
      await use(browser);
      await browser.close();
    },
    { scope: 'worker' },
  ],

  studio: async ({ studioBrowser }, use, testInfo) => {
    const isElectron = testInfo.project.name === 'electron';
    const opened = [];
    const electrons = [];
    const origin = `http://localhost:${e2e.port}`;
    const api = {
      isElectron,
      /**
       * @param {{query?:string, ready?:boolean, projector?:boolean, settleMs?:number, autosave?:string, electron?:object}} [opts]
       */
      async open({ query = e2e.testQuery, ready = true, projector = false, settleMs = e2e.waits.settleMs, autosave, viewport, prepare, electron: eo = {} } = {}) {
        const url = `/${query ? `?${query}` : ''}`;
        let context, page, browserVersion, el = null;
        if (isElectron) {
          const mode = eo.mode ?? 'dev';
          const displays = typeof eo.displays === 'string' ? e2e.electron.fakeDisplays[eo.displays] : eo.displays;
          const env = { ...(eo.env ?? {}) };
          if (displays) env.STUDIO_FAKE_DISPLAYS = JSON.stringify(displays);
          if (mode === 'devAuto') env.STUDIO_URL = `${origin}${url}`;
          if (mode === 'production') env.STUDIO_URL = ''; // geçersiz → kabuk studio://app/index.html'e düşer
          el = await launchElectron({ env, userData: eo.userData, documentsDir: eo.documentsDir, autosaveText: autosave, switches: eo.switches });
          electrons.push(el);
          context = el.app.context();
          if (eo.dialogs !== false) await mockDialogs(el.app); // gerçek Belgeler klasörüne yazılmasın
        } else {
          context = await studioBrowser.newContext({ viewport: viewport ?? e2e.viewport, baseURL: origin });
        }
        const errors = collectConsole(context);
        const external = collectExternalRequests(context);
        await installSeed(context);
        if (prepare) await prepare(context); // sayfa yüklenmeden önce init script kurmak için (F6b: watchVideos/watchCsp)
        if (autosave !== undefined && !isElectron) await presetAutosave(context, autosave);
        if (isElectron) {
          page = await el.app.firstWindow();
          el.launchBounds = await el.app.evaluate(() => globalThis.studioShell.controlWindow.getBounds()); // F15b2: yeniden boyutlamadan önceki üretim boyutu
          await sizeControlWindow(el.app, viewport);
          const v = await versions(el.app);
          browserVersion = `Chromium ${v.chrome} (Electron ${v.electron})`;
          const mode = eo.mode ?? 'dev';
          if (mode === 'dev') await page.goto(`${origin}${url}`);
          // devAuto ve production: kabuk kendisi gider (STUDIO_URL=Vite adresi / geçersiz → studio://app/index.html).
          // Fixture ayrıca gezinirse kabuğun loadURL'si iptal olur ([studio:error] ERR_ABORTED). Üretimde sorgu yok,
          // test kancaları (?test=1) üretim derlemesine ulaşmaz.
        } else {
          page = await context.newPage();
          browserVersion = studioBrowser.version();
          await page.goto(url);
        }
        if (ready) await waitReady(page);
        else await page.waitForLoadState('load');
        // Üretim derlemesinde test kancası yok → giriş ekranı her açılışta gelir (ADR-0034) ve modal olduğu için tıklamaları keser:
        // Esc ile kapat (otomatik kayıt yok → 'Boş' ile başlar). Giriş ekranını sınayan testler `giris=1` sorgusuyla açar.
        if (ready && isElectron && (eo.mode ?? 'dev') === 'production') {
          const giris = page.getByTestId('giris');
          await giris.waitFor({ state: 'visible', timeout: e2e.timeouts.ready });
          await page.keyboard.press('Escape');
          await giris.waitFor({ state: 'hidden', timeout: e2e.timeouts.ready });
        }
        const s = {
          context, page, errors, external, url, browserVersion, electron: el, projector: null, projectorMs: null,
          api: null,
          gpu: () => gpuInfo(page),
          /** Projektörü açar (window.studio.projector.open) ve bağlanmasını bekler; projektör sayfasını döner. */
          async openProjector() {
            const t0 = Date.now();
            const popupP = isElectron
              ? waitForProjector(el.app, e2e.timeouts.popup, page)
              : page.waitForEvent('popup', { timeout: e2e.timeouts.popup });
            await s.api.projector.open();
            s.projector = await popupP;
            await page.waitForFunction(() => window.studio.projector.connected, null, { timeout: e2e.timeouts.popup });
            s.projectorMs = Date.now() - t0;
            return s.projector;
          },
          /**
           * Ekran görüntüsü → { img, buf, path } (test-results altına da yazılır). target: 'projector' (projektör
           * sayfası), 'preview' (kontrol sayfasındaki #preview canvas'ı), 'control' (tüm kontrol sayfası, arayüz dahil).
           */
          async shot(name, target = 'projector') {
            const path = testInfo.outputPath(`${name}.png`);
            const buf =
              target === 'preview'
                ? await page.locator('#preview').screenshot({ path, style: e2e.ui.selectors.hideOverlayCss })
                : await (target === 'projector' ? s.projector : page).screenshot({ path });
            await testInfo.attach(name, { path, contentType: 'image/png' });
            return { img: decodePng(buf), buf, path };
          },
        };
        s.api = createApi(page);
        opened.push(s);
        if (projector) await s.openProjector();
        if (settleMs) await page.waitForTimeout(settleMs);
        return s;
      },
    };
    await use(api);
    const all = opened.flatMap((s) => [...s.errors, ...(s.electron?.mainErrors ?? [])]);
    for (const s of opened) if (!s.electron) await s.context.close();
    for (const el of electrons) await el.close();
    expect(all, 'konsolda error/pageerror olmamalı').toEqual([]);
  },
});
