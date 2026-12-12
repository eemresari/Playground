// F8b1 önizleme e2e (T31): E103 görünümler/tint/kamera tabanı/ayna/projektör eşitliği (K30-K34, K42, K15) ve E109 F8b1 kısmı (K41).
// Yalnız Chromium (faz Electron'a dokunmadı). Okuma window.studio.test.{preview,overlay,vision}; DOM: .vp-views/.vp-view/.vp-mirror.
import { test, expect } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { P, VIEWS, KEY, openPreview, viewOf, viewBtn, pressedViews, blurAll } from './helpers/preview.js';

test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'chromium', 'F8b1 e2e yalnız Chromium'); });
test.use({ fakeCamera: 'body' });

test.describe('E103 önizleme görünümleri', () => {
  test('E103 açılış Düzenle (varsayılan); 1-5 tuşları ve düğmeler görünümü değiştirir; role=group, tam biri pressed; düzenlenebilir alanda tuş etkisiz (K30)', async ({ studio }) => {
    const s = await openPreview(studio);
    expect(await viewOf(s), 'açılış görünümü').toBe(P.defaultView);
    expect(P.defaultView).toBe('edit');
    // K6 (F14b B4a): araç çubuğu panelin ÜSTÜNDE sabit yükseklikte, sahne hemen altında, canvas'a binmez
    const stage = await s.page.locator('.vp-stage').boundingBox();
    const bar = await s.page.locator('.vp-toolbar').boundingBox();
    expect(stage && bar, 'sahne ve araç çubuğu görünür').toBeTruthy();
    expect(Math.abs(bar.height - e2e.workspace.toolbarHeight), `araç çubuğu yüksekliği ${bar.height}`).toBeLessThanOrEqual(e2e.workspace.toolbarHeightTol);
    expect(Math.abs(stage.y - (bar.y + bar.height)), 'sahne çubuğun hemen altında').toBeLessThanOrEqual(e2e.workspace.toolbarHeightTol);
    expect(Math.abs(bar.width - stage.width), 'çubuk panel genişliğinde').toBeLessThanOrEqual(e2e.workspace.toolbarCenterTol);
    await expect(s.page.getByRole('toolbar', { name: 'Önizleme araçları' })).toBeVisible();
    const grp = s.page.locator('.vp-views');
    await expect(grp).toHaveAttribute('role', 'group');
    await expect(grp).toHaveAttribute('aria-label', 'Önizleme görünümü');
    expect(await pressedViews(s), 'açılışta tam biri pressed').toEqual([P.defaultView]);
    await blurAll(s);
    for (const v of VIEWS) {
      await s.page.keyboard.press(KEY(v));
      await expect.poll(() => viewOf(s), { message: `tuş ${KEY(v)}` }).toBe(v);
      expect(await pressedViews(s)).toEqual([v]);
    }
    for (const v of VIEWS) {
      await viewBtn(s, v).click();
      expect(await viewOf(s), `düğme ${v}`).toBe(v);
      expect(await pressedViews(s)).toEqual([v]);
    }
    // metin alanı odakta: tuş etkisiz (Kütüphane arama kutusu)
    await viewBtn(s, 'output').click();
    await s.page.locator('.sol-seg').getByRole('button', { name: 'Kütüphane' }).click();
    const box = s.page.getByRole('searchbox', { name: 'Kütüphanede ara' });
    await box.focus();
    await s.page.keyboard.press(KEY('mask'));
    expect(await viewOf(s), 'arama kutusunda 2 tuşu görünümü değiştirmemeli').toBe('output');
    expect(await box.inputValue()).toBe(KEY('mask'));
    await s.page.locator('.sol-seg').getByRole('button', { name: 'Sahne', exact: true }).click(); // segment: Sahne bölümüne dön
    // diyalog açıkken tuş etkisiz
    await blurAll(s);
    await s.page.locator('.app-settings').click();
    expect(await s.page.locator('dialog.vz-dialog').evaluate((d) => d.open)).toBe(true);
    await s.page.keyboard.press(KEY('mask'));
    expect(await viewOf(s), 'Ayarlar açıkken 2 etkisiz').toBe('output');
    await s.page.keyboard.press('Escape');
    expect(await s.page.locator('dialog.vz-dialog').evaluate((d) => d.open), 'Esc kapattı').toBe(false);
    await blurAll(s);
    await s.page.keyboard.press(KEY('mask'));
    await expect.poll(() => viewOf(s), { message: 'Esc sonrası 2 yine çalışır' }).toBe('mask');
  });

});

