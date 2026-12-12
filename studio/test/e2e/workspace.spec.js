// Çalışma alanı v2 e2e'si: W1 tek açılışta F12b K1-K5, K7, K8, K9 (docs/phases/F12b-plan.md; K6 preview.spec E103'te)
// ve F12c P1 K1, K3, K4, K6, K7, K8 (docs/phases/F12c-plan.md: Inspector grupları, Kütüphane v2, palet, kısayol kartı, çekmece).
// Yalnız Chromium. Sayılar e2e.config.js `workspace`. Sürüm-1 kayıtlar yalnız ilk yüklemede tohumlanır (yenilemede ezilmesin).
import { test, expect } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { openUi, uiOf } from './helpers/ui-flows.js';

const W = e2e.workspace;

test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'chromium', 'F12b W1 yalnız Chromium'); });

test('W1 çalışma alanı: rail, bölümler, şerit, sahne modu, projektör çipi, yoğunluk, sürüm-1 kayıt + yenileme', async ({ studio }) => {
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
  const rail = page.locator('nav.rail');
  const railBtn = (name) => rail.getByRole('button', { name, exact: true });
  const box = async (loc) => { const b = await loc.boundingBox(); expect(b, 'kutu görünür').toBeTruthy(); return b; };
  const preview = () => box(page.locator('[data-panel="onizleme"]').first());

  // K9 (1/2): sürüm-1 kayıt → varsayılan düzen, uyarı/hata yok
  expect(warnings, 'sürüm-1 kayıt uyarı vermemeli').toEqual([]);
  expect(s.errors, 'konsol hatası').toEqual([]);

  // K1: rail
  expect((await box(rail)).width).toBeGreaterThanOrEqual(W.railWidth - W.railTol);
  expect((await box(rail)).width).toBeLessThanOrEqual(W.railWidth + W.railTol);
  for (const n of W.railButtons) await expect(railBtn(n), n).toBeVisible();
  await expect(railBtn('Sahne')).toHaveAttribute('aria-pressed', 'true'); // K2: varsayılan yalnız Sahne
  await expect(railBtn('Kütüphane')).toHaveAttribute('aria-pressed', 'false');
  await expect(railBtn('Vision')).toHaveAttribute('aria-pressed', 'false');
  await railBtn('Kütüphane').click();
  await expect(railBtn('Kütüphane')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#sol-panel-kutuphane')).toBeVisible();
  await railBtn('Kütüphane').click();
  await expect(railBtn('Kütüphane')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#sol-panel-kutuphane')).toBeHidden();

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
    await bar.getByRole('button', { name: 'Canlı', exact: true }).click();
    await expect(page.locator('[data-scene-mode="1"]')).toHaveCount(1);
    await expect.poll(async () => (await preview()).width).toBeGreaterThanOrEqual(W.sceneModeMin);
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('Tab');
    await expect(page.locator('[data-scene-mode="1"]')).toHaveCount(0);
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
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('Tab');
    await expect(page.locator('[data-scene-mode="1"]')).toHaveCount(0);
    // Kurulum → sihirbaz diyaloğu açılır, Esc kapatır
    await bar.getByRole('button', { name: 'Kurulum', exact: true }).click();
    await expect(page.getByRole('dialog').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // font: Türkçe glifler yüklü
    expect(await page.evaluate(([f, g]) => document.fonts.check(f, g), [D.uiFontTr, D.trGlyphs]), 'Atkinson Türkçe glif').toBe(true);
    expect(Object.values(await ui.fontsOk()).every(Boolean), 'fontChecks').toBe(true);
    // büyük harf dönüşümü yok (birkaç etiket), .st-led yok
    const tt = await page.evaluate(() => ['.app-bar button', '.app-brand', 'nav.rail button', '.app-modes button', '.app-blackout']
      .flatMap((q) => [...document.querySelectorAll(q)].slice(0, 5).map((e) => getComputedStyle(e).textTransform)));
    expect(tt.length, 'etiket örneklendi').toBeGreaterThan(5);
    expect(tt.filter((v) => v === 'uppercase'), 'uppercase yok').toEqual([]);
    // .st-led DOM'da yok (projektör popover'ı kapalıyken ve açıkken)
    expect(await page.locator('.st-led').count(), '.st-led yok').toBe(0);
    await bar.locator('.chip-wrap button, .chip-wrap .chip').first().click().catch(() => {});
    expect(await page.locator('.st-led').count(), '.st-led yok (projektör popover açık)').toBe(0);
    await page.keyboard.press('Escape');
  }

  // K8: grup arası boşluk (sol grup ile önizleme grubu yatay)
  const left = await ui.groupBox('sahne');
  // önizleme paneli `renderer: always` (içerik dock grubunun dışında): sol grubun sağındaki en yakın `.dv-groupview` alınır
  const groups = await page.locator('.dv-groupview').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, r: r.x + r.width }; }));
  const gapRight = Math.min(...groups.filter((g) => g.x >= left.x + left.width - 1).map((g) => g.x - (left.x + left.width)));
  expect(gapRight, 'sol grup ↔ komşu grup boşluğu').toBeGreaterThanOrEqual(W.gap - W.gapTol);
  expect(gapRight).toBeLessThanOrEqual(W.gap + W.gapTol);

  // K2: Sahne + Kütüphane yan yana, kesişmez, Kütüphane sağda
  await page.waitForTimeout(e2e.waits.settleMs);
  const sceneOnlyPreview = (await preview()).width;
  await railBtn('Kütüphane').click();
  await expect(page.locator('#sol-panel-kutuphane')).toBeVisible();
  const a = await box(page.locator('#sol-panel-sahne'));
  const b = await box(page.locator('#sol-panel-kutuphane'));
  expect(b.x, 'Kütüphane Sahne\'nin sağında').toBeGreaterThanOrEqual(a.x + a.width - 1);

  // K3: üçü kapalı → önizleme ≥ 1050; yalnız Sahne açıkken ≈ 244 dar
  for (const n of ['Sahne', 'Kütüphane', 'Vision']) {
    if ((await railBtn(n).getAttribute('aria-pressed')) === 'true') await railBtn(n).click();
    await expect(railBtn(n)).toHaveAttribute('aria-pressed', 'false');
  }
  await page.waitForTimeout(e2e.waits.settleMs);
  const closedW = (await preview()).width;
  expect(closedW, 'üç bölüm kapalı: önizleme genişliği').toBeGreaterThanOrEqual(W.previewClosedMin);
  expect(closedW - sceneOnlyPreview, 'Sahne açıkken önizleme ≈ 244 px dar').toBeGreaterThanOrEqual(244 - 8);
  expect(closedW - sceneOnlyPreview).toBeLessThanOrEqual(244 + 8);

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

  // K9 (2/2): yalnız Kütüphane açık → yenile → rail durumu korunur, uyarı/hata yok
  await railBtn('Kütüphane').click();
  await expect(railBtn('Kütüphane')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(e2e.waits.settleMs);
  await page.reload();
  await expect(rail).toBeVisible();
  await expect(railBtn('Kütüphane')).toHaveAttribute('aria-pressed', 'true');
  await expect(railBtn('Sahne')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#sol-panel-kutuphane')).toBeVisible();
  expect(warnings, 'yenileme sonrası uyarı').toEqual([]);

  // K5: sahne modu
  const before = { prev: await preview(), lib: await box(page.locator('#sol-panel-kutuphane')) };
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press('Tab');
  const sceneOn = page.locator('[data-scene-mode="1"]');
  await expect(sceneOn).toHaveCount(1);
  await expect(rail).toBeHidden();
  // "görünmez": hidden/display:none ya da kutu 0 genişlik/yükseklik (dockview grubu 0 boyuta iner; içerik 1 px taşabilir ama grup kırpar)
  const gone = (sel) => page.locator(sel).first().evaluate((e) => { const g = e.closest('.dv-groupview') ?? e; const r = g.getBoundingClientRect(); return !g.checkVisibility() || r.width === 0 || r.height === 0; });
  await expect.poll(async () => (await preview()).width).toBeGreaterThanOrEqual(W.sceneModeMin);
  for (const sel of ['#sol-panel-kutuphane', '[data-panel="inspector"]', '[data-panel="sinyaller"]']) expect(await gone(sel), `${sel} sahne modunda gizli`).toBe(true);
  await expect.poll(async () => (await preview()).width).toBeGreaterThanOrEqual(W.sceneModeMin);
  await expect(chip).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(sceneOn).toHaveCount(0);
  await expect(rail).toBeVisible();
  await expect.poll(async () => Math.abs((await preview()).width - before.prev.width)).toBeLessThanOrEqual(W.sceneModeTol);
  const after = { prev: await preview(), lib: await box(page.locator('#sol-panel-kutuphane')) };
  for (const k of ['x', 'y', 'width', 'height']) {
    expect(Math.abs(after.prev[k] - before.prev[k]), `önizleme ${k} geri döndü`).toBeLessThanOrEqual(W.sceneModeTol);
    expect(Math.abs(after.lib[k] - before.lib[k]), `Kütüphane ${k} geri döndü`).toBeLessThanOrEqual(W.sceneModeTol);
  }
  // metin alanı odağında Tab mod değiştirmez
  const search = page.getByRole('searchbox', { name: 'Kütüphanede ara' });
  await search.focus();
  await page.keyboard.press('Tab');
  await expect(sceneOn).toHaveCount(0);

  // ===== F12c P1 (K1, K3, K4, K6, K7, K8): aynı açılışta Kütüphane ızgarası, Inspector grupları, palet, kısayol kartı, çekmeceler =====
  const SHOTS = '/private/tmp/claude-501/s/826280713114/scratchpad/f12c';
  const shotTo = (n) => page.screenshot({ path: `${SHOTS}/${n}.png` });
  const nodeCount = () => page.evaluate(() => Object.keys(window.studio.store.state.nodes).length);
  const libSearch = page.getByRole('searchbox', { name: 'Kütüphanede ara' });
  await expect(page.locator('#sol-panel-kutuphane')).toBeVisible();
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
  // ilk iki kart aynı satırda (kütüphane bölümü 292 px)
  const lw = (await box(page.locator('#sol-panel-kutuphane'))).width;
  const c0 = await box(cards.nth(0));
  const c1 = await box(cards.nth(1));
  expect(Math.abs(c0.y - c1.y), `ilk iki kart aynı satırda (bölüm ${lw} px)`).toBeLessThanOrEqual(1);
  expect(c1.x, 'kartlar kesişmez').toBeGreaterThanOrEqual(c0.x + c0.width - 0.5);
  for (let i = 0; i < total; i++) {
    const t = cards.nth(i).locator('.lib-thumb');
    const k = await t.locator('img, svg, .lib-thumb-ph').count();
    expect(k, `kart ${i} görsel`).toBeGreaterThan(0);
    const tb = await box(t);
    expect(tb.width > 0 && tb.height > 0, `kart ${i} önizleme boyutu`).toBe(true);
  }
  // hover → açıklama
  const desc = cards.first().locator('.lib-desc');
  await page.mouse.move(0, 0);
  await cards.first().hover();
  await expect.poll(() => desc.evaluate((e) => Number(getComputedStyle(e).opacity)), { timeout: 300 }).toBeGreaterThan(0);
  await expect(desc).toBeVisible();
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
  await ui.addFromLibrary('Bloom');
  await libSearch.fill('');
  const insp = page.locator('[data-panel="inspector"]').first();
  const grps = insp.locator('details.grp');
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
  await expect(rail).toBeVisible();
  const insp2 = page.locator('[data-panel="inspector"]').first();
  await ui.addFromLibrary('Bloom'); // proje yenilemede boş açılır: nesneyi yeniden ekle (katlama durumu çalışma alanında kalıcı)
  await expect(insp2.locator('details.grp[data-group="temel"]')).toHaveCount(1);
  expect(await insp2.locator('details.grp[data-group="temel"]').evaluate((e) => e.open), 'Temel kapalı kalır (yenileme)').toBe(false);
  expect(await insp2.locator('details.grp[data-group="gelismis"]').evaluate((e) => e.open), 'Gelişmiş kapalı kalır').toBe(false);

  // K6 Palet
  const pal = page.locator('dialog.palette[open]');
  await page.locator('#sol-panel-kutuphane').waitFor({ state: 'visible' }).catch(() => {});
  if ((await railBtn('Kütüphane').getAttribute('aria-pressed')) !== 'true') await railBtn('Kütüphane').click();
  const sb = page.getByRole('searchbox', { name: 'Kütüphanede ara' });
  await sb.focus();
  await page.keyboard.press('ControlOrMeta+K');
  await expect(pal).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(pal).toHaveCount(0);
  await expect(sb, 'Esc sonrası odak önceki öğede').toBeFocused();
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press('ControlOrMeta+K');
  await expect(pal).toHaveCount(1);
  await page.keyboard.press('Tab');
  await expect(sceneOn, 'palet açıkken Tab sahne modunu açmaz').toHaveCount(0);
  await pal.locator('input').focus();
  await page.keyboard.type('bloom');
  const items = pal.locator('.pal-item');
  await expect(items.first()).toContainText(/Bloom/i);
  await page.waitForTimeout(400);
  await shotTo('palet');
  const n0 = await nodeCount();
  await page.keyboard.press('Enter');
  await expect(pal).toHaveCount(0);
  await expect.poll(nodeCount).toBe(n0 + 1);
  if ((await railBtn('Kütüphane').getAttribute('aria-pressed')) === 'true') await railBtn('Kütüphane').click();
  await expect(railBtn('Kütüphane')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('ControlOrMeta+K');
  await expect(pal).toHaveCount(1);
  await page.keyboard.type('Kütüphane');
  await expect(items.first()).toContainText(/Kütüphane/);
  await page.keyboard.press('Enter');
  await expect(pal).toHaveCount(0);
  await expect(railBtn('Kütüphane'), 'Kütüphane komutu rail düğmesini açar').toHaveAttribute('aria-pressed', 'true');

  // K7 kısayol kartı
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press('?');
  const sc = page.locator('dialog.shortcuts-card[open]');
  await expect(sc).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(sc).toHaveCount(0);
  await sb.focus().catch(() => {});
  if (await sb.isVisible()) {
    await sb.fill('');
    await page.keyboard.press('?');
    await expect(sc, 'metin alanında ? kartı açmaz').toHaveCount(0);
    expect(await sb.inputValue()).toBe('?');
    await sb.fill('');
  }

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
