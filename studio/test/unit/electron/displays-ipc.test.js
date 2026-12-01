// F8b2 T25b: projektör ekran IPC'si. Saf kurallar (ipcRules) + sahte ipcMain ile registerIpc + platform adaptörü.
import { describe, it, expect, vi } from 'vitest';
import { displayChoice, displayList } from '../../../electron/lib/ipcRules.js';
import { registerIpc } from '../../../electron/lib/ipc.js';
import { shell } from '../../../electron/config.js';
import { createElectronPlatform } from '../../../src/platform/electron.js';
import { createBrowserPlatform } from '../../../src/platform/browser.js';

const D = [
  { id: 1, bounds: { x: 0, y: 0, width: 1440, height: 900 }, label: 'Dahili' },
  { id: 22, bounds: { x: 1440, y: 0, width: 1920, height: 1080 }, label: '' },
];

describe('ipcRules: displayList / displayChoice', () => {
  it('liste şekli: ad boşsa "Ekran N", ana ve etkin işaretli', () => {
    expect(displayList(D, 1, 22)).toEqual([
      { id: 1, label: 'Dahili', width: 1440, height: 900, primary: true, active: false },
      { id: 22, label: 'Ekran 2', width: 1920, height: 1080, primary: false, active: true },
    ]);
  });
  it('kimlik yalnız sonlu tam sayı ve listede varsa kabul', () => {
    expect(displayChoice(22, D)).toBe(22);
    for (const bad of [99, 1.5, NaN, Infinity, '1', null, undefined, {}, [1], true]) expect(displayChoice(bad, D)).toBeNull();
    expect(displayChoice(1, [])).toBeNull();
  });
});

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
  it('displays verilmezse kanallar kurulmaz; notifyDisplaysChanged kontrol penceresine gider', () => {
    const { handlers, ipc, wc } = setup(false);
    expect(handlers[C.displaysList]).toBeUndefined();
    setup();
    ipc.notifyDisplaysChanged();
    expect(wc.send).toHaveBeenCalledWith(C.displaysChanged);
  });
});

describe('platform.displays', () => {
  const noop = { console: { error() {} }, target: null, storage: null };
  it('Electron: list/select/onChange köprüyü sarar; hata fırlatmaz', async () => {
    let cb = null;
    const host = {
      onCommand() {},
      displaysList: async () => ({ ok: true, value: displayList(D, 1, 1) }),
      projectorDisplaySet: vi.fn(async (id) => (id === 22 ? { ok: true, value: null } : { ok: false, error: 'x' })),
      onDisplaysChanged: (fn) => ((cb = fn), () => (cb = null)),
    };
    const p = createElectronPlatform(host, noop);
    expect((await p.displays.list()).length).toBe(2);
    expect(await p.displays.select(22)).toEqual({ ok: true });
    expect(await p.displays.select(5)).toEqual({ ok: false });
    const fn = vi.fn();
    const off = p.displays.onChange(fn);
    cb();
    expect(fn).toHaveBeenCalledTimes(1);
    off();
    expect(cb).toBeNull();
  });
  it('tarayıcı: null', () => {
    expect(createBrowserPlatform().displays).toBeNull();
  });
});
