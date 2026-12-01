// E110 · Electron kurulum sihirbazı Projektör adımı (F8b2 K46-K47): gerçek ekran listesi (sahte iki ekran), satır seçimi
// platform.displays.select → ana süreçte projektör ekranı, kayıt studyo.kurulum.projector.displayId, kamera sahte kamerayla running.
import { test, expect } from '../helpers/studio.js';
import { fakeCameraElectronArgs, pollUntil } from '../helpers/vision.js';
import { shellState, waitForProjector } from '../helpers/electron.js';
import { readOut, expectPureBlack } from '../helpers/scene.js';
import { SU, body, openWizard, stepBtn, nav, settingsOf, camStatus } from '../helpers/setup-wizard.js';
import { e2e } from '../e2e.config.js';

const D = e2e.electron.fakeDisplays;

test.describe('E110 Electron kurulum sihirbazı', () => {
  test('E110 Projektör adımı: ekran satırları, seçim ana süreçte projektör ekranını değiştirir, kayıt, kamera running, çıktı siyah (K46-K47)', async ({ studio }) => {
    const s = await studio.open({ electron: { mode: 'devAuto', displays: 'two', switches: fakeCameraElectronArgs('body') } });
    const app = s.electron.app;
    s.projector = await waitForProjector(app, 5_000, s.page);
    await openWizard(s, 'kamera');
    // kamera adımı: sahte kamera running (izin bayrağı yok, kabuk izin işleyicisi)
    await body(s, 'kamera').locator('[data-action=camera-start]').click();
    const r = await pollUntil(s.page, () => window.studio.inputs.camera.status === 'running', null, { timeoutMs: SU.cameraRunningMs });
    expect(r.value, `kamera running olmadı (${await camStatus(s)}; ${await s.page.evaluate(() => window.studio.inputs.camera.error)})`).toBeTruthy();
    // projektör adımı
    await stepBtn(s, 'projektor').click();
    const pb = body(s, 'projektor');
    await expect(pb.locator('.su-device[data-display-id]')).toHaveCount(D.two.length);
    await expect(pb.locator('[data-role=displays-note]'), 'Electron\'da not görünmez (DOM\'da hidden)').toBeHidden();
    const roles = await pb.locator('.su-device[data-display-id]').evaluateAll((els) => els.map((e) => e.getAttribute('role')));
    expect(roles.every((x) => x === 'radio'), `role=radio ${roles}`).toBe(true);
    const checked = () => pb.locator('.su-device[aria-checked=true]').evaluateAll((els) => els.map((e) => e.dataset.displayId));
    expect(await checked(), 'tam bir satır seçili').toHaveLength(1);
    // hedef: seçili olmayan ekran
    const [cur] = await checked();
    const target = D.two.map((d) => String(d.id)).find((id) => id !== cur);
    await pb.locator(`.su-device[data-display-id="${target}"]`).click();
    await expect(pb.locator(`.su-device[data-display-id="${target}"]`)).toHaveAttribute('aria-checked', 'true');
    expect(await checked()).toEqual([target]);
    // kayıt
    await pollUntil(s.page, (k) => { const v = localStorage.getItem(k); return v && JSON.parse(v)?.projector?.displayId != null; }, SU.storageKey, { timeoutMs: 2_000 });
    expect((await settingsOf(s))?.projector?.displayId, 'studyo.kurulum.projector.displayId').toBe(Number(target));
    // ana süreç: projektör ekranı (sahte ekranlı kabukta projektör penceresi açıksa; yoksa liste/seçim IPC ile sınanır)
    // hedef ekran birincilse çerçeve değişir (borderless → windowed): pencere kapanıp yeniden açılır; displayId bunun sonunda güncellenir
    let info = null;
    const t0 = Date.now();
    while (Date.now() - t0 < 8_000) {
      info = await shellState(app, 'projector');
      if (info?.displayId === Number(target)) break;
      await s.page.waitForTimeout(200);
    }
    expect(info?.displayId, `ana süreçte projektör ekranı (${JSON.stringify(info)})`).toBe(Number(target));
    console.log(`[e2e] E110 ana süreç projektör ekranı ${info.displayId} (mod ${info.mode}), ${Date.now() - t0} ms`);
    // IPC: geçersiz kimlik {ok:false}, geçerli {ok:true}
    const bad = await s.page.evaluate(() => window.studioHost.projectorDisplaySet(999999));
    expect(bad?.ok, `geçersiz kimlik ${JSON.stringify(bad)}`).toBe(false);
    // yeniden açılan projektör bağlanır (çerçeve değişimi: kapat → aç), çıktı siyah (K15)
    await s.page.waitForFunction(() => window.studio.projector.connected, null, { timeout: 8_000 });
    s.projector = app.windows().find((w) => w.url().includes('projector.html')) ?? s.projector;
    expectPureBlack(await readOut(s, 'projector'), 'projektör çıktısı');
    await s.shot('kurulum-projektor-electron', 'projector');
  });
});
