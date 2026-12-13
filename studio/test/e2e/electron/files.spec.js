// E41 · Electron dosya (K24): graph kur → Kaydet (diyalog taklit, geçici yol) → Yeni → Aç → store.state eşit ve dosya
// baytları ikinci kayıtla aynı; değişiklikten hemen sonra pencereyi kapat (gecikme dolmadan) → aynı userData ile aç →
// değişiklik var (kapanış flush, R8). Diyaloglar taklit: gerçek Belgeler klasörüne yazılmaz.
// Yalnız Electron (electron/ klasörü chromium projesinde koşmaz).
import { mkdirSync, mkdtempSync, readFileSync, existsSync, rmSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '../helpers/studio.js';
import { queueSave, queueOpen, queueMessage, dialogCalls, closeControlWindow, setFileAutosave } from '../helpers/electron.js';
import { config } from '../../../src/config.js';
import { e2e } from '../e2e.config.js';
import { shell } from '../../../electron/config.js';
import { PROJECT_TYPES } from '../../../src/core/project/templates.js';

const opacityIn = (f, id) => JSON.parse(readFileSync(f, 'utf8')).nodes.find((n) => n.id === id)?.params.opacity;
const tmp = () => mkdtempSync(join(tmpdir(), 'studio-e2e-files-'));
// Türkçe karakter ve boşluk içeren klasör (Windows/OneDrive yollarının vekili)
const trDir = (base) => join(base, 'Proje Çalışması şğüıöç');

/** Karmaşık küçük graph: iki shape, parametreler, ad, kapalı düğüm. */
async function buildGraph(api) {
  await api.dispatchOk({ type: 'project.rename', name: 'Işık Denemesi ÇĞİÖŞÜ' });
  const a = await api.addNode('shape', { form: 'ellipse', x: -0.3, y: 0.1, width: 0.4, height: 0.2, color: '#33aaff' });
  const b = await api.addNode('shape', { ...e2e.scenes.shape.params, color: '#ffcc00', rotation: 0.7 });
  await api.setParam(b, 'opacity', 0.35);
  await api.dispatchOk({ type: 'node.setEnabled', id: a, enabled: false });
  return [a, b];
}

test.describe('E41 Electron dosya', () => {
  test('E41 kaydet → yeni → aç: durum eşit, ikinci kayıtla baytlar aynı', async ({ studio }) => {
    const dir = tmp();
    try {
      const s = await studio.open();
      const app = s.electron.app;
      const [, nodeB] = await buildGraph(s.api);
      const saved = await s.api.state();
      const file1 = join(trDir(dir), 'birinci.studyo');
      const file2 = join(trDir(dir), 'ikinci.studyo');
      mkdirSync(trDir(dir), { recursive: true }); // gerçek diyalog var olan klasörü verir

      await queueSave(app, file1);
      const r1 = await s.api.saveProject();
      expect(r1, 'Kaydet').toMatchObject({ ok: true, name: 'birinci' });
      expect(existsSync(file1), 'dosya yazıldı').toBe(true);
      const bytes1 = readFileSync(file1);
      // F12d (ADR-0034 §6): kaydedilen yol son projeler listesinde (platform.project.recent → studioHost.projectRecent)
      const recent = await s.page.evaluate(async () => {
        const r = await window.studioHost.projectRecent();
        return r?.ok === false ? r : (r?.value ?? r?.data ?? r);
      });
      const list = Array.isArray(recent) ? recent : [];
      expect(list.map((r) => r.path), `son projeler: ${JSON.stringify(recent)}`).toContain(file1);
      expect(bytes1.length).toBeGreaterThan(50);
      expect(JSON.parse(bytes1.toString('utf8')).format).toBe(config.project.format);
      // atomik yazım: yan dosya kalmamalı
      expect(readdirSync(trDir(dir)).filter((f) => f !== 'birinci.studyo'), 'geçici dosya kalmamalı').toEqual([]);

      // Yeni → boş
      expect((await s.api.newProject()).ok).toBe(true);
      expect(Object.keys((await s.api.state()).nodes)).toHaveLength(0);

      // Aç → eşit
      await queueOpen(app, file1);
      const o = await s.api.openProject();
      expect(o, 'Aç').toMatchObject({ ok: true, name: 'birinci' });
      expect(await s.api.state(), 'açılan durum kaydedilenle eşit').toEqual(saved);
      expect(await s.api.canUndo(), 'açılış geçmişi sıfırlar').toBe(false);

      // İkinci kayıt (Farklı kaydet) → baytlar aynı
      await queueSave(app, file2);
      expect(await s.api.saveProjectAs()).toMatchObject({ ok: true, name: 'ikinci' });
      expect(readFileSync(file2).equals(bytes1), 'ikinci kayıt baytları birinciyle aynı').toBe(true);

      // Dosyası olan projede Kaydet diyaloğu AÇMAZ, aynı dosyaya yazar
      const before = (await dialogCalls(app)).length;
      await s.api.setParam(nodeB, 'opacity', 0.5);
      expect((await s.api.saveProject()).ok).toBe(true);
      expect((await dialogCalls(app)).length, 'dosyası olan projede Kaydet diyalog açmaz').toBe(before);
      expect(readFileSync(file2).equals(bytes1), 'Kaydet ikinci dosyaya yazar').toBe(false);
      expect(readFileSync(file1).equals(bytes1), 'birinci dosya dokunulmamış').toBe(true);
      // Yeni → Kaydet tekrar diyalog sorar
      await s.api.newProject();
      const n0 = (await dialogCalls(app)).length;
      expect(await s.api.saveProject(), 'iptal edilen diyalog').toMatchObject({ ok: false, canceled: true });
      expect((await dialogCalls(app)).length, 'Yeni sonrası Kaydet diyalog açar').toBe(n0 + 1);

      // F14c C5: .studyo bırakma → açılır; bırakılan dosya "mevcut proje" olmaz: Kaydet diyalog açar, önceki dosyaların baytları değişmez
      await test.step('proje bırakma: kirli + Kaydetme → açılır; Kaydet diyalog açar; önceki dosyalar dokunulmamış', async () => {
        // ADR-0036: dosyalı projede değişiklik dosyaya otomatik yazılır; "Kaydetme → dosya eski haliyle kalsın" yolu
        // yalnız otomatik kayıt kapalıyken var. Bu adım o yolu sınar.
        await setFileAutosave(s.page, false);
        await queueOpen(app, file1);
        expect(await s.api.openProject(), 'file1 açıldı (mevcut proje = file1)').toMatchObject({ ok: true, name: 'birinci' });
        const bytes2 = readFileSync(file2);
        const dropState = JSON.parse(bytes2.toString('utf8'));
        expect(dropState.format).toBe(config.project.format);
        await s.api.setParam(nodeB, 'opacity', 0.9); // kirli
        await queueMessage(app, 1); // onay: Kaydetme (discard)
        const b64 = bytes2.toString('base64');
        await s.page.evaluate(async (b) => {
          const bytes = Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
          const dt = new DataTransfer();
          dt.items.add(new File([bytes], 'ikinci.studyo', { type: '' }));
          const target = document.querySelector('.vp-stage');
          for (const t of ['dragenter', 'dragover', 'drop']) target.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt }));
        }, b64);
        await expect.poll(async () => (await s.api.state()).nodes[nodeB]?.params.opacity, { message: 'bırakılan proje açıldı (opacity 0,5)' }).toBe(0.5);
        const d0 = (await dialogCalls(app)).length;
        const r = await s.api.saveProject();
        expect(r, 'bırakılan proje için Kaydet (iptal edilen diyalog)').toMatchObject({ ok: false, canceled: true });
        const calls = await dialogCalls(app);
        expect(calls.length, 'Kaydet diyalog açar').toBe(d0 + 1);
        expect(calls.at(-1).type).toBe('save');
        expect(readFileSync(file1).equals(bytes1), 'birinci dosya dokunulmamış').toBe(true);
        expect(readFileSync(file2).equals(bytes2), 'ikinci dosya dokunulmamış').toBe(true);
      });

      // F15b T6: giriş ekranına .studyo bırakma → proje açılır, giriş kapanır; giris-drop-hint görünür
      await test.step('F15b: giriş diyaloğuna sentetik .studyo bırak', async () => {
        await closeControlWindow(s.electron);
        const g = await studio.open({ query: 'test=1&giris=1', projector: false });
        const dlg = g.page.getByTestId('giris');
        await expect(dlg, 'giriş açık').toBeVisible();
        await expect(g.page.getByTestId('giris-drop-hint'), 'giris-drop-hint görünür').toBeVisible();
        const n0 = Object.keys((await g.api.state()).nodes).length;
        const b64 = bytes1.toString('base64');
        await g.page.evaluate((b64) => {
          const dt = new DataTransfer();
          dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'birinci.studyo', { type: '' }));
          const t = document.querySelector('[data-testid=giris]');
          for (const ty of ['dragenter', 'dragover', 'drop']) t.dispatchEvent(new DragEvent(ty, { bubbles: true, cancelable: true, dataTransfer: dt }));
        }, b64);
        await expect.poll(async () => Object.keys((await g.api.state()).nodes).length, { message: 'giriş bırakma: proje açıldı' }).toBe(Object.keys(saved.nodes).length);
        expect(n0, 'bırakmadan önce sahne boş').toBe(0);
        await expect(dlg, 'giriş kapandı').toBeHidden();
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('E41 kapanış flush: değişiklikten hemen sonra kapat → aynı userData ile aç → değişiklik var; F15a dosyaya otomatik kayıt (K1-K7)', async ({ studio }) => {
    test.setTimeout(e2e.timeouts.electronTest * 2);
    const userData = tmp();
    try {
      const s1 = await studio.open({ electron: { userData } });
      const t0 = Date.now();
      await buildGraph(s1.api);
      const state = await s1.api.state();
      const msSinceChange = Date.now() - t0;
      // Gecikme (config.autosave.delayMs) dolmadan kapat: yalnız kapanış flush'ı yazabilir
      expect(msSinceChange, 'senaryo: kapanış gecikme dolmadan olmalı').toBeLessThan(config.autosave.delayMs);
      const autosaveFile = join(userData, 'projeler', config.autosave.fileName);
      expect(existsSync(autosaveFile), 'kapanıştan önce otomatik kayıt dosyası henüz yok').toBe(false);
      const code = await closeControlWindow(s1.electron);
      expect(code, 'çıkış kodu').toBe(0);
      expect(existsSync(autosaveFile), 'kapanış flush otomatik kaydı yazmalı').toBe(true);
      expect(s1.electron.mainLogs.some((l) => l.includes('otomatik kayıt boşaltıldı')), `ana süreç flush günlüğü: ${s1.electron.mainLogs.slice(-6).join(' | ')}`).toBe(true);

      const s2 = await studio.open({ electron: { userData } });
      expect(await s2.api.state(), 'yeniden açılışta son durum geri yüklenmeli').toEqual(state);
      expect(await s2.api.canUndo()).toBe(false);
      expect(await closeControlWindow(s2.electron), 's2 çıkış kodu').toBe(0); // tek örnek kilidi olasılığına karşı: ikinci kabuktan önce kapat

      // F15a (ADR-0036): dosyaya otomatik kayıt. K1-K5, K6 (Ayarlar kutusu: Electron'da var), K7 (giriş Projeler). Yeni test eklenmez (ADR-0031):
      // bu ikinci E41 testi genişledi; ayrı kullanıcı klasörü kullanır.
      await test.step('F15a dosyaya otomatik kayıt', async () => {
        const userData2 = tmp();
        const dir = tmp();
      const F = config.autosave;
      const file = join(dir, 'bagli.studyo');
      const opacityIn = (f, id) => JSON.parse(readFileSync(f, 'utf8')).nodes.find((n) => n.id === id)?.params.opacity;
      const inoOf = (f) => statSync(f, { throwIfNoEntry: false })?.ino ?? null;
      try {
        const a = await studio.open({ electron: { userData: userData2 } });
        const app = a.electron.app;
        const [, nodeB] = await buildGraph(a.api);
        const dirty = () => a.api.call('commands.checkDirty');
        await queueSave(app, file);
        expect(await a.api.saveProject(), 'Kaydet').toMatchObject({ ok: true });
        expect(await dirty(), 'kayıttan sonra temiz').toBe(false);

        // K2: 5 art arda değişim → tek yazım; içerik store ile eşit; temiz; süre ≤ fileDelayMs + 1500
        const ino0 = inoOf(file);
        const t0 = Date.now();
        for (const v of [0.11, 0.12, 0.13, 0.14, 0.15]) {
          await a.api.setParam(nodeB, 'opacity', v);
          await a.page.waitForTimeout(60);
        }
        await expect.poll(() => opacityIn(file, nodeB), { timeout: F.fileDelayMs + 1500 + 500, message: 'K2: dosya değişikliği aldı' }).toBe(0.15);
        const writeMs = Date.now() - t0;
        const inos = new Set([ino0]);
        for (let i = 0; i < 25; i++) { inos.add(inoOf(file)); await a.page.waitForTimeout(100); }
        expect(inos.size, 'K2: 5 değişim → bir yazım (yeni dosya kimliği 1)').toBe(2);
        expect(await dirty(), 'K2: yazımdan sonra temiz').toBe(false);
        console.log(`[e2e] E41 F15a K2: son değişiklikten dosyaya ${writeMs} ms (sınır ${F.fileDelayMs + 1500})`);

        // K4: Canlı'da değişiklik dosyaya yazılmaz; çıkışta ≤ 1500 ms içinde yazılır
        await a.page.evaluate(() => document.activeElement?.blur?.());
        await a.page.keyboard.press('Tab');
        await expect(a.page.locator('[data-scene-mode="1"]'), 'Canlı açık').toHaveCount(1);
        const liveBytes = readFileSync(file);
        await a.api.setParam(nodeB, 'opacity', 0.21);
        await a.page.waitForTimeout(F.fileDelayMs * 2);
        expect(readFileSync(file).equals(liveBytes), 'K4: Canlı\'da dosya baytları değişmez').toBe(true);
        const tx = Date.now();
        await a.page.keyboard.press('Tab');
        await expect(a.page.locator('[data-scene-mode="1"]')).toHaveCount(0);
        await expect.poll(() => opacityIn(file, nodeB), { timeout: 1500, message: 'K4: Canlı\'dan çıkış ≤ 1500 ms' }).toBe(0.21);
        console.log(`[e2e] E41 F15a K4: Canlı çıkışından dosyaya ${Date.now() - tx} ms`);

        // K6: Ayarlar kutusu görünür, değer settings'e yazılır; kapalıyken dosya değişmez, ⌘S yazar
        await a.page.locator('.app-settings').click();
        const box = a.page.getByTestId('ayar-otomatik-dosya');
        await expect(box, 'K6: kutu Ayarlar\'da görünür').toBeVisible();
        await expect(box, 'K6: varsayılan açık').toBeChecked();
        await box.uncheck();
        expect(await a.page.evaluate((k) => localStorage.getItem(k), F.toFileKey), 'K6: ayar yazıldı').toBe('false');
        await a.page.keyboard.press('Escape');
        const offBytes = readFileSync(file);
        await a.api.setParam(nodeB, 'opacity', 0.31);
        await a.page.waitForTimeout(F.fileDelayMs + 1500);
        expect(readFileSync(file).equals(offBytes), 'K6: toFile=false → dosya değişmez').toBe(true);
        const sd0 = (await dialogCalls(app)).filter((c) => c.type === 'save').length;
        expect((await a.api.saveProject()).ok, 'K6: ⌘S çalışır').toBe(true);
        expect(opacityIn(file, nodeB), 'K6: ⌘S dosyayı yazdı').toBe(0.31);
        expect((await dialogCalls(app)).filter((c) => c.type === 'save').length, 'K6: ⌘S diyalog açmadı').toBe(sd0);
        await setFileAutosave(a.page, true);

        // K1/K3: değişiklik → hemen kapat (kapanış flush dosyayı yazar) → aynı userData ile aç
        await a.api.setParam(nodeB, 'opacity', 0.41);
        expect(await closeControlWindow(a.electron), 'çıkış kodu').toBe(0);
        expect(opacityIn(file, nodeB), 'kapanış flush dosyayı güncelledi').toBe(0.41);

        const b = await studio.open({ query: `${e2e.testQuery}&giris=1`, electron: { userData: userData2 } });
        const app2 = b.electron.app;
        const dirty2 = () => b.api.call('commands.checkDirty');
        expect(await dirty2(), 'K3: yuva = dosya → açılış temiz').toBe(false);
        // K7: giriş ekranı Projeler
        await expect(b.page.getByTestId('giris'), 'giriş ekranı açık').toBeVisible();
        await expect(b.page.getByTestId('giris-ac'), 'K7: Dosyadan aç… görünür').toBeVisible();
        const row = b.page.getByTestId('giris-son-0');
        await expect(row, 'K7: kaydedilen proje listede').toBeVisible();
        await expect(row).toContainText('Işık Denemesi');
        await expect(row.locator('.gr-son-tur'), 'K7: tür etiketi').not.toHaveText('');
        await expect(row.locator('.gr-son-zaman'), 'K7: tarih').not.toHaveText('');
        await b.shot('giris-projeler-electron', 'control');
        await expect(row, 'K7: açık proje satırı current').toHaveAttribute('data-current', 'true');
        // F16b: yuva = dosya → bu satır açık projedir (current): tıklayınca yalnız giriş kapanır, durum aynı kalır
        await row.click();
        await expect(b.page.getByTestId('giris'), 'K7: tıklayınca giriş kapanır').toBeHidden();
        expect(await dirty2(), 'K7: açılan proje temiz').toBe(false);
        expect((await b.api.state()).nodes[nodeB]?.params.opacity, 'K7: dosya içeriği açıldı').toBe(0.41);

        // K1: yeniden açılışta bağ sürer: ⌘S diyalog açmadan dosyaya yazar
        await b.api.setParam(nodeB, 'opacity', 0.51);
        const s0 = (await dialogCalls(app2)).filter((c) => c.type === 'save').length;
        expect((await b.api.saveProject()).ok, 'K1: ⌘S').toBe(true);
        expect((await dialogCalls(app2)).filter((c) => c.type === 'save').length, 'K1: showSaveDialog çağrısı 0').toBe(s0);
        expect(opacityIn(file, nodeB), 'K1: ⌘S dosyayı yazdı').toBe(0.51);
        expect(await dirty2(), 'K1: ⌘S sonrası temiz').toBe(false);

        // K5: dosya dışarıdan silinir → otomatik yazım yeniden yaratmaz, uyarı, sonraki ⌘S diyalog açar
        rmSync(file);
        await b.api.setParam(nodeB, 'opacity', 0.61);
        await expect(b.page.locator('.app-message'), 'K5: bağ düştü iletisi').toContainText('bulunamadı', { timeout: F.fileDelayMs + 1500 });
        expect(existsSync(file), 'K5: silinen dosya yeniden yaratılmadı').toBe(false);
        const s1 = (await dialogCalls(app2)).filter((c) => c.type === 'save').length;
        expect(await b.api.saveProject(), 'K5: ⌘S diyalog açar (iptal)').toMatchObject({ ok: false, canceled: true });
        expect((await dialogCalls(app2)).filter((c) => c.type === 'save').length, 'K5: ⌘S save diyaloğu').toBe(s1 + 1);
        expect(existsSync(file), 'K5: iptal sonrası dosya yok').toBe(false);
      } finally {
        rmSync(userData2, { recursive: true, force: true, maxRetries: 3 });
        rmSync(dir, { recursive: true, force: true });
      }
      });

      // F16a (ADR-0039): proje kütüphanesi K1-K5. Yeni test eklenmez (ADR-0031): bu test genişledi; geçici STUDIO_DOCUMENTS_DIR.
      await test.step('F16a proje kütüphanesi K1-K5', async () => {
        const F = config.autosave;
        const turTitle = PROJECT_TYPES.find((t) => t.id === 'beden').title;
        const ud = tmp();
        const fname = (f) => { const j = JSON.parse(readFileSync(f, 'utf8')); return j.meta?.name ?? j.name; };
        try {
          const a = await studio.open({ electron: { userData: ud } });
          const app = a.electron.app;
          const lib = join(a.electron.documentsDir, shell.files.projectsFolder);
          const files = () => (existsSync(lib) ? readdirSync(lib).filter((f) => f.endsWith('.studyo')).sort() : []);
          const dirty = () => a.api.call('commands.checkDirty');
          const msgs = async () => (await dialogCalls(app)).filter((c) => c.type !== 'save' && c.type !== 'open').length;
          const startTur = (tur) => a.api.call('commands.newProject', { tur });
          const nameOf = async () => (await a.api.state()).meta.name;
          const recent = () => a.page.evaluate(async () => { const r = await window.studioHost.projectRecent(); return r?.value ?? r?.data ?? r; });
          expect(files(), 'başlangıçta klasörde dosya yok').toEqual([]);

          // K1: tür → dosya hemen, ad = tür başlığı + sıra; ikincisi "… 2"; 1 silinince yeniden 1
          expect((await startTur('beden')).ok).toBe(true);
          expect(files(), 'K1: ilk dosya').toEqual([`${turTitle} 1.studyo`]);
          expect(await nameOf(), 'K1: meta.name').toBe(`${turTitle} 1`);
          const first = join(lib, `${turTitle} 1.studyo`);
          expect(fname(first), 'K1: dosyadaki ad').toBe(`${turTitle} 1`);
          expect((await recent()).some((r) => r.path === first && r.current), 'K1: son projelerde ve current').toBe(true);
          expect(await dirty(), 'K1: yaratılınca temiz').toBe(false);
          const seed = readFileSync(first, 'utf8');
          expect((await startTur('beden')).ok).toBe(true);
          expect(files(), 'K1: ikinci dosya').toEqual([`${turTitle} 1.studyo`, `${turTitle} 2.studyo`]);
          rmSync(first);
          expect((await startTur('beden')).ok).toBe(true);
          expect(files(), 'K1: en küçük boş sıra yeniden 1').toEqual([`${turTitle} 1.studyo`, `${turTitle} 2.studyo`]);

          // K2: dosyalı proje düzenlendi → hemen newProject → onay kutusu yok, eski dosya düzenlemeyi içerir
          expect((await startTur('beden')).ok).toBe(true); // → "… 3"
          const cur = join(lib, `${turTitle} 3.studyo`);
          expect(existsSync(cur), 'K2: ön koşul dosya').toBe(true);
          const nodeId = await a.api.addNode('shape');
          await a.api.setParam(nodeId, 'opacity', 0.37);
          const m0 = await msgs();
          expect((await startTur('bos')).ok, 'K2: Yeni sorusuz').toBe(true);
          expect(await msgs(), 'K2: showMessageBox çağrısı 0').toBe(m0);
          expect(opacityIn(cur, nodeId), 'K2: eski dosya düzenlemeyi içerir').toBe(0.37);

          // K3: bos türü → yeni dosya yok, temiz; ilk düzenlemeden sonra ≤ fileDelayMs+1,5 s dosya
          const before = files();
          expect(await dirty(), 'K3: boş proje temiz').toBe(false);
          expect(files(), 'K3: boş proje dosya yaratmaz').toEqual(before);
          const t3 = Date.now();
          await a.api.addNode('shape');
          await expect.poll(() => files().length, { timeout: F.fileDelayMs + 1500, message: 'K3: ilk düzenleme dosya yaratır' }).toBe(before.length + 1);
          console.log(`[e2e] E41 F16a K3: ilk düzenlemeden dosyaya ${Date.now() - t3} ms (sınır ${F.fileDelayMs + 1500})`);
          expect((await recent()).filter((r) => r.current), 'K3: son projelerde tek current').toHaveLength(1);

          // K5: project.rename → eski yok, yeni var, ⌘S diyalog açmaz, son projelerde tek girdi
          const oldName = await nameOf();
          const oldFile = join(lib, `${oldName}.studyo`);
          expect(existsSync(oldFile), 'K5: ön koşul dosya').toBe(true);
          await expect.poll(() => dirty(), { timeout: F.fileDelayMs + 1500 }).toBe(false);
          const tr = Date.now();
          await a.api.dispatchOk({ type: 'project.rename', name: 'Yeniden Adlı Çalışma ğüş' });
          const newFile = join(lib, 'Yeniden Adlı Çalışma ğüş.studyo');
          await expect.poll(() => existsSync(newFile), { timeout: F.renameDelayMs + 1000, message: 'K5: yeni ad dosyası' }).toBe(true);
          console.log(`[e2e] E41 F16a K5: ad değişiminden dosya adına ${Date.now() - tr} ms (sınır ${F.renameDelayMs + 1000})`);
          expect(existsSync(oldFile), 'K5: eski dosya yok').toBe(false);
          const rec = await recent();
          expect(rec.filter((r) => r.path === newFile), 'K5: yeni yol tek girdi').toHaveLength(1);
          expect(rec.some((r) => r.path === oldFile), 'K5: eski yol son projelerde yok').toBe(false);
          const sv = (await dialogCalls(app)).filter((c) => c.type === 'save').length;
          expect((await a.api.saveProject()).ok, 'K5: ⌘S').toBe(true);
          expect((await dialogCalls(app)).filter((c) => c.type === 'save').length, 'K5: ⌘S save diyaloğu açmaz').toBe(sv);
          expect(fname(newFile), 'K5: dosya içeriği yeni ad').toBe('Yeniden Adlı Çalışma ğüş');

          // K4: dosyasız dolu kurtarma yuvası (v0.27) → açılışta kütüphanede dosya, son projelerde current, temiz, bağ yazıldı
          expect(await closeControlWindow(a.electron), 'çıkış kodu').toBe(0);
          const ud4 = tmp();
          try {
            const k = await studio.open({ electron: { userData: ud4 }, autosave: seed });
            const lib4 = join(k.electron.documentsDir, shell.files.projectsFolder);
            await expect.poll(() => (existsSync(lib4) ? readdirSync(lib4).filter((f) => f.endsWith('.studyo')) : []), { timeout: 5000, message: 'K4: yuva kütüphanede dosyaya döndü' }).toEqual([`${turTitle} 1.studyo`]);
            const r4 = await k.page.evaluate(async () => { const r = await window.studioHost.projectRecent(); return r?.value ?? r?.data ?? r; });
            expect(r4.some((r) => r.current && r.path.endsWith(`${turTitle} 1.studyo`)), 'K4: son projelerde current').toBe(true);
            expect(await k.api.call('commands.checkDirty'), 'K4: temiz').toBe(false);
            expect(existsSync(join(ud4, shell.files.dir, shell.files.linkName)), 'K4: bağ yazıldı').toBe(true);
          } finally {
            rmSync(ud4, { recursive: true, force: true, maxRetries: 3 });
          }
        } finally {
          rmSync(ud, { recursive: true, force: true, maxRetries: 3 });
        }
      });
    } finally {
      rmSync(userData, { recursive: true, force: true, maxRetries: 3 });
    }
  });
});
