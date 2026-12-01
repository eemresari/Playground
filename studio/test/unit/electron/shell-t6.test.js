// T6 hızlı testleri: kabuğun saf lib/ işlevleri ve platform adaptörleri (sahte ortamla). Kapsamlı U-EL-* T8'de.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import * as realFs from 'node:fs';
import * as realFsp from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shell } from '../../../electron/config.js';
import { corruptName, keepCorruptSync, readText, readTextSync, writeAtomic, writeAtomicSync } from '../../../electron/lib/files.js';
import { checkText, displayName, notifyArgs, sanitizeFileName, saveOptions, senderAllowed, withExtension } from '../../../electron/lib/ipcRules.js';
import { studioCallScript } from '../../../electron/lib/studioApi.js';
import { registerIpc } from '../../../electron/lib/ipc.js';
import { createBrowserPlatform, downloadName } from '../../../src/platform/browser.js';
import { createElectronPlatform, FLUSH_COMMAND, unwrap } from '../../../src/platform/electron.js';
import { selectPlatform } from '../../../src/platform/index.js';
import { config } from '../../../src/config.js';

const root = resolve(import.meta.dirname, '../../..');
let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'studyo-t6-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('files: atomik yazım', () => {
  it('eşzamanlı ve eşzamansız yazım hedefi yazar, geçici dosya bırakmaz', async () => {
    const f = join(dir, 'a.studyo');
    writeAtomicSync(f, 'bir');
    expect(readFileSync(f, 'utf8')).toBe('bir');
    await writeAtomic(f, 'iki ğüşİ');
    expect(readFileSync(f, 'utf8')).toBe('iki ğüşİ');
    expect(readdirSync(dir)).toEqual(['a.studyo']);
  });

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

  it('yeniden denenmeyen hata hemen fırlar', () => {
    let n = 0;
    const fs = { ...realFs, renameSync: () => { n++; throw Object.assign(new Error('z'), { code: 'ENOSPC' }); } };
    expect(() => writeAtomicSync(join(dir, 'c'), 't', { retry: shell.files.renameRetry, fs })).toThrow('z');
    expect(n).toBe(1);
  });

  it('bozuk kayıt: dosya varsa yeniden adlandırılır (ham bayt), yoksa metin yazılır', () => {
    const date = new Date('2026-12-01T22:00:00.000Z');
    expect(corruptName('otomatik-kayit.studyo', date)).toBe('otomatik-kayit.bozuk-2026-12-01T22-00-00-000Z.studyo');
    const f = join(dir, 'otomatik-kayit.studyo');
    writeFileSync(f, Buffer.from([0xff, 0x7b]));
    const kept = keepCorruptSync(f, 'metin', { date });
    expect(existsSync(f)).toBe(false);
    expect([...readFileSync(kept)]).toEqual([0xff, 0x7b]);
    const kept2 = keepCorruptSync(f, 'metin', { date: new Date(date.getTime() + 1) });
    expect(readFileSync(kept2, 'utf8')).toBe('metin');
  });

  it('okuma: yok → null, sınır aşımı → hata', async () => {
    expect(readTextSync(join(dir, 'yok'), 10)).toEqual({ ok: true, text: null });
    const f = join(dir, 'b');
    writeFileSync(f, '12345678901');
    expect(readTextSync(f, 10).ok).toBe(false);
    expect((await readText(f, 10)).error).toMatch(/çok büyük/);
    expect(await readText(f, 100)).toEqual({ ok: true, text: '12345678901' });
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
  it('metin boyutu', () => {
    expect(checkText('abc', 10)).toBeNull();
    expect(checkText('ğğğğğğ', 10)).toMatch(/büyük/); // 12 bayt
    expect(checkText(42, 10)).toMatch(/Metin/);
  });
  it('dosya adı indirgeme yol taşımaz', () => {
    const o = { defaultName: 'Adsız', maxLength: 120 };
    expect(sanitizeFileName('../../etc/passwd', o)).toBe('etc passwd');
    expect(sanitizeFileName('C:\\x\\y', o)).toBe('C x y');
    expect(sanitizeFileName('Sahne: İlk', o)).toBe('Sahne İlk');
    expect(sanitizeFileName('CON', o)).toBe('_CON');
    expect(sanitizeFileName('  ', o)).toBe('Adsız');
    expect(sanitizeFileName(null, o)).toBe('Adsız');
    expect(withExtension('/a/b', 'studyo')).toBe('/a/b.studyo');
    expect(displayName('/a/Gösteri.STUDYO', 'studyo')).toBe('Gösteri');
    expect(saveOptions({ as: 'evet', suggestedName: 3, path: '/x' })).toEqual({ as: false, suggestedName: '' });
    expect(notifyArgs('kötü', 'm', shell.ipc).level).toBe('info');
  });
});

