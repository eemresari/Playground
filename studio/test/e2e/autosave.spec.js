// E40 · otomatik kayıt (K23): değişiklik → delayMs + 300 ms bekle → yeniden yükle → store.state aynı; yeniden yüklemeden
// sonra geçmiş boş ve yeniden yazma yok; bozuk otomatik kayıtla açılış → boş proje, konsol hatası 0 (fixture denetler),
// bozuk kayıt ayrı saklanır. Tarayıcıda localStorage, Electron'da userData/projeler dosyası (aynı uygulama yolu).
import { test, expect } from './helpers/studio.js';
import { waitReady } from './helpers/studio.js';
import { config } from '../../src/config.js';
import { e2e } from './e2e.config.js';

const WAIT = config.autosave.delayMs + e2e.waits.autosavePad;
const KEY = config.autosave.storageKey;

test.describe('E40 otomatik kayıt', () => {
  test('E40 değişiklik → bekle → yeniden yükle → durum aynı', async ({ studio }) => {
    const s = await studio.open();
    const a = await s.api.addNode('shape', { ...e2e.scenes.shape.params, color: '#ff8800', x: 0.25 });
    const b = await s.api.addNode('shape', { form: 'ellipse', width: 0.3, height: 0.2 });
    await s.api.setParam(b, 'opacity', 0.4);
    await s.api.dispatchOk({ type: 'project.rename', name: 'Çarşamba ışığı' });
    const before = await s.api.state();
    expect(Object.keys(before.nodes)).toHaveLength(2);
    await s.page.waitForTimeout(WAIT);

    await s.page.reload();
    await waitReady(s.page);
    expect(await s.api.state(), 'yeniden yüklemeden sonra graph durumu').toEqual(before);
    expect(await s.api.canUndo(), 'geri yüklenen proje geçmişi boş olmalı').toBe(false);
    expect(Object.keys((await s.api.state()).nodes)).toContain(a);
    // geri yükleme ekrana da yansır (kare çizilir): test kancası açık, projektör bağlı değil → önizleme
    await s.api.frames(2);
    const pv = await s.api.readOutput('preview');
    expect(pv.data.some((v, i) => (i & 3) !== 3 && v > 0), 'geri yüklenen sahne önizlemede görünmeli').toBe(true);
  });

  test('E40 bekleme süresinden önce kapanış: tarayıcıda sayfa gizlenince boşaltılır (flush yolu)', async ({ studio }) => {
    test.skip(studio.isElectron, 'Electron kapanış flush E41b');
    const s = await studio.open();
    await s.api.addNode('shape');
    const before = await s.api.state();
    // pagehide: otomatik kaydı hemen yazar (gecikme dolmadan)
    await s.page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    const saved = await s.page.evaluate((k) => localStorage.getItem(k), KEY);
    expect(saved, 'pagehide sonrası otomatik kayıt yazılmış olmalı').not.toBeNull();
    expect(JSON.parse(saved).nodes).toHaveLength(Object.keys(before.nodes).length);
  });

  test('E40 bozuk otomatik kayıt: boş proje açılır, konsol temiz, bozuk metin saklanır, sonraki açılış temiz', async ({ studio }) => {
    const bozuk = '{"format":"projeksiyon-studyosu","version":1,"nodes":[{"id":';
    const s = await studio.open({ autosave: bozuk });
    const st = await s.api.state();
    expect(Object.keys(st.nodes), 'bozuk kayıtla boş proje').toHaveLength(0);
    expect(await s.api.canUndo()).toBe(false);
    // uygulama çalışır durumda: komut kabul eder
    await s.api.addNode('shape');
    await s.page.waitForTimeout(WAIT);
    await s.page.reload();
    await waitReady(s.page);
    expect(Object.keys((await s.api.state()).nodes), 'ikinci açılışta yeni kayıt geri yüklenmeli (bozuk kayıt tekrar denenmedi)').toHaveLength(1);
    if (!studio.isElectron) {
      const kept = await s.page.evaluate((k) => localStorage.getItem(`${k}.bozuk`), KEY);
      expect(kept, 'bozuk kayıt ayrı anahtarda saklanmalı').toBe(bozuk);
    } else {
      const { readdirSync, readFileSync } = await import('node:fs');
      const { join } = await import('node:path');
      const dir = join(s.electron.userData, 'projeler');
      const files = readdirSync(dir);
      const corrupt = files.find((f) => f !== config.autosave.fileName);
      expect(corrupt, `bozuk kayıt yan dosya olarak saklanmalı (klasör: ${files.join(', ')})`).toBeTruthy();
      expect(readFileSync(join(dir, corrupt), 'utf8')).toBe(bozuk);
    }
  });

  test('E40 geçerli JSON ama şema dışı otomatik kayıt: boş proje, konsol temiz', async ({ studio }) => {
    const s = await studio.open({ autosave: JSON.stringify({ format: 'projeksiyon-studyosu', version: 999, nodes: [] }) });
    expect(Object.keys((await s.api.state()).nodes)).toHaveLength(0);
    await s.api.addNode('shape');
    expect(Object.keys((await s.api.state()).nodes)).toHaveLength(1);
  });
});
