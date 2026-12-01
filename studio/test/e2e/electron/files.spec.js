// E41 · Electron dosya (K24): graph kur → Kaydet (diyalog taklit, geçici yol) → Yeni → Aç → store.state eşit ve dosya
// baytları ikinci kayıtla aynı; değişiklikten hemen sonra pencereyi kapat (gecikme dolmadan) → aynı userData ile aç →
// değişiklik var (kapanış flush, R8). Diyaloglar taklit: gerçek Belgeler klasörüne yazılmaz.
// Yalnız Electron (electron/ klasörü chromium projesinde koşmaz).
import { mkdirSync, mkdtempSync, readFileSync, existsSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect, waitReady } from '../helpers/studio.js';
import { queueSave, queueOpen, queueMessage, dialogCalls, closeControlWindow, clickMenu } from '../helpers/electron.js';
import { config } from '../../../src/config.js';
import { e2e } from '../e2e.config.js';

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
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('E41 menü: Düzen › Geri al/Yinele ve Dosya › Kaydet/Yeni menü öğeleri aynı komutları çalıştırır', async ({ studio }) => {
    const dir = tmp();
    try {
      const s = await studio.open();
      const app = s.electron.app;
      await s.api.addNode('shape');
      expect(Object.keys((await s.api.state()).nodes)).toHaveLength(1);
      expect(await clickMenu(app, 'edit-undo'), 'edit-undo bulunamadı').toBe(true);
      await expect.poll(async () => Object.keys((await s.api.state()).nodes).length, { message: 'menüden geri al' }).toBe(0);
      expect(await clickMenu(app, 'edit-redo')).toBe(true);
      await expect.poll(async () => Object.keys((await s.api.state()).nodes).length, { message: 'menüden yinele' }).toBe(1);
      const file = join(dir, 'menu.studyo');
      await queueSave(app, file);
      expect(await clickMenu(app, 'file-save')).toBe(true);
      await expect.poll(() => existsSync(file), { message: 'menüden Kaydet dosyayı yazmalı' }).toBe(true);
      expect(await clickMenu(app, 'file-new')).toBe(true);
      await expect.poll(async () => Object.keys((await s.api.state()).nodes).length, { message: 'menüden Yeni' }).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('E41 diyalog iptali: durum ve dosya değişmez', async ({ studio }) => {
    const s = await studio.open();
    await buildGraph(s.api);
    const before = await s.api.state();
    // F6 K14: proje kirli (buildGraph) → Aç önce "kaydedilmemiş değişiklik" sorar; "Kaydetme" (1) → devam, açma diyaloğu iptal
    await queueMessage(s.electron.app, 1);
    const o = await s.api.openProject(); // açma kuyruğu boş → iptal
    expect(o).toMatchObject({ ok: false, canceled: true });
    expect(await s.api.state()).toEqual(before);
    const calls = await dialogCalls(s.electron.app);
    expect(calls.map((c) => c.type), 'önce onay, sonra açma diyaloğu').toEqual(['message', 'open']);
  });

  test('E41 bozuk proje dosyası açılmaz: hata bildirilir, durum değişmez', async ({ studio }) => {
    const dir = tmp();
    try {
      const s = await studio.open();
      await buildGraph(s.api);
      const before = await s.api.state();
      const bad = join(dir, 'bozuk.studyo');
      writeFileSync(bad, '{"format":"yanlis"');
      await queueOpen(s.electron.app, bad);
      await queueMessage(s.electron.app, 1); // F6 K14: kirli proje → "Kaydetme" (discard) ile devam
      const r = await s.api.openProject();
      expect(r.ok, 'bozuk dosya reddedilmeli').toBe(false);
      expect(r.error?.message ?? '', 'Türkçe hata iletisi').toMatch(/açılamadı/i);
      expect(await s.api.state(), 'durum değişmemeli').toEqual(before);
      // Beklenen hata bildirimi: uygulama console.error + ana süreç [studio:error] yazar. Doğrula, sonra temizle
      // (fixture konsol temizliği aksi halde bu BEKLENEN iletiyi hata sayardı).
      expect(s.errors.some((e) => e.includes('Proje açılamadı')), `konsolda hata iletisi bekleniyordu: ${JSON.stringify(s.errors)}`).toBe(true);
      s.errors.splice(0);
      s.electron.mainErrors.splice(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('E41 kapanış flush: değişiklikten hemen sonra kapat → aynı userData ile aç → değişiklik var', async ({ studio }) => {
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
    } finally {
      rmSync(userData, { recursive: true, force: true, maxRetries: 3 });
    }
  });
});
