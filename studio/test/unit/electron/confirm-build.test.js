// confirm-build.test.js: kaydedilmemiş değişiklik IPC'si, Düzeni sıfırla menü yolu, derleme kipi (F6 T5, K14, K18).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shell } from '../../../electron/config.js';
import { registerIpc } from '../../../electron/lib/ipc.js';
import { distStatus } from '../../../electron/lib/freshness.js';
import viteConfig, { stampPlugin } from '../../../vite.config.js';

const root = resolve(import.meta.dirname, '../../..');
let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'studio-t5-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('registerIpc: confirmUnsaved + documentEdited', () => {
  function setup({ frameUrl = 'studio://app/index.html', response = 1 } = {}) {
    const handlers = {};
    const ipcMain = { handle: (c, f) => (handlers[c] = f), on() {} };
    const wc = { id: 3, send: vi.fn() };
    const win = { webContents: wc, isDestroyed: () => false, setDocumentEdited: vi.fn() };
    const dialog = { showMessageBox: vi.fn(async () => ({ response })) };
    registerIpc({
      ipcMain, dialog, shell,
      paths: { projectsDir: join(dir, 'p'), documentsDir: dir },
      getControlWindow: () => win,
      originRules: { protocol: shell.protocol, start: 'studio://app/index.html', loopbackHosts: shell.security.loopbackHosts },
      log: () => {}, fail: () => {},
    });
    return { handlers, dialog, win, ev: { sender: wc, senderFrame: { parent: null, url: frameUrl } } };
  }
  const C = shell.ipc.channels;

  it('showMessageBox pencereye bağlı çağrılır; yanıt id olarak döner (taklitli diyalog)', async () => {
    for (const [response, id] of [[0, 'save'], [1, 'discard'], [2, 'cancel']]) {
      const { handlers, dialog, win, ev } = setup({ response });
      expect(await handlers[C.confirmUnsaved](ev, 'Gösteri')).toEqual({ ok: true, value: id });
      expect(dialog.showMessageBox).toHaveBeenCalledWith(win, expect.objectContaining({ buttons: ['Kaydet', 'Kaydetme', 'Vazgeç'] }));
    }
  });
  it('yabancı origin reddedilir, diyalog açılmaz', async () => {
    const { handlers, dialog, ev } = setup({ frameUrl: 'https://kotu.example/' });
    expect((await handlers[C.confirmUnsaved](ev, 'x')).ok).toBe(false);
    expect((await handlers[C.documentEdited](ev, true)).ok).toBe(false);
    expect(dialog.showMessageBox).not.toHaveBeenCalled();
  });
});

describe('derleme kipi (K18, U-HOOK-1..2)', () => {
  it('U-HOOK-2 distStatus: kip uyuşmazlığı yeniden derletir (varsayılan beklenen production), any denetlemez', () => {
    mkdirSync(join(dir, 'dist'));
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src/a.js'), 'x');
    const old = Date.now() / 1000 - 100;
    writeFileSync(join(dir, 'dist/index.html'), 'x');
    const opts = { distDir: 'dist', index: 'index.html', inputs: ['src'] };
    const stamp = (mode) => writeFileSync(join(dir, 'dist', shell.build.stampFile), JSON.stringify({ mode }));
    const settle = async () => {
      const { utimesSync } = await import('node:fs');
      utimesSync(join(dir, 'src/a.js'), old, old);
      utimesSync(join(dir, 'src'), old, old);
    };
    return settle().then(() => {
      expect(distStatus(dir, opts)).toMatchObject({ stale: true, reason: expect.stringContaining('bilinmiyor') }); // damga yok
      stamp('paket');
      expect(distStatus(dir, opts)).toMatchObject({ stale: true, reason: expect.stringContaining('beklenen production') });
      expect(distStatus(dir, { ...opts, mode: 'any' }).stale).toBe(false);
      expect(distStatus(dir, { ...opts, mode: 'paket' }).stale).toBe(false);
      stamp('production');
      expect(distStatus(dir, opts).stale).toBe(false);
      expect(distStatus(dir, { ...opts, mode: 'paket' }).stale).toBe(true);
    });
  });

});
