// F8b2 T25b: projektör ekran IPC'si. Saf kurallar (ipcRules) + sahte ipcMain ile registerIpc + platform adaptörü.
import { describe, it, expect, vi } from 'vitest';
import { registerIpc } from '../../../electron/lib/ipc.js';
import { shell } from '../../../electron/config.js';

const D = [
  { id: 1, bounds: { x: 0, y: 0, width: 1440, height: 900 }, label: 'Dahili' },
  { id: 22, bounds: { x: 1440, y: 0, width: 1920, height: 1080 }, label: '' },
];

describe('registerIpc: displaysList / projectorDisplaySet', () => {
  function setup(withDisplays = true) {
    const handlers = {};
    const wc = { id: 7, send: vi.fn() };
    const win = { webContents: wc, isDestroyed: () => false };
    const select = vi.fn();
    const ipc = registerIpc({
      ipcMain: { handle: (c, f) => (handlers[c] = f), on: () => {} },
      dialog: {}, shell,
      paths: { projectsDir: '/yok', documentsDir: '/yok' },
      getControlWindow: () => win,
      originRules: { protocol: shell.protocol, start: 'studio://app/index.html', loopbackHosts: shell.security.loopbackHosts },
      log: () => {}, fail: () => {},
      displays: withDisplays ? { read: () => ({ displays: D, primaryId: 1, activeId: 1 }), select } : null,
    });
    const ev = { sender: wc, senderFrame: { parent: null, url: 'studio://app/index.html' } };
    return { handlers, ev, select, ipc, wc };
  }
  const C = shell.ipc.channels;

  it('liste döner; geçerli kimlik select çağırır', async () => {
    const { handlers, ev, select } = setup();
    const r = await handlers[C.displaysList](ev);
    expect(r.ok).toBe(true);
    expect(r.value.map((d) => d.id)).toEqual([1, 22]);
    expect((await handlers[C.projectorDisplaySet](ev, 22)).ok).toBe(true);
    expect(select).toHaveBeenCalledWith(22);
  });
  it('geçersiz kimlik ve yabancı gönderen reddedilir', async () => {
    const { handlers, ev, select } = setup();
    for (const bad of [99, 1.5, '22', null]) expect((await handlers[C.projectorDisplaySet](ev, bad)).ok).toBe(false);
    const evil = { ...ev, senderFrame: { parent: null, url: 'https://kotu.example/' } };
    expect((await handlers[C.projectorDisplaySet](evil, 22)).ok).toBe(false);
    expect((await handlers[C.displaysList](evil)).ok).toBe(false);
    expect(select).not.toHaveBeenCalled();
  });
});
