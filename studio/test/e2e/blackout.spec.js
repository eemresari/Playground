// F9 T45 · karartma (K60-K68, K72). E111 piksel, E112 önizleme/rozet, E113 durum korunumu, E114 undo/dirty/serialize,
// E115 yüz koruma + karartma, E116 B odak matrisi, E118 kalibrasyon engeli, E120 beforeunload.
// E111 chromium + electron; gerisi yalnız chromium (E117/E119 electron/blackout-closing.spec.js).
import { test, expect } from './helpers/studio.js';
import { readOut, pollOut, expectPureBlack, round } from './helpers/scene.js';
import { whole } from './helpers/pixels.js';
import { recordMetric } from './helpers/metrics.js';
import { openUi } from './helpers/ui-flows.js';
import { blurAll } from './helpers/preview.js';
import { body } from './helpers/setup-wizard.js';
import { config } from '../../src/config.js';
import { e2e } from './e2e.config.js';
import { sf, fullSurfaceWith } from './helpers/surface.js';

test.use({ fakeCamera: 'body' });

const EL = e2e.scenes.faceEllipse;
const FW = e2e.scenes.fullWhite;
const bo = {
  get: (s) => s.page.evaluate(() => window.studio.blackout.get()),
  set: (s, on) => s.page.evaluate((v) => window.studio.blackout.set(v), on),
  toggle: (s) => s.page.evaluate(() => window.studio.blackout.toggle()),
};
const lit = (img) => whole(img).max > 0;
const dirtyShown = (s) => s.page.locator('.app-dirty').isVisible();

async function litScene(s) {
  await s.api.addNode(FW.operator, FW.params);
  const r = await pollOut(s, lit, { maxFrames: 8 });
  expect(r.ok, 'pozitif kontrol: dolu sahne projektörde yanmalı').toBe(true);
}

