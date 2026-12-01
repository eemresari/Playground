// F6b Electron varlık e2e'si (T15b), yalnız Electron (electron/ klasörü chromium projesinde koşmaz):
// E80 üretim kipi CSP (`studio://app`, K32), E81 depo + varlik:// protokolü + IPC güvenliği + yeniden başlatmada kalıcılık
// (K26, K33, K34), E85 bütçe + 128 MB içe aktarma (K38). Eşikler e2e.config.js `assets` / `ui.budget`; testte sabit sayı yok.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '../helpers/studio.js';
import { e2e } from '../e2e.config.js';
import { config } from '../../../src/config.js';
import { closeControlWindow } from '../helpers/electron.js';
import { openUi, readStable, uiOf, VIEW } from '../helpers/ui-flows.js';
import { round, sampleFrames } from '../helpers/scene.js';
import { recordMetric } from '../helpers/metrics.js';
import {
  assetStats, assetUrl, depotFiles, fixtureBytes, importViaApi, importViaInspector, litBounds, maxDiffIn, rangeFetch, sha256File,
  waitAssetState, worldBox,
} from '../helpers/assets.js';

const A = e2e.assets;
const T = A.thresholds;
const U = A.ui;
const P = A.protocol;
const B = e2e.ui.budget;

const tmp = (tag) => mkdtempSync(join(tmpdir(), `studio-e2e-${tag}-`));
const rm = (d) => rmSync(d, { recursive: true, force: true, maxRetries: 3 });

/** Ana süreçten `session.defaultSession.fetch` (varlik:// protokol işleyicisi): { status, headers, body (Buffer) } | { error }. Origin verilebilir. */
async function mainFetch(app, url, { method = 'GET', headers = {} } = {}) {
  const r = await app.evaluate(
    async ({ session }, [u, m, h]) => {
      try {
        const res = await session.defaultSession.fetch(u, { method: m, headers: h });
        const buf = Buffer.from(await res.arrayBuffer());
        return { status: res.status, headers: Object.fromEntries([...res.headers].map(([k, v]) => [k.toLowerCase(), v])), body: buf.toString('base64') };
      } catch (e) {
        return { error: String(e) };
      }
    },
    [url, method, headers],
  );
  return r.error ? r : { ...r, body: Buffer.from(r.body, 'base64') };
}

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
    await s.shot('e80-uretim-kipi', 'control');
  });
});

