// E67 (Electron yolu) · kaydedilmemiş değişiklik onayı (F6a K14): yerel diyalog (dialog.showMessageBox taklit, helpers/electron.js
// queueMessage) — kirliyken Yeni/Aç önce sorar; Vazgeç durumu ve geçmişi korur; Kaydetme boş proje açar; Kaydet önce kaydeder;
// temizken ve kaydedilmiş duruma geri alınınca sorulmaz. Tarayıcı yolu (`confirm`) test/e2e/ui.spec.js E67'de.
// Yalnız Electron (electron/ klasörü chromium projesinde koşmaz).
import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '../helpers/studio.js';
import { e2e } from '../e2e.config.js';
import { clickMenu, dialogCalls, queueMessage, queueOpen, queueSave, setFileAutosave } from '../helpers/electron.js';
import { openUi, uiOf } from '../helpers/ui-flows.js';
import { shell } from '../../../electron/config.js';
import { fitWindowSize } from '../../../electron/lib/window-size.js';

const O = e2e.objects;
const C = e2e.ui.confirm;
const IDX = Object.fromEntries(shell.ipc.confirmUnsaved.buttons.map((b, i) => [b.id, i])); // save 0, discard 1, cancel 2

test.describe('E67 Electron kaydedilmemiş değişiklik', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E67 yerel onay: Vazgeç korur, Kaydetme boş proje, Kaydet önce kaydeder, temizken sorulmaz; Aç için de aynısı', async ({ studio }) => {
    const dir = mkdtempSync(join(tmpdir(), 'studio-e2e-dirty-'));
    try {
      const s = await openUi(studio, { projector: false, electron: { env: { STUDIO_FAKE_SPOTIFY: e2e.lyrics.json } } });
      const app = s.electron.app;
      // F15b2: kontrol penceresi genişliği = fitWindowSize(shell.window, workArea) (1440 + 280 + 20 = 1740; ekrana kıstırılır)
      {
        const got = await app.evaluate(({ screen }) => {
          return { wa: screen.getPrimaryDisplay().workArea };
        });
        got.width = s.electron.launchBounds.width; // açılışta (test harness'ın yeniden boyutlamasından önce)
        got.request = await app.evaluate(() => globalThis.studioShell.windowRequest);
        const want = fitWindowSize(shell.window, got.wa);
        console.log('F15B2-WIN', JSON.stringify({ ...got, want: want.width }));
        expect(shell.window.width, 'istenen genişlik 1740').toBe(1740);
        expect(got.request, 'BrowserWindow isteği = fitWindowSize').toEqual(want);
        // Gerçek genişlik OS'ça daraltılabilir (macOS Stage Manager sol şeridi workArea'ya yansımaz; ölçüm 1579): aşmaz, alt sınırın altına düşmez
        expect(got.width, 'pencere genişliği isteği aşmaz').toBeLessThanOrEqual(want.width);
        expect(got.width, 'pencere genişliği ≥ minWidth').toBeGreaterThanOrEqual(want.minWidth);
      }
      await setFileAutosave(s.page, false); // F15a: dosyaya otomatik yazım kapalı (eski beklenti: kirli kalır)
      const ui = uiOf(s);
      const calls = () => dialogCalls(app);
      const dirty = async () => ((await s.page.locator('.app-dirty').isVisible()) ? '1' : '0');
      expect([IDX.save, IDX.discard, IDX.cancel], 'düğme sırası config ile uyumlu').toEqual([0, 1, 2]);
      expect([C.save, C.discard, C.cancel]).toEqual(['save', 'discard', 'cancel']);

      // temiz proje: sorulmaz
      expect((await s.api.newProject()).ok).toBe(true);
      expect(await calls(), 'temizken Yeni onay sormaz').toHaveLength(0);

      // kirli: Vazgeç → durum ve geçmiş aynı
      await ui.addFromLibrary(O.names.shape);
      await expect.poll(dirty, { message: 'değişiklik sonrası kirli (•)', timeout: 5_000 }).toBe('1');
      const state = JSON.stringify(await s.api.state());
      const history = await ui.history();
      await queueMessage(app, IDX.cancel);
      expect(await s.api.newProject(), 'Vazgeç → iptal').toMatchObject({ ok: false, canceled: true });
      let c = await calls();
      expect(c.map((x) => x.type), 'yalnız onay sorusu, başka diyalog yok').toEqual(['message']);
      expect(c[0].message, 'onay metni proje adını içerir').toContain((await s.api.state()).meta.name);
      expect(c[0].buttons, 'düğmeler Kaydet / Kaydetme / Vazgeç').toEqual(shell.ipc.confirmUnsaved.buttons.map((b) => b.label));
      expect(JSON.stringify(await s.api.state()), 'Vazgeç: durum aynı').toBe(state);
      expect(await ui.history(), 'Vazgeç: geçmiş aynı').toEqual(history);

      // menüden Yeni (F12d, ADR-0034): giriş ekranını açar (onay yok); Boş + Başlat → newProject aynı onayı sorar → Vazgeç
      expect(await clickMenu(app, 'file-new')).toBe(true);
      await expect(s.page.getByTestId('giris'), 'menü Yeni giriş ekranını açar').toBeVisible();
      expect(await calls(), 'giriş ekranı açılınca onay sorulmaz').toHaveLength(1);
      await queueMessage(app, IDX.cancel);
      await s.page.getByTestId('giris-tur-bos').click();
      await s.page.getByTestId('giris-baslat').click();
      await expect.poll(async () => (await calls()).length, { message: 'giriş Başlat de onay sorar' }).toBe(2);
      expect(JSON.stringify(await s.api.state())).toBe(state);

      // Aç: Vazgeç → açma diyaloğu hiç açılmaz
      await queueMessage(app, IDX.cancel);
      expect(await s.api.openProject()).toMatchObject({ ok: false, canceled: true });
      c = await calls();
      expect(c.map((x) => x.type), 'Aç: yalnız onay').toEqual(['message', 'message', 'message']);

      // Kaydet: önce kaydedilir, sonra boş proje
      const file = join(dir, 'onay.studyo');
      await queueMessage(app, IDX.save);
      await queueSave(app, file);
      expect((await s.api.newProject()).ok, 'Kaydet → sonra boş proje').toBe(true);
      expect(existsSync(file), 'Kaydet dosyayı yazdı').toBe(true);
      expect(JSON.parse(readFileSync(file, 'utf8')).format).toBeTruthy();
      expect(Object.keys((await s.api.state()).nodes), 'boş proje').toHaveLength(0);
      await expect.poll(dirty, { message: 'boş proje temiz' }).toBe('0');

      // Kaydet seçilip kaydetme diyaloğu iptal edilirse: iptal, durum aynı (iş kaybolmaz)
      await ui.addFromLibrary(O.names.shape);
      const s2 = JSON.stringify(await s.api.state());
      await queueMessage(app, IDX.save); // kaydetme diyaloğu kuyruğu boş → iptal
      expect(await s.api.newProject(), 'kaydetme iptal → Yeni iptal').toMatchObject({ ok: false, canceled: true });
      expect(JSON.stringify(await s.api.state()), 'iş kaybolmadı').toBe(s2);

      // Kaydetme (discard) → boş proje; sonra Aç: temizken sorulmaz
      await queueMessage(app, IDX.discard);
      expect((await s.api.newProject()).ok, 'Kaydetme → boş proje').toBe(true);
      expect(Object.keys((await s.api.state()).nodes)).toHaveLength(0);
      const n0 = (await calls()).filter((x) => x.type === 'message').length;
      await queueOpen(app, file);
      expect((await s.api.openProject()).ok, 'temizken Aç doğrudan açılır').toBe(true);
      expect((await calls()).filter((x) => x.type === 'message').length, 'temizken Aç onay sormaz').toBe(n0);
      expect(Object.keys((await s.api.state()).nodes), 'dosya açıldı').toHaveLength(1);

      // Aç + kirli: Kaydetme → açma diyaloğu çalışır
      await ui.addFromLibrary(O.names.line);
      await queueMessage(app, IDX.discard);
      await queueOpen(app, file);
      expect((await s.api.openProject()).ok, 'kirliyken Aç: Kaydetme ile devam').toBe(true);
      expect(Object.keys((await s.api.state()).nodes), 'açılan dosya geri geldi').toHaveLength(1);

      // değişiklik → geri al (kaydedilmiş duruma dönüş): sorulmaz
      await ui.addFromLibrary(O.names.shape);
      await ui.undo();
      const n1 = (await calls()).filter((x) => x.type === 'message').length;
      expect((await s.api.newProject()).ok, 'geri alınca temiz → Yeni onaysız').toBe(true);
      expect((await calls()).filter((x) => x.type === 'message').length, 'kaydedilmiş duruma geri alınca onay sorulmaz').toBe(n1);

      // F18a K14: sahte Spotify (STUDIO_FAKE_SPOTIFY): Ayarlar > Lirik durumu, önbellek özeti, temizle, kapatınca "Kapalı"
      await test.step('K14 Ayarlar > Lirik: Hazır (≤ 5 sn), önbellek ≥ 1 şarkı, temizle → boş, kutu kapalı → Kapalı', async () => {
        await s.api.addNode('lirik');
        await s.page.locator('.app-settings').click();
        const box = s.page.getByTestId('ayar-lirik');
        await expect(box, 'Lirik kutusu görünür').toBeVisible();
        const toggle = s.page.getByTestId('ayar-lirik-acik');
        const durum = s.page.getByTestId('ayar-lirik-durum');
        const onbellek = s.page.getByTestId('ayar-lirik-onbellek');
        await expect(toggle, 'varsayılan: Spotify okuma açık').toBeChecked();
        await expect(durum, 'durum Hazır').toHaveText('Hazır', { timeout: e2e.lyrics.readyTimeoutMs });
        await expect(onbellek, 'önbellekte ≥ 1 şarkı').toHaveText(/^[1-9]\d* şarkı/);
        await s.page.getByTestId('ayar-lirik-temizle').click();
        await expect(onbellek, 'temizle → boş').toHaveText('Önbellek boş');
        await toggle.uncheck();
        await expect(durum, 'kapatınca Kapalı').toHaveText('Kapalı');
        console.log(`[e2e] K14 electron: durum Hazır, önbellek temizlendi, kapalı: ${await durum.innerText()}`);
        await s.shot('k14-lirik-ayarlar', 'control');
        await s.page.keyboard.press('Escape');
      });

      // F19c K41: Düzen menüsü kopyala/yapıştır/çoğalt (ADR-0043)
      await test.step('K41 Düzen menüsü: edit-copy/paste/duplicate, CmdOrCtrl+C/V/D; tıklama çoğaltır; metin alanında Çoğalt etkisiz', async () => {
        const info = await app.evaluate(({ Menu }) => Object.fromEntries(['edit-copy', 'edit-paste', 'edit-duplicate'].map((id) => {
          const i = Menu.getApplicationMenu()?.getMenuItemById(id);
          return [id, i ? i.accelerator : null];
        })));
        expect(info, 'menü öğeleri ve hızlandırıcılar').toEqual({ 'edit-copy': 'CmdOrCtrl+C', 'edit-paste': 'CmdOrCtrl+V', 'edit-duplicate': 'CmdOrCtrl+D' });
        const count = async () => Object.keys((await s.api.state()).nodes).length;
        const id = await s.api.addNode(e2e.scenes.shape.operator);
        await ui.select(id);
        const n0 = await count();
        expect(await clickMenu(app, 'edit-duplicate'), 'edit-duplicate tıklandı').toBe(true);
        await expect.poll(count, { message: 'Çoğalt menüsü nesneyi çoğalttı' }).toBe(n0 + 1);
        await ui.select(id);
        expect(await clickMenu(app, 'edit-copy')).toBe(true);
        expect(await count(), 'Kopyala graph değiştirmez').toBe(n0 + 1);
        expect(await clickMenu(app, 'edit-paste')).toBe(true);
        await expect.poll(count, { message: 'Yapıştır menüsü kopya ekledi' }).toBe(n0 + 2);
        // metin alanı odakta: Çoğalt graph'ı değiştirmez
        await ui.select(id);
        await s.page.keyboard.press('F2');
        await expect(s.page.locator('input:focus, textarea:focus').first(), 'metin alanı odakta').toBeVisible();
        const n1 = await count();
        await clickMenu(app, 'edit-duplicate');
        await s.api.frames(2);
        expect(await count(), 'metin alanında Çoğalt etkisiz').toBe(n1);
        await s.page.keyboard.press('Escape');
        console.log('[e2e] K41 electron: menü öğeleri + tıklama çoğaltma/yapıştırma tamam');
      });
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  });
});
