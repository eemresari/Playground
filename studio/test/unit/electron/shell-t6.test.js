// T6 hızlı testleri: kabuğun saf lib/ işlevleri ve platform adaptörleri (sahte ortamla). Kapsamlı U-EL-* T8'de.
import { mkdtempSync, readdirSync, readFileSync, rmSync, existsSync } from 'node:fs';
import * as realFs from 'node:fs';
import * as realFsp from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shell } from '../../../electron/config.js';
import { writeAtomic, writeAtomicSync } from '../../../electron/lib/files.js';
import { senderAllowed } from '../../../electron/lib/ipcRules.js';
import { registerIpc } from '../../../electron/lib/ipc.js';
import { config } from '../../../src/config.js';

const root = resolve(import.meta.dirname, '../../..');
let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'studyo-t6-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('files: atomik yazım', () => {
  it('EPERM rename yeniden denenir (sync + async), kalıcı hatada geçici dosya silinir', async () => {
    const f = join(dir, 'b.studyo');
    const retry = { attempts: 3, delayMs: 1, codes: ['EPERM'] };
    let n = 0;
    const fs = { ...realFs, renameSync: (a, b) => (++n < 3 ? (() => { throw Object.assign(new Error('x'), { code: 'EPERM' }); })() : realFs.renameSync(a, b)) };
    writeAtomicSync(f, 'ok', { retry, fs });
    expect(n).toBe(3);
    expect(readFileSync(f, 'utf8')).toBe('ok');

    let m = 0;
    const fsp = { ...realFsp, rename: async () => { m++; throw Object.assign(new Error('y'), { code: 'EPERM' }); } };
    await expect(writeAtomic(f, 'yeni', { retry, fsp })).rejects.toThrow('y');
    expect(m).toBe(3);
    expect(readFileSync(f, 'utf8')).toBe('ok');
    expect(readdirSync(dir)).toEqual(['b.studyo']);
  });

});

describe('ipcRules', () => {
  const rules = { protocol: shell.protocol, start: 'studio://app/index.html', loopbackHosts: shell.security.loopbackHosts };
  it('gönderen: yalnız kontrol penceresi + ana çerçeve + uygulama origin', () => {
    expect(senderAllowed({ isControl: true, isMainFrame: true, frameUrl: 'studio://app/index.html' }, rules)).toBe(true);
    expect(senderAllowed({ isControl: true, isMainFrame: true, frameUrl: 'http://localhost:5280/' }, rules)).toBe(true);
    expect(senderAllowed({ isControl: false, isMainFrame: true, frameUrl: 'studio://app/index.html' }, rules)).toBe(false);
    expect(senderAllowed({ isControl: true, isMainFrame: false, frameUrl: 'studio://app/index.html' }, rules)).toBe(false);
    expect(senderAllowed({ isControl: true, isMainFrame: true, frameUrl: 'https://example.com/' }, rules)).toBe(false);
    expect(senderAllowed({ isControl: true, isMainFrame: true, frameUrl: null }, rules)).toBe(false);
  });
});

describe('registerIpc (sahte ipcMain/dialog)', () => {
  function setup({ frameUrl = 'studio://app/index.html', saveTo, openFrom } = {}) {
    const handlers = {};
    const on = {};
    const ipcMain = { handle: (c, f) => (handlers[c] = f), on: (c, f) => (on[c] = f) };
    const wc = { id: 7, send: vi.fn() };
    const win = { webContents: wc, isDestroyed: () => false };
    const dialog = {
      showSaveDialog: vi.fn(async () => (saveTo ? { canceled: false, filePath: saveTo } : { canceled: true })),
      showOpenDialog: vi.fn(async () => (openFrom ? { canceled: false, filePaths: [openFrom] } : { canceled: true, filePaths: [] })),
      showMessageBox: vi.fn(async () => ({})),
    };
    const ipc = registerIpc({
      ipcMain, dialog, shell,
      paths: { projectsDir: join(dir, 'projeler'), documentsDir: dir },
      getControlWindow: () => win,
      originRules: { protocol: shell.protocol, start: 'studio://app/index.html', loopbackHosts: shell.security.loopbackHosts },
      log: () => {}, fail: () => {},
    });
    const ev = { sender: wc, senderFrame: { parent: null, url: frameUrl } };
    return { handlers, on, ev, dialog, ipc, wc };
  }
  const C = shell.ipc.channels;

  it('yabancı origin reddedilir', async () => {
    const { handlers, ev } = setup({ frameUrl: 'https://kotu.example/' });
    expect((await handlers[C.autosaveWrite](ev, 'x')).ok).toBe(false);
    expect(existsSync(join(dir, 'projeler'))).toBe(false);
  });

  it('kaydet → (yol hatırlanır) kaydet → reset → kaydet diyalog; aç', async () => {
    const target = join(dir, 'Gösteri');
    const { handlers, ev, dialog } = setup({ saveTo: target, openFrom: join(dir, 'Gösteri.studyo') });
    expect(await handlers[C.projectSave](ev, 'v1', { suggestedName: 'Gösteri' })).toEqual({ ok: true, value: { name: 'Gösteri' } });
    expect(readFileSync(`${target}.studyo`, 'utf8')).toBe('v1');
    await handlers[C.projectSave](ev, 'v2', { as: false });
    expect(dialog.showSaveDialog).toHaveBeenCalledTimes(1);
    expect(readFileSync(`${target}.studyo`, 'utf8')).toBe('v2');
    await handlers[C.projectReset](ev);
    // Diyalog uzantısız ad verdi ve uzantılı dosya zaten var: onay o dosya için alınmadı → yazılmaz
    const r3 = await handlers[C.projectSave](ev, 'v3', {});
    expect(r3.ok).toBe(false);
    expect(r3.error).toMatch(/zaten var/);
    expect(dialog.showSaveDialog).toHaveBeenCalledTimes(2);
    expect(readFileSync(`${target}.studyo`, 'utf8')).toBe('v2');
    dialog.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: `${target}.studyo` });
    await handlers[C.projectSave](ev, 'v3', {});
    expect(dialog.showSaveDialog).toHaveBeenCalledTimes(3);
    expect(await handlers[C.projectOpen](ev)).toEqual({ ok: true, value: { name: 'Gösteri', text: 'v3', token: expect.any(String) } });
  });

});
