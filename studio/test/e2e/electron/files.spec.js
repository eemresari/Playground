// E41 · Electron dosya (K24): graph kur → Kaydet (diyalog taklit, geçici yol) → Yeni → Aç → store.state eşit ve dosya
// baytları ikinci kayıtla aynı; değişiklikten hemen sonra pencereyi kapat (gecikme dolmadan) → aynı userData ile aç →
// değişiklik var (kapanış flush, R8). Diyaloglar taklit: gerçek Belgeler klasörüne yazılmaz.
// Yalnız Electron (electron/ klasörü chromium projesinde koşmaz).
import { mkdirSync, mkdtempSync, readFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '../helpers/studio.js';
import { queueSave, queueOpen, queueMessage, dialogCalls, closeControlWindow } from '../helpers/electron.js';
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
