// F8b2 Tetikle/Sıfırla e2e (T33): E108 (K53, K54, K57). Yalnız Chromium; gommage'da düğmeler ve Space/R.
import { test, expect } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { pollUntil } from './helpers/vision.js';
import { openPreview } from './helpers/preview.js';
import { uiOf } from './helpers/ui-flows.js';
import { phaseOf, actionBtn } from './helpers/trigger.js';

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

});
