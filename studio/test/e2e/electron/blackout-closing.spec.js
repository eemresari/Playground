// F9 T46 · Electron: E117 projektör penceresi odakta B (K66); E119 kapanış onayı matrisi (K69-K71, K73).
// Yalnız Electron. Diyaloglar taklit (helpers/electron.js mockDialogs: 0 Kaydet, 1 Kaydetme, 2 Vazgeç).
import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '../helpers/studio.js';
import { queueSave, queueMessage, dialogCalls } from '../helpers/electron.js';
import { readOut, expectPureBlack, pollOut } from '../helpers/scene.js';
import { whole } from '../helpers/pixels.js';
import { e2e } from '../e2e.config.js';

const FW = e2e.scenes.fullWhite;
const tmp = () => mkdtempSync(join(tmpdir(), 'studio-e2e-closing-'));
const msgCalls = async (app) => (await dialogCalls(app)).filter((c) => c.type === 'message');
const dirtyShown = (s) => s.page.locator('.app-dirty').isVisible();
const makeDirty = async (s) => {
  await s.api.addNode('shape');
  await expect.poll(() => dirtyShown(s), { timeout: 5_000, message: 'kirli (•)' }).toBe(true);
};
const winAlive = (app) => app.evaluate(() => { const w = globalThis.studioShell.controlWindow; return Boolean(w) && !w.isDestroyed(); });
const requestClose = (app) => app.evaluate(() => { globalThis.studioShell.controlWindow.close(); });

test.describe('F9 Electron karartma + kapanış', () => {
  test('E117 projektör penceresi odakta B karartmayı değiştirir', async ({ studio }) => {
    const s = await studio.open({ projector: true });
    await s.api.addNode(FW.operator, FW.params);
    expect((await pollOut(s, (i) => whole(i).max > 0, { maxFrames: 8 })).ok, 'pozitif kontrol').toBe(true);
    await s.projector.bringToFront();
    await s.electron.app.evaluate(() => globalThis.studioShell.projectorWindow.focus());
    const get = () => s.page.evaluate(() => window.studio.blackout.get());
    expect(await get()).toBe(false);
    await s.projector.keyboard.press('b');
    await expect.poll(get, { message: 'projektör penceresinde B → açık' }).toBe(true);
    await s.api.frames(2);
    expectPureBlack(await readOut(s, 'projector'), 'B sonrası projektör');
    await s.shot('karartma-projektor-electron', 'projector');
    await s.projector.keyboard.press('Control+b');
    await s.projector.keyboard.press('Shift+b');
    expect(await get(), 'değiştiricili B etmez').toBe(true);
    await s.projector.keyboard.press('b');
    await expect.poll(get, { message: 'ikinci B → kapalı' }).toBe(false);
    expect((await pollOut(s, (i) => whole(i).max > 0, { maxFrames: 4 })).ok, 'içerik geri').toBe(true);
  });

  test('E119 kapanış: kirli → Vazgeç/eşzamanlı çift close/Kaydet iptal açık kalır, Kaydet yazar ve kapanır', async ({ studio }) => {
    const dir = tmp();
    try {
      const s = await studio.open();
      const app = s.electron.app;
      await makeDirty(s);
      // Vazgeç
      await queueMessage(app, 2);
      await requestClose(app);
      await expect.poll(async () => (await msgCalls(app)).length, { message: 'diyalog açıldı' }).toBe(1);
      expect((await msgCalls(app))[0].buttons, 'düğmeler').toEqual(expect.arrayContaining(['Kaydetme']));
      await s.page.waitForTimeout(500);
      expect(await winAlive(app), 'Vazgeç → açık').toBe(true);
      // eşzamanlı ikinci close tek diyalog
      await queueMessage(app, 2);
      await app.evaluate(() => { const w = globalThis.studioShell.controlWindow; w.close(); w.close(); });
      await s.page.waitForTimeout(800);
      expect((await msgCalls(app)).length, 'eşzamanlı çift close → tek diyalog (toplam 2)').toBe(2);
      expect(await winAlive(app)).toBe(true);
      // Kaydet + farklı kaydet iptal (kuyruk boş → iptal)
      await queueMessage(app, 0);
      await requestClose(app);
      await expect.poll(async () => (await dialogCalls(app)).filter((c) => c.type === 'save').length, { message: 'farklı kaydet diyaloğu' }).toBeGreaterThanOrEqual(1);
      await s.page.waitForTimeout(500);
      expect(await winAlive(app), 'Kaydet iptal → açık').toBe(true);
      // Kaydet + yol → dosya yazılır, kapanır
      const file = join(dir, 'kapanis.studyo');
      await queueMessage(app, 0);
      await queueSave(app, file);
      const exited = s.electron.exited;
      await requestClose(app);
      const code = await Promise.race([exited, new Promise((_, r) => setTimeout(() => r(new Error('süreç çıkmadı')), e2e.electron.close.exitTimeoutMs))]);
      expect(code, 'çıkış kodu').toBe(0);
      expect(existsSync(file), 'proje dosyası diske yazıldı').toBe(true);
      expect(readFileSync(file, 'utf8').length, 'dosya dolu').toBeGreaterThan(10);
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  });

});
