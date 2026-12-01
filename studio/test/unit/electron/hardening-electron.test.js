// hardening-electron.test.js: F5 otomatik düzeltme turu 1 (inceleme bulguları), kabuk kısmı.
// (1) açılan yol yalnız renderer onayıyla mevcut proje · (8) bozuk kayıt rename yeniden denemesi, sonradan eklenen
// uzantıyla onaysız üstüne yazma yok · (9) paketlide loopback uygulama değil, üretim CSP'si · (10) kapanış her durumda.
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import * as realFs from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shell } from '../../../electron/config.js';
import { keepCorruptSync } from '../../../electron/lib/files.js';
import { openedToken, savePath } from '../../../electron/lib/ipcRules.js';
import { registerIpc } from '../../../electron/lib/ipc.js';
import { isAppOrigin } from '../../../electron/lib/appUrl.js';
import { flushThenClose } from '../../../electron/lib/closing.js';
import { createElectronPlatform } from '../../../src/platform/electron.js';
import { CSP, cspPlugin } from '../../../vite.config.js';

const root = resolve(import.meta.dirname, '../../..');
let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'studyo-tur1-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const C = shell.ipc.channels;

function setup() {
  const handlers = {};
  const ipcMain = { handle: (c, f) => (handlers[c] = f), on: () => {} };
  const wc = { id: 3, send: vi.fn() };
  const win = { webContents: wc, isDestroyed: () => false };
  const queue = { save: [], open: [] };
  const dialog = {
    showSaveDialog: vi.fn(async () => (queue.save.length ? { canceled: false, filePath: queue.save.shift() } : { canceled: true })),
    showOpenDialog: vi.fn(async () => (queue.open.length ? { canceled: false, filePaths: [queue.open.shift()] } : { canceled: true, filePaths: [] })),
    showMessageBox: vi.fn(async () => ({})),
  };
  registerIpc({
    ipcMain, dialog, shell,
    paths: { projectsDir: join(dir, 'projeler'), documentsDir: dir },
    getControlWindow: () => win,
    originRules: { protocol: shell.protocol, start: 'studio://app/index.html', loopbackHosts: shell.security.loopbackHosts },
    log: () => {}, fail: () => {},
  });
  const ev = { sender: wc, senderFrame: { parent: null, url: 'studio://app/index.html' } };
  return { handlers, ev, dialog, queue };
}

