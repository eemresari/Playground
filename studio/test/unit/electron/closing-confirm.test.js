// F9 T39: kapanışta kaydedilmemiş değişiklik onayı. Saf karar (decideClose/afterConfirm) + ipc yansıması (isDirty/askUnsaved).
import { describe, it, expect, vi } from 'vitest';
import { afterConfirm, decideClose, decideQuit } from '../../../electron/lib/closing.js';
import { registerIpc } from '../../../electron/lib/ipc.js';
import { studioQueryScript } from '../../../electron/lib/studioApi.js';
import { shell } from '../../../electron/config.js';

const base = { dirty: false, smoke: false, forced: false, busy: false };

describe('decideQuit (before-quit: Vazgeç çıktı penceresini kapatmaz)', () => {
  it('kontrol penceresi varken quit onun close kararına yönlendirilir', () => {
    expect(decideQuit({ smoke: false, confirm: true, hasControlWindow: true })).toBe('redirect');
  });
  it('pencere yoksa (kapanış bitti → window-all-closed quit) döngü yok: proceed', () => {
    expect(decideQuit({ smoke: false, confirm: true, hasControlWindow: false })).toBe('proceed');
  });
  it('--smoke ve onay kapalıyken quit sürer', () => {
    expect(decideQuit({ smoke: true, confirm: true, hasControlWindow: true })).toBe('proceed');
    expect(decideQuit({ smoke: false, confirm: false, hasControlWindow: true })).toBe('proceed');
  });
});

describe('decideClose', () => {
  it('temiz proje onaysız kapanır; kirli proje sorar', () => {
    expect(decideClose(base)).toBe('close');
    expect(decideClose({ ...base, dirty: true })).toBe('confirm');
  });
  it('--smoke ve forced her zaman kapanır (diyalog yok)', () => {
    expect(decideClose({ ...base, dirty: true, smoke: true })).toBe('close');
    expect(decideClose({ ...base, dirty: true, forced: true, busy: true })).toBe('close');
    expect(decideClose({ ...base, dirty: true, smoke: true, busy: true })).toBe('close');
  });
  it('eşzamanlı ikinci close (Cmd+Q iki kez) yutulur: tek diyalog', () => {
    expect(decideClose({ ...base, dirty: true, busy: true })).toBe('ignore');
    expect(decideClose({ ...base, busy: true })).toBe('ignore');
  });
  it('matris: smoke/forced dışında busy > dirty', () => {
    for (const dirty of [false, true]) for (const busy of [false, true]) {
      const r = decideClose({ dirty, smoke: false, forced: false, busy });
      expect(r).toBe(busy ? 'ignore' : dirty ? 'confirm' : 'close');
    }
  });
});

describe('afterConfirm', () => {
  it('Kaydetme → kapan; Vazgeç → açık kal', () => {
    expect(afterConfirm('discard', false)).toBe('close');
    expect(afterConfirm('cancel', true)).toBe('stay');
  });
  it('Kaydet: kayıt temizlendiyse kapan, iptal/hata (hâlâ kirli) → açık kal', () => {
    expect(afterConfirm('save', true)).toBe('close');
    expect(afterConfirm('save', false)).toBe('stay');
  });
  it('bilinmeyen yanıt ve belirsiz bayrak açık bırakır', () => {
    expect(afterConfirm('x', true)).toBe('stay');
    expect(afterConfirm(undefined, true)).toBe('stay');
    expect(afterConfirm('save', undefined)).toBe('stay');
  });
});

describe('config: shell.close.confirm', () => {
  it('varsayılan açık', () => {
    expect(shell.close.confirm).toBe(true);
  });
});

describe('registerIpc: kirli bayrak yansıması + kapanış diyaloğu', () => {
  function setup(response = 0) {
    const handlers = {};
    const wc = { id: 3, send: vi.fn() };
    let destroyed = false;
    const win = { webContents: wc, isDestroyed: () => destroyed, setDocumentEdited: vi.fn() };
    const dialog = { showMessageBox: vi.fn(async () => ({ response })) };
    const ipc = registerIpc({
      ipcMain: { handle: (c, f) => (handlers[c] = f), on: () => {} },
      dialog, shell,
      paths: { projectsDir: '/yok', documentsDir: '/yok' },
      getControlWindow: () => (destroyed ? null : win),
      originRules: { protocol: shell.protocol, start: 'studio://app/index.html', loopbackHosts: shell.security.loopbackHosts },
      log: () => {}, fail: () => {},
    });
    const ev = { sender: wc, senderFrame: { parent: null, url: 'studio://app/index.html' } };
    return { handlers, ev, ipc, dialog, win, destroy: () => (destroyed = true) };
  }
  const C = shell.ipc.channels;

  it('documentEdited bayrağı ana süreçte yansır; resetDirty temizler', async () => {
    const { handlers, ev, ipc, win } = setup();
    expect(ipc.isDirty()).toBe(false);
    await handlers[C.documentEdited](ev, true);
    expect(ipc.isDirty()).toBe(true);
    expect(win.setDocumentEdited).toHaveBeenCalledWith(true);
    await handlers[C.documentEdited](ev, false);
    expect(ipc.isDirty()).toBe(false);
    await handlers[C.documentEdited](ev, true);
    ipc.resetDirty(3);
    expect(ipc.isDirty()).toBe(false);
  });
  it('yabancı gönderen bayrağı değiştiremez', async () => {
    const { handlers, ev, ipc } = setup();
    const evil = { ...ev, senderFrame: { parent: null, url: 'https://kotu.example/' } };
    await handlers[C.documentEdited](evil, true);
    expect(ipc.isDirty()).toBe(false);
  });
  it('askUnsaved mevcut düğmelerle sorar; yanıt kimliğe çevrilir', async () => {
    for (const [response, id] of [[0, 'save'], [1, 'discard'], [2, 'cancel'], [9, 'cancel']]) {
      const { ipc, dialog, win } = setup(response);
      expect(await ipc.askUnsaved()).toBe(id);
      expect(dialog.showMessageBox).toHaveBeenCalledWith(win, expect.objectContaining({ buttons: ['Kaydet', 'Kaydetme', 'Vazgeç'] }));
    }
  });
  it('pencere yokken isDirty false', async () => {
    const { handlers, ev, ipc, destroy } = setup();
    await handlers[C.documentEdited](ev, true);
    destroy();
    expect(ipc.isDirty()).toBe(false);
  });
});

describe('studioQueryScript (kapanışta eşzamanlı kirli denetimi)', () => {
  it('config yolundan dönüş değerini veren betik kurar; geçersiz yol reddedilir', () => {
    expect(shell.studioApi.checkDirty).toBe('commands.checkDirty');
    expect(shell.studioApi.copySelection).toBe('commands.copySelection');
    expect(shell.studioApi.pasteClipboard).toBe('commands.pasteClipboard');
    expect(shell.studioApi.duplicateSelection).toBe('commands.duplicateSelection');
    const src = studioQueryScript(shell.studioApi.checkDirty);
    expect(src).toContain('"checkDirty"');
    expect(src).toContain('return await fn.call(owner)');
    expect(() => studioQueryScript('a;b')).toThrow();
  });
});
