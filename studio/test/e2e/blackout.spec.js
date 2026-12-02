// F9 T45 · karartma (K60-K68, K72). E111 piksel, E112 önizleme/rozet, E113 durum korunumu, E114 undo/dirty/serialize,
// E115 yüz koruma + karartma, E116 B odak matrisi, E118 kalibrasyon engeli, E120 beforeunload.
// E111 chromium + electron; gerisi yalnız chromium (E117/E119 electron/blackout-closing.spec.js).
import { test, expect, waitReady } from './helpers/studio.js';
import { readOut, pollOut, expectPureBlack, sampleFrames, round } from './helpers/scene.js';
import { whole } from './helpers/pixels.js';
import { recordMetric } from './helpers/metrics.js';
import { openUi } from './helpers/ui-flows.js';
import { blurAll } from './helpers/preview.js';
import { openWizard, body } from './helpers/setup-wizard.js';
import { config } from '../../src/config.js';
import { e2e } from './e2e.config.js';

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

  test('E112 önizleme içerikte kalır, KARARTMA rozeti, Karart düğmesi aria-pressed', async ({ studio }) => {
    test.skip(studio.isElectron, 'chromium');
    const s = await openUi(studio);
    await litScene(s);
    const badge = s.page.locator('[data-panel="onizleme"] > span.blackout-badge');
    const btn = s.page.locator('button.projector-blackout');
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

  test('E113 projektör kapat/aç, Yeni proje, Aç sonrası korunur; sayfa yenilenince kapalı', async ({ studio }) => {
    test.skip(studio.isElectron, 'chromium');
    const s = await openUi(studio);
    await litScene(s);
    // projektör bağlı değilken de çalışır
    await s.api.projector.close();
    await s.page.waitForFunction(() => !window.studio.projector.connected);
    await bo.set(s, true);
    expect(await bo.get(s), 'projektör yokken durum tutulur').toBe(true);
    await s.openProjector();
    expectPureBlack(await readOut(s, 'projector'), 'projektör yeniden açıldı');
    await s.api.projector.close();
    await s.page.waitForFunction(() => !window.studio.projector.connected);
    await s.openProjector();
    expect(await bo.get(s), 'kapat/aç sonrası').toBe(true);
    // Kaydet (indirme) → Yeni → Aç
    const dl = s.page.waitForEvent('download');
    await s.api.saveProject();
    const file = await (await dl).path();
    expect((await s.api.newProject()).ok).toBe(true);
    expect(await bo.get(s), 'Yeni proje sonrası').toBe(true);
    const fc = s.page.waitForEvent('filechooser');
    const opened = s.api.openProject();
    await (await fc).setFiles(file);
    expect((await opened).ok, 'Aç başarılı').toBe(true);
    expect(await bo.get(s), 'Aç sonrası').toBe(true);
    await s.api.frames(2);
    expectPureBlack(await readOut(s, 'projector'), 'Aç sonrası projektör');
    await s.page.evaluate(() => { window.onbeforeunload = null; });
    await s.page.reload();
    await waitReady(s.page);
    expect(await bo.get(s), 'yenilenince kapalı').toBe(false);
  });

  test('E114 karartma undo/dirty/serialize\'a girmez; undo sonrası hâlâ siyah', async ({ studio }) => {
    test.skip(studio.isElectron, 'chromium');
    const s = await openUi(studio);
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

  test('E115 yüz koruma + karartma: faceDim ≥ dimMin sürer; karartma kalkınca elips kısılı', async ({ studio }) => {
    test.skip(studio.isElectron, 'chromium');
    const s = await studio.open({ projector: true });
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

  test('E116 B odak matrisi: gövde/düğme/kaydırıcı/canvas/diyalog tetikler; metin alanı, değiştirici, repeat tetiklemez', async ({ studio }) => {
    test.skip(studio.isElectron, 'chromium');
    const s = await openUi(studio);
    await s.api.addNode('shape');
    const expectToggle = async (label, act, want) => {
      const before = await bo.get(s);
      await act();
      expect(await bo.get(s), `${label}: ${want ? 'toggle etmeli' : 'toggle etmemeli'}`).toBe(want ? !before : before);
      if (want) await bo.set(s, false);
    };
    const press = (k) => () => s.page.keyboard.press(k);
    await blurAll(s);
    await expectToggle('gövde', press('b'), true);
    await s.page.locator('.projector-blackout').focus();
    await expectToggle('düğme odağı', press('b'), true);
    const range = s.page.locator('input[type=range]').first();
    if (await range.count()) { await range.focus(); await expectToggle('kaydırıcı', press('b'), true); } else test.info().annotations.push({ type: 'not', description: 'kaydırıcı bulunamadı' });
    await s.page.locator('#preview').focus().catch(() => {});
    await s.page.locator('#preview').evaluate((c) => c.focus());
    await expectToggle('canvas odağı', press('b'), true);
    // metin alanı: etmez
    await s.page.evaluate(() => { const i = document.createElement('input'); i.type = 'text'; i.id = 'e2e-txt'; document.body.append(i); i.focus(); });
    await expectToggle('metin alanı', press('b'), false);
    await s.page.evaluate(() => { document.getElementById('e2e-txt').remove(); const t = document.createElement('textarea'); t.id = 'e2e-ta'; document.body.append(t); t.focus(); });
    await expectToggle('textarea', press('b'), false);
    await s.page.evaluate(() => document.getElementById('e2e-ta').remove());
    await blurAll(s);
    // değiştiriciler etmez
    for (const k of ['Control+b', 'Alt+b', 'Meta+b', 'Shift+b']) await expectToggle(k, press(k), false);
    // basılı tutma: tek toggle
    const b0 = await bo.get(s);
    await s.page.keyboard.down('b'); await s.page.keyboard.down('b'); await s.page.keyboard.down('b'); await s.page.keyboard.up('b');
    expect(await bo.get(s), 'basılı tutma tek toggle').toBe(!b0);
    await bo.set(s, false);
    // açık diyalog: tetikler
    await s.page.evaluate(() => { const d = document.createElement('div'); d.setAttribute('role', 'dialog'); d.id = 'e2e-dlg'; d.tabIndex = 0; document.body.append(d); });
    await blurAll(s);
    await expectToggle('açık diyalog', press('b'), true);
    await s.page.evaluate(() => document.getElementById('e2e-dlg').remove());
    await s.shot('karartma-b-matrisi', 'control');
  });

  test('E118 kalibrasyon sihirbazı karartmada başlatılamaz, mesaj; karartma kendiliğinden kalkmaz', async ({ studio }) => {
    test.skip(studio.isElectron, 'chromium');
    const s = await openUi(studio);
    await openWizard(s, 'kalibrasyon');
    const cal = body(s, 'kalibrasyon');
    await cal.locator('[data-action=mode-otomatik]').click();
    await s.page.evaluate(() => window.studio.inputs.camera.start());
    await s.page.waitForFunction(() => window.studio.inputs.camera.status === 'running', null, { timeout: e2e.setup.cameraRunningMs });
    await expect(cal.locator('[data-action=auto]'), 'karartmasız: etkin (pozitif kontrol)').toBeEnabled();
    await bo.set(s, true);
    await expect(cal.locator('[data-action=auto]')).toBeDisabled();
    await expect(cal).toContainText('Karartma açık');
    expect((await s.page.evaluate(() => window.studio.calibration.status)).busy, 'kalibrasyon başlamadı').toBeFalsy();
    expect(await bo.get(s), 'karartma kendiliğinden kalkmadı').toBe(true);
    await bo.set(s, false);
    await expect(cal.locator('[data-action=auto]')).toBeEnabled();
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