describe('studioApi', () => {
  it('yalnız sabit yollardan betik', () => {
    expect(studioCallScript('commands.undo')).toContain('window.studio?.["commands"]');
    expect(() => studioCallScript('a;alert(1)')).toThrow();
    expect(() => studioCallScript('')).toThrow();
    for (const p of Object.values(shell.studioApi)) expect(() => studioCallScript(p)).not.toThrow();
  });
});

describe('preload ↔ config', () => {
  const src = readFileSync(join(root, 'electron/preload.cjs'), 'utf8');
  it('kanal adları ve boyut sınırı config ile aynı', () => {
    for (const ch of Object.values(shell.ipc.channels)) expect(src).toContain(`'${ch}'`);
    expect(src).toContain(`MAX_BYTES = ${config.project.maxBytes}`);
    expect(shell.close.flushCommand).toBe(FLUSH_COMMAND);
  });
  it('yalnız electron modülü', () => {
    expect([...src.matchAll(/require\(([^)]*)\)/g)].map((m) => m[1])).toEqual(["'electron'"]);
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

  it('otomatik kayıt yaz/oku/boşalt/bozuk', async () => {
    const { handlers, on, ev } = setup();
    expect(await handlers[C.autosaveRead](ev)).toEqual({ ok: true, value: null });
    expect(await handlers[C.autosaveWrite](ev, '{"a":1}')).toEqual({ ok: true, value: null });
    expect(await handlers[C.autosaveRead](ev)).toEqual({ ok: true, value: '{"a":1}' });
    const sync = { ...ev };
    on[C.autosaveFlush](sync, 'son');
    expect(sync.returnValue).toEqual({ ok: true, value: null });
    expect(readFileSync(join(dir, 'projeler', shell.files.autosaveName), 'utf8')).toBe('son');
    await handlers[C.autosaveKeepCorrupt](ev, 'son');
    expect(readdirSync(join(dir, 'projeler')).some((n) => n.includes('.bozuk-'))).toBe(true);
    expect((await handlers[C.autosaveWrite](ev, 5)).ok).toBe(false);
  });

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

  it('sendCommand: yanıt ya da zaman aşımı', async () => {
    const { on, ev, ipc, wc } = setup();
    const p = ipc.sendCommand({ webContents: wc, isDestroyed: () => false }, 'flush', 1000);
    const { id } = wc.send.mock.calls[0][1];
    on[C.commandDone](ev, id);
    expect(await p).toBe(true);
    expect(await ipc.sendCommand({ webContents: wc, isDestroyed: () => false }, 'flush', 5)).toBe(false);
  });
});

describe('platform adaptörleri', () => {
  function fakeStorage() {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
  }
  it('tarayıcı: otomatik kayıt localStorage', async () => {
    const storage = fakeStorage();
    const p = createBrowserPlatform({ storage, document: null, target: null, console: { warn() {}, error() {}, info() {} } });
    expect(p.kind).toBe('browser');
    expect(await p.autosave.read()).toBeNull();
    await p.autosave.write('a');
    p.autosave.flush('b');
    expect(await p.autosave.read()).toBe('b');
    await p.autosave.keepCorrupt('bozuk');
    expect(storage.m.get(`${config.autosave.storageKey}.bozuk`)).toBe('bozuk');
    expect(downloadName('a/b:c', config.project)).toBe('a b c.studyo');
    expect(downloadName('', config.project)).toBe('Adsız.studyo');
  });

  it('electron: studioHost yanıtları açılır, flush komutu kapanış işleyicilerini çağırır', async () => {
    let cmd = null;
    const host = {
      autosaveRead: async () => ({ ok: true, value: 'x' }),
      autosaveWrite: async () => ({ ok: false, error: 'Disk dolu' }),
      autosaveFlush: () => ({ ok: true, value: null }),
      autosaveKeepCorrupt: async () => ({ ok: true, value: null }),
      projectOpen: async () => ({ ok: true, value: null }),
      projectSave: async (t, o) => ({ ok: true, value: { name: o.suggestedName } }),
      projectReset: async () => ({ ok: true, value: null }),
      notify: async () => ({ ok: true, value: null }),
      onCommand: (cb) => (cmd = cb),
    };
    const p = selectPlatform({ studioHost: host });
    expect(p.kind).toBe('electron');
    expect(await p.autosave.read()).toBe('x');
    await expect(p.autosave.write('y')).rejects.toThrow('Disk dolu');
    expect(await p.project.open()).toBeNull();
    expect(await p.project.save('t', { suggestedName: 'S' })).toEqual({ name: 'S' });
    const fn = vi.fn();
    const off = createElectronPlatform(host, { target: null }).onBeforeClose(fn);
    cmd(FLUSH_COMMAND);
    expect(fn).toHaveBeenCalledTimes(1);
    off();
    cmd(FLUSH_COMMAND);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(() => unwrap(undefined)).toThrow();
  });

  it('studioHost yoksa tarayıcı', () => {
    expect(selectPlatform({}).kind).toBe('browser');
  });
});
