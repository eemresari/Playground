// Çalışma alanı v2 e2e'si: W1 tek açılışta F12b K1-K5, K7, K8, K9 (docs/phases/F12b-plan.md; K6 preview.spec E103'te)
// ve F12c P1 K1, K3, K4, K6, K7, K8 (docs/phases/F12c-plan.md: Inspector grupları, Kütüphane v2, palet, kısayol kartı, çekmece).
// F14b2 B7b: düzen araçları (araç çubuğu 40, hazır düzenler, ⌘\, taraf, Kütüphane büyümesi, .scene-exit).
// Yalnız Chromium. Sayılar e2e.config.js `workspace`. Sürüm-1 kayıtlar yalnız ilk yüklemede tohumlanır (yenilemede ezilmesin).
import { test, expect } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { openUi, uiOf } from './helpers/ui-flows.js';
import { config } from '../../src/config.js';

const W = e2e.workspace;

test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'chromium', 'F12b W1 yalnız Chromium'); });

test('W1 çalışma alanı: tek sütun, segment, sash, taraf, şerit, sahne modu, projektör çipi, sürüm-1 kayıt + yenileme', async ({ studio }) => {
  const warnings = [];
  const prepare = async (context) => {
    const hook = (page) => page.on('console', (m) => { if (m.type() === 'warning' && m.text().startsWith('[studio]')) warnings.push(m.text()); });
    context.on('page', hook);
    await context.addInitScript(({ lk, wk, seed }) => {
      if (location.pathname.endsWith('projector.html') || location.protocol !== 'http:') return;
      if (sessionStorage.getItem('w1-seeded')) return;
      sessionStorage.setItem('w1-seeded', '1');
      localStorage.setItem(lk, JSON.stringify({ version: 1, panels: [] }));
      localStorage.setItem(wk, JSON.stringify(seed));
    }, { lk: W.layoutKey, wk: W.workspaceKey, seed: W.v1Seed });
  };
  const s = await openUi(studio, { projector: false, prepare });
  const ui = uiOf(s);
  const page = s.page;
  const layer = page.locator('aside.lib-dock'); // F15b2: kalıcı Kütüphane yan paneli (Kütüphane + Komutlar)
  const addBtn = page.locator('.outliner-add');
  const openLayer = async () => { if (!(await layer.isVisible())) await page.locator('button.lib-dock-rail').click(); await expect(layer).toBeVisible(); };
  // F15b2: 1440 px ölçümleri panel kapalıyken yapılır (panel 280 px yer ayırır); açık panel ölçümü K2 bloğunda
  if (await layer.isVisible()) { await page.locator('button.lib-dock-rail').click(); await expect(layer).toBeHidden(); }
  const colBox = () => ui.groupBox('sahne'); // sütun = sahne grubu (inspector aynı genişlikte)
  const box = async (loc) => { const b = await loc.boundingBox(); expect(b, 'kutu görünür').toBeTruthy(); return b; };
  const preview = () => box(page.locator('[data-panel="onizleme"]').first());

  // K9 (1/2): sürüm-1 kayıt → varsayılan düzen, uyarı/hata yok
  expect(warnings, 'sürüm-1 kayıt uyarı vermemeli').toEqual([]);
  expect(s.errors, 'konsol hatası').toEqual([]);

  // F14b1: sol rail yok; tek sütun (sahne üst + inspector alt) önizlemenin sağında; Kütüphane/Vision segmentle
  const C = W.column;
  await expect(page.locator('nav.rail'), 'nav.rail DOM\'da yok').toHaveCount(0);
  // C6d (a): segment/Kütüphane bölümü yok
  for (const q of ['.sol-seg', '[data-seg]', '[data-section=library]', '#sol-panel-kutuphane', '#sol-tab-sahne']) await expect(page.locator(q), q).toHaveCount(0);
  await expect(page.locator('#sol-panel-sahne')).toBeVisible();
  await expect(page.locator('aside.panel-left .sol-title')).toHaveText('Sahne');
  // C6d (d): Maske görünümü (2) Katmanlar'ı gösterir, Sahne listesi gizlenir
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('2');
  await expect(page.locator('#sol-panel-vision')).toBeVisible();
  await expect(page.locator('#sol-panel-sahne')).toBeHidden();
  await expect(page.locator('aside.panel-left .sol-title')).toHaveText('Katmanlar');
  await expect(page.locator('ul[aria-label="Vision katmanları"]')).toBeVisible();
  await expect(page.locator('[data-locked="true"]').first(), 'kilitli yüz koruma satırı').toBeVisible();
  await page.keyboard.press('1');
  await expect(page.locator('#sol-panel-sahne')).toBeVisible();
  await expect(page.locator('ul[aria-label="Vision katmanları"]')).toBeHidden();

  // Dengeli: önizleme >= 1068x600; sütun 340±3; inspector sahne ile aynı sütunda
  await page.waitForTimeout(e2e.waits.settleMs);
  const MEAS = {};
  {
    const p = await preview(); const c = await colBox(); const ib = await ui.groupBox('inspector');
    MEAS.balanced = { preview: [p.width, p.height], column: c.width, sahneH: c.height, inspectorH: ib.height };
    expect(p.width, `önizleme genişliği ${p.width}`).toBeGreaterThanOrEqual(W.previewBalancedMin.w);
    expect(p.height, `önizleme yüksekliği ${p.height}`).toBeGreaterThanOrEqual(W.previewBalancedMin.h);
    expect(Math.abs(c.width - C.balanced), `sütun ${c.width}`).toBeLessThanOrEqual(C.tol);
    expect(Math.abs(ib.width - c.width), 'inspector sütunla aynı genişlikte').toBeLessThanOrEqual(1);
    expect(ib.y, 'inspector sahne grubunun altında').toBeGreaterThanOrEqual(c.y + c.height - 1);
    expect(c.x, 'sütun önizlemenin sağında').toBeGreaterThanOrEqual(p.x + p.width - 1);
  }
  // sash yardımcıları: dikey (sütun kenarı) ve yatay (sahne/inspector sınırı)
  const sashes = () => page.locator(e2e.ui.selectors.sash).evaluateAll((els) => els.map((e, i) => { const r = e.getBoundingClientRect(); return { i, cx: r.x + r.width / 2, cy: r.y + r.height / 2, w: r.width, h: r.height }; }));
  const dragTo = async (sash, dx, dy) => {
    await page.mouse.move(sash.cx, sash.cy); await page.mouse.down();
    await page.mouse.move(sash.cx + dx, sash.cy + dy, { steps: 12 }); await page.mouse.up();
  };
  const colSash = async () => { const c = await colBox(); const all = (await sashes()).filter((b) => b.h > b.w); return all.reduce((a, b) => (Math.abs(b.cx - c.x) < Math.abs(a.cx - c.x) ? b : a)); };
  const rowSash = async () => { const c = await colBox(); const all = (await sashes()).filter((b) => b.w > b.h && b.cx > c.x && b.cx < c.x + c.width); return all.reduce((a, b) => (Math.abs(b.cy - (c.y + c.height)) < Math.abs(a.cy - (c.y + c.height)) ? b : a)); };

  // Sütun sash: sola çok sürükle -> 480'e, sağa çok sürükle -> 260'a kıstırılır; yenilemede kalır
  await dragTo(await colSash(), -400, 0);
  await page.waitForTimeout(e2e.waits.settleMs);
  MEAS.max = (await colBox()).width;
  expect(MEAS.max, `sütun üst sınır ${MEAS.max}`).toBeLessThanOrEqual(C.max + C.tol);
  expect(MEAS.max, 'sütun üst sınıra yakın').toBeGreaterThanOrEqual(C.max - C.tol);
  await dragTo(await colSash(), 500, 0);
  await page.waitForTimeout(e2e.waits.settleMs);
  MEAS.min = (await colBox()).width;
  expect(MEAS.min, `sütun alt sınır ${MEAS.min}`).toBeGreaterThanOrEqual(C.min - C.tol);
  expect(MEAS.min, 'sütun alt sınıra yakın').toBeLessThanOrEqual(C.min + C.tol);
  await dragTo(await colSash(), -100, 0); // ara değer (~360)
  await page.waitForTimeout(e2e.waits.settleMs);
  const colW = (await colBox()).width;
  expect(colW).toBeGreaterThan(C.min + 40);
  expect(colW).toBeLessThan(C.max - 40);
  // Sahne/Inspector sınırı sürüklenir
  const sh0 = (await colBox()).height;
  await dragTo(await rowSash(), 0, 120);
  await page.waitForTimeout(e2e.waits.settleMs);
  const sh1 = (await colBox()).height;
  MEAS.sahneH = [sh0, sh1];
  expect(Math.abs(sh1 - sh0 - 120), `Sahne yüksekliği ${sh0} → ${sh1}`).toBeLessThanOrEqual(C.tol + 2);
  await page.waitForTimeout(e2e.waits.settleMs + 400);
  await page.reload();
  await expect(page.locator('[data-panel="sahne"]').first()).toBeVisible();
  await page.waitForTimeout(e2e.waits.settleMs);
  expect(Math.abs((await colBox()).width - colW), 'yenilemede sütun genişliği').toBeLessThanOrEqual(C.tol);
  expect(Math.abs((await colBox()).height - sh1), 'yenilemede Sahne/Inspector sınırı').toBeLessThanOrEqual(C.tol);
  expect(warnings, 'yenileme sonrası uyarı').toEqual([]);

  // side:'left' kaydı: sütun önizlemenin solunda, yenilemede kalır (workspace v2 kaydı + dock kaydı temizlenir)
  const seedSide = async (side) => {
    await page.evaluate(({ lk, wk, side }) => {
      const w = JSON.parse(localStorage.getItem(wk));
      w.panel = { ...w.panel, side };
      localStorage.setItem(wk, JSON.stringify(w)); localStorage.removeItem(lk);
    }, { lk: W.layoutKey, wk: W.workspaceKey, side });
    await page.reload();
    await expect(page.locator('[data-panel="sahne"]').first()).toBeVisible();
    await page.waitForTimeout(e2e.waits.settleMs);
  };
  await seedSide('left');
  {
    const c = await colBox(); const p = await preview();
    MEAS.left = { colX: c.x, previewX: p.x };
    expect(c.x + c.width, 'sütun önizlemenin solunda').toBeLessThanOrEqual(p.x + 1);
    await page.reload();
    await expect(page.locator('[data-panel="sahne"]').first()).toBeVisible();
    await page.waitForTimeout(e2e.waits.settleMs);
    const c2 = await colBox(); const p2 = await preview();
    expect(c2.x + c2.width, 'yenilemede sütun solda kalır').toBeLessThanOrEqual(p2.x + 1);
  }
  await seedSide('right');
  {
    const c = await colBox(); const p = await preview();
    expect(c.x, 'sağa dönüş').toBeGreaterThanOrEqual(p.x + p.width - 1);
  }
  await page.evaluate(({ wk }) => { const w = JSON.parse(localStorage.getItem(wk)); w.section = 'scene'; localStorage.setItem(wk, JSON.stringify(w)); }, { wk: W.workspaceKey });
  await page.reload();
  await expect(page.locator('[data-panel="sahne"]').first()).toBeVisible();
  await page.waitForTimeout(e2e.waits.settleMs);

  // ===== F14b2 B7b: düzen araçları (araç çubuğu, hazır düzenler, ⌘\, taraf, Kütüphane büyümesi) =====
  const B2 = '/private/tmp/claude-501/-Users-emresari-Documents-GitHub-Playground/3739ea80-eccf-461d-adc5-4d941fb9d739/scratchpad/f14b2';
  const b2shot = (n) => page.screenshot({ path: `${B2}/${n}.png` });
  // 'canvas' ölçüsü = önizleme sahnesi (.vp-stage); Düzenle görünümünde #preview kenar payı (--vp-edit-pad) kadar küçüktür, ayrıca MEAS'a yazılır
  const canvasBox = () => box(page.locator('.vp-stage'));
  const innerCanvas = async () => { const b = await box(page.locator(e2e.ui.selectors.canvasPreview)); return [b.width, b.height]; };
  const layoutBtn = page.getByTitle('Panel düzeni'); // .vp-layout-btn sınıfını F20b2 yüzey içeriği düğmesi de taşır
  const menuPick = async (role, name) => { await layoutBtn.click(); await page.getByRole(role, { name }).click(); await page.waitForTimeout(e2e.waits.settleMs + 200); };
  const preset = (name) => menuPick('menuitemradio', name);
  const tb = await box(page.locator('.vp-toolbar'));
  expect(Math.abs(tb.height - W.toolbarHeight), `araç çubuğu ${tb.height}`).toBeLessThanOrEqual(1);
  await expect(page.getByRole('toolbar', { name: 'Önizleme araçları' })).toBeVisible();
  await preset(/^Dengeli/);
  await expect(page.locator('.vp-layout-menu')).toBeHidden();
  {
    const cv = await canvasBox(); const c = await colBox(); const pn = await preview();
    MEAS.b2Panel = [pn.width, pn.height];
    MEAS.b2Balanced = { stage: [cv.width, cv.height], canvasEl: await innerCanvas(), column: c.width };
    expect(pn.width, `Dengeli önizleme paneli ${pn.width}x${pn.height} (sütun ${c.width}); sahne ${cv.width}x${cv.height}`).toBeGreaterThanOrEqual(1068 - 20); // F15b2: ray 20 px
    expect(cv.height, `Dengeli canvas yükseklik ${cv.height}`).toBeGreaterThanOrEqual(600);
    expect(Math.abs(c.width - 340), `Dengeli sütun ${c.width}`).toBeLessThanOrEqual(2);
    await b2shot('dengeli');
  }
  // C6d (d): Maske'ye geçip dönünce sol grup (sahne) yüksekliği ±3 aynı; Maske'deki oran ölçüm olarak kaydedilir
  {
    const hs = async () => { const a = await colBox(); const b = await ui.groupBox('inspector'); return { sahne: a.height, total: a.height + b.height }; };
    const h0 = await hs();
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('2');
    await expect(page.locator('#sol-panel-vision')).toBeVisible();
    await page.waitForTimeout(e2e.waits.settleMs + 300);
    const h1 = await hs();
    MEAS.b2Grow = { before: h0, lib: h1, ratio: h1.sahne / h1.total };
    expect(Math.abs(h1.sahne / h1.total - 0.6), `Maske'de sol grup oranı ${(h1.sahne / h1.total).toFixed(3)}`).toBeLessThanOrEqual(0.05);
    await page.keyboard.press('1');
    await page.waitForTimeout(e2e.waits.settleMs + 300);
    const h2 = await hs();
    expect(Math.abs(h2.sahne - h0.sahne), `Sahne'ye dönüş ${h0.sahne} → ${h2.sahne}`).toBeLessThanOrEqual(3);
  }
  await preset(/^Geniş/);
  { const c = await colBox(); expect(Math.abs(c.width - 280), `Geniş sütun ${c.width}`).toBeLessThanOrEqual(2); await b2shot('genis'); }
  await preset(/^Ayar/);
  { const c = await colBox(); expect(Math.abs(c.width - 460), `Ayar sütun ${c.width}`).toBeLessThanOrEqual(2); await b2shot('ayar'); }
  await layoutBtn.click();
  await expect(page.getByRole('menuitemradio', { name: /^Ayar/ })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await dragTo(await colSash(), 60, 0); // elle sürükleme: hiçbir hazır düzen seçili kalmaz
  await page.waitForTimeout(e2e.waits.settleMs);
  await layoutBtn.click();
  expect(await page.getByRole('menuitemradio').evaluateAll((els) => els.filter((e) => e.getAttribute('aria-checked') === 'true').length), 'elle sürüklemeden sonra seçili hazır düzen yok').toBe(0);
  await page.keyboard.press('Escape');
  await preset(/^Odak/);
  {
    const cv = await canvasBox(); const pn = await preview();
    MEAS.b2FocusPanel = [pn.width, pn.height];
    MEAS.b2Focus = { stage: [cv.width, cv.height], canvasEl: await innerCanvas() };
    expect(pn.width, `Odak önizleme paneli ${pn.width}x${pn.height}; sahne ${cv.width}x${cv.height}`).toBeGreaterThanOrEqual(1330);
    expect(cv.height, `Odak canvas yükseklik ${cv.height}`).toBeGreaterThanOrEqual(750);
    await expect(page.locator('.app-dock[data-column-hidden="1"]')).toHaveCount(1);
    await b2shot('odak');
  }
  await preset(/^Dengeli/);
  // ⌘\: sütunu gizle / göster
  {
    await page.evaluate(() => document.activeElement?.blur?.());
    const w0 = (await preview()).width;
    await page.keyboard.press('ControlOrMeta+Backslash');
    await expect(page.locator('.app-dock[data-column-hidden="1"]')).toHaveCount(1);
    await page.waitForTimeout(e2e.waits.settleMs + 200);
    const wh = (await preview()).width;
    MEAS.b2Hidden = wh;
    expect(wh, `⌘\\ gizli önizleme ${wh}`).toBeGreaterThanOrEqual(1430 - 20); // F15b2: ray 20 px
    await page.keyboard.press('ControlOrMeta+Backslash');
    await expect(page.locator('.app-dock[data-column-hidden="1"]')).toHaveCount(0);
    await page.waitForTimeout(e2e.waits.settleMs + 200);
    expect(Math.abs((await preview()).width - w0), 'tekrar ⌘\\ önceki genişlik').toBeLessThanOrEqual(2);
  }
  // taraf: sola al → sütun önizlemenin solunda, yenilemede kalır, sağa geri
  await menuPick('menuitem', /^Paneli sola al/);
  expect(await page.evaluate(() => document.activeElement?.className + '|' + document.activeElement?.tagName), 'taraf değişiminde odak Düzen düğmesinde').toContain('vp-layout-btn');
  {
    const c = await colBox(); const p = await preview();
    expect(c.x + c.width, 'sola al: sütun önizlemenin solunda').toBeLessThanOrEqual(p.x + 1);
    const ib = await ui.groupBox('inspector');
    expect(ib.y, 'Inspector Sahne altında').toBeGreaterThanOrEqual(c.y + c.height - 1);
    await b2shot('sol-taraf');
    await page.waitForTimeout(e2e.waits.settleMs + 400);
    await page.reload();
    await expect(page.locator('[data-panel="sahne"]').first()).toBeVisible();
    await page.waitForTimeout(e2e.waits.settleMs);
    const c2 = await colBox(); const p2 = await preview();
    expect(c2.x + c2.width, 'yenilemede sütun solda kalır').toBeLessThanOrEqual(p2.x + 1);
  }
  await menuPick('menuitem', /^Paneli sağa al/);
  { const c = await colBox(); const p = await preview(); expect(c.x, 'sağa geri').toBeGreaterThanOrEqual(p.x + p.width - 1); }
  await preset(/^Dengeli/);
  console.log('W1-B2-MEAS', JSON.stringify(MEAS));

  const colBase = (await colBox()).width; // sahne modu geri dönüşü için taban
  console.log('W1-MEAS', JSON.stringify(MEAS));

  // ===== F14a: üst çubuk (yükseklik, mod düğmeleri, font, büyük harf yok, .st-led yok) =====
  {
    const D = e2e.ui.design;
    const bar = page.locator('header.app-bar');
    const bb = await box(bar);
    expect(Math.abs(bb.height - D.topbarH), `üst çubuk yüksekliği ${bb.height}`).toBeLessThanOrEqual(D.topbarTol);
    for (const n of ['Kurulum', 'Sahne', 'Canlı']) await expect(bar.getByRole('button', { name: n, exact: true }), `mod ${n}`).toBeVisible();
    await expect(bar.locator('.app-blackout'), 'Karart görünür').toBeVisible();
    await expect(bar.locator('.app-settings'), 'Ayarlar görünür').toBeVisible();
    await expect(bar.getByRole('button', { name: 'Sahne', exact: true })).toHaveAttribute('aria-pressed', 'true');
    // Canlı → sahne modu (üst çubukta mod grubu sahne modunda gizlenir, app.js syncSceneMode); geri dönüş Tab ile
    const prevBeforeLive = (await preview()).width;
    await bar.getByRole('button', { name: 'Canlı', exact: true }).click();
    await expect(page.locator('[data-scene-mode="1"]')).toHaveCount(1);
    await expect.poll(async () => (await preview()).width).toBeGreaterThanOrEqual(W.sceneModeMin);
    // F14b2 B6: .scene-exit fare hareketinden sonra <=300 ms görünür, hareketsizlikte söner (data-fade)
    const exitBtn = page.locator('.scene-exit');
    await page.mouse.move(400, 300); await page.mouse.move(420, 320);
    await expect(exitBtn).toBeVisible({ timeout: 300 });
    await expect(exitBtn).not.toHaveAttribute('data-fade', /.*/, { timeout: 300 });
    await b2shot('canli-scene-exit');
    await expect(exitBtn, 'hareketsizlikte söner').toHaveAttribute('data-fade', '1', { timeout: config.ui.layout.sceneExitHideMs + 1500 });
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('Tab');
    await expect(page.locator('[data-scene-mode="1"]')).toHaveCount(0);
    await expect(exitBtn, 'sahne modu dışında .scene-exit görünmez').toBeHidden();
    await expect(bar.getByRole('button', { name: 'Sahne', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(bar.getByRole('button', { name: 'Canlı', exact: true })).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => document.activeElement?.textContent?.trim()), 'Tab çıkışı: odak Sahne mod düğmesinde').toBe('Sahne');
    expect(await page.evaluate(() => document.activeElement?.dataset?.mode), 'odak .app-mode[data-mode=scene]').toBe('scene');
    // ses menüsü açıkken Canlı'ya girilirse menü kapanır
    await bar.locator('.app-audio').click();
    await expect(page.locator('[data-panel="ses-cihazi"]')).toBeVisible();
    await bar.getByRole('button', { name: 'Canlı', exact: true }).click();
    await expect(page.locator('[data-scene-mode="1"]')).toHaveCount(1);
    await expect(page.locator('[data-panel="ses-cihazi"]'), 'Canlı girişinde ses menüsü kapanır').toBeHidden();
    // çıkış düğmesine tıklama sahne modunu kapatır; önizleme ±1 geri döner; odak Sahne mod düğmesinde
    await page.mouse.move(500, 400); await page.mouse.move(520, 420);
    await expect(exitBtn).toBeVisible({ timeout: 300 });
    await exitBtn.click();
    await expect(page.locator('[data-scene-mode="1"]')).toHaveCount(0);
    await expect.poll(async () => Math.abs((await preview()).width - prevBeforeLive)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.activeElement?.dataset?.mode), '.scene-exit tıklaması: odak .app-mode[data-mode=scene]').toBe('scene');
    // Kurulum → sihirbaz diyaloğu açılır, Esc kapatır
    await bar.getByRole('button', { name: 'Kurulum', exact: true }).click();
    await expect(page.getByRole('dialog').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // font: Türkçe glifler yüklü
    expect(await page.evaluate(([f, g]) => document.fonts.check(f, g), [D.uiFontTr, D.trGlyphs]), 'Atkinson Türkçe glif').toBe(true);
    expect(Object.values(await ui.fontsOk()).every(Boolean), 'fontChecks').toBe(true);
    // büyük harf dönüşümü yok (birkaç etiket), .st-led yok
    const tt = await page.evaluate(() => ['.app-bar button', '.app-brand', '.app-modes button', '.app-blackout']
      .flatMap((q) => [...document.querySelectorAll(q)].slice(0, 5).map((e) => getComputedStyle(e).textTransform)));
    expect(tt.length, 'etiket örneklendi').toBeGreaterThan(5);
    expect(tt.filter((v) => v === 'uppercase'), 'uppercase yok').toEqual([]);
    // .st-led DOM'da yok (projektör popover'ı kapalıyken ve açıkken)
    expect(await page.locator('.st-led').count(), '.st-led yok').toBe(0);
    await bar.locator('.chip-wrap button, .chip-wrap .chip').first().click().catch(() => {});
    expect(await page.locator('.st-led').count(), '.st-led yok (projektör popover açık)').toBe(0);
    await page.keyboard.press('Escape');
  }

  // K8: grup arası boşluk (önizleme grubu ↔ sütun grubu yatay)
  {
    const col = await colBox();
    const groups = await page.locator('.dv-groupview').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, r: r.x + r.width }; }));
    const gapLeft = Math.min(...groups.filter((g) => g.r <= col.x + 1).map((g) => col.x - g.r));
    expect(gapLeft, 'önizleme ↔ sütun boşluğu').toBeGreaterThanOrEqual(W.gap - W.gapTol);
    expect(gapLeft).toBeLessThanOrEqual(W.gap + W.gapTol);
  }

  // K4: şerit 96 ↔ 32, aria-expanded
  const toggle = page.locator('button.signal-strip-toggle');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect((await ui.groupBox('sinyaller')).height).toBeGreaterThanOrEqual(W.stripOpen - W.stripTol);
  expect((await ui.groupBox('sinyaller')).height).toBeLessThanOrEqual(W.stripOpen + W.stripTol);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(async () => (await ui.groupBox('sinyaller')).height).toBeLessThanOrEqual(W.stripClosed + W.stripTol);
  expect((await ui.groupBox('sinyaller')).height).toBeGreaterThanOrEqual(W.stripClosed - W.stripTol);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(async () => (await ui.groupBox('sinyaller')).height).toBeGreaterThanOrEqual(W.stripOpen - W.stripTol);

  // K7: projektör çipi
  const chip = page.locator('button.chip-projector');
  await expect(chip).toContainText(W.chipClosedText);
  const ch = (await box(chip)).height;
  expect(ch, 'çip yüksekliği').toBeGreaterThanOrEqual(W.chipHeight - W.chipTol);
  expect(ch).toBeLessThanOrEqual(W.chipHeight + W.chipTol);
  await chip.click();
  const card = page.locator('[data-panel="projektor"]');
  await expect(card).toBeVisible();
  await expect(card.locator('button.projector-blackout')).toBeVisible();
  await expect(chip).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expect(chip).toHaveAttribute('aria-expanded', 'false');

  // K9 (2/2): yalnız Kütüphane açık → yenile → segment durumu korunur, uyarı/hata yok
  // C6d (f): eski v2 kayıt {section:'library'} + varsayılanın tersi stripOpen → uyarı yok, stripOpen korunur
  await page.waitForTimeout(e2e.waits.settleMs);
  const flipped = await page.evaluate(({ wk }) => { const w = JSON.parse(localStorage.getItem(wk)); w.version = 2; w.section = 'library'; w.stripOpen = !w.stripOpen; localStorage.setItem(wk, JSON.stringify(w)); return w.stripOpen; }, { wk: W.workspaceKey });
  warnings.length = 0;
  await page.reload();
  await expect(page.locator('[data-panel="sahne"]').first()).toBeVisible();
  await page.waitForTimeout(e2e.waits.settleMs);
  expect(await page.evaluate(({ wk }) => JSON.parse(localStorage.getItem(wk)).stripOpen, { wk: W.workspaceKey }), 'stripOpen korunur').toBe(flipped);
  await expect(page.locator('#sol-panel-kutuphane')).toHaveCount(0);
  await expect(page.locator('#sol-panel-sahne')).toBeVisible();
  expect(warnings, 'yenileme sonrası uyarı').toEqual([]);

  // K5: sahne modu
  const before = { prev: await preview(), lib: await box(page.locator('#sol-panel-sahne')) };
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press('Tab');
  const sceneOn = page.locator('[data-scene-mode="1"]');
  await expect(sceneOn).toHaveCount(1);
  await expect.poll(async () => { const g = page.locator('[data-panel="sahne"]').first(); return g.evaluate((e) => { const x = e.closest('.dv-groupview') ?? e; const r = x.getBoundingClientRect(); return !x.checkVisibility() || r.width === 0 || r.height === 0; }); }, 'sütun sahne modunda gizli').toBe(true);
  // "görünmez": hidden/display:none ya da kutu 0 genişlik/yükseklik (dockview grubu 0 boyuta iner; içerik 1 px taşabilir ama grup kırpar)
  const gone = (sel) => page.locator(sel).first().evaluate((e) => { const g = e.closest('.dv-groupview') ?? e; const r = g.getBoundingClientRect(); return !g.checkVisibility() || r.width === 0 || r.height === 0; });
  await expect.poll(async () => (await preview()).width).toBeGreaterThanOrEqual(W.sceneModeMin);
  for (const sel of ['#sol-panel-sahne', '[data-panel="inspector"]', '[data-panel="sinyaller"]']) expect(await gone(sel), `${sel} sahne modunda gizli`).toBe(true);
  await expect.poll(async () => (await preview()).width).toBeGreaterThanOrEqual(W.sceneModeMin);
  await expect(chip).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(sceneOn).toHaveCount(0);
  await expect(page.locator('[data-panel="sahne"]').first()).toBeVisible();
  await expect.poll(async () => Math.abs((await preview()).width - before.prev.width)).toBeLessThanOrEqual(W.sceneModeTol);
  const after = { prev: await preview(), lib: await box(page.locator('#sol-panel-sahne')) };
  expect(Math.abs((await colBox()).width - colBase), 'çıkışta sütun genişliği geri gelir').toBeLessThanOrEqual(W.sceneModeTol + 1);
  for (const k of ['x', 'y', 'width', 'height']) {
    expect(Math.abs(after.prev[k] - before.prev[k]), `önizleme ${k} geri döndü`).toBeLessThanOrEqual(W.sceneModeTol);
    expect(Math.abs(after.lib[k] - before.lib[k]), `Sahne bölümü ${k} geri döndü`).toBeLessThanOrEqual(W.sceneModeTol);
  }
  // metin alanı odağında Tab mod değiştirmez
  await openLayer();
  const search = page.getByRole('searchbox', { name: 'Kütüphanede ara' });
  await search.focus();
  await page.keyboard.press('Tab');
  await expect(sceneOn).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(layer, 'Esc paneli kapatmaz').toBeVisible();

  // ===== F12c P1 (K1, K3, K4, K6, K7, K8): aynı açılışta Kütüphane ızgarası, Inspector grupları, palet, kısayol kartı, çekmeceler =====
  const SHOTS = '/private/tmp/claude-501/s/826280713114/scratchpad/f12c';
  const shotTo = (n) => page.screenshot({ path: `${SHOTS}/${n}.png` });
  const nodeCount = () => page.evaluate(() => Object.keys(window.studio.store.state.nodes).length);
  const libSearch = page.getByRole('searchbox', { name: 'Kütüphanede ara' });
  await openLayer();
  await page.waitForTimeout(e2e.waits.settleMs + 200); // açılış geçişi (translate/opacity) bitsin
  const chips = page.locator('.lib-chips button.chip');
  const cards = page.locator('.lib-card[role=option]');
  await expect(chips.first()).toContainText('Tümü');
  const chipN = async (i) => Number(await chips.nth(i).locator('.chip-count').textContent());
  const total = await cards.count();
  expect(total, 'kart var').toBeGreaterThan(5);
  expect(await chipN(0), 'Tümü sayısı = kart sayısı').toBe(total);
  let sum = 0;
  for (let i = 1; i < await chips.count(); i++) sum += await chipN(i);
  expect(sum, 'kategori çip toplamı = kart sayısı').toBe(total);
  // F15b2: 280 px panelde tek sütun kompakt satır: ilk iki kart alt alta, kesişmez, panel içinde
  const lw = (await box(layer.locator('.lib-grid, [role=listbox]').first())).width;
  const c0 = await box(cards.nth(0));
  const c1 = await box(cards.nth(1));
  expect(Math.abs(c0.x - c1.x), `tek sütun: kartlar aynı x'te (bölüm ${lw} px)`).toBeLessThanOrEqual(1);
  expect(c1.y, 'kartlar kesişmez').toBeGreaterThanOrEqual(c0.y + c0.height - 0.5);
  expect(c0.width, 'kart panel içinde').toBeLessThanOrEqual(281);
  for (let i = 0; i < total; i++) {
    const t = cards.nth(i).locator('.lib-thumb');
    const k = await t.locator('img, svg, .lib-thumb-ph').count();
    expect(k, `kart ${i} görsel`).toBeGreaterThan(0);
    const tb = await box(t);
    expect(tb.width > 0 && tb.height > 0, `kart ${i} önizleme boyutu`).toBe(true);
  }
  // F15b2: dar panelde hover kutusu yok (library-dock.css .lib-desc display:none); açıklama DOM'da + aria-describedby ile kalır
  const desc = cards.first().locator('.lib-desc');
  await page.mouse.move(0, 0);
  await cards.first().hover();
  await expect(desc, 'açıklama DOM\'da, metinli').toHaveText(/\S/);
  await expect(desc, 'dar panelde görsel kutu gizli').toBeHidden();
  await expect(cards.first(), 'aria-describedby açıklamaya bağlı').toHaveAttribute('aria-describedby', /library-desc-/);
  await shotTo('kutuphane');
  // çip seçimi (Işık) ve çip ∧ arama
  const lightIdx = (await chips.allTextContents()).findIndex((t) => t.includes('Işık'));
  expect(lightIdx, 'Işık çipi var').toBeGreaterThan(0);
  await chips.nth(lightIdx).click();
  await expect(chips.nth(lightIdx)).toHaveAttribute('aria-pressed', 'true');
  const lightN = await chipN(lightIdx);
  await expect(cards).toHaveCount(lightN);
  expect(lightN, 'Işık kartları tümünden az').toBeLessThan(total);
  await libSearch.fill('bloom');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText(/Bloom/i);
  await libSearch.fill('zzzyok');
  await expect(cards).toHaveCount(0);
  await libSearch.fill('');
  await chips.first().click();
  await expect(cards).toHaveCount(total);

  // K1 Inspector: nesne ekle → grup başlığı, sayaç, Temel açık / Gelişmiş kapalı, katla, yenile
  await ui.addFromLibrary('Bloom'); // ekleme sonrası bölüm Sahne'ye döner (returnToScene)
  await expect(layer, 'başarılı ekleme paneli açık bırakır').toBeVisible();
  const insp = page.locator('[data-panel="inspector"]').first();
  // parametre grupları (Temel/Gelişmiş); fx "Hedef" grubu (F19b2, ADR-0042) sayaç taşımaz, ayrıca var olmalı
  await expect(insp.locator('details.grp.st-target'), 'fx seçiliyken Hedef grubu').toHaveCount(1);
  const grps = insp.locator('details.grp:not(.st-target)');
  await expect.poll(() => grps.count()).toBeGreaterThanOrEqual(2);
  for (let i = 0; i < await grps.count(); i++) {
    const g = grps.nth(i);
    await expect(g.locator('> summary')).toHaveCount(1);
    const n = Number(await g.locator('> summary .grp-count').textContent());
    const rows = await g.evaluate((e) => [...e.children].filter((c) => c.tagName !== 'SUMMARY').length);
    expect(n, `grup ${i} sayaç = satır sayısı`).toBe(rows);
  }
  const temel = insp.locator('details.grp[data-group="temel"]');
  const gelismis = insp.locator('details.grp[data-group="gelismis"]');
  expect(await temel.evaluate((e) => e.open), 'Temel açık').toBe(true);
  expect(await gelismis.evaluate((e) => e.open), 'Gelişmiş kapalı').toBe(false);
  await page.waitForTimeout(400);
  await shotTo('inspector');
  await temel.locator('> summary').click();
  expect(await temel.evaluate((e) => e.open), 'Temel katlandı').toBe(false);
  await page.waitForTimeout(e2e.waits.settleMs);
  await page.reload();
  await expect(page.locator('[data-panel="sahne"]').first()).toBeVisible();
  const insp2 = page.locator('[data-panel="inspector"]').first();
  await ui.addFromLibrary('Bloom'); // proje yenilemede boş açılır: nesneyi yeniden ekle (katlama durumu çalışma alanında kalıcı)
  await expect(insp2.locator('details.grp[data-group="temel"]')).toHaveCount(1);
  expect(await insp2.locator('details.grp[data-group="temel"]').evaluate((e) => e.open), 'Temel kapalı kalır (yenileme)').toBe(false);
  expect(await insp2.locator('details.grp[data-group="gelismis"]').evaluate((e) => e.open), 'Gelişmiş kapalı kalır').toBe(false);

  // K6 / F15b2 K1: ⌘K paneli aç/kapat (açılış süresi), Komutlar bölümü, ekleme; Esc paneli kapatmaz
  const pal = layer;
  const sb = page.getByRole('searchbox', { name: 'Kütüphanede ara' });
  await page.evaluate(() => document.activeElement?.blur?.());
  // Açık panel + odak dışarıda: ilk ⌘K aramaya odaklanır (panel açık kalır), ikinci ⌘K kapatır
  if (await pal.isVisible()) {
    await page.keyboard.press('ControlOrMeta+K');
    await expect(pal).toBeVisible();
    await expect(sb, 'açık panelde ⌘K önce aramaya odaklanır').toBeFocused();
    await page.keyboard.press('ControlOrMeta+K');
    await expect(pal).toBeHidden();
  }
  const openMs = [];
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => {
      const dlg = document.querySelector('aside.lib-dock');
      window.__ekleMs = new Promise((res) => {
        const onKey = (e) => {
          if (!((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) return;
          window.removeEventListener('keydown', onKey, { capture: true });
          const t0 = performance.now();
          const tick = () => { if (!dlg.hidden && dlg.getBoundingClientRect().height > 0) requestAnimationFrame(() => res(performance.now() - t0)); else requestAnimationFrame(tick); };
          requestAnimationFrame(tick);
        };
        window.addEventListener('keydown', onKey, { capture: true });
      });
    });
    await page.keyboard.press('ControlOrMeta+K');
    openMs.push(await page.evaluate(() => Promise.race([window.__ekleMs, new Promise((r) => setTimeout(() => { const d = document.querySelector('aside.lib-dock'); r('TIMEOUT hidden=' + d.hidden + ' h=' + d.getBoundingClientRect().height + ' scene=' + !!document.querySelector('[data-scene-mode="1"]') + ' ae=' + document.activeElement?.tagName); }, 3000))])));
    if (typeof openMs[openMs.length - 1] === 'string') throw new Error('iter ' + i + ' ' + String(openMs[openMs.length - 1]));
    await expect(pal).toBeVisible();
    await expect(sb, '⌘K sonrası searchbox odakta').toBeFocused();
    await page.keyboard.press('ControlOrMeta+K'); // açık + odak panelde: ⌘K kapatır
    await expect(pal).toBeHidden();
  }
  const sortedMs = [...openMs].sort((x, y) => x - y);
  MEAS.eklePalMs = { all: openMs, median: sortedMs[2] };
  console.log('W1-EKLE-MEAS', JSON.stringify(MEAS.eklePalMs));
  expect(sortedMs[2], `⌘K açılış medyanı ${sortedMs[2].toFixed(1)} ms (${openMs.map((v) => v.toFixed(0))})`).toBeLessThanOrEqual(150);
  // Outliner "Ekle" düğmesi açar + searchbox odaklı
  await addBtn.click();
  await expect(pal).toBeVisible();
  await expect(sb, 'Ekle düğmesi sonrası searchbox odakta').toBeFocused();
  // Esc paneli kapatmaz: arama doluysa temizler
  await sb.fill('bloom');
  await page.keyboard.press('Escape');
  await expect(pal, 'Esc paneli kapatmaz').toBeVisible();
  expect(await sb.inputValue(), 'Esc aramayı temizler').toBe('');
  await page.keyboard.press('Tab');
  await expect(sceneOn, 'panel açıkken Tab sahne modunu açmaz').toHaveCount(0);
  const cmds = pal.locator('section.lib-commands');
  await expect(cmds, 'boş aramada Komutlar gizli').toBeHidden();
  await sb.fill('kurulum');
  await expect(cmds).toBeVisible();
  await expect(cmds.locator('.pal-item[role=option]').first()).toBeVisible();
  await sb.fill('bloom');
  await expect(page.getByRole('option').filter({ hasText: /Bloom/i }).first()).toBeVisible();
  await page.waitForTimeout(400);
  await shotTo('palet');
  await sb.fill('');
  await expect(cmds).toBeHidden();
  const n0 = await nodeCount();
  await ui.addFromLibrary('Bloom');
  await expect.poll(nodeCount).toBe(n0 + 1);
  await expect(pal, 'ekleme paneli açık bırakır').toBeVisible();

  // F15b2 K2/K3/K4: yerleşim, taraf, ray aç/kapa, kalıcılık
  {
    const pw = (await box(pal)).width;
    expect(Math.abs(pw - 280), `panel genişliği ${pw}`).toBeLessThanOrEqual(1);
    const stg = await box(page.locator('.vp-stage'));
    const pb = await box(pal);
    expect(pb.x + pb.width <= stg.x + 0.5 || stg.x + stg.width <= pb.x + 0.5, 'panel ve .vp-stage kesişmez').toBe(true);
    const sceneBox = await box(page.locator('[data-panel="sahne"]').first());
    const sceneRight = sceneBox.x > stg.x;
    await expect(pal, 'Sahne sağdayken panel solda').toHaveAttribute('data-side', sceneRight ? 'left' : 'right');
    const rail = page.locator('button.lib-dock-rail');
    await expect(rail).toHaveAttribute('aria-expanded', 'true');
    const wOpen = (await box(page.locator('.vp-stage'))).width;
    await rail.click();
    await expect(pal).toBeHidden();
    await expect(rail, 'kapalıyken ray görünür').toBeVisible();
    await expect(rail).toHaveAttribute('aria-expanded', 'false');
    await expect.poll(async () => (await box(page.locator('.vp-stage'))).width, { message: 'kapatınca önizleme genişler' }).toBeGreaterThanOrEqual(wOpen + pw - 2);
    MEAS.libDock = { panelW: pw, stageOpen: wOpen, stageClosed: (await box(page.locator('.vp-stage'))).width, side: sceneRight ? 'left' : 'right' };
    console.log('F15B2-DOCK-MEAS', JSON.stringify(MEAS.libDock));
    await page.waitForTimeout(e2e.waits.settleMs);
    await page.reload();
    await expect(page.locator('[data-panel="sahne"]').first()).toBeVisible();
    await expect(pal, 'kapalı durum yenilemede kalır').toBeHidden();
    await page.locator('button.lib-dock-rail').click();
    await expect(pal).toBeVisible();
    await page.waitForTimeout(e2e.waits.settleMs);
    await page.reload();
    await expect(page.locator('[data-panel="sahne"]').first()).toBeVisible();
    await expect(pal, 'açık durum yenilemede kalır').toBeVisible();
    // K5: Canlı'da panel + ray gizli, ⌘K etkisiz
    await page.getByRole('button', { name: 'Canlı', exact: true }).click();
    await expect(page.locator('[data-scene-mode="1"]')).toHaveCount(1);
    await expect(pal, "Canlı'da panel gizli").toBeHidden();
    await expect(page.locator('button.lib-dock-rail'), "Canlı'da ray gizli").toBeHidden();
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('ControlOrMeta+K');
    await expect(pal, "Canlı'da ⌘K etkisiz").toBeHidden();
    await page.keyboard.press('Tab'); // Canlı'dan çık
    await expect(page.locator('[data-scene-mode="1"]')).toHaveCount(0);
    await expect(pal, 'Canlı sonrası panel geri gelir').toBeVisible();
  }

  // K7 kısayol kartı
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press('?');
  const sc = page.locator('dialog.shortcuts-card[open]');
  await expect(sc).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(sc).toHaveCount(0);
  await openLayer();
  await sb.focus();
  await sb.fill('');
  await page.keyboard.press('?');
  await expect(sc, 'metin alanında ? kartı açmaz').toHaveCount(0);
  expect(await sb.inputValue()).toBe('?');
  await sb.fill('');

  // K8 çekmeceler
  const settle = () => page.waitForTimeout(600);
  const drawer = async (openBtn, dlg, widthCheck, name) => {
    await page.evaluate(() => document.activeElement?.blur?.());
    await openBtn.click();
    await expect(dlg).toHaveJSProperty('open', true);
    await settle();
    const r = await dlg.evaluate((d) => { const b = d.getBoundingClientRect(); return { right: b.right, height: b.height, width: b.width }; });
    expect(Math.abs(r.right - 1440), `${name} sağ kenar ${r.right}`).toBeLessThanOrEqual(1);
    expect(Math.abs(r.height - 900), `${name} yükseklik ${r.height}`).toBeLessThanOrEqual(1);
    widthCheck(r.width);
    if (name === 'Ayarlar') { await page.waitForTimeout(400); await shotTo('ayarlar-cekmece'); }
    await page.mouse.click(100, 450);
    await expect(dlg, `${name} backdrop kapatır`).toHaveJSProperty('open', false);
    await expect(openBtn, `${name} odak açan düğmede`).toBeFocused();
    await openBtn.click();
    await expect(dlg).toHaveJSProperty('open', true);
    await page.keyboard.press('Escape');
    await expect(dlg, `${name} Esc kapatır`).toHaveJSProperty('open', false);
    await expect(openBtn, `${name} Esc sonrası odak`).toBeFocused();
  };
  await drawer(page.locator('.app-settings'), page.locator('dialog.vz-dialog'), (w) => expect(Math.abs(w - 380), `Ayarlar genişlik ${w}`).toBeLessThanOrEqual(2), 'Ayarlar');
  await drawer(page.locator('.app-setup'), page.locator('dialog.su-dialog'), (w) => expect(w, `Kurulum genişlik ${w}`).toBeLessThanOrEqual(440), 'Kurulum');

  expect(warnings, 'uyarı').toEqual([]);
  expect(s.errors, 'konsol hatası').toEqual([]);
  await s.shot('workspace-w1', 'control');
});
