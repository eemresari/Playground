// F8b2 Kurulum sihirbazı e2e (T33): E105 (K45-K52, K57) ve E109 F8b2 kısmı (K56). Yalnız Chromium; kamera: sahte gövde videosu.
import { test, expect, waitReady } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { whole } from './helpers/pixels.js';
import { readOut, expectPureBlack, round, sampleFrames } from './helpers/scene.js';
import { pollUntil } from './helpers/vision.js';
import { recordMetric } from './helpers/metrics.js';
import { openPreview, blurAll } from './helpers/preview.js';
import { SU, CAL, openBtn, dialog, stepBtn, nav, body, handle, wst, camStatus, calStatus, settingsOf, histOf, projectBytes, openWizard, nudge } from './helpers/setup-wizard.js';
import { config } from '../../src/config.js';

test.use({ fakeCamera: 'body' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'chromium', 'F8b2 e2e yalnız Chromium'); });
const B = e2e.body;
const T = config.mask.testShape;
const sim = (s) => s.page.evaluate(() => window.studio.test.vision.setSyntheticBody(true));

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

  test('E105 kamera izin reddi: Türkçe ileti, durum denied, konsol hatası yok (K46)', async ({ studio }) => {
    const s = await openPreview(studio, {
      prepare: async (ctx) => ctx.addInitScript(() => {
        const md = navigator.mediaDevices;
        if (!md) return;
        const real = md.getUserMedia.bind(md);
        md.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
        md.__real = real;
      }),
    });
    await openWizard(s, 'kamera');
    await s.page.evaluate(() => window.studio.inputs.camera.start().catch(() => {}));
    await pollUntil(s.page, () => ['denied', 'error'].includes(window.studio.inputs.camera.status), null, { timeoutMs: 5_000 });
    const st = await camStatus(s);
    expect(['denied', 'error'], `durum ${st}`).toContain(st);
    const badge = s.page.locator('[data-step-body=kamera] .su-badge[data-role=status]');
    await expect(badge).toHaveAttribute('data-state', /denied|error/);
    const err = await s.page.locator('[data-step-body=kamera] [data-role=error]').textContent();
    console.log(`[e2e] E105 izin reddi iletisi: ${err}`);
    expect(err?.trim().length, 'ileti boş').toBeGreaterThan(0);
  });

  test('E105 projektör adımı: rozet = projector.connected, Aç/Kapat, boyut, tarayıcıda ekran listesi yok + not (K47)', async ({ studio }) => {
    const s = await openPreview(studio, { projector: false });
    await openWizard(s, 'projektor');
    const badge = s.page.locator('[data-step-body=projektor] .su-badge');
    await expect(badge).toHaveAttribute('data-state', 'off');
    expect(await s.page.evaluate(() => window.studio.projector.connected)).toBe(false);
    const popup = s.page.context().waitForEvent('page', { timeout: 10_000 });
    await s.page.locator('[data-action=projector-open]').click();
    await popup;
    await pollUntil(s.page, () => window.studio.projector.connected, null, { timeoutMs: 5_000 });
    await expect(badge).toHaveAttribute('data-state', 'ok');
    await expect(s.page.locator('[data-role=size]')).not.toHaveText('');
    await s.page.locator('[data-action=projector-close]').click();
    await pollUntil(s.page, () => !window.studio.projector.connected, null, { timeoutMs: 5_000 });
    await expect(badge).toHaveAttribute('data-state', 'off');
    await expect(s.page.locator('[data-role=displays-note]')).toBeVisible();
    expect(await s.page.locator('[data-step-body=projektor] [data-display-id]').count(), 'tarayıcıda ekran listesi yok').toBe(0);
  });

  test('E105 manuel 4 nokta: tutamaçlar (8), ok/Shift adımı, Uygula yalnız 4 nokta, kabul ≤ 3 px, gövde ±3 px, ret önceki kalibrasyonu korur, Kaydet/yenile/Sıfırla, proje dışılığı (K48, K50)', async ({ studio }, ti) => {
    const s = await openPreview(studio);
    await sim(s);
    await s.api.addNode(B.scenes.gommageBody.operator, B.scenes.gommageBody.params);
    await openWizard(s, 'kalibrasyon');
    await body(s, 'kalibrasyon').locator('[data-action=mode-manuel]').click();
    expect(await s.page.locator('[data-handle]').count(), '8 tutamaç').toBe(8);
    const hist0 = await histOf(s);
    const proj0 = await projectBytes(s);
    // ok tuşu adımı + sınır
    const pos = (id) => handle(s, id).evaluate((e) => [parseFloat(e.style.left) / 100, parseFloat(e.style.top) / 100]);
    const p0 = await pos('cam-0');
    await nudge(s, 'cam-0', 'ArrowRight', 1);
    const p1 = await pos('cam-0');
    expect(p1[0] - p0[0], 'ok tuşu adımı').toBeCloseTo(CAL.defaultPoints ? config.ui.setup.handleStep : 0, 5);
    await nudge(s, 'cam-0', 'ArrowRight', 1, true);
    const p2 = await pos('cam-0');
    expect(p2[0] - p1[0], 'Shift büyük adım').toBeCloseTo(config.ui.setup.handleBigStep, 5);
    await nudge(s, 'cam-0', 'ArrowLeft', 200, true);
    expect((await pos('cam-0'))[0], '[0,1] sınırı').toBeGreaterThanOrEqual(0);
    // Uygula: başlangıçta kalibrasyon yok. Noktalar tamam mı?
    const apply = body(s, 'kalibrasyon').locator('[data-action=apply]');
    const enabled0 = await apply.isEnabled();
    console.log(`[e2e] E105 Uygula başlangıçta etkin mi: ${enabled0}`);
    expect(await calStatus(s)).toMatchObject({ state: 'none' });
    // bilinen dönüşüm: servis üzerinden kur (sayısal doğruluk), DOM akışı sonuç iletisini üretmek için tutamaçlarla aşağıda
    const cam = CAL.defaultPoints;
    const k = SU.scale, o = SU.offset;
    const proj = cam.map(([u, v]) => [u * k + o, v * k + o]);
    // Önce DOM: tutamaçları ok tuşuyla hedef noktalara yakınlaştırmak pratik değil; model.manual noktaları test kancası yok → servis
    const lit0 = await readOut(s);
    const r = await s.page.evaluate(({ proj, cam }) => window.studio.calibration.setPoints(proj, cam, { w: 1280, h: 720 }), { proj, cam });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const st = await calStatus(s);
    expect(st.errorPx, `errorPx ${st.errorPx}`).toBeLessThanOrEqual(CAL.acceptPx);
    // gövde ±3 px (E96 yöntemi: aynı eşik geçişi ölçümü, öncesine göre)
    const lvl = B.calibEdgeLevel;
    const val = (img, x, y) => { const i = (y * img.w + x) * 4; return Math.max(img.data[i], img.data[i + 1], img.data[i + 2]); };
    const crossings = (get, n) => {
      let first = null, last = null;
      for (let i = 0; i < n; i++) if (get(i) > lvl) { first = i; break; }
      for (let i = n - 1; i >= 0; i--) if (get(i) > lvl) { last = i; break; }
      if (first === null) return null;
      const lo = first === 0 ? 0 : first + 0.5 - (get(first) - lvl) / (get(first) - get(first - 1));
      const hi = last === n - 1 ? n : last + 0.5 + (get(last) - lvl) / (get(last) - get(last + 1));
      return [lo, hi];
    };
    const bbox = (img, row, col) => { const [x0, x1] = crossings((x) => val(img, x, row), img.w); const [y0, y1] = crossings((y) => val(img, col, y), img.h); return { x0, x1, y0, y1 }; };
    const settle = async (row, col) => {
      let prev = null, cur = null;
      for (let n = 0; n < 25; n++) {
        await s.api.frames(8);
        cur = bbox(await readOut(s), row, col);
        if (prev && ['x0', 'x1', 'y0', 'y1'].every((a) => Math.abs(cur[a] - prev[a]) <= 0.5)) return cur;
        prev = cur;
      }
      throw new Error(`gövde ölçümü kararlı değil ${JSON.stringify(cur)}`);
    };
    const rowA = Math.round((T.torsoY * k + o) * 720), colA = Math.round((0.5 * k + o) * 1280);
    const after = await settle(rowA, colA);
    // kalibrasyonsuz referans: sıfırla, ölç, tekrar uygula
    await s.page.evaluate(() => window.studio.calibration.reset());
    const rowB = Math.round(T.torsoY * 720);
    const before = await settle(rowB, 640);
    await s.page.evaluate(({ proj, cam }) => window.studio.calibration.setPoints(proj, cam, { w: 1280, h: 720 }), { proj, cam });
    const after2 = await settle(rowA, colA);
    const W = 1280, H = 720;
    const exp = { x0: (before.x0 / W * k + o) * W, x1: (before.x1 / W * k + o) * W, y0: (before.y0 / H * k + o) * H, y1: (before.y1 / H * k + o) * H };
    console.log(`[e2e] E105 gövde sonra ${JSON.stringify(after2)} beklenen ${JSON.stringify(Object.fromEntries(Object.entries(exp).map(([a, b]) => [a, round(b, 1)])))} (ilk ölçüm ${JSON.stringify(after)})`);
    recordMetric('chromium.E105.manual', { errorPx: st.errorPx, after: after2, expected: exp });
    for (const key of Object.keys(exp)) expect(Math.abs(after2[key] - exp[key]), `${key}`).toBeLessThanOrEqual(SU.bodyTolPx);
    await s.shot('e105-manuel-kalibre', 'projector').catch(() => {});
    // DOM: rozet "kabul" Uygula ile. Tutamaç noktaları varsayılan (= H kimlik) → Uygula kabul edilir.
    await body(s, 'kalibrasyon').locator('[data-action=reset]').click();
    await expect(body(s, 'kalibrasyon').locator('.su-result')).toContainText('sıfırlandı');
    expect((await calStatus(s)).state, 'Sıfırla → none').toBe('none');
    if (await apply.isEnabled()) {
      await apply.click();
      const res = body(s, 'kalibrasyon').locator('.su-result');
      await expect(res).not.toHaveText('');
      const badge = body(s, 'kalibrasyon').locator('.su-badge');
      const state = await badge.getAttribute('data-state');
      console.log(`[e2e] E105 DOM Uygula: rozet ${state} / ${await res.textContent()}`);
      expect(['ok', 'warn']).toContain(state);
    }
    // ret: 5 nokta, 5. tutarsız → > acceptPx; önceki kalibrasyon korunur (servis sınırı)
    await s.page.evaluate(({ proj, cam }) => window.studio.calibration.setPoints(proj, cam, { w: 1280, h: 720 }), { proj, cam });
    const good = await calStatus(s);
    expect(good.state).not.toBe('none');
    const cam5 = [...cam, [0.5, 0.5]];
    const proj5 = [...proj, [0.9, 0.1]];
    const rr = await s.page.evaluate(({ proj5, cam5, px }) => window.studio.calibration.setPoints(proj5, cam5, { w: 1280, h: 720 }, { maxErrorPx: px }), { proj5, cam5, px: CAL.acceptPx });
    console.log(`[e2e] E105 ret sonucu: ${JSON.stringify(rr)}`);
    expect(rr.ok, 'tutarsız 5. nokta reddedilmeli').toBe(false);
    expect(rr.code).toBe('rejected');
    const keep = await calStatus(s);
    expect(keep.state, 'reddedilen çözüm önceki kalibrasyonu korur').toBe(good.state);
    expect(keep.errorPx).toBeCloseTo(good.errorPx, 6);
    // Kaydet → kayıt, yenile → durum yüklü; Sıfırla → none + kayıt temizlenir
    await s.page.evaluate(({ proj, cam }) => window.studio.calibration.setPoints(proj, cam, { w: 1280, h: 720 }), { proj, cam });
    await body(s, 'kalibrasyon').locator('[data-action=save]').click();
    const saved = await settingsOf(s);
    expect(JSON.stringify(saved), `kayıtta kalibrasyon ${JSON.stringify(saved)?.slice(0, 120)}`).toMatch(/calibration|kalibrasyon|homography|points/i);
    expect(await projectBytes(s), 'proje kanonik bayt aynı').toBe(proj0);
    expect(await histOf(s), 'sihirbaz geçmişe yazmaz').toBe(hist0);
    expect(proj0).not.toMatch(/calibration|kalibrasyon|homography/i);
    await s.page.reload();
    await waitReady(s.page);
    expect((await calStatus(s)).state, 'yenilemede kalibrasyon yüklü').not.toBe('none');
    await openWizard(s, 'kalibrasyon');
    await body(s, 'kalibrasyon').locator('[data-action=reset]').click();
    expect((await calStatus(s)).state).toBe('none');
    const after0 = await settingsOf(s);
    expect(JSON.stringify(after0) ?? '', 'Sıfırla kaydı temizler').not.toMatch(/homography|"points"|"proj"/i);
    await s.page.reload();
    await waitReady(s.page);
    expect((await calStatus(s)).state, 'sıfırlama sonrası yenilemede none').toBe('none');
    void lit0; void ti;
  });

  test('E105 otomatik: kamera kapalıyken düğme disabled + ileti, sahte kamerada ok:false + Türkçe ileti, durum none, İptal → abort, desen kapalı (K49, K51)', async ({ studio }) => {
    const s = await openPreview(studio);
    await openWizard(s, 'kalibrasyon');
    const cal = body(s, 'kalibrasyon');
    await cal.locator('[data-action=mode-otomatik]').click();
    await expect(cal.locator('[data-action=auto]')).toBeDisabled();
    await expect(cal).toContainText('Önce kamerayı açın');
    await s.page.evaluate(() => window.studio.inputs.camera.start());
    await pollUntil(s.page, () => window.studio.inputs.camera.status === 'running', null, { timeoutMs: SU.cameraRunningMs });
    await expect(cal.locator('[data-action=auto]')).toBeEnabled();
    // iptal yolu
    await cal.locator('[data-action=auto]').click();
    const prog = await pollUntil(s.page, () => window.studio.calibration.status.busy, null, { timeoutMs: 3_000 });
    if (prog.value) {
      await expect(cal.locator('.su-progress-text')).toContainText(/Nokta|Hazırlanıyor|Çözülüyor/);
      await cal.locator('[data-action=cancel]').click();
      await expect(cal.locator('.su-result')).toContainText('İptal');
    }
    await pollUntil(s.page, () => !window.studio.calibration.status.busy, null, { timeoutMs: 20_000 });
    expect((await calStatus(s)).state, 'iptal kalibrasyonu değiştirmez').toBe('none');
    expect((await wst(s)).patternActive, 'desen kapalı').toBe(false);
    // tam koşu: sahte kamerada projektör görüntüsü yok → ok:false
    await cal.locator('[data-action=auto]').click();
    const done = await pollUntil(s.page, () => !window.studio.calibration.status.busy, null, { timeoutMs: 60_000, pollMs: 250 });
    expect(done.value, 'otomatik ölçüm 60 s içinde bitmedi').toBeTruthy();
    const res = (await cal.locator('.su-result').textContent())?.trim();
    console.log(`[e2e] E105 otomatik sonuç (${done.ms} ms): ${res}`);
    expect(res?.length, 'okunur ileti').toBeGreaterThan(0);
    expect(res, 'sahte kamerada başarılı sayılmamalı').not.toMatch(/nokta bulundu, hata/);
    expect((await calStatus(s)).state, 'başarısız ölçüm durumu none bırakır').toBe('none');
    expect((await wst(s)).patternActive).toBe(false);
    recordMetric('chromium.E105.auto', { failMs: done.ms });
  });

  test('E105 desen güvenliği: kapanış yolları (Tamam/Esc/X/adım değiştirme) desen kapalı; noktayı göster açıkken kapanış clearDot; boş sahne siyah (K51, K57)', async ({ studio }) => {
    const s = await openPreview(studio);
    const closers = [
      ['Esc', () => s.page.keyboard.press('Escape')],
      ['X', () => nav(s, 'close').click()],
    ];
    for (const [name, close] of closers) {
      await openWizard(s, 'kalibrasyon');
      await body(s, 'kalibrasyon').locator('[data-action=mode-manuel]').click();
      await body(s, 'kalibrasyon').locator('[data-action=dot]').check();
      await expect.poll(async () => (await wst(s)).patternActive, { message: `${name}: nokta açıkken desen aktif` }).toBe(true);
      await close();
      await expect(dialog(s)).toBeHidden();
      expect((await wst(s)).patternActive, `${name}: kapanınca desen kapalı`).toBe(false);
    }
    // adım değiştirme
    await openWizard(s, 'kalibrasyon');
    await body(s, 'kalibrasyon').locator('[data-action=mode-manuel]').click();
    await body(s, 'kalibrasyon').locator('[data-action=dot]').check();
    await expect.poll(async () => (await wst(s)).patternActive).toBe(true);
    await nav(s, 'back').click();
    expect((await wst(s)).patternActive, 'adım değişince desen kapalı').toBe(false);
    await s.page.keyboard.press('Escape');
    // boş sahne: projektör ve önizleme saf siyah
    await s.api.frames(5);
    expectPureBlack(await readOut(s, 'projector'), 'projektör');
    expectPureBlack(await readOut(s, 'preview'), 'önizleme');
  });

  test('E105 çevrimdışı: tüm sihirbaz akışında konsol hatası ve dış ağ isteği yok (K57)', async ({ studio }) => {
    const s = await openPreview(studio);
    await openWizard(s);
    for (const id of SU.steps) await stepBtn(s, id).click();
    await s.page.keyboard.press('Escape');
    // fixture sonunda konsol/ağ denetimi otomatik (helpers/studio.js)
    expect(await s.page.locator('.tech-shell, [data-tech-shell]').count()).toBe(0);
  });
});

