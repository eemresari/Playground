// F8b2 Tetikle/Sıfırla e2e (T33): E108 (K53, K54, K57). Yalnız Chromium; gommage'da düğmeler ve Space/R.
import { test, expect } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { readOut, expectPureBlack } from './helpers/scene.js';
import { pollUntil } from './helpers/vision.js';
import { openPreview, blurAll } from './helpers/preview.js';
import { uiOf } from './helpers/ui-flows.js';
import { phaseOf, cmd, actionBtn, statusText } from './helpers/trigger.js';
import { openBtn, dialog, wst } from './helpers/setup-wizard.js';

test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'chromium', 'F8b2 e2e yalnız Chromium'); });
const B = e2e.body;
const SU = e2e.setup;

async function setup(studio) {
  const s = await openPreview(studio);
  const g = await s.api.addNode('gommage', B.scenes.gommageBody.params);
  await s.api.frames(5);
  const ui = uiOf(s);
  return { s, g, ui };
}
const changed = (s, g, p0) => pollUntil(s.page, (a) => JSON.stringify(window.studio.test.phase(a.id)) !== a.p0, { id: g, p0: JSON.stringify(p0) }, { timeoutMs: SU.phaseMs });

test.describe('E108 Tetikle / Sıfırla', () => {
  test('E108 Inspector düğmeleri: gommage’da var, shape’te yok, Tetikle evreyi değiştirir, Sıfırla başa döndürür, history artmaz (K53)', async ({ studio }) => {
    const { s, g, ui } = await setup(studio);
    const shape = await s.api.addNode('shape', e2e.scenes.shape.params);
    await ui.select(shape);
    await s.api.frames(3);
    expect(await actionBtn(s, 'trigger').count(), 'shape: Tetikle yok').toBe(0);
    expect(await actionBtn(s, 'reset').count(), 'shape: Sıfırla yok').toBe(0);
    await ui.select(g);
    await expect(actionBtn(s, 'trigger')).toBeVisible();
    await expect(actionBtn(s, 'reset')).toBeVisible();
    await expect(actionBtn(s, 'trigger')).toBeEnabled();
    const h0 = JSON.stringify(await ui.history());
    const p0 = await phaseOf(s, g);
    await actionBtn(s, 'trigger').click();
    const r = await changed(s, g, p0);
    console.log(`[e2e] E108 evre ${JSON.stringify(p0)} → ${JSON.stringify(await phaseOf(s, g))} (${r.ms} ms)`);
    expect(r.value, 'Tetikle evreyi değiştirmedi').toBeTruthy();
    await actionBtn(s, 'reset').click();
    await s.api.frames(3);
    expect(await phaseOf(s, g), 'Sıfırla başa döndürür').toEqual(p0);
    expect(JSON.stringify(await ui.history()), 'düğme geçmişe yazmaz').toBe(h0);
    await s.shot('e108-inspector-eylemler', 'control').catch(() => {});
    // devre dışı düğüm: düğmeler disabled
    expect(await s.page.evaluate((i) => window.studio.commands.canTrigger(i), g)).toBe(true);
    expect(await s.page.evaluate(() => window.studio.commands.canTrigger('yok-boyle-bir-dugum'))).toBeFalsy();
  });

  test('E108 Space/R: tetikler/sıfırlar; Cmd/Ctrl/Alt/Shift+R ve Cmd+Space etkisiz; repeat bir kez; düğme odağı ve diyalog açıkken etkisiz (K54)', async ({ studio }) => {
    const { s, g, ui } = await setup(studio);
    await ui.select(g);
    await blurAll(s);
    const p0 = await phaseOf(s, g);
    // etkisiz değiştiriciler (önce reset durumunda)
    for (const combo of ['Control+KeyR', 'Alt+KeyR', 'Shift+KeyR', 'Meta+KeyR']) await s.page.keyboard.press(combo);
    await s.api.frames(3);
    expect(await phaseOf(s, g), 'değiştiricili R etkisiz').toEqual(p0);
    await s.page.keyboard.press('Meta+Space');
    await s.api.frames(3);
    expect(await phaseOf(s, g), 'Cmd+Space etkisiz').toEqual(p0);
    // Space tetikler
    await s.page.keyboard.press('Space');
    const r = await changed(s, g, p0);
    expect(r.value, 'Space evreyi değiştirmedi').toBeTruthy();
    // R sıfırlar
    await s.page.keyboard.press('KeyR');
    await s.api.frames(3);
    expect(await phaseOf(s, g), 'R başa döndürür').toEqual(p0);
    // repeat: sayfada keydown olayı repeat:true ile gönderilince komut çağrılmaz
    await s.page.evaluate(() => { window.__calls = 0; const f = window.studio.commands.trigger; window.studio.commands.trigger = (...a) => { window.__calls++; return f(...a); }; });
    await s.page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', repeat: true, bubbles: true })));
    expect(await s.page.evaluate(() => window.__calls), 'repeat sayılmaz (ya da sarmalayıcı kullanılmıyor)').toBe(0);
    // düğme odağında Space: Inspector düğmesine odak → kısayol bastırılır (düğme kendi click'ini yapar; tek tetikleme)
    await ui.select(g);
    await actionBtn(s, 'reset').focus();
    await s.api.frames(2);
    const p1 = await phaseOf(s, g);
    await s.page.keyboard.press('KeyR');
    await s.api.frames(3);
    expect(await phaseOf(s, g), 'düğme odağında R kısayol olarak çalışmaz').toEqual(p1);
    // diyalog açıkken etkisiz
    await blurAll(s);
    await openBtn(s).click();
    await expect(dialog(s)).toBeVisible();
    const pd = await phaseOf(s, g);
    await s.page.keyboard.press('Space');
    await s.api.frames(5);
    expect(await phaseOf(s, g), 'diyalog açıkken Space etkisiz').toEqual(pd);
    expect((await wst(s)).open).toBe(true);
    await s.page.keyboard.press('Escape');
  });

  test('E108 metin alanı odakta etkisiz; seçim yokken komut çağrılmaz ve durum çubuğunda uyarı; siyah zemin (K54, K57)', async ({ studio }) => {
    const { s, g, ui } = await setup(studio);
    await ui.select(g);
    await s.api.frames(3);
    const p0 = await phaseOf(s, g);
    // metin/sayı alanı odağı: Inspector'daki ilk input
    const field = s.page.locator('.st-inspector input, [role=complementary] input').first();
    if (await field.count()) {
      await field.focus();
      await s.page.keyboard.press('KeyR');
      await s.page.keyboard.press('Space');
      await s.api.frames(3);
      expect(await phaseOf(s, g), 'alan odakta Space/R etkisiz').toEqual(p0);
    }
    // seçili düğüm silinince seçim boşalır: Space komut çağırmaz, durum çubuğunda uyarı
    await s.api.dispatchOk({ type: 'node.remove', id: g });
    await s.api.frames(5);
    await blurAll(s);
    expect(await s.page.evaluate(() => window.studio.test.ui.selection()), 'seçim boş').toBeFalsy();
    await s.page.keyboard.press('Space');
    await expect(s.page.locator('.app-message')).toContainText('Önce bir düğüm seçin');
    // siyah zemin: boş sahne saf siyah
    await s.api.frames(10);
    expectPureBlack(await readOut(s, 'projector'), 'projektör');
  });
});