describe('(1) açılan dosya yalnız renderer onayıyla mevcut proje olur', () => {
  it('onaysız açılış (ayrıştırma hatası) önceki projeyi korur; onaylı açılış Kaydet\'i oraya yönlendirir', async () => {
    const { handlers, ev, dialog, queue } = setup();
    const a = join(dir, 'A.studyo');
    const b = join(dir, 'B.studyo');
    writeFileSync(b, '{"format":"yeni-surum"}');
    queue.save.push(a);
    expect((await handlers[C.projectSave](ev, 'a1', {})).ok).toBe(true);

    // B açıldı ama renderer yükleyemedi → onay yok: Kaydet B'nin üstüne değil A'ya yazar
    queue.open.push(b);
    const o1 = await handlers[C.projectOpen](ev);
    expect(o1.value).toMatchObject({ name: 'B', text: '{"format":"yeni-surum"}' });
    expect(typeof o1.value.token).toBe('string');
    expect(o1.value.token).not.toContain(dir); // belirteç yol taşımaz
    await handlers[C.projectSave](ev, 'a2', {});
    expect(readFileSync(b, 'utf8')).toBe('{"format":"yeni-surum"}');
    expect(readFileSync(a, 'utf8')).toBe('a2');
    expect(dialog.showSaveDialog).toHaveBeenCalledTimes(1);

    // Yanlış belirteç → değişmez; doğru belirteç tek kullanımlık
    queue.open.push(b);
    const o2 = await handlers[C.projectOpen](ev);
    expect(await handlers[C.projectOpened](ev, 'baska')).toEqual({ ok: true, value: false });
    expect(await handlers[C.projectOpened](ev, o2.value.token)).toEqual({ ok: true, value: false }); // bekleyen silindi
    queue.open.push(b);
    const o3 = await handlers[C.projectOpen](ev);
    expect(await handlers[C.projectOpened](ev, o3.value.token)).toEqual({ ok: true, value: true });
    await handlers[C.projectSave](ev, 'b2', {});
    expect(readFileSync(b, 'utf8')).toBe('b2');
    expect(dialog.showSaveDialog).toHaveBeenCalledTimes(1);

    // reset bekleyen açılışı da unutturur
    queue.open.push(a);
    const o4 = await handlers[C.projectOpen](ev);
    await handlers[C.projectReset](ev);
    expect((await handlers[C.projectOpened](ev, o4.value.token)).value).toBe(false);
  });

  it('openedToken: boş/yanlış/eksik → null', () => {
    const p = { token: 't1', file: '/x/y.studyo' };
    expect(openedToken(p, 't1')).toBe('/x/y.studyo');
    expect(openedToken(p, 't2')).toBeNull();
    expect(openedToken(p, '')).toBeNull();
    expect(openedToken(undefined, 't1')).toBeNull();
    expect(openedToken({ token: '', file: 'f' }, '')).toBeNull();
  });

  it('Electron adaptörü: opened(picked) belirteci host.projectOpened\'a verir; belirteçsizde çağırmaz', async () => {
    const host = {
      onCommand: () => {},
      projectOpen: async () => ({ ok: true, value: { name: 'B', text: 't', token: 'k' } }),
      projectOpened: vi.fn(async () => ({ ok: true, value: true })),
      notify: async () => ({ ok: true }),
    };
    const p = createElectronPlatform(host, { target: null });
    const picked = await p.project.open();
    await p.project.opened(picked);
    expect(host.projectOpened).toHaveBeenCalledWith('k');
    await p.project.opened({ name: 'x', text: 't' });
    await p.project.opened(null);
    expect(host.projectOpened).toHaveBeenCalledTimes(1);
  });

  it('preload projectOpened\'ı açar', () => {
    const src = readFileSync(join(root, 'electron/preload.cjs'), 'utf8');
    expect(src).toMatch(/projectOpened: \(token\) => ipcRenderer\.invoke\(CH\.projectOpened, String\(token\)\)/);
  });
});

