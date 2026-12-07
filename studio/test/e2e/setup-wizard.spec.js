// F8b2 Kurulum sihirbazı e2e (T33): E105 (K45-K52, K57) ve E109 F8b2 kısmı (K56). Yalnız Chromium; kamera: sahte gövde videosu.
import { test, expect, waitReady } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { pollUntil } from './helpers/vision.js';
import { recordMetric } from './helpers/metrics.js';
import { openPreview } from './helpers/preview.js';
import { SU, openBtn, dialog, stepBtn, nav, body, wst, camStatus, settingsOf, histOf, openWizard } from './helpers/setup-wizard.js';

test.use({ fakeCamera: 'body' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'chromium', 'F8b2 e2e yalnız Chromium'); });

test.describe('E105 Kurulum sihirbazı', () => {
  test('E105 çerçeve: düğme → dialog, 3 adım sırası, Geri/Atla/İleri, Esc + odak, kısayollar etkisiz, yasak metin yok, teknik kabuk yok, açılış durumu değiştirmez (K45, K52, K57)', async ({ studio }) => {
    const s = await openPreview(studio);
    expect(await s.page.locator('.tech-shell, [data-tech-shell]').count(), 'teknik kabuk DOM\'da yok (K52)').toBe(0);
    const cam0 = await camStatus(s);
    const proj0 = await s.page.evaluate(() => window.studio.projector.connected);
    const hist0 = await histOf(s);
    await expect(openBtn(s)).toHaveCount(1);
    await openBtn(s).click();
    await expect(dialog(s)).toBeVisible();
    expect(await dialog(s).evaluate((d) => d.getAttribute('role') ?? d.tagName)).toMatch(/dialog/i);
    const ids = await s.page.locator('.su-step').evaluateAll((els) => els.map((e) => e.dataset.step));
    expect(ids, 'tam 3 adım, sıra').toEqual(SU.steps);
    expect(await s.page.locator('.su-step[aria-current=step]').count(), 'aria-current tek').toBe(1);
    // ilk adım: Geri disabled; son adım: İleri disabled
    expect((await wst(s)).step).toBe('kamera');
    await expect(nav(s, 'back')).toBeDisabled();
    await nav(s, 'next').click();
    await expect(stepBtn(s, 'projektor')).toHaveAttribute('aria-current', 'step');
    await nav(s, 'skip').click();
    await expect(stepBtn(s, 'kalibrasyon')).toHaveAttribute('aria-current', 'step');
    await expect(nav(s, 'next')).toBeDisabled();
    await nav(s, 'back').click();
    await expect(stepBtn(s, 'projektor')).toHaveAttribute('aria-current', 'step');
    // yasak metin
    const text = await dialog(s).innerText();
    for (const re of SU.forbiddenText) expect(text, `${re} dialogda olmamalı`).not.toMatch(re);
    expect(await s.page.locator('.su-dialog [data-action*=export], .su-dialog [data-action*=import]').count()).toBe(0);
    // açıkken kısayollar etkisiz: 1..4, Space, R
    const view0 = await s.page.evaluate(() => window.studio.test.preview.view());
    for (const k of ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Space', 'KeyR']) await s.page.keyboard.press(k);
    expect(await s.page.evaluate(() => window.studio.test.preview.view()), 'açıkken 1-4 etkisiz').toBe(view0);
    expect(await wst(s)).toMatchObject({ open: true });
    // açılış durumu değiştirmedi
    expect(await camStatus(s), 'açılış kamerayı açmaz').toBe(cam0);
    expect(await s.page.evaluate(() => window.studio.projector.connected)).toBe(proj0);
    expect((await wst(s)).patternActive).toBe(false);
    // Esc kapatır, odak düğmeye döner
    await s.page.keyboard.press('Escape');
    await expect(dialog(s)).toBeHidden();
    expect((await wst(s)).open).toBe(false);
    expect(await s.page.evaluate(() => document.activeElement?.classList.contains('app-setup')), 'odak Kurulum düğmesine döner').toBe(true);
    expect(await histOf(s), 'sihirbaz geçmişe yazmaz').toBe(hist0);
  });

  test('E105 kamera adımı: açılışta off, aygıt satırı = devices(), seçim → running ≤ 5 s, önizleme pikseli > 0, kimlik kalıcı + yenilemede seçili (K46)', async ({ studio }, ti) => {
    const s = await openPreview(studio);
    expect(await camStatus(s)).toBe('off');
    await openWizard(s, 'kamera');
    expect(await camStatus(s), 'sihirbaz kamerayı açmaz (K19)').toBe('off');
    await expect(s.page.locator('[data-step-body=kamera] .su-badge[data-role=status]')).toHaveAttribute('data-state', 'off');
    const devs = await s.page.evaluate(async () => (await window.studio.inputs.camera.devices()).map((d) => d.deviceId));
    expect(devs.length, 'sahte kamera aygıtı').toBeGreaterThan(0);
    const rows = s.page.locator('.su-device[data-device-id]');
    await expect(rows).toHaveCount(devs.length);
    const id = devs[0];
    const t0 = Date.now();
    await s.page.locator(`.su-device[data-device-id="${id}"]`).click();
    const r = await pollUntil(s.page, () => window.studio.inputs.camera.status === 'running', null, { timeoutMs: SU.cameraRunningMs });
    const ms = Date.now() - t0;
    expect(r.value, `kamera running olmadı (${await camStatus(s)}; ${await s.page.evaluate(() => window.studio.inputs.camera.error)})`).toBeTruthy();
    await expect(s.page.locator('[data-step-body=kamera] .su-badge[data-role=status]')).toHaveAttribute('data-state', 'running');
    // önizleme canvas'ı: piksel > 0
    const lit = await pollUntil(s.page, () => {
      const c = document.querySelector('canvas.su-view[data-role=preview]');
      if (!c || !c.width) return false;
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 0) n++;
      return n;
    }, null, { timeoutMs: 5_000 });
    expect(lit.value, 'kamera önizleme canvas\'ı boş').toBeGreaterThanOrEqual(SU.previewLitMin);
    await s.page.locator('canvas.su-view[data-role=preview]').screenshot({ path: ti.outputPath('e105-kamera-onizleme.png') });
    await s.shot('e105-kamera-adimi', 'control').catch(() => {});
    recordMetric('chromium.E105.camera', { runningMs: ms, previewLit: lit.value });
    const saved = await settingsOf(s);
    expect(saved?.camera?.deviceId, `kayıt ${JSON.stringify(saved)}`).toBe(id);
    await s.page.reload();
    await waitReady(s.page);
    await openWizard(s, 'kamera');
    await expect(s.page.locator(`.su-device[data-device-id="${id}"]`)).toHaveAttribute('aria-checked', 'true');
    expect(await camStatus(s), 'yenileme sonrası kamera kapalı').toBe('off');
  });

});

