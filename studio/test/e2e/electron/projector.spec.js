// E42 · Electron projektör (K25): sahte iki ekranda açılışta projektör ekran 2'de çerçevesiz ve ≤ 2 s bağlı; tek ekranda
// otomatik açılmaz; menüden açınca çerçeveli 1280×720; kontrol penceresi webPreferences + studioHost anahtarları.
import { test, expect } from '../helpers/studio.js';
import { controlPrefs, studioHostKeys, shellState, clickMenu, waitForProjector } from '../helpers/electron.js';
import { readOut, expectPureBlack } from '../helpers/scene.js';
import { recordMetric } from '../helpers/metrics.js';
import { e2e } from '../e2e.config.js';

const P = e2e.electron.projector;
const D = e2e.electron.fakeDisplays;
// preload.cjs'in açtığı TAM liste (ADR-0016 §3); yenisi eklenirse bilinçli güncellenir.
// F6a K14 (T5/T6) iki anahtar ekledi: confirmUnsaved (yerel "kaydedilmemiş değişiklik" diyaloğu), setDocumentEdited (macOS başlık noktası).
// F6b K34 (T11b) beş anahtar ekledi: assetImportBegin/Chunk/End/Abort (parçalı içe aktarma), assetHas (depoda var mı).
// F8b2 K47 (T25b) üç anahtar ekledi: displaysList, projectorDisplaySet (projektör ekranı seç), onDisplaysChanged (ekran listesi değişti aboneliği).
const STUDIO_HOST_KEYS = ['assetHas', 'assetImportAbort', 'assetImportBegin', 'assetImportChunk', 'assetImportEnd', 'autosaveFlush', 'autosaveKeepCorrupt', 'autosaveRead', 'autosaveWrite', 'confirmUnsaved', 'displaysList', 'notify', 'onCommand', 'onDisplaysChanged', 'projectOpen', 'projectOpened', 'projectReset', 'projectorDisplaySet', 'projectSave', 'setDocumentEdited'].sort();

test.describe('E42 Electron projektör', () => {
  test('E42 iki ekran: ekran 2\'de çerçevesiz, ≤ 2 s bağlı, çıktı siyah', async ({ studio }) => {
    // Sahte ekran listesi: OS gerçek pencereyi kırpabilir (tek gerçek ekran) → yalnız kabuğun İSTEDİĞİ sınırlar karşılaştırılır.
    const s = await studio.open({ electron: { mode: 'devAuto', displays: 'two' }, settleMs: 0 });
    const app = s.electron.app;
    const origin = await app.evaluate(() => performance.timeOrigin); // ana süreç başlangıcı (epoch ms)
    s.projector = await waitForProjector(app, P.connectMs + 5_000, s.page);
    await s.page.waitForFunction(() => window.studio.projector.connected, null, { timeout: P.connectMs + 5_000 });
    const connectedMs = Math.round(Date.now() - origin);
    const timings = await shellState(app, 'timings');
    console.log(`[e2e] iki ekran: kabuk hazır ${timings.ready} ms, projektör bağlı ${connectedMs} ms (süreç başlangıcından)`);
    recordMetric('electron.projectorConnectedMs', connectedMs);
    expect(connectedMs, `projektör ${connectedMs} ms'de bağlandı (süreç başlangıcından)`).toBeLessThanOrEqual(P.connectMs);
    const info = await shellState(app, 'projector');
    expect(info.fake, 'sahte ekran listesi kullanılmadı').toBe(true);
    expect(info.displayId, 'projektör ekran 2\'de').toBe(D.two[1].id);
    expect(info.mode).toBe('borderless');
    expect(info.frame, 'çerçevesiz (frame:false)').toBe(false);
    expect(info.bounds, 'istenen sınırlar').toEqual(D.two[1].bounds);
    const bg = await app.evaluate(() => globalThis.studioShell.projectorWindow.getBackgroundColor());
    expect(bg.toLowerCase().replace(/^#ff(?=[0-9a-f]{6}$)/, '#'), 'pencere zemin rengi').toBe(P.backgroundColor);
    // çıktı: projektör bağlı, boş sahne saf siyah (E37'nin iki ekranlı karşılığı)
    expectPureBlack(await readOut(s, 'projector'), 'iki ekran projektör');
    await s.shot('projektor-iki-ekran', 'projector');
  });

  test('E42 tek ekran: otomatik açılmaz', async ({ studio }) => {
    const s = await studio.open({ electron: { mode: 'devAuto', displays: 'one' } });
    await s.page.waitForTimeout(P.connectMs);
    expect(await shellState(s.electron.app, 'projector'), 'tek ekranda projektör açılmamalı').toBeNull();
    expect(s.electron.app.windows().filter((w) => w.url().includes('projector.html'))).toHaveLength(0);
    expect(await s.api.projector.connected(), 'projektör bağlı olmamalı').toBe(false);
  });

  test('E42 menüden aç: çerçeveli 1280×720; menüden kapat', async ({ studio }) => {
    const s = await studio.open({ electron: { displays: 'one' } });
    const app = s.electron.app;
    const popup = waitForProjector(app, e2e.timeouts.popup, s.page);
    expect(await clickMenu(app, 'projector-toggle'), 'menü öğesi (projector-toggle) bulunamadı').toBe(true);
    s.projector = await popup;
    await s.page.waitForFunction(() => window.studio.projector.connected, null, { timeout: e2e.timeouts.popup });
    const info = await shellState(app, 'projector');
    expect(info.mode, 'tek ekranda pencereli').toBe('windowed');
    expect(info.frame, 'çerçeveli').toBe(true);
    expect([info.bounds.width, info.bounds.height]).toEqual([P.windowedSize.width, P.windowedSize.height]);
    const inner = await s.projector.evaluate(() => [innerWidth, innerHeight]);
    expect(inner, 'projektör penceresi içerik boyutu').toEqual([P.windowedSize.width, P.windowedSize.height]);
    await s.shot('projektor-pencereli', 'projector');
    // kapat
    await s.api.projector.close();
    await s.page.waitForFunction(() => !window.studio.projector.connected, null, { timeout: e2e.timeouts.popup });
  });

  test('E42 güvenlik: kontrol penceresi webPreferences ve studioHost anahtarları', async ({ studio }) => {
    const s = await studio.open();
    expect(await controlPrefs(s.electron.app)).toEqual(e2e.electron.security.prefs);
    expect(await studioHostKeys(s.page), 'studioHost anahtarları belirlenen liste olmalı').toEqual(STUDIO_HOST_KEYS);
    // Node/Electron sayfaya sızmamalı
    const leak = await s.page.evaluate(() => ({ require: typeof require, process: typeof process, electron: typeof window.electron }));
    expect(leak).toEqual({ require: 'undefined', process: 'undefined', electron: 'undefined' });
  });
});
