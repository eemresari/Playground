// F12b çalışma alanı v2 e2e'si (docs/phases/F12b-plan.md): W1 tek açılışta K1-K5, K7, K8, K9. K6 preview.spec E103'te.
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
  expect(warnings, 'uyarı').toEqual([]);
  expect(s.errors, 'konsol hatası').toEqual([]);
  await s.shot('workspace-w1', 'control');
});
