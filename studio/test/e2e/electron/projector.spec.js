// E42 · Electron projektör (K25): sahte iki ekranda açılışta projektör ekran 2'de çerçevesiz ve ≤ 2 s bağlı; tek ekranda
// otomatik açılmaz; menüden açınca çerçeveli 1280×720; kontrol penceresi webPreferences + studioHost anahtarları.
import { test, expect } from '../helpers/studio.js';
import { controlPrefs, studioHostKeys, shellState, waitForProjector } from '../helpers/electron.js';
import { readOut, expectPureBlack } from '../helpers/scene.js';
import { recordMetric } from '../helpers/metrics.js';
import { e2e } from '../e2e.config.js';

const P = e2e.electron.projector;
const D = e2e.electron.fakeDisplays;
// preload.cjs'in açtığı TAM liste (ADR-0016 §3); yenisi eklenirse bilinçli güncellenir.
// F6a K14 (T5/T6) iki anahtar ekledi: confirmUnsaved (yerel "kaydedilmemiş değişiklik" diyaloğu), setDocumentEdited (macOS başlık noktası).
// F6b K34 (T11b) beş anahtar ekledi: assetImportBegin/Chunk/End/Abort (parçalı içe aktarma), assetHas (depoda var mı).
// F8b2 K47 (T25b) üç anahtar ekledi: displaysList, projectorDisplaySet (projektör ekranı seç), onDisplaysChanged (ekran listesi değişti aboneliği).
// F12d (ADR-0034 §6): giriş ekranı son projeleri için bilinçli iki yeni IPC anahtarı (projectRecent, projectOpenRecent).
// F15a: projectAutoWrite + projectLink (ADR-0036) bilinçli yeni kanallar
const STUDIO_HOST_KEYS = ['assetHas', 'assetImportAbort', 'assetImportBegin', 'assetImportChunk', 'assetImportEnd', 'autosaveFlush', 'autosaveKeepCorrupt', 'autosaveRead', 'autosaveWrite', 'confirmUnsaved', 'displaysList', 'lyricsCache', 'lyricsCacheClear', 'lyricsGet', 'lyricsNowPlaying', 'notify', 'onCommand', 'onDisplaysChanged', 'projectOpen', 'projectAutoWrite', 'projectCreate', 'projectLink', 'projectNextName', 'projectRename', 'projectOpenRecent', 'projectOpened', 'projectRecent', 'projectReset', 'projectorDisplaySet', 'projectSave', 'setDocumentEdited'].sort();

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

  test('E42 güvenlik: kontrol penceresi webPreferences ve studioHost anahtarları', async ({ studio }) => {
    const s = await studio.open();
    expect(await controlPrefs(s.electron.app)).toEqual(e2e.electron.security.prefs);
    expect(await studioHostKeys(s.page), 'studioHost anahtarları belirlenen liste olmalı').toEqual(STUDIO_HOST_KEYS);
    // Node/Electron sayfaya sızmamalı
    const leak = await s.page.evaluate(() => ({ require: typeof require, process: typeof process, electron: typeof window.electron }));
    expect(leak).toEqual({ require: 'undefined', process: 'undefined', electron: 'undefined' });
  });
});
