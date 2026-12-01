// confirm-build.test.js: kaydedilmemiş değişiklik IPC'si, Düzeni sıfırla menü yolu, derleme kipi (F6 T5, K14, K18).
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shell } from '../../../electron/config.js';
import { confirmChoice, confirmOptions } from '../../../electron/lib/ipcRules.js';
import { registerIpc } from '../../../electron/lib/ipc.js';
import { buildKind, distStatus, readStamp } from '../../../electron/lib/freshness.js';
import { findWords } from '../../../electron/lib/distScan.js';
import { studioCallScript } from '../../../electron/lib/studioApi.js';
import viteConfig, { stampPlugin } from '../../../vite.config.js';

const root = resolve(import.meta.dirname, '../../..');
let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'studio-t5-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('confirmOptions / confirmChoice (K14)', () => {
  const cfg = shell.ipc.confirmUnsaved;
  it('düğmeler Kaydet / Kaydetme / Vazgeç; varsayılan Kaydet, Esc Vazgeç; ad iletide', () => {
    const o = confirmOptions('Gösteri', cfg, shell.files.defaultName);
    expect(o.buttons).toEqual(['Kaydet', 'Kaydetme', 'Vazgeç']);
    expect(o.defaultId).toBe(0);
    expect(o.buttons[o.cancelId]).toBe('Vazgeç');
    expect(o.message).toContain('Gösteri');
  });
  it('ad temizlenir: kontrol karakteri, boş → Adsız, uzun kesilir', () => {
    expect(confirmOptions('a\nb\u0000c', cfg, 'Adsız').message).toContain('a b c');
    expect(confirmOptions('   ', cfg, 'Adsız').message).toContain('Adsız');
    expect(confirmOptions(42, cfg, 'Adsız').message).toContain('Adsız');
    const long = confirmOptions('x'.repeat(500), cfg, 'Adsız').message;
    expect(long).toContain('x'.repeat(cfg.nameMaxLength));
    expect(long).not.toContain('x'.repeat(cfg.nameMaxLength + 1));
  });
  it('ad `$&` / `$1` gibi değiştirme desenlerini içerse de olduğu gibi yazılır', () => {
    const m = confirmOptions('a$&b$`c', cfg, 'Adsız').message;
    expect(m).toContain('a$&b$`c');
  });
  it('yanıt indeksi → id; geçersiz → cancel', () => {
    expect(confirmChoice(0, cfg)).toBe('save');
    expect(confirmChoice(1, cfg)).toBe('discard');
    expect(confirmChoice(2, cfg)).toBe('cancel');
    for (const bad of [-1, 3, 1.5, '0', null, undefined, NaN]) expect(confirmChoice(bad, cfg)).toBe('cancel');
  });
});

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
  it('documentEdited yalnız true ile işaretler', async () => {
    const { handlers, win, ev } = setup();
    await handlers[C.documentEdited](ev, true);
    await handlers[C.documentEdited](ev, 'evet');
    expect(win.setDocumentEdited.mock.calls).toEqual([[true], [false]]);
  });
  it('preload yeni kanalları ve köprü işlevlerini açar', () => {
    const src = readFileSync(join(root, 'electron/preload.cjs'), 'utf8');
    expect(src).toContain(`'${C.confirmUnsaved}'`);
    expect(src).toMatch(/confirmUnsaved: \(name\) => ipcRenderer\.invoke\(CH\.confirmUnsaved, String\(name\)\)/);
    expect(src).toMatch(/setDocumentEdited: \(dirty\) => ipcRenderer\.invoke\(CH\.documentEdited, Boolean\(dirty\)\)/);
  });
});

describe('Düzeni sıfırla menü yolu', () => {
  it('studioApi.resetLayout sabit yol; ana süreç menüsünde Görünüm içinde, Delete hızlandırıcısı yok', () => {
    expect(shell.studioApi.resetLayout).toBe('commands.resetLayout');
    expect(studioCallScript(shell.studioApi.resetLayout)).toContain('"resetLayout"');
    const main = readFileSync(join(root, 'electron/main.js'), 'utf8');
    expect(main).toMatch(/id: 'reset-layout', label: 'Düzeni sıfırla', click: \(\) => callStudio\('resetLayout'\)/);
    expect(main).not.toMatch(/accelerator: '(Delete|Backspace)'/);
  });
});

describe('derleme kipi (K18, U-HOOK-1..2)', () => {
  it('U-HOOK-1 vite define: yalnız paket kipinde false', () => {
    expect(viteConfig({ mode: 'paket', command: 'build' }).define.__STUDIO_TEST_HOOKS__).toBe('false');
    for (const mode of ['production', 'development', 'test']) {
      expect(viteConfig({ mode, command: 'build' }).define.__STUDIO_TEST_HOOKS__).toBe('true');
    }
    expect(buildKind('paket', 'paket')).toBe('paket');
    expect(buildKind('test', 'paket')).toBe('production');
  });

  it('kip damgası: eklenti dist/.studio-build.json yazar', () => {
    for (const [mode, kind] of [['paket', 'paket'], ['production', 'production']]) {
      const out = join(dir, mode);
      const p = stampPlugin();
      p.configResolved({ root: dir, mode, build: { outDir: mode } });
      p.closeBundle();
      expect(readStamp(dir, { distDir: mode, stampFile: shell.build.stampFile })).toBe(kind);
      expect(readFileSync(join(out, shell.build.stampFile), 'utf8')).toBe(`{"mode":"${kind}"}\n`);
    }
  });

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

  it('findWords: kelime sınırıyla arar (readOutputs / setFaceSource eşleşmez), alt klasörleri tarar, js dışını atlar', () => {
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'assets/a.js'), 'const t={readOutput:1,x:readOutputs(),setFaceSource(){}};');
    writeFileSync(join(dir, 'assets/b.js'), 'a.setFace(e);audioFrame();');
    writeFileSync(join(dir, 'assets/c.txt'), 'installTestHooks');
    const found = findWords(dir, shell.build.hookStrings);
    expect(found.map((f) => `${f.word}@${f.file}`).sort()).toEqual(['audioFrame@assets/b.js', 'readOutput@assets/a.js', 'setFace@assets/b.js']);
    expect(findWords(dir, ['installTestHooks'])).toEqual([]);
  });
});
