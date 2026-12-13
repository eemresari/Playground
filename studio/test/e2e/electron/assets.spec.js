// F6b Electron varlık e2e'si (T15b), yalnız Electron (electron/ klasörü chromium projesinde koşmaz):
// E80 üretim kipi CSP (`studio://app`, K32), E81 depo + varlik:// protokolü + IPC güvenliği + yeniden başlatmada kalıcılık
// (K26, K33, K34), E85 bütçe + 128 MB içe aktarma (K38). Eşikler e2e.config.js `assets` / `ui.budget`; testte sabit sayı yok.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../helpers/studio.js';
import { e2e } from '../e2e.config.js';
import { config } from '../../../src/config.js';
import { openUi, uiOf, VIEW } from '../helpers/ui-flows.js';
import { recordMetric } from '../helpers/metrics.js';
import { fixturePath, fixtureMime, depotFiles, importViaInspector, waitAssetState } from '../helpers/assets.js';

const A = e2e.assets;
const T = A.thresholds;
const U = A.ui;

// =====================================================================================================================
test.describe('E80 üretim kipi CSP (K32)', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E80 studio://app: png, webm, Draco, Meshopt DOM\'dan içe aktarılır, hepsi ok; securitypolicyviolation 0, konsol hatası 0; CSP metni', async ({ studio }) => {
    const s = await studio.open({ viewport: VIEW, query: '', electron: { mode: 'production' } });
    const ui = uiOf(s);
    // fixture sayfa yüklendikten sonra kuruyor: belge düzeyinde dinleyici çalışma anında eklenir (içe aktarma sonrası ihlaller yakalanır)
    await s.page.evaluate(() => {
      window.__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    });
    expect(await s.page.evaluate(() => location.protocol + '//' + location.host), 'üretim kipi origin').toBe('studio://app');
    expect(await s.page.evaluate(() => typeof window.studio?.test), 'üretimde test kancası yok (yalnız window.studio.assets)').toBe('undefined');
    expect(await s.page.evaluate(() => typeof window.studio?.assets?.import), 'window.studio.assets.import var').toBe('function');

    // --- CSP metni ----------------------------------------------------------------------------------------------------
    const csp = await s.page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content ?? null);
    expect(csp, 'CSP meta etiketi var').toBeTruthy();
    const dir = (name) => (csp.split(';').map((x) => x.trim()).find((x) => x.startsWith(`${name} `)) ?? '').split(/\s+/).slice(1);
    expect(dir('script-src'), "script-src 'wasm-unsafe-eval' içerir").toContain("'wasm-unsafe-eval'");
    expect(csp, "'unsafe-eval' belirteci yok").not.toMatch(/'unsafe-eval'/);
    for (const d of ['img-src', 'media-src', 'connect-src']) expect(dir(d), `${d} ${config.assets.protocol.scheme}: içerir`).toContain(`${config.assets.protocol.scheme}:`);
    expect(csp, 'https?: yok').not.toMatch(/https?:/);
    expect(csp.split(/[\s;]+/), '"*" kaynağı yok').not.toContain('*');

    // --- DOM'dan içe aktarma → ok ---------------------------------------------------------------------------------------
    const out = {};
    for (const [name, file] of [[U.names.image, 'dort-renk.png'], [U.names.video, 'hareket.webm'], [U.names.model, 'kutu-draco.glb'], [U.names.model, 'kutu-meshopt.glb']]) {
      const id = await ui.addFromLibrary(name);
      await importViaInspector(s, 'Dosya', file);
      const st = await waitAssetState(s, id, 'ok', { timeout: T.model.okMs + 2_000 });
      out[file] = st.state;
    }
    await s.page.waitForTimeout(500);
    const viol = await s.page.evaluate(() => window.__csp);
    expect(viol, `securitypolicyviolation 0: ${JSON.stringify(viol)}`).toEqual([]);
    console.log(`[e2e] E80 electron üretim: ${JSON.stringify(out)}; CSP ihlali ${viol.length}`);
    recordMetric('electron.e80csp', { statuses: out, violations: viol.length, csp });

    // --- F15b T6: .vp-stage'e dosya bırakma (png/webm/glb) + gerçek fare ile Ekle katmanından operatör ----------------------
    {
      const rows = () => s.page.locator('.outliner-list[aria-label="Sahne nesneleri"] [role="option"]').count();
      const stage = s.page.locator('.vp-stage');
      for (const name of ['dort-renk.png', 'hareket.webm', 'kutu-draco.glb']) {
        const n0 = await rows();
        const spec = { name, type: fixtureMime(name), b64: readFileSync(fixturePath(name)).toString('base64') };
        await stage.evaluate((el, f) => {
          const dt = new DataTransfer();
          dt.items.add(new File([Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))], f.name, { type: f.type }));
          for (const ty of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(ty, { bubbles: true, cancelable: true, dataTransfer: dt }));
        }, spec);
        await expect.poll(rows, { message: `${name} .vp-stage bırakma: +1 düğüm`, timeout: 10_000 }).toBe(n0 + 1);
      }
      const n1 = await rows();
      const libSearch = await ui.openLibrary();
      await libSearch.fill(''); // F15b2: panel açık kalır, önceki adımların arama metni durur
      const item = s.page.locator('aside.lib-dock .library-item[draggable="true"][data-operator="shape"]').first();
      await item.scrollIntoViewIfNeeded();
      const a = await item.boundingBox();
      const b = await stage.boundingBox();
      await s.page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await s.page.mouse.down();
      await s.page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 4 });
      await s.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
      await s.page.mouse.up();
      await expect.poll(rows, { message: 'gerçek fare: Ekle katmanından operatör +1' }).toBe(n1 + 1);
      await expect(s.page.locator('aside.lib-dock'), 'bırakınca panel açık kalır').toBeVisible();
      await expect(s.page.locator('aside.lib-dock')).not.toHaveAttribute('data-dragging', /.*/);
    }
    await s.shot('e80-uretim-kipi', 'control');
  });
});

