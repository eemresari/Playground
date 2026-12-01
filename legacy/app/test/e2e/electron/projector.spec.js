// E20, E21 (K8, K9): projektör penceresi doğru ekranda ve siyah; kontrol penceresi küçülünce çıktı akar. Yalnız electron projesi.
// Sahte ekran listesi (STUDIO_FAKE_DISPLAYS): OS gerçek pencereyi kırpabilir → yalnız kabuğun İSTEDİĞİ sınırlar karşılaştırılır.
import { test, expect } from '../helpers/studio.js';
import { sceneWith } from '../helpers/seed.js';
import { shellState } from '../helpers/electron.js';
import { expectCornersBlack, torsoPatchAt, report } from '../helpers/f3.js';
import { e2e } from '../e2e.config.js';

const E = e2e.electron;
const fake = (list) => ({ STUDIO_FAKE_DISPLAYS: JSON.stringify(list) });

test('E20a sahte 2 ekran: projektör dış ekranda, çerçevesiz, siyah zemin, bağlı, köşeler 0 (K8)', async ({ studio }, testInfo) => {
  const s = await studio.open({ scene: sceneWith(e2e.scenes.gommageLit), env: fake(E.fakeDisplays.two) });
  const app = s.electron.app;
  const dis = E.fakeDisplays.two[1];
  const proj = await shellState(app, 'projector');
  expect(proj, 'studioShell.projector').not.toBeNull();
  expect(proj.fake, 'sahte ekran listesi kullanılmadı').toBe(true);
  expect(proj.displayId, 'seçilen ekran').toBe(dis.id);
  expect(proj.bounds, 'istenen sınırlar').toEqual(dis.bounds);
  expect(proj.frame, 'çerçevesiz (frame:false)').toBe(false);
  expect(proj.mode).toBe('borderless');
  const bg = await app.evaluate(() => globalThis.studioShell.projectorWindow.getBackgroundColor());
  expect(bg.toLowerCase().replace(/^#ff(?=[0-9a-f]{6}$)/, '#'), 'pencere zemin rengi').toBe(E.projector.backgroundColor);
  expect(s.popupMs, `projektör düğmesi → engine.output.connected ${s.popupMs} ms`).toBeLessThanOrEqual(E.projector.connectMs);
  const real = await app.evaluate(() => globalThis.studioShell.projectorWindow.getBounds());
  const { img } = await s.shot('E20a-popup');
  const body = torsoPatchAt(img, 0, e2e.thresholds.torsoControlPatch);
  expect(body.luma, `gövde yaması luma ${body.luma.toFixed(1)}: ışık çizilmemiş, siyah sonuç anlamsız`).toBeGreaterThanOrEqual(e2e.thresholds.torsoLumaMin);
  expectCornersBlack(img, 'E20a');
  report(testInfo, 'E20a_projector', { requested: proj.bounds, actualOsBounds: real, popupPng: `${img.w}x${img.h}`, connectMs: s.popupMs, bg });

  // Ekran çıkarıldı (kablo söküldü): pencere ana ekrana çerçeveli taşınır, uygulama çökmez (kullanıcı kontrolü 7'nin otomatik karşılığı)
  await app.evaluate((_e, list) => { process.env.STUDIO_FAKE_DISPLAYS = list; return globalThis.studioShell.refreshDisplays(); }, JSON.stringify(E.fakeDisplays.one));
  // Çerçeve çevrilecek (çerçevesiz -> çerçeveli) → kabuk pencereyi kapatıp yeniden açar (asenkron): yeni yerleşimi bekle
  await expect.poll(async () => (await shellState(app, 'projector'))?.displayId, { message: 'ana ekrana taşındı', timeout: 10_000 }).toBe(E.fakeDisplays.one[0].id);
  const after = await shellState(app, 'projector');
  const action = await shellState(app, 'lastDisplayAction');
  console.log(`[E20a] ekran çıkarıldı: eylem=${JSON.stringify(action)} yeni=${JSON.stringify(after)}`);
  expect(action?.type, 'ekran çıkarılınca eylem').toBe('move');
  expect(after.mode).toBe('windowed');
  expect(after.frame, 'çerçeve yeniden açılışla çerçeveli oldu (T7b)').toBe(true);
  await expect
    .poll(() => app.evaluate(() => globalThis.studioShell.projectorWindow && !globalThis.studioShell.projectorWindow.isDestroyed()), { message: 'projektör yeniden açıldı' })
    .toBe(true);
  await expect.poll(() => s.page.evaluate(() => window.gommage.engine.output.connected).catch(() => null), { message: 'çıktı yeniden bağlandı', timeout: 10_000 }).toBe(true);
  await s.loopAlive();
});

test('E20b sahte tek ekran: çerçeveli 1280×720 pencere, siyah köşeler (K8)', async ({ studio }, testInfo) => {
  const s = await studio.open({ scene: sceneWith(e2e.scenes.gommageLit), env: fake(E.fakeDisplays.one) });
  const app = s.electron.app;
  const proj = await shellState(app, 'projector');
  expect(proj.displayId).toBe(E.fakeDisplays.one[0].id);
  expect(proj.mode, 'tek ekranda windowed').toBe('windowed');
  expect(proj.frame, 'çerçeveli').toBe(true);
  expect(proj.bounds.width).toBe(E.projector.windowedSize.width);
  expect(proj.bounds.height).toBe(E.projector.windowedSize.height);
  const inner = await s.popup.evaluate(() => [innerWidth, innerHeight]);
  expect(inner, 'projektör penceresi içerik boyutu').toEqual([E.projector.windowedSize.width, E.projector.windowedSize.height]);
  const bg = await app.evaluate(() => globalThis.studioShell.projectorWindow.getBackgroundColor());
  expect(bg.toLowerCase().replace(/^#ff(?=[0-9a-f]{6}$)/, '#')).toBe(E.projector.backgroundColor);
  const { img } = await s.shot('E20b-popup');
  const body = torsoPatchAt(img, 0, e2e.thresholds.torsoControlPatch);
  expect(body.luma, 'gövde yaması luma').toBeGreaterThanOrEqual(e2e.thresholds.torsoLumaMin);
  expectCornersBlack(img, 'E20b');
  report(testInfo, 'E20b_projector', { bounds: proj.bounds, inner, connectMs: s.popupMs });
});

test('E21 kontrol penceresi küçültülünce çıktı akmaya devam eder (K9)', async ({ studio }, testInfo) => {
  const s = await studio.open({});
  const app = s.electron.app;
  await s.page.evaluate(() => { window.__statsCount = 0; window.gommage.engine.on('stats', () => { window.__statsCount++; }); });
  const before = await s.page.evaluate(() => window.gommage.engine.stats.fps);
  expect(before, 'küçültme öncesi fps').toBeGreaterThan(0);
  expect(await app.evaluate(() => globalThis.studioShell.controlWindow.isMinimized())).toBe(false);
  // Gerçek minimize() her ortamda uygulanmaz: bu Mac oturumunda (ajan/uzaktan) düz BrowserWindow bile küçültülemedi
  // (isMinimized false kaldı). Uygulanmazsa aynı riski (sayfa gizli: document.hidden) hide() ile sınarız ve bunu
  // annotation + raporda açıkça işaretleriz; gerçek küçültme kullanıcı kontrolüne kalır.
  await app.evaluate(() => globalThis.studioShell.controlWindow.minimize());
  let mode = 'minimize';
  try {
    await expect.poll(() => app.evaluate(() => globalThis.studioShell.controlWindow.isMinimized()), { timeout: E.minimize.osWaitMs }).toBe(true);
  } catch {
    mode = 'hide (minimize OS tarafından uygulanmadı)';
    await app.evaluate(() => globalThis.studioShell.controlWindow.hide());
  }
  // Ön koşul (boş geçmesin): pencere gerçekten gösterilmiyor. (document.hidden'a bakılmaz: backgroundThrottling:false iken
  // Electron sayfayı görünür tutar; değer annotation'da.)
  const shown = await app.evaluate(() => { const w = globalThis.studioShell.controlWindow; return w.isVisible() && !w.isMinimized(); });
  expect(shown, 'ön koşul: kontrol penceresi küçültülmüş/gizlenmiş olmalı, yoksa test boş geçer').toBe(false);
  await s.page.waitForTimeout(E.minimize.windowMs);
  const after = await s.page.evaluate(() => ({ n: window.__statsCount, fps: window.gommage.engine.stats.fps, hidden: document.hidden }));
  // çıktı gerçekten çizim alıyor mu: projektör hâlâ bağlı
  const connected = await s.page.evaluate(() => window.gommage.engine.output.connected);
  await app.evaluate(() => { const w = globalThis.studioShell.controlWindow; if (w.isMinimized()) w.restore(); else w.show(); });
  report(testInfo, 'E21_minimize', { mode, statsRefreshes: after.n, windowMs: E.minimize.windowMs, fpsBefore: +before.toFixed(1), fpsAfter: +after.fps.toFixed(1), documentHidden: after.hidden, outputConnected: connected });
  expect(after.n, `küçültülmüşken ${E.minimize.windowMs} ms'de stats yenilenmesi`).toBeGreaterThanOrEqual(E.minimize.minRefreshes);
  expect(after.fps, `fps ${after.fps.toFixed(1)} ≥ ${E.minimize.fpsRatioMin} × ${before.toFixed(1)}`).toBeGreaterThanOrEqual(E.minimize.fpsRatioMin * before);
  expect(connected, 'projektör bağlantısı koptu').toBe(true);
});
