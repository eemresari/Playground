// F8b1 E104 el kısmı (T31): hand fikstürü (el 21 nokta). Fikstür dosya kapsamlı olduğundan ayrı dosya. Yalnız Chromium.
import { test, expect } from './helpers/studio.js';
import { recordMetric } from './helpers/metrics.js';
import { openPreview, viewBtn } from './helpers/preview.js';
import { eye, openVision, pollOverlay } from './helpers/vision-panel.js';

test.use({ fakeCamera: 'hand' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'chromium', 'F8b1 e2e yalnız Chromium'); });

test.describe('E104 el', () => {
  test('E104 el 21 nokta; katman kapalı → 0 (K40)', async ({ studio }) => {
    const s = await openPreview(studio);
    await s.api.addNode('hand');
    await openVision(s);
    await s.page.evaluate(() => window.studio.inputs.camera.start());
    await viewBtn(s, 'simulation').click();
    const t0 = Date.now();
    const r = await pollOverlay(s, (st) => st.draws.el >= 21, 600);
    console.log(`[e2e] E104 el ${r.st?.draws?.el} nokta, ${Date.now() - t0} ms`);
    recordMetric('chromium.E104.elMs', Date.now() - t0);
    expect(r.ok, `el 21 nokta olmadı: ${JSON.stringify(r.st?.draws)}`).toBe(true);
    await eye(s, 'el').click();
    expect((await pollOverlay(s, (st) => st.draws.el === 0)).ok, 'el kapalı → 0').toBe(true);
  });
});