// =====================================================================================================================
test.describe('E81 Electron depo, protokol, IPC (K26, K33, K34)', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E81 IPC güvenliği: yeni kanallar sabit listede, sınır/oturum denetimi, yanıtlarda yol yok, yabancı gönderen reddi', async ({ studio }) => {
    const s = await openUi(studio);
    const app = s.electron.app;
    const call = (fn, ...args) =>
      s.page.evaluate(async ([name, a]) => {
        try {
          return { ok: true, value: await window.studioHost[name](...a) };
        } catch (e) {
          return { ok: false, threw: `${e?.name}: ${e?.message}` };
        }
      }, [fn, args]);
    const noPath = (o) => {
      const strings = [];
      JSON.stringify(o, (_k, v) => (typeof v === 'string' && strings.push(v), v));
      return strings.every((x) => !/[\\/]/.test(x));
    };

    // beyan > tür sınırı → too-large
    const big = await call('assetImportBegin', { kind: 'image', name: 'x.png', bytes: config.assets.maxBytes.image + 1 });
    expect(big.value, 'beyan > sınır → too-large').toMatchObject({ ok: false, code: 'too-large' });
    expect(noPath(big), 'yanıtta yol yok').toBe(true);

    // 2 oturum açılır, 3. → busy
    const a = await call('assetImportBegin', { kind: 'image', name: 'a.png', bytes: 1000 });
    const b = await call('assetImportBegin', { kind: 'image', name: 'b.png', bytes: 1000 });
    expect(a.value?.ok && b.value?.ok, `ilk iki oturum: ${JSON.stringify([a, b])}`).toBe(true);
    const c = await call('assetImportBegin', { kind: 'image', name: 'c.png', bytes: 1000 });
    expect(c.value, `3. eşzamanlı oturum → busy (maxSessions ${config.assets.maxSessions})`).toMatchObject({ ok: false, code: 'busy' });
    expect(noPath([a, b, c]), 'oturum yanıtlarında yol yok').toBe(true);

    // parça > chunkBytes → preload reddi (ana sürece gitmez)
    const tooBig = await s.page.evaluate(async ([session, n]) => {
      try {
        await window.studioHost.assetImportChunk(session, new Uint8Array(n));
        return { ok: true };
      } catch (e) {
        return { ok: false, threw: `${e?.name}: ${e?.message}` };
      }
    }, [a.value.value.session, config.assets.chunkBytes + 1]);
    expect(tooBig.ok, `parça > chunkBytes preload'da reddedilir (${tooBig.threw})`).toBe(false);
    // geçersiz kimlik → preload reddi
    const badId = await call('assetHas', ['XYZ']);
    expect(badId.ok, `geçersiz kimlik preload'da reddedilir (${badId.threw})`).toBe(false);
    expect((await call('assetHas', ['f'.repeat(64)])).value, 'olmayan kimlik: has → boş').toMatchObject({ ok: true });
    for (const x of [a, b]) await call('assetImportAbort', x.value.value.session);
    expect(depotFiles(s.electron.userData).temp, 'iptal sonrası .gecici/ boş').toEqual([]);

    // preload kaynağı: webUtils yok (statik)
    const preload = readFileSync(new URL('../../../electron/preload.cjs', import.meta.url), 'utf8');
    const code = preload.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''); // yorumlar hariç (yorumlar "webUtils yok" diyor)
    expect(code, 'preload webUtils / getPathForFile kullanmaz').not.toMatch(/webUtils|getPathForFile/);

    // yabancı gönderen: kontrol penceresi DIŞINDA, aynı preload'lı ikinci pencere (about:blank, app origin'i değil) → işleyiciler reddeder.
    // Vacuous geçmesin: önce preload'ın bu pencerede gerçekten kurulduğu doğrulanır.
    const foreign = await app.evaluate(async ({ BrowserWindow }, preloadPath) => {
      const w = new BrowserWindow({ show: false, webPreferences: { preload: preloadPath, contextIsolation: true, sandbox: true, nodeIntegration: false } });
      try {
        await w.loadURL('about:blank');
        return await w.webContents.executeJavaScript(`(async () => {
          if (typeof window.studioHost?.assetHas !== 'function') return { preload: false };
          const r = {};
          for (const [k, fn] of Object.entries({
            has: () => window.studioHost.assetHas(['${'a'.repeat(64)}']),
            begin: () => window.studioHost.assetImportBegin({ kind: 'image', name: 'x.png', bytes: 10 }),
            notify: () => window.studioHost.notify('info', 'yabanci'),
          })) {
            try { r[k] = await fn(); } catch (e) { r[k] = { threw: String(e) }; }
          }
          return { preload: true, ...r };
        })()`);
      } catch (e) {
        return { error: String(e) };
      } finally {
        w.destroy();
      }
    }, join(e2e.appRoot, 'electron', 'preload.cjs'));
    expect(foreign?.preload, `ikinci pencerede preload kurulu (sınama anlamlı): ${JSON.stringify(foreign)}`).toBe(true);
    for (const k of ['has', 'begin']) {
      expect(foreign[k]?.ok, `yabancı gönderen reddedilmeli (${k}): ${JSON.stringify(foreign[k])}`).toBe(false);
    }
    expect(depotFiles(s.electron.userData).temp, 'yabancı oturum geçici dosya bırakmadı').toEqual([]);
    console.log(`[e2e] E81 IPC: too-large/busy/yabancı gönderen reddi doğrulandı; yabancı yanıt ${JSON.stringify(foreign)}`);
  });

});