// =====================================================================================================================
test.describe('E81 Electron depo, protokol, IPC (K26, K33, K34)', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E81 depo: <sha256>.<ext>, yinelenen içe aktarma depo/geçmişi değiştirmez, .gecici boş; protokol aralık/HEAD/405/404/ACAO', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    const app = s.electron.app;
    const userData = s.electron.userData;
    const id = await ui.addFromLibrary(U.names.image);
    await importViaInspector(s, 'Dosya', 'dort-renk.png');
    const st = await waitAssetState(s, id, 'ok');
    const sha = await sha256File('dort-renk.png');
    expect(st.id, 'künye kimliği = dosyanın sha256\'sı').toBe(sha);
    const d1 = depotFiles(userData);
    expect(d1.names, 'depoda tek dosya: <sha256>.png').toEqual([`${sha}.png`]);
    expect(d1.files[0].bytes, 'depo dosya boyutu').toBe(fixtureBytes('dort-renk.png'));
    expect(await sha256File(join(userData, A.depot.dir, `${sha}.png`)), 'depo dosyasının sha256\'sı adıyla eşit').toBe(sha);
    expect(d1.temp, '.gecici/ boş').toEqual([]);
    expect(await app.evaluate(() => globalThis.studioShell.assetsDir), 'studioShell.assetsDir = userData/varliklar').toBe(join(userData, A.depot.dir));

    // aynı dosya ikinci kez: depo ve geçmiş değişmez
    const h0 = await ui.history();
    const again = await importViaApi(s, 'dort-renk.png', 'image');
    expect(again.ok, `ikinci içe aktarma: ${JSON.stringify(again.error)}`).toBe(true);
    expect(again.asset.id, 'aynı kimlik').toBe(sha);
    await importViaInspector(s, 'Dosya', 'dort-renk.png');
    await s.api.frames(5);
    expect(depotFiles(userData).names, 'depo dosya sayısı değişmedi').toEqual([`${sha}.png`]);
    expect(depotFiles(userData).temp, '.gecici/ boş').toEqual([]);
    expect(await ui.history(), 'history değişmedi').toEqual(h0);

    // --- protokol (ana süreç, Origin başlığıyla; sayfa fetch'inden başlık okunamaz: CORS) -------------------------------------------------------
    const url = assetUrl(sha);
    const bytes = readFileSync(join(userData, A.depot.dir, `${sha}.png`));
    const origin = new URL(s.page.url()).origin;
    const range = `bytes=${P.rangeStart}-${P.rangeEnd}`;
    const r206 = await mainFetch(app, url, { headers: { Range: range, Origin: origin } });
    expect(r206.status, `aralık → 206 (${JSON.stringify(r206.error ?? '')})`).toBe(206);
    expect(r206.headers['content-range'], 'Content-Range').toBe(`bytes ${P.rangeStart}-${P.rangeEnd}/${bytes.length}`);
    expect(r206.body.length, '100 bayt').toBe(P.rangeEnd - P.rangeStart + 1);
    expect(r206.body.equals(bytes.subarray(P.rangeStart, P.rangeEnd + 1)), 'gövde dosyayla eşit').toBe(true);
    expect(r206.headers['accept-ranges'], 'Accept-Ranges').toBe('bytes');
    expect(r206.headers['access-control-allow-origin'], 'ACAO = sayfa origin\'i').toBe(origin);
    const full = await mainFetch(app, url, { headers: { Origin: origin } });
    expect(full.status, 'tam yanıt 200').toBe(200);
    expect(full.body.equals(bytes), 'tam gövde dosyayla eşit').toBe(true);
    const head = await mainFetch(app, url, { method: 'HEAD' });
    expect(head.status, 'HEAD 200').toBe(200);
    expect(head.body.length, 'HEAD gövdesiz').toBe(0);
    expect(head.headers['content-length'], 'HEAD Content-Length').toBe(String(bytes.length));
    expect((await mainFetch(app, url, { method: 'POST' })).status, 'POST → 405').toBe(405);
    const foreign = await mainFetch(app, url, { headers: { Origin: 'https://example.invalid' } });
    expect(foreign.headers?.['access-control-allow-origin'], 'yabancı origin için ACAO yok').toBeUndefined();
    const miss = await mainFetch(app, assetUrl('0'.repeat(64)));
    expect(miss.status, 'depoda olmayan kimlik → 404').toBe(404);
    // yol geçişi / biçim: çözümlenmemiş `..` URL ayrıştırıcıda normalize olur; kodlanmış biçimler işleyiciye ulaşır
    const bad = [
      ...P.badIds.map((x) => `${A.protocol.scheme}://${A.protocol.host}/${x}`),
      `${A.protocol.scheme}://${A.protocol.host}/%2e%2e/%2e%2e/etc/passwd`,
      `${A.protocol.scheme}://${A.protocol.host}/%2E%2E%2F${sha}`,
      `${A.protocol.scheme}://${A.protocol.host}/${sha}%2F..%2F${sha}`,
      `${A.protocol.scheme}://${A.protocol.host}/${sha}/`,
      `${A.protocol.scheme}://${A.protocol.host}/${sha}.png`,
      `${A.protocol.scheme}://${A.protocol.host}/${sha.toUpperCase()}`,
      `${A.protocol.scheme}://baska/${sha}`,
    ];
    const results = {};
    for (const u of bad) {
      const r = await mainFetch(app, u);
      results[u.replace(sha, '<sha>')] = r.status ?? r.error;
      expect(r.status, `${u.replace(sha, '<sha>')} → 404 (alınan: ${r.status ?? r.error})`).toBe(404);
    }
    // sayfa içinden (gerçek <img>/fetch yolu): CORS geçer, içerik gelir
    const pageRes = await rangeFetch(s.page, url, range);
    expect(pageRes.status, 'sayfadan aralık isteği 206 (CORS geçti)').toBe(206);
    expect(pageRes.byteLength, 'sayfadan 100 bayt').toBe(P.rangeEnd - P.rangeStart + 1);
    console.log(`[e2e] E81 depo/protokol: ${JSON.stringify(results)}`);
    recordMetric('electron.e81protocol', { rangeStatus: r206.status, contentRange: r206.headers['content-range'], bad: results });
  });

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

  test('E81 yeniden başlatma: aynı userData ile açılış → otomatik kayıttan Görsel + Video + Model ok, uyarı yok, görsel ≤ 2/255; depo kalıcı', async ({ studio }) => {
    const userData = tmp('kalici');
    try {
      const s1 = await openUi(studio, { electron: { userData } });
      const ui = uiOf(s1);
      const ids = {};
      ids.image = await ui.addFromLibrary(U.names.image);
      await importViaInspector(s1, 'Dosya', 'dort-renk.png');
      await waitAssetState(s1, ids.image, 'ok');
      await s1.api.setParam(ids.image, 'x', -1);
      await s1.api.setParam(ids.image, 'height', 0.6);
      ids.video = await ui.addFromLibrary(U.names.video);
      await importViaInspector(s1, 'Dosya', 'hareket.webm');
      await waitAssetState(s1, ids.video, 'ok');
      await s1.api.setParam(ids.video, 'x', 0.3);
      await s1.api.setParam(ids.video, 'height', 0.4);
      ids.model = await ui.addFromLibrary(U.names.model);
      await importViaInspector(s1, 'Dosya', 'kutu-draco.glb');
      await waitAssetState(s1, ids.model, 'ok', { timeout: T.model.okMs });
      await s1.api.setParam(ids.model, 'x', 1.3);
      await s1.api.setParam(ids.model, 'size', 0.5);
      const state = await s1.api.state();
      const img1 = await readStable(s1, 'projector', 3);
      const region = worldBox(img1, -1, 0, (A.fixtures.dortRenk.width / A.fixtures.dortRenk.height) * 0.6, 0.6, 0.9);
      expect(litBounds(img1, region).ratio, 'görsel görünür (pozitif kontrol)').toBeGreaterThan(0.5);
      const depot1 = depotFiles(userData).names.sort();
      expect(depot1, 'depoda üç dosya').toHaveLength(3);
      const code = await closeControlWindow(s1.electron); // kapanış flush: gecikme dolmadan otomatik kayıt
      expect(code, 'çıkış kodu').toBe(0);

      const s2 = await openUi(studio, { electron: { userData } });
      const warns = [];
      s2.page.on('console', (m) => m.type() === 'warning' && /Eksik varlık/.test(m.text()) && warns.push(m.text()));
      expect(await s2.api.state(), 'otomatik kayıttan aynı durum (künyeler dahil)').toEqual(state);
      for (const k of ['image', 'video', 'model']) await waitAssetState(s2, ids[k], 'ok', { timeout: T.model.okMs });
      await s2.page.waitForTimeout(300);
      expect(warns, 'eksik varlık uyarısı yok').toEqual([]);
      const img2 = await readStable(s2, 'projector', 3);
      expect(maxDiffIn(img2, img1, region), 'görsel pikselleri yeniden başlatma öncesiyle ≤ 2/255').toBeLessThanOrEqual(T.undoPixelMax);
      expect(depotFiles(userData).names.sort(), 'depo kalıcı: aynı üç dosya').toEqual(depot1);
      await s2.shot('e81-yeniden-baslatma', 'projector');
    } finally {
      rm(userData);
    }
  });
});

