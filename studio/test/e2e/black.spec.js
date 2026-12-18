// E37 · boş sahne saf siyah (K20): projektör canvas'ı ve önizleme canvas'ında TÜM pikseller maks. kanal 0;
// ekran görüntüsü de siyah; Electron projektör penceresi zemini #000000. chromium (popup) + electron (pencere).
import { test, expect } from './helpers/studio.js';
import { decodePng } from './helpers/pixels.js';
import { createUi } from './helpers/ui.js';
import { readOut, expectPureBlack } from './helpers/scene.js';
import { whole } from './helpers/pixels.js';
import { e2e } from './e2e.config.js';
import { sf } from './helpers/surface.js';

test.describe('E37 boş sahne saf siyah', () => {
  test('E37 projektör ve önizleme: tüm pikseller 0,0,0', async ({ studio }, testInfo) => {
    const s = await studio.open({ projector: true });
    expect((await s.api.state()).nodes, 'başlangıç sahnesi boş olmalı').toEqual({});
    // F14b2: Canlı çıkış düğmesi yalnız ana pencerede vardır; projektör popup'ında yok
    if (!studio.isElectron) expect(await s.projector.locator('.scene-exit').count(), 'projektörde .scene-exit yok').toBe(0);
    // F9b-3a: açılış görünümü Düzenle (üstte çerçeve/ızgara SVG'si, ekran görüntüsünde görünür: tasarım gereği). Ekran görüntüsü siyahlığı Çıktı görünümünde
    // denetlenir; Düzenle'nin canvas/projektör piksel siyahlığı edit.spec.js E138/E144'te.
    await s.page.locator('.vp-view[data-view="output"]').click();
    await s.api.frames(2);
    for (let i = 0; i < 3; i++) {
      expectPureBlack(await readOut(s, 'projector'), `projektör (okuma ${i + 1})`);
      expectPureBlack(await readOut(s, 'preview'), `önizleme (okuma ${i + 1})`);
    }
    // Ekran görüntüsü (sıkıştırılmış sunum yolu da siyah): kaydedilir, ayrıca denetlenir
    const shot = await s.shot('projektor-bos', 'projector');
    const w = whole(shot.img);
    expect(w.max, `projektör ekran görüntüsü maks. kanal (${shot.img.w}x${shot.img.h})`).toBe(e2e.thresholds.black.maxChannel);
    // F6: #preview artık panel içinde ("Yüz koruma açık" rozeti, yuvarlak panel köşeleri). Rozet gizlenir, köşe payı
    // atılır (ui.previewShot); kalan bölge yalnız canvas pikselidir ve saf siyah olmalıdır (kural gevşemedi).
    const prev = await createUi(s).previewShot(testInfo, 'onizleme-bos');
    const pw = whole(decodePng(prev.buf));
    expect(pw.max, 'önizleme canvas ekran görüntüsü maks. kanal').toBe(e2e.thresholds.black.maxChannel);
    expect(pw.nonZero, 'önizleme canvas ekran görüntüsü sıfırdan farklı piksel').toBe(0);

    // F19b1 K21: tümüyle siyah nesne + hedefli bloom (ve hedefli rgbKaydır) katmanı: çıktı hâlâ (0,0,0); karartma çalışır
    const blk = await s.api.addNode('shape', { form: 'rect', x: 0, y: 0, width: 0.5, height: 0.5, color: '#000000' });
    await s.api.dispatchOk({ type: 'node.add', operator: 'bloomFx', params: { strength: 3, radius: 1, threshold: 0 }, targets: [blk] });
    await s.api.dispatchOk({ type: 'node.add', operator: 'rgbKaydirFx', params: { amount: 0.05, angle: 0 }, targets: [blk] });
    await s.api.frames(8);
    expect((await s.page.evaluate(() => window.studio.test.fxLayers())).active, 'K21 hedefli katman etkin').toBe(1);
    for (let i = 0; i < 3; i++) expectPureBlack(await readOut(s, 'projector'), `hedefli bloom projektör ${i + 1}`);
    await s.page.evaluate(() => window.studio.blackout.set(true));
    expectPureBlack(await readOut(s, 'projector'), 'hedefli bloom + karartma');
    await s.page.evaluate(() => window.studio.blackout.set(false));
    // F20a2 K9: yüzey var ama içeriği siyah (hedefli bloom ile) → çıktı hâlâ (0,0,0), karartma da (0,0,0)
    await test.step('K9 yüzey (siyah içerik + yüzey fx) → saf siyah; karartma çalışır', async () => {
      const sid = await sf(s, 'add', { corners: [0.1, 0.1, 0.9, 0.1, 0.9, 0.9, 0.1, 0.9], aspect: 1 });
      const blk2 = await s.api.addNode('shape', { form: 'rect', x: 0, y: 0, width: 0.5, height: 0.5, color: '#000000' });
      await sf(s, 'assign', blk2, sid);
      const fx = await s.api.dispatchOk({ type: 'node.add', operator: 'bloomFx', params: { strength: 3, radius: 1, threshold: 0 } });
      await s.api.dispatchOk({ type: 'node.setSurface', id: fx, surface: sid });
      await s.api.frames(8);
      expect((await sf(s, 'stats')).targets, 'yüzey etkin: içerik + fx halkası (1 + 2) hedef').toBe(3);
      for (let i = 0; i < 3; i++) expectPureBlack(await readOut(s, 'projector'), `yüzey siyah ${i + 1}`);
      await sf(s, 'testPattern', sid);
      await s.api.frames(4);
      expect(whole(await readOut(s, 'projector')).max, 'pozitif kontrol: test deseni yanar').toBeGreaterThan(0);
      await s.page.evaluate(() => window.studio.blackout.set(true));
      expectPureBlack(await readOut(s, 'projector'), 'yüzey test deseni + karartma');
      await s.page.evaluate(() => window.studio.blackout.set(false));
      await sf(s, 'testPattern', null);
    });
  });

});