test.describe('F9 karartma', () => {
  test('E111 karartma: projektör tüm pikseller 0 (yüz elipsiyle de), kapanınca ≤ 2 rAF içinde içerik; FPS', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    await litScene(s);
    for (const face of [false, true]) {
      if (face) { await s.api.setFace(EL); await s.api.frames(3); }
      expect(lit(await readOut(s, 'projector')), `pozitif kontrol (yüz ${face})`).toBe(true);
      await bo.set(s, true);
      // set sonrası İLK okuma siyah (K62)
      expectPureBlack(await readOut(s, 'projector'), `karartma ilk okuma (yüz ${face})`);
      for (let i = 0; i < 3; i++) expectPureBlack(await readOut(s, 'projector'), `karartma okuma ${i + 2} (yüz ${face})`);
      const shot = await s.shot(`karartma-projektor${face ? '-yuz' : ''}`, 'projector');
      expect(whole(shot.img).max, `ekran görüntüsü maks. kanal (yüz ${face})`).toBe(0);
      // kapanış: komut sayfa içinde verilir, her kare okunur; frames = içerik görünene dek çizilen kare sayısı
      const back = await s.page.evaluate(async () => {
        const tt = window.studio.test;
        const f0 = tt.frames;
        window.studio.blackout.set(false);
        for (let i = 1; i <= 6; i++) {
          const o = await tt.readOutput('projector');
          let m = 0;
          for (let k = 0; k < o.data.length; k++) if (o.data[k] > m) m = o.data[k];
          if (m > 0) return { ok: true, frames: tt.frames - f0, reads: i };
        }
        return { ok: false, frames: tt.frames - f0, reads: 6 };
      });
      expect(back.ok, `kapanınca içerik geri (yüz ${face})`).toBe(true);
      expect(back.frames, `kapanınca içerik ≤ 2 rAF (yüz ${face}; okuma ${back.reads})`).toBeLessThanOrEqual(2);
    }
    // F20a2 K9: yüzey içeriği + karartma → tüm piksel (0,0,0); karartma kalkınca yüzey geri gelir
    if (!studio.isElectron) {
      await test.step('K9 yüzey içeriği + karartma', async () => {
        for (const id of Object.keys((await s.api.state()).nodes)) await s.api.removeNode(id);
        await fullSurfaceWith(s, { corners: [0.1, 0.1, 0.9, 0.15, 0.85, 0.9, 0.15, 0.85] });
        expect((await pollOut(s, lit, { maxFrames: 8 })).ok, 'pozitif kontrol: yüzey içeriği yanar').toBe(true);
        expect((await sf(s, 'stats')).targets, 'yüzey etkin').toBe(1);
        await bo.set(s, true);
        for (let i = 0; i < 3; i++) expectPureBlack(await readOut(s, 'projector'), `yüzey + karartma ${i + 1}`);
        await bo.set(s, false);
        expect((await pollOut(s, lit, { maxFrames: 6 })).ok, 'karartma kalkınca yüzey geri').toBe(true);
      });
    }
    // FPS: karartma her 250 ms'de değişirken (K62)
    const m = await s.page.evaluate(async (dur) => {
      const t = window.studio.test;
      let on = false;
      const iv = setInterval(() => window.studio.blackout.set((on = !on)), 250);
      const f0 = t.frames; const t0 = performance.now();
      await new Promise((r) => setTimeout(r, dur));
      const out = { frames: t.frames - f0, ms: performance.now() - t0 };
      clearInterval(iv); window.studio.blackout.set(false);
      return out;
    }, e2e.waits.fpsSampleMs);
    const fps = (m.frames / m.ms) * 1000;
    console.log(`[e2e] karartma toggle sırasında FPS ${fps.toFixed(1)} (${m.frames} kare / ${Math.round(m.ms)} ms)`);
    recordMetric(`${studio.isElectron ? 'electron' : 'chromium'}.blackoutToggleFps`, { fps: round(fps, 1), frameMs: round(m.ms / Math.max(1, m.frames), 2) });
    if (!studio.isElectron) expect(fps, 'karartma toggle sırasında FPS (K62)').toBeGreaterThanOrEqual(55);
    else expect(fps).toBeGreaterThan(0);
  });

  test('E114+E112+E115 karartma: undo/dirty/serialize, önizleme/rozet, yüz koruma', async ({ studio }) => {
    test.skip(studio.isElectron, 'chromium');
    const s = await openUi(studio);
    await test.step('E114 karartma undo/dirty/serialize\'a girmez; undo sonrası hâlâ siyah', async () => {
      await s.api.newProject();
      await s.page.waitForTimeout(config.autosave.delayMs + e2e.waits.autosavePad);
      expect(await dirtyShown(s), 'başlangıçta temiz').toBe(false);
      const st0 = JSON.stringify(await s.api.state());
      const h0 = await s.page.evaluate(() => JSON.stringify(window.studio.store.history));
      await bo.set(s, true);
      await bo.toggle(s); await bo.toggle(s);
      await s.page.waitForTimeout(config.autosave.delayMs + e2e.waits.autosavePad);
      expect(await bo.get(s)).toBe(true);
      expect(await dirtyShown(s), 'karartma kirli yapmaz').toBe(false);
      expect(JSON.stringify(await s.api.state()), 'state aynı bayt').toBe(st0);
      expect(await s.page.evaluate(() => JSON.stringify(window.studio.store.history)), 'geçmiş aynı').toBe(h0);
      expect(await s.api.canUndo(), 'undo yığını boş').toBe(false);
      // içerik ekle, undo/redo: karartma kalkmaz
      await bo.set(s, false);
      await litScene(s);
      await bo.set(s, true);
      await s.api.undo();
      expect(await bo.get(s), 'undo sonrası karartma sürer').toBe(true);
      expectPureBlack(await readOut(s, 'projector'), 'undo sonrası');
      await blurAll(s);
      await s.page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+z`);
      await s.api.redo();
      expect(await bo.get(s), 'klavye undo/redo sonrası').toBe(true);
      expectPureBlack(await readOut(s, 'projector'), 'redo sonrası');
    });
    await test.step('E112 önizleme içerikte kalır, KARARTMA rozeti, Karart düğmesi aria-pressed', async () => {
      await bo.set(s, false);
      await s.api.newProject();
      await litScene(s);
      const badge = s.page.locator('[data-panel="onizleme"] > span.blackout-badge');
      const btn = s.page.locator('button.projector-blackout');
      await s.page.locator('button.chip-projector').click(); // F12b: Karart düğmesi kartın içinde
      await expect(btn).toBeVisible();
      await expect(badge).toBeHidden();
      await expect(btn).toHaveAttribute('aria-pressed', 'false');
      expect((await btn.boundingBox()).height, 'dokunma hedefi ≥ 32 px').toBeGreaterThanOrEqual(32);
      await btn.click();
      expect(await bo.get(s)).toBe(true);
      await expect(btn).toHaveAttribute('aria-pressed', 'true');
      await expect(btn).toHaveClass(/is-active/);
      await expect(btn).toContainText('Karartmayı kaldır');
      await expect(badge).toBeVisible();
      await expect(badge).toContainText('KARARTMA');
      await expect(badge).toHaveAttribute('role', 'status');
      await s.api.frames(3);
      expect(whole(await readOut(s, 'preview')).nonZero, 'önizleme içerikte (sıfırdan farklı piksel)').toBeGreaterThan(0);
      expectPureBlack(await readOut(s, 'projector'), 'projektör');
      await s.shot('karartma-kontrol', 'control');
      await btn.click();
      expect(await bo.get(s)).toBe(false);
      await expect(btn).toHaveAttribute('aria-pressed', 'false');
      await expect(badge).toBeHidden();
    });
    await test.step('E115 yüz koruma + karartma: faceDim ≥ dimMin sürer; karartma kalkınca elips kısılı', async () => {
      await bo.set(s, false);
      await s.api.newProject();
      await litScene(s);
      await s.api.setFace(EL);
      await s.api.frames(4);
      const dim0 = await s.api.faceDim();
      expect(dim0, 'yüz kısması uygulanıyor').toBeGreaterThanOrEqual(config.safety.face.dimMin);
      await bo.set(s, true);
      await s.api.frames(3);
      expect(await s.api.faceDim(), 'karartmada faceDim ≥ dimMin').toBeGreaterThanOrEqual(config.safety.face.dimMin);
      expectPureBlack(await readOut(s, 'projector'), 'yüz + karartma');
      await bo.set(s, false);
      const r = await pollOut(s, lit, { maxFrames: 4 });
      expect(r.ok).toBe(true);
      expect(await s.api.faceDim(), 'kapanınca faceDim').toBeGreaterThanOrEqual(config.safety.face.dimMin);
    });
  });

  test('E120 beforeunload: kirli projede iptal diyaloğı, temizde yok', async ({ studio }) => {
    test.skip(studio.isElectron, 'chromium');
    // Playwright: close({ runBeforeUnload }) hemen döner, diyalog olayı sonradan gelir → beklenir.
    // temiz
    let s = await studio.open();
    let types = [];
    s.page.on('dialog', async (d) => { types.push(d.type()); await d.dismiss(); });
    await s.page.mouse.click(5, 5);
    await s.page.close({ runBeforeUnload: true });
    await new Promise((r) => setTimeout(r, 1_500));
    expect(types, 'temiz projede beforeunload diyaloğu yok').toEqual([]);
    expect(s.page.isClosed(), 'temiz proje: sayfa kapandı').toBe(true);
    // kirli
    s = await studio.open();
    const dlg = s.page.waitForEvent('dialog', { timeout: 5_000 });
    await s.api.addNode('shape');
    await expect.poll(() => dirtyShown(s), { timeout: 5_000 }).toBe(true);
    await s.page.mouse.click(5, 5); // beforeunload için kullanıcı etkinleşmesi (Chromium)
    const prevented = await s.page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    expect(prevented, 'beforeunload olayı iptal edilir (defaultPrevented)').toBe(true);
    await s.page.close({ runBeforeUnload: true });
    const d = await dlg;
    expect(d.type(), 'kirli projede beforeunload diyaloğu').toBe('beforeunload');
    await d.dismiss();
    await new Promise((r) => setTimeout(r, 500));
    expect(s.page.isClosed(), 'iptal → sayfa açık kalır').toBe(false);
    // temizlik: kapanışa izin ver
    s.page.removeAllListeners('dialog');
    await s.page.evaluate(() => { window.onbeforeunload = null; }).catch(() => {});
  });
});