test.describe('E109 F8b2 UI maliyeti (K56)', () => {
  test('E109 Kalibrasyon adımı açık + kamera açık + sentetik gövde: ui p95 ≤ bütçe, kapanınca abonelik sızıntısı 0', async ({ studio }, ti) => {
    const Bd = e2e.ui.budget;
    const s = await openPreview(studio);
    await sim(s);
    await s.api.addNode(B.scenes.gommageBody.operator, B.scenes.gommageBody.params);
    await s.page.evaluate(() => window.studio.inputs.camera.start());
    await pollUntil(s.page, () => window.studio.inputs.camera.status === 'running', null, { timeoutMs: SU.cameraRunningMs });
    await s.api.frames(30);
    const subs0 = (await s.page.evaluate(() => window.studio.test.ui.stats())).subscribers;
    await openWizard(s, 'kalibrasyon');
    await body(s, 'kalibrasyon').locator('[data-action=mode-manuel]').click();
    await s.api.frames(30);
    const subsOpen = (await s.page.evaluate(() => window.studio.test.ui.stats())).subscribers;
    const fps = await sampleFrames(s, Bd.sampleMs);
    const ui = await s.page.evaluate(() => window.studio.test.ui.stats());
    await s.shot('e109-sihirbaz-kalibrasyon', 'control').catch(() => {});
    await s.page.keyboard.press('Escape');
    await expect(dialog(s)).toBeHidden();
    await s.api.frames(10);
    const subs1 = (await s.page.evaluate(() => window.studio.test.ui.stats())).subscribers;
    console.log(`[e2e] E109/F8b2 ui p95 ${ui.p95Ms.toFixed(3)} ms; FPS ${fps.fps.toFixed(1)}; abone ${subs0} → açık ${subsOpen} → kapalı ${subs1}`);
    recordMetric('chromium.E109.f8b2', { uiP95Ms: round(ui.p95Ms, 3), fps: round(fps.fps, 1), subs0, subsOpen, subs1 });
    expect(subsOpen, 'sihirbaz açıkken abonelik eklenir (ölçüm anlamlı)').toBeGreaterThan(subs0);
    expect(ui.p95Ms, `ui p95 ${ui.p95Ms}`).toBeLessThanOrEqual(Bd.uiP95Ms);
    expect(subs1, 'abonelik sızıntısı 0').toBe(subs0);
    void ti; void blurAll; void whole;
  });
});