describe('(8) dosya: rename yeniden denemesi, sonradan eklenen uzantı', () => {
  it('keepCorruptSync: rename EPERM/EBUSY yeniden denenir', () => {
    const f = join(dir, 'otomatik-kayit.studyo');
    writeFileSync(f, 'bozuk');
    let n = 0;
    const fs = {
      ...realFs,
      renameSync: (a, b) => {
        if (++n < 3) throw Object.assign(new Error('meşgul'), { code: n === 1 ? 'EPERM' : 'EBUSY' });
        return realFs.renameSync(a, b);
      },
    };
    const kept = keepCorruptSync(f, 'metin', { retry: { attempts: 3, delayMs: 1, codes: ['EPERM', 'EBUSY'] }, fs });
    expect(n).toBe(3);
    expect(existsSync(f)).toBe(false);
    expect(readFileSync(kept, 'utf8')).toBe('bozuk');
    // sınır aşılırsa hata fırlar
    writeFileSync(f, 'bozuk2');
    const always = { ...realFs, renameSync: () => { throw Object.assign(new Error('kilitli'), { code: 'EBUSY' }); } };
    expect(() => keepCorruptSync(f, 'm', { retry: { attempts: 2, delayMs: 1, codes: ['EBUSY'] }, fs: always })).toThrow('kilitli');
  });

  it('savePath: uzantı eklenir; eklenen uzantıyla dosya varsa yazılmaz (hata)', () => {
    const exists = (p) => p === '/d/Var.studyo';
    expect(savePath('/d/Yeni', 'studyo', exists)).toEqual({ file: '/d/Yeni.studyo' });
    expect(savePath('/d/Var.studyo', 'studyo', exists)).toEqual({ file: '/d/Var.studyo' }); // diyalog onayladı
    expect(savePath('/d/Var', 'studyo', exists).error).toMatch(/Var\.studyo" zaten var/);
  });

  it('Kaydet diyaloğu uzantılı varsayılan ad ve filtreyle açılır', async () => {
    const { handlers, ev, dialog } = setup();
    await handlers[C.projectSave](ev, 't', { suggestedName: 'Gösteri' });
    const opts = dialog.showSaveDialog.mock.calls[0].at(-1);
    expect(opts.defaultPath.endsWith(`Gösteri.${shell.files.extension}`)).toBe(true);
    expect(opts.filters).toEqual([{ name: shell.files.filterName, extensions: [shell.files.extension] }]);
  });
});

describe('(9) paketli origin kuralı ve üretim CSP\'si', () => {
  const rules = { protocol: shell.protocol, start: 'studio://app/index.html', loopbackHosts: shell.security.loopbackHosts };
  it('loopback origin yalnız paketsizde uygulama origin\'i', () => {
    expect(isAppOrigin('http://localhost:5280/', rules)).toBe(true);
    expect(isAppOrigin('http://localhost:5280/', { ...rules, packaged: true })).toBe(false);
    expect(isAppOrigin('http://127.0.0.1:9/', { ...rules, packaged: true })).toBe(false);
    expect(isAppOrigin('http://localhost:5280/', { ...rules, start: 'http://localhost:5280/', packaged: true })).toBe(false);
    expect(isAppOrigin('studio://app/index.html', { ...rules, packaged: true })).toBe(true);
  });

  it('CSP: yalnız build\'de, head başına meta; satır içi betik ve eval yok', () => {
    const p = cspPlugin();
    expect(p.apply).toBe('build');
    const tags = p.transformIndexHtml.handler('<html></html>');
    expect(tags).toEqual([{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }]);
    expect(CSP).toContain("default-src 'self'");
    expect(CSP).toContain("script-src 'self' 'wasm-unsafe-eval';");
    // ADR-0020 §4: yalnız wasm derlemesi; JS eval belirteci ('unsafe-eval', tırnaklı) yasak
    expect(CSP).not.toContain("'unsafe-eval'");
    expect(CSP).not.toMatch(/https?:|\*/);
    expect(CSP).toContain("object-src 'none'");
  });

  it('HTML girişlerinde satır içi betik yok (script-src \'self\' ile çalışır)', () => {
    for (const f of ['index.html', 'projector.html']) {
      const html = readFileSync(join(root, f), 'utf8');
      const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter(([, attrs, body]) => !/\bsrc=/.test(attrs) || body.trim());
      expect(inline, f).toEqual([]);
    }
  });
});

describe('(10) kapanış: boşaltma ne olursa olsun pencere kapanır', () => {
  const quiet = () => ({ log: vi.fn(), fail: vi.fn() });
  it.each([
    ['yanıtladı', async () => true, 0],
    ['zaman aşımı', async () => false, 0],
    ['reddedildi', async () => { throw new Error('IPC koptu'); }, 1],
    ['eşzamanlı hata', () => { throw new Error('webContents yok'); }, 1],
  ])('%s → close çağrılır', async (_n, flush, fails) => {
    const q = quiet();
    const close = vi.fn();
    await flushThenClose({ flush, close, timeoutMs: 10, ...q });
    expect(close).toHaveBeenCalledTimes(1);
    expect(q.fail).toHaveBeenCalledTimes(fails);
  });

  it('close hatası yutulur ve bildirilir', async () => {
    const q = quiet();
    await expect(flushThenClose({ flush: async () => true, close: () => { throw new Error('x'); }, timeoutMs: 1, ...q })).resolves.toBeUndefined();
    expect(q.fail).toHaveBeenCalledTimes(1);
  });
});