// =====================================================================================================================
test.describe('E85 bütçe + 128 MB içe aktarma (K38)', () => {
  test.setTimeout(180_000);

  test('E85 20 nesne + 720p video + Draco model + Görsel: FPS ≥ 0,9 × tazeleme, UI p95 ≤ 1,5 ms; 128 MB içe aktarma ≤ import128Ms ve notify gidiş-dönüş p95 ≤ 100 ms', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);

    // --- F6a 20 nesne sahnesi (E69): 1 LFO + 19 şekil, 10 bağlantı -------------------------------------------------------------------------
    const lfo = await s.api.addNode('lfo');
    await s.api.setParam(lfo, 'rate', 1);
    const shapes = [];
    for (let i = 0; i < B.nodes - 1; i++) shapes.push(await s.api.addNode('shape', { x: -1 + (i % 10) * 0.2, y: i < 10 ? 0.4 : -0.4, width: 0.15, height: 0.15 }));
    for (const param of ['x', 'y', 'width', 'height', 'rotation', 'opacity']) await s.api.dispatchOk({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: shapes[0], param } });
    for (let i = 1; i <= B.connections - B.boundRows; i++) await s.api.dispatchOk({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: shapes[i], param: 'rotation' } });
    // --- + 720p video + Draco model + Görsel ---------------------------------------------------------------------------------------------------
    const vid = await ui.addFromLibrary(U.names.video);
    await importViaInspector(s, 'Dosya', 'hareket-720p.webm');
    await waitAssetState(s, vid, 'ok', { timeout: T.model.okMs });
    await s.api.setParam(vid, 'y', -0.1);
    await s.api.setParam(vid, 'height', 0.5);
    const mdl = await ui.addFromLibrary(U.names.model);
    await importViaInspector(s, 'Dosya', 'kutu-draco.glb');
    await waitAssetState(s, mdl, 'ok', { timeout: T.model.okMs });
    await s.api.setParam(mdl, 'x', 1.2);
    await s.api.setParam(mdl, 'size', 0.6);
    const img = await ui.addFromLibrary(U.names.image);
    await importViaInspector(s, 'Dosya', 'dort-renk.png');
    await waitAssetState(s, img, 'ok');
    await s.api.setParam(img, 'x', -1.2);
    await s.api.setParam(img, 'height', 0.6);
    expect(await assetStats(s), 'doku + video + gltf yüklü').toMatchObject({ textures: 1, videos: 1, gltf: 1 });
    await ui.select(vid); // Inspector açık
    await s.api.frames(30);
    await s.page.waitForTimeout(9_000); // UI saati ölçüm penceresi (E69 ile aynı)
    const uiStats = await ui.hooks.stats();
    const fps = await sampleFrames(s, B.sampleMs);
    const hz = await s.electron.app.evaluate(({ screen }) => screen.getPrimaryDisplay().displayFrequency);
    console.log(`[e2e] E85 bütçe: FPS ${fps.fps.toFixed(1)} (${round(fps.frameMs, 2)} ms/kare), tazeleme ${hz} Hz, UI p95 ${uiStats.p95Ms.toFixed(3)} ms`);
    recordMetric('electron.e85budget', { fps: round(fps.fps, 1), frameMs: round(fps.frameMs, 2), refreshHz: hz, uiP95Ms: round(uiStats.p95Ms, 3) });
    await s.shot('e85-yuk-tam-arayuz', 'control');
    await s.shot('e85-yuk-projektor', 'projector');

    // --- 128 MB içe aktarma + eşzamanlı notify gidiş-dönüş ------------------------------------------------------------------------------------------
    const r = await s.page.evaluate(
      async ([size, head]) => {
        const bytes = Uint8Array.from(atob(head), (c) => c.charCodeAt(0));
        const chunk = new Uint8Array(8 * 1024 * 1024);
        const parts = [bytes];
        for (let left = size - bytes.length; left > 0; left -= chunk.length) parts.push(left >= chunk.length ? chunk : chunk.subarray(0, left));
        const file = new File(parts, 'buyuk.webm', { type: 'video/webm' });
        const pings = [];
        let stop = false;
        const loop = (async () => {
          while (!stop) {
            const t = performance.now();
            await window.studioHost.notify('info', 'e2e ping');
            pings.push(performance.now() - t);
            await new Promise((res) => setTimeout(res, 5));
          }
        })();
        const t0 = performance.now();
        let meta, err = null;
        try {
          meta = await window.studio.assets.import(file, { accept: 'video' });
        } catch (e) {
          err = `${e?.code}: ${e?.message}`;
        }
        const ms = performance.now() - t0;
        stop = true;
        await loop;
        return { ms, pings, meta, err };
      },
      [T.import128Bytes, Buffer.from('1a45dfa3', 'hex').toString('base64')],
    );
    expect(r.err, `128 MB içe aktarma hatası: ${r.err}`).toBeNull();
    const sorted = [...r.pings].sort((a, b) => a - b);
    const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)];
    console.log(`[e2e] E85 128 MB: ${round(r.ms, 0)} ms (eşik ${T.import128Ms}); notify gidiş-dönüş p95 ${round(p95, 1)} ms (n=${r.pings.length}, max ${round(sorted.at(-1), 1)})`);
    recordMetric('electron.e85import', { import128Ms: round(r.ms, 0), notifyP95Ms: round(p95, 1), pings: r.pings.length });
    expect(r.meta.bytes, 'künye boyutu').toBe(T.import128Bytes);
    expect(depotFiles(s.electron.userData).temp, '.gecici/ boş').toEqual([]);
    expect(r.ms, `128 MB içe aktarma ${round(r.ms, 0)} ms ≤ ${T.import128Ms}`).toBeLessThanOrEqual(T.import128Ms);
    expect(r.pings.length, 'ping örneği yeterli').toBeGreaterThan(5);
    expect(p95, `notify gidiş-dönüş p95 ${round(p95, 1)} ms ≤ ${T.notifyP95Ms}`).toBeLessThanOrEqual(T.notifyP95Ms);

    expect(uiStats.p95Ms, `UI saati p95 ${uiStats.p95Ms.toFixed(3)} ms ≤ ${B.uiP95Ms}`).toBeLessThanOrEqual(B.uiP95Ms);
    expect(hz, 'ekran tazeleme bilgisi').toBeGreaterThan(0);
    expect(fps.fps, `FPS ${fps.fps.toFixed(1)} ≥ ${B.refreshRatioMin} × ${hz} Hz`).toBeGreaterThanOrEqual(B.refreshRatioMin * hz);
  });
});
