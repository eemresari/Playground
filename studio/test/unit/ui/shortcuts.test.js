// shortcuts.test.js: U-UI-5 kısayol eşlemesi (ui/shortcuts.js, saf). K6: metin alanında Delete/Cmd+Z graph'a gitmez.
import { describe, it, expect, vi } from 'vitest';
import { shortcutFor, bindShortcuts, hasOpenMenu, hasTextSelection, isBlackoutKey, detectMac, deletedMessage, EDIT_SHORTCUTS, MENU_SHORTCUTS, GRAPH_SHORTCUTS, SHORTCUT_HELP } from '../../../src/ui/shortcuts.js';
import { config } from '../../../src/config.js';
import { clipboardSession, clipboardMessage } from '../../../src/ui/clipboard-session.js';
import { contextMenuItems, placeContextMenu } from '../../../src/ui/context-menu.js';

const MAC = { isMac: true };
const WIN = { isMac: false };
const key = (k, extra = {}) => ({ key: k, code: '', metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...extra });

describe('U-UI-5 shortcutFor: Delete / F2 / Esc (değiştiricisiz)', () => {
  it('Delete ve Backspace → deleteSelection, F2 → renameSelection, Esc → clearSelection (iki platformda)', () => {
    for (const o of [MAC, WIN]) {
      expect(shortcutFor(key('Delete'), o)).toBe('deleteSelection');
      expect(shortcutFor(key('Backspace'), o)).toBe('deleteSelection');
      expect(shortcutFor(key('F2'), o)).toBe('renameSelection');
      expect(shortcutFor(key('Escape'), o)).toBe('clearSelection');
    }
  });

});

describe('U-UI-5 sabit listeler', () => {
  it('EDIT_SHORTCUTS: graph + seçim eylemleri; menü kısayolları dosya komutları + geri al/yinele', () => {
    // F9 T36 (K66 kasıtlı değişiklik): toggleBlackout da metin alanında bastırılır
    // F8b2 (K54 kasıtlı değişiklik): Space/R (triggerSelection, resetSelection) de metin alanında bastırılır
    // F8b1 (K44 kasıtlı değişiklik): önizleme/vision kısayolları (görünüm, ayna, katman) metin alanında da bastırılır
    expect([...EDIT_SHORTCUTS].sort()).toEqual(
      ['clearSelection', 'copySelection', 'pasteClipboard', 'duplicateSelection', 'deleteSelection', 'redo', 'renameSelection', 'resetSelection', 'triggerSelection', 'undo', 'toggleLayer1', 'toggleLayer2', 'toggleLayer3', 'toggleLayer4', 'toggleLayer5', 'toggleLayer6', 'toggleLayer7', 'toggleMirror', 'toggleBlackout', 'toggleSceneMode', 'toggleColumn', 'viewAlign', 'viewMask', 'viewOutput', 'viewSimulation', 'viewEdit', 'viewSurfaces'].sort(),
    );
    expect([...MENU_SHORTCUTS].sort()).toEqual(['copySelection', 'duplicateSelection', 'newProject', 'openProject', 'pasteClipboard', 'redo', 'saveProject', 'saveProjectAs', 'undo']);
    expect([...GRAPH_SHORTCUTS]).toEqual(['undo', 'redo']);
  });

});

describe('F14b2 ⌘\\ toggleColumn', () => {
  it('Mac: Cmd+\\, diğer: Ctrl+\\ → toggleColumn; yanlış değiştirici, Shift, Alt, düz tuş → yok', () => {
    expect(shortcutFor(key('\\', { metaKey: true }), MAC)).toBe('toggleColumn');
    expect(shortcutFor(key('\\', { ctrlKey: true }), WIN)).toBe('toggleColumn');
    expect(shortcutFor(key('\\', { ctrlKey: true }), MAC)).toBeNull();
    expect(shortcutFor(key('\\', { metaKey: true }), WIN)).toBeNull();
    expect(shortcutFor(key('\\', { metaKey: true, shiftKey: true }), MAC)).toBeNull();
    expect(shortcutFor(key('\\', { metaKey: true, altKey: true }), MAC)).toBeNull();
    expect(shortcutFor(key('\\'), MAC)).toBeNull();
    expect(shortcutFor({ ...key('', { metaKey: true }), code: 'Backslash' }, MAC)).toBe('toggleColumn'); // Latin olmayan düzende fiziksel tuş
  });

  it('metin alanında etkisiz, gövdede çalışır; kısayol kartında listelenir', () => {
    const target = new EventTarget();
    const commands = { toggleColumn: vi.fn() };
    const state = { active: { tagName: 'BODY' } };
    bindShortcuts({ target, commands, isMac: true, activeElement: () => state.active, dialogOpen: () => false });
    const fire = () => {
      const ev = new Event('keydown', { cancelable: true });
      Object.assign(ev, key('\\', { metaKey: true }));
      target.dispatchEvent(ev);
    };
    fire();
    expect(commands.toggleColumn).toHaveBeenCalledTimes(1);
    state.active = { tagName: 'INPUT', type: 'text' };
    fire();
    expect(commands.toggleColumn).toHaveBeenCalledTimes(1);
    expect(SHORTCUT_HELP.some((h) => h.actions.includes('toggleColumn'))).toBe(true);
  });
});

describe('U-UI-5 detectMac', () => {
  it('userAgentData.platform öncelikli, sonra platform; Mac değilse false', () => {
    expect(detectMac({ platform: 'MacIntel' })).toBe(true);
    expect(detectMac({ userAgentData: { platform: 'macOS' }, platform: 'Win32' })).toBe(true);
    expect(detectMac({ platform: 'Win32' })).toBe(false);
    expect(detectMac({})).toBe(false);
    expect(detectMac(null)).toBe(false); // undefined varsayılan parametreyi (globalThis.navigator) tetikler
  });
});

describe('U-UI-5 bindShortcuts (sahte hedef)', () => {
  /** Sahte EventTarget: tek `keydown` dinleyicisi; olay nesnesi preventDefault'u izler. */
  function setup({ isMac = false, skip = [], active = null, scene = false, names = ['undo', 'redo', 'newProject', 'openProject', 'saveProject', 'saveProjectAs', 'deleteSelection', 'renameSelection', 'clearSelection'] } = {}) {
    const listeners = new Set();
    const target = {
      addEventListener: (t, fn) => t === 'keydown' && listeners.add(fn),
      removeEventListener: (t, fn) => t === 'keydown' && listeners.delete(fn),
    };
    const commands = Object.fromEntries(names.map((n) => [n, vi.fn()]));
    const state = { active, dialog: false, scene };
    const off = bindShortcuts({ target, commands, isMac, skip, activeElement: () => state.active, dialogOpen: () => state.dialog, sceneMode: () => state.scene });
    const fire = (k, extra = {}) => {
      const e = { ...key(k, extra), defaultPrevented: false, isComposing: false, repeat: false, ...extra };
      e.preventDefault = vi.fn(() => { e.defaultPrevented = true; });
      for (const fn of [...listeners]) fn(e);
      return e;
    };
    return { commands, fire, off, state, listeners };
  }
  const input = { tagName: 'INPUT', type: 'text', isContentEditable: false };

  it('K6 metin alanında Delete/F2/Esc/Ctrl+Z komut çağırmaz, preventDefault de yok', () => {
    const s = setup({ active: input });
    const events = [s.fire('Delete'), s.fire('F2'), s.fire('Escape'), s.fire('z', { ctrlKey: true })];
    for (const n of ['undo', 'deleteSelection', 'renameSelection', 'clearSelection']) expect(s.commands[n]).not.toHaveBeenCalled();
    for (const e of events) expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it('F15a K9/K10 Delete/Backspace: düğme, kaydırıcı, liste, canvas, gövde odağında siler; metin alanı, Canlı, açık diyalog → silmez', () => {
    const s = setup({ names: ['deleteSelection', 'triggerSelection'] });
    const scoped = [{ tagName: 'BUTTON' }, { tagName: 'INPUT', type: 'range' }, { tagName: 'INPUT', type: 'checkbox' }, { tagName: 'DIV' }, { tagName: 'CANVAS' }, { tagName: 'BODY' }, null];
    let n = 0;
    for (const el of scoped) {
      s.state.active = el;
      for (const k of ['Delete', 'Backspace']) {
        expect(s.fire(k).preventDefault).toHaveBeenCalled();
        expect(s.commands.deleteSelection).toHaveBeenCalledTimes(++n);
      }
    }
    for (const el of [{ tagName: 'INPUT', type: 'text' }, { tagName: 'INPUT', type: 'number' }, { tagName: 'SELECT' }, { tagName: 'TEXTAREA' }, { tagName: 'DIV', isContentEditable: true }]) {
      s.state.active = el;
      expect(s.fire('Delete').preventDefault).not.toHaveBeenCalled();
      expect(s.fire('Backspace').preventDefault).not.toHaveBeenCalled();
    }
    expect(s.commands.deleteSelection).toHaveBeenCalledTimes(n);
    s.state.active = { tagName: 'BUTTON' };
    s.state.scene = true; // Canlı mod
    expect(s.fire('Delete').preventDefault).not.toHaveBeenCalled();
    s.state.scene = false;
    s.state.dialog = true;
    expect(s.fire('Delete').preventDefault).not.toHaveBeenCalled();
    expect(s.commands.deleteSelection).toHaveBeenCalledTimes(n);
    // Tetikle (Space) eski kapsamda: düğme odağında çalışmaz
    s.state.dialog = false;
    s.fire(' ', { code: 'Space' });
    expect(s.commands.triggerSelection).not.toHaveBeenCalled();
  });

  it('F15a düzeltme: [role=slider] odağında Backspace silmez, Delete siler', () => {
    const s = setup({ names: ['deleteSelection'] });
    s.state.active = { tagName: 'DIV', getAttribute: (a) => (a === 'role' ? 'slider' : null) };
    expect(s.fire('Backspace').preventDefault).not.toHaveBeenCalled();
    expect(s.commands.deleteSelection).not.toHaveBeenCalled();
    expect(s.fire('Delete').preventDefault).toHaveBeenCalled();
    expect(s.commands.deleteSelection).toHaveBeenCalledTimes(1);
    s.state.active = { tagName: 'DIV', getAttribute: () => null }; // başka DIV: Backspace siler
    s.fire('Backspace');
    expect(s.commands.deleteSelection).toHaveBeenCalledTimes(2);
  });

  it('F15a düzeltme: açık menü/popover ya da Maske görünümünde Delete/Backspace silmez; kapanınca siler', () => {
    const state = { menu: false, mask: false };
    const listeners = new Set();
    const target = { addEventListener: (t, fn) => listeners.add(fn), removeEventListener: () => {} };
    const commands = { deleteSelection: vi.fn() };
    bindShortcuts({ target, commands, isMac: true, activeElement: () => ({ tagName: 'BODY' }), dialogOpen: () => false,
      menuOpen: () => state.menu, maskView: () => state.mask });
    const fire = (k) => {
      const e = { ...key(k), defaultPrevented: false, isComposing: false, repeat: false, preventDefault: vi.fn() };
      for (const fn of listeners) fn(e);
      return e;
    };
    state.menu = true;
    expect(fire('Delete').preventDefault).not.toHaveBeenCalled();
    state.menu = false;
    state.mask = true;
    expect(fire('Delete').preventDefault).not.toHaveBeenCalled();
    expect(fire('Backspace').preventDefault).not.toHaveBeenCalled();
    expect(commands.deleteSelection).not.toHaveBeenCalled();
    state.mask = false;
    expect(fire('Delete').preventDefault).toHaveBeenCalled();
    expect(commands.deleteSelection).toHaveBeenCalledTimes(1);
  });

  it('F15a düzeltme hasOpenMenu: görünür role=menu ya da genişletilmiş aria-haspopup', () => {
    const doc = (sel) => ({ querySelector: (q) => (q.includes(sel) ? {} : null) });
    expect(hasOpenMenu(doc('role="menu"'))).toBe(true);
    expect(hasOpenMenu(doc('zzz'))).toBe(false);
    expect(hasOpenMenu(null)).toBe(false);
  });

  it('F15a deletedMessage: "Silindi: <ad> · Geri al ⌘Z" (Mac), Ctrl+Z (diğer)', () => {
    expect(deletedMessage('Nokta', true)).toBe('Silindi: Nokta · Geri al ⌘Z');
    expect(deletedMessage('Nokta', false)).toBe('Silindi: Nokta · Geri al Ctrl+Z');
  });

  it('F12b T7 Tab → toggleSceneMode yalnız gövde/canvas odağında; metin alanı, düğme, açık diyalog, değiştirici, tekrar → yok', () => {
    expect(shortcutFor(key('Tab'), MAC)).toBe('toggleSceneMode');
    expect(shortcutFor(key('Tab', { shiftKey: true }), MAC)).toBeNull();
    expect(shortcutFor(key('Tab', { ctrlKey: true }), WIN)).toBeNull();
    const s = setup({ names: ['toggleSceneMode'], active: { tagName: 'BODY' } });
    expect(s.fire('Tab').preventDefault).toHaveBeenCalled();
    s.fire('Tab', { repeat: true });
    s.fire('Tab', { shiftKey: true });
    s.fire('Tab', { altKey: true });
    expect(s.commands.toggleSceneMode).toHaveBeenCalledTimes(1);
    s.state.active = { tagName: 'CANVAS' };
    s.fire('Tab');
    expect(s.commands.toggleSceneMode).toHaveBeenCalledTimes(2);
    for (const el of [{ tagName: 'INPUT', type: 'text' }, { tagName: 'SELECT' }, { tagName: 'TEXTAREA' }, { tagName: 'DIV', isContentEditable: true }, { tagName: 'BUTTON' }, { tagName: 'A' }]) {
      s.state.active = el;
      expect(s.fire('Tab').preventDefault).not.toHaveBeenCalled();
    }
    s.state.active = { tagName: 'BODY' };
    s.state.dialog = true;
    expect(s.fire('Tab').preventDefault).not.toHaveBeenCalled();
    expect(s.commands.toggleSceneMode).toHaveBeenCalledTimes(2);
    // Çıkış: mod açıkken düğme/link odağında da çalışır; metin alanında ve açık diyalogda çalışmaz
    s.state.scene = true;
    s.state.dialog = false;
    s.state.active = { tagName: 'BUTTON' };
    expect(s.fire('Tab').preventDefault).toHaveBeenCalled();
    expect(s.commands.toggleSceneMode).toHaveBeenCalledTimes(3);
    s.state.active = { tagName: 'INPUT', type: 'text' };
    s.fire('Tab');
    s.state.active = { tagName: 'BUTTON' };
    s.state.dialog = true;
    s.fire('Tab');
    expect(s.commands.toggleSceneMode).toHaveBeenCalledTimes(3);
  });

  it('açık diyalog varken seçim/geri al/dosya/görünüm kısayolları çalışmaz; karartma (B) çalışır', () => {
    const s = setup({ names: ['undo', 'redo', 'newProject', 'openProject', 'saveProject', 'saveProjectAs', 'deleteSelection', 'renameSelection', 'clearSelection', 'toggleMirror', 'viewSimulation', 'toggleLayer1', 'toggleBlackout'] });
    s.state.dialog = true;
    for (const k of ['Delete', 'F2', 'Escape']) {
      const e = s.fire(k);
      expect(e.preventDefault).not.toHaveBeenCalled();
    }
    s.fire('s', { ctrlKey: true });
    s.fire('z', { ctrlKey: true });
    s.fire('y', { ctrlKey: true });
    s.fire('n', { ctrlKey: true });
    s.fire('o', { ctrlKey: true });
    s.fire('m');
    s.fire('1', { code: 'Digit1' });
    s.fire('1', { code: 'Digit1', shiftKey: true });
    for (const n of ['deleteSelection', 'renameSelection', 'clearSelection', 'saveProject', 'undo', 'redo', 'newProject', 'openProject', 'toggleMirror', 'viewSimulation', 'toggleLayer1']) expect(s.commands[n], n).not.toHaveBeenCalled();
    s.fire('b'); // güvenlik: karartma açık diyalogda da çalışır
    expect(s.commands.toggleBlackout).toHaveBeenCalledTimes(1);
    s.state.dialog = false;
    s.fire('Escape');
    expect(s.commands.clearSelection).toHaveBeenCalledTimes(1);
    s.fire('s', { ctrlKey: true });
    expect(s.commands.saveProject).toHaveBeenCalledTimes(1);
  });

  it('F12c T5 Cmd/Ctrl+K palet (metin alanında da), ? kısayol kartı (metin alanı/diyalog/tekrar → yok); SHORTCUT_HELP her eylemi kapsar', () => {
    expect(shortcutFor(key('k', { metaKey: true }), MAC)).toBe('openPalette');
    expect(shortcutFor(key('k', { ctrlKey: true }), WIN)).toBe('openPalette');
    expect(shortcutFor(key('k', { ctrlKey: true }), MAC)).toBeNull();
    expect(shortcutFor(key('?', { code: 'Slash', shiftKey: true }), MAC)).toBe('openShortcuts');
    expect(shortcutFor(key('?'), WIN)).toBe('openShortcuts');
    expect(shortcutFor(key('/', { code: 'Digit7', shiftKey: true }), MAC)).toBe('toggleLayer7'); // Shift+rakam katman kısayolu bozulmadı
    const s = setup({ names: ['openPalette', 'openShortcuts'] });
    s.state.active = input;
    expect(s.fire('k', { ctrlKey: true }).preventDefault).toHaveBeenCalled();
    s.fire('?', { code: 'Slash', shiftKey: true });
    expect(s.commands.openPalette).toHaveBeenCalledTimes(1);
    expect(s.commands.openShortcuts).not.toHaveBeenCalled(); // metin alanında `?` yazılır
    s.state.active = null;
    s.fire('?', { code: 'Slash', shiftKey: true });
    expect(s.commands.openShortcuts).toHaveBeenCalledTimes(1);
    s.fire('?', { code: 'Slash', shiftKey: true, repeat: true });
    s.state.dialog = true;
    s.fire('?', { code: 'Slash', shiftKey: true });
    s.fire('k', { ctrlKey: true });
    expect(s.commands.openShortcuts).toHaveBeenCalledTimes(1);
    expect(s.commands.openPalette).toHaveBeenCalledTimes(1);
    const covered = new Set(SHORTCUT_HELP.flatMap((h) => h.actions));
    for (const a of [...EDIT_SHORTCUTS, ...MENU_SHORTCUTS, 'openPalette', 'openShortcuts']) expect(covered.has(a), a).toBe(true);
    expect(SHORTCUT_HELP.find((h) => h.actions.includes('openPalette'))).toMatchObject({ label: 'Ekle ve komutlar', keys: ['Mod', 'K'] }); // C3a
    expect(SHORTCUT_HELP.every((h) => h.label && h.group && h.keys.length > 0)).toBe(true);
  });
});

describe('K66 karartma kısayolu (B)', () => {
  const B = config.safety.blackout.shortcutKey;
  const mk = (names) => {
    const listeners = new Set();
    const target = { addEventListener: (t, fn) => t === 'keydown' && listeners.add(fn), removeEventListener: () => {} };
    const commands = Object.fromEntries(names.map((n) => [n, vi.fn()]));
    const state = { active: null, dialog: false };
    bindShortcuts({ target, commands, isMac: true, activeElement: () => state.active, dialogOpen: () => state.dialog });
    const fire = (k, extra = {}) => {
      const e = { ...key(k, extra), defaultPrevented: false, isComposing: false, repeat: false, ...extra };
      e.preventDefault = vi.fn();
      for (const fn of [...listeners]) fn(e);
      return e;
    };
    return { commands, fire, state };
  };

  it('B ve b (iki platform, Caps Lock, fiziksel KeyB) → toggleBlackout; tuş config\'ten', () => {
    expect(B).toBe('b');
    for (const o of [MAC, WIN]) {
      expect(shortcutFor(key('b'), o)).toBe('toggleBlackout');
      expect(shortcutFor(key('B'), o)).toBe('toggleBlackout');
      expect(shortcutFor(key('и', { code: 'KeyB' }), o)).toBe('toggleBlackout');
    }
    expect(isBlackoutKey(key('b'))).toBe(true);
  });

  it('tüm kısayollar tekil: iki farklı olay aynı ada, bir olay iki ada çözülmez (tuş çakışması yok)', () => {
    const events = [
      ['toggleBlackout', key('b')], ['toggleSceneMode', key('Tab')], ['toggleMirror', key('m')], ['resetSelection', key('r')], ['triggerSelection', key(' ', { code: 'Space' })],
      ['deleteSelection', key('Delete')], ['renameSelection', key('F2')], ['clearSelection', key('Escape')],
      ['undo', key('z', { metaKey: true })], ['saveProject', key('s', { metaKey: true })], ['viewSimulation', key('1', { code: 'Digit1' })],
      ['toggleLayer1', key('!', { code: 'Digit1', shiftKey: true })], ['toggleLayer7', key('/', { code: 'Digit7', shiftKey: true })],
    ];
    const seen = new Set();
    for (const [name, ev] of events) {
      expect(shortcutFor(ev, MAC)).toBe(name);
      expect(seen.has(name)).toBe(false);
      seen.add(name);
    }
  });
});

describe('F19c K37 kopyala / yapıştır / çoğalt kısayolları', () => {
  const FN = { copySelection: 'c', pasteClipboard: 'v', duplicateSelection: 'd' };

  it('Mac ⌘C/⌘V/⌘D, diğerlerinde Ctrl; Shift/Alt ve yanlış değiştirici eşlenmez', () => {
    for (const [name, k] of Object.entries(FN)) {
      expect(shortcutFor(key(k, { metaKey: true }), MAC)).toBe(name);
      expect(shortcutFor(key(k, { ctrlKey: true }), WIN)).toBe(name);
      expect(shortcutFor(key(k, { ctrlKey: true }), MAC)).toBeNull();
      expect(shortcutFor(key(k, { metaKey: true }), WIN)).toBeNull();
      expect(shortcutFor(key(k, { metaKey: true, shiftKey: true }), MAC)).toBeNull();
      expect(shortcutFor(key(k, { metaKey: true, altKey: true }), MAC)).toBeNull();
      expect(shortcutFor(key(k), MAC)).toBeNull();
      expect(shortcutFor(key('', { code: `Key${k.toUpperCase()}`, metaKey: true }), MAC)).toBe(name); // Latin olmayan düzen
    }
  });

  it('MENU_SHORTCUTS üçünü içerir; Electron\'da skip ile sayfa bağlamaz (çift tetiklenme yok); kısayol kartında satırları var', () => {
    for (const name of Object.keys(FN)) {
      expect(MENU_SHORTCUTS).toContain(name);
      expect(SHORTCUT_HELP.some((r) => r.actions.includes(name))).toBe(true);
    }
    const listeners = new Set();
    const target = { addEventListener: (t, fn) => listeners.add(fn), removeEventListener: (t, fn) => listeners.delete(fn) };
    const commands = { copySelection: vi.fn() };
    bindShortcuts({ target, commands, isMac: true, skip: MENU_SHORTCUTS });
    const e = { ...key('c', { metaKey: true }), defaultPrevented: false, isComposing: false, repeat: false, preventDefault: vi.fn() };
    for (const fn of listeners) fn(e);
    expect(commands.copySelection).not.toHaveBeenCalled();
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  function setup(over = {}) {
    const listeners = new Set();
    const target = { addEventListener: (t, fn) => listeners.add(fn), removeEventListener: (t, fn) => listeners.delete(fn) };
    const commands = Object.fromEntries(Object.keys(FN).map((n) => [n, vi.fn()]));
    const state = { active: null, dialog: false, scene: false, menu: false, ...over };
    bindShortcuts({ target, commands, isMac: true, activeElement: () => state.active, dialogOpen: () => state.dialog, sceneMode: () => state.scene, menuOpen: () => state.menu });
    const fire = (k) => {
      const e = { ...key(k, { metaKey: true }), defaultPrevented: false, isComposing: false, repeat: false, preventDefault: vi.fn() };
      for (const fn of listeners) fn(e);
      return e;
    };
    return { commands, state, fire };
  }

  it('gövde/canvas/düğme odağında komutu çağırır ve varsayılanı engeller', () => {
    const s = setup();
    for (const el of [null, { tagName: 'BODY' }, { tagName: 'CANVAS' }, { tagName: 'BUTTON' }]) {
      s.state.active = el;
      for (const k of Object.values(FN)) expect(s.fire(k).preventDefault).toHaveBeenCalled();
    }
    for (const n of Object.keys(FN)) expect(s.commands[n]).toHaveBeenCalledTimes(4);
  });

  it('odak düzenlenebilir alandaysa yerel kopyala/yapıştır kalır: komut çağrılmaz, preventDefault yok', () => {
    const s = setup();
    for (const el of [{ tagName: 'INPUT', type: 'text' }, { tagName: 'TEXTAREA' }, { tagName: 'DIV', isContentEditable: true }]) {
      s.state.active = el;
      for (const k of Object.values(FN)) expect(s.fire(k).preventDefault).not.toHaveBeenCalled();
    }
    for (const n of Object.keys(FN)) expect(s.commands[n]).not.toHaveBeenCalled();
  });

  it('seçili düz metin varken ⌘C yerel kopyaya gider; ⌘V/⌘D etkilenmez; hasTextSelection', () => {
    const listeners = new Set();
    const target = { addEventListener: (t, fn) => listeners.add(fn), removeEventListener: (t, fn) => listeners.delete(fn) };
    const commands = Object.fromEntries(Object.keys(FN).map((n) => [n, vi.fn()]));
    const sel = { on: true };
    bindShortcuts({ target, commands, isMac: true, activeElement: () => null, dialogOpen: () => false, sceneMode: () => false, menuOpen: () => false, textSelection: () => sel.on });
    const fire = (k) => {
      const e = { ...key(k, { metaKey: true }), defaultPrevented: false, isComposing: false, repeat: false, preventDefault: vi.fn() };
      for (const fn of listeners) fn(e);
      return e;
    };
    expect(fire('c').preventDefault).not.toHaveBeenCalled();
    expect(fire('v').preventDefault).toHaveBeenCalled();
    expect(fire('d').preventDefault).toHaveBeenCalled();
    expect(commands.copySelection).not.toHaveBeenCalled();
    sel.on = false;
    expect(fire('c').preventDefault).toHaveBeenCalled();
    expect(commands.copySelection).toHaveBeenCalledTimes(1);

    const doc = (collapsed, text) => ({ getSelection: () => ({ isCollapsed: collapsed, toString: () => text }) });
    expect(hasTextSelection(doc(false, 'hata metni'))).toBe(true);
    expect(hasTextSelection(doc(true, ''))).toBe(false);
    expect(hasTextSelection(doc(false, ''))).toBe(false);
    expect(hasTextSelection({ getSelection: () => null })).toBe(false);
  });

  it('açık diyalog, açık menü ve Canlı modda yok sayılır', () => {
    const s = setup();
    for (const patch of [{ dialog: true }, { menu: true }, { scene: true }]) {
      Object.assign(s.state, { dialog: false, menu: false, scene: false }, patch);
      for (const k of Object.values(FN)) expect(s.fire(k).preventDefault).not.toHaveBeenCalled();
    }
    for (const n of Object.keys(FN)) expect(s.commands[n]).not.toHaveBeenCalled();
  });
});

describe('F19c clipboard-session: pano belleği, sayaç, durum iletisi', () => {
  it('set sayacı sıfırlar; nextPaste artar; undoPaste geri alır; panoya yazma yeni kopyalamada sayacı sıfırlar', () => {
    clipboardSession.clear();
    expect(clipboardSession.get()).toBeNull();
    const a = { v: 1, nodes: [{ ref: 'n0' }] };
    clipboardSession.set(a);
    expect(clipboardSession.get()).toBe(a);
    expect([clipboardSession.nextPaste(), clipboardSession.nextPaste(), clipboardSession.nextPaste()]).toEqual([1, 2, 3]);
    clipboardSession.undoPaste();
    expect(clipboardSession.nextPaste()).toBe(3);
    clipboardSession.set({ v: 1, nodes: [] });
    expect(clipboardSession.nextPaste()).toBe(1);
    clipboardSession.undoPaste();
    clipboardSession.undoPaste();
    expect(clipboardSession.nextPaste()).toBe(1); // 0'ın altına inmez
    clipboardSession.clear();
  });

  it('clipboardMessage: ek parçalar yalnız ilgili alan > 0 iken', () => {
    expect(clipboardMessage('Kopyalandı', 'Işık')).toBe('Kopyalandı: Işık');
    expect(clipboardMessage('Yapıştırıldı', 'Işık kopya', { ids: ['a'], skippedNodes: 0, skippedConnections: 0, targetsReset: 0 })).toBe('Yapıştırıldı: Işık kopya');
    expect(clipboardMessage('Çoğaltıldı', 'X', { ids: ['a'], skippedConnections: 2 })).toBe('Çoğaltıldı: X · 2 bağ atlandı');
    expect(clipboardMessage('Yapıştırıldı', 'X', { ids: ['a', 'b'], skippedNodes: 1, skippedConnections: 1, targetsReset: 1 })).toBe('Yapıştırıldı: X (+1) · 1 nesne atlandı · 1 bağ atlandı · efekt hedefi sıfırlandı');
  });
});

describe('F19c C4 sağ tık menüsü (ui/context-menu.js, saf)', () => {
  it('öğe sırası Kopyala/Yapıştır/Çoğalt; kısayol metni platforma göre; durum seçim ve panodan', () => {
    const mac = contextMenuItems({ hasSelection: true, hasClipboard: false, isMac: true });
    expect(mac.map((i) => [i.id, i.hint, i.disabled])).toEqual([['copy', '⌘C', false], ['paste', '⌘V', true], ['duplicate', '⌘D', false]]);
    expect(mac.map((i) => i.command)).toEqual(['copySelection', 'pasteClipboard', 'duplicateSelection']);
    const win = contextMenuItems({ hasSelection: false, hasClipboard: true, isMac: false });
    expect(win.map((i) => [i.hint, i.disabled])).toEqual([['Ctrl+C', true], ['Ctrl+V', false], ['Ctrl+D', true]]);
  });
  it('placeContextMenu: imleçte açılır, taşarsa karşı yana döner ve pencereye sıkışır', () => {
    const base = { w: 200, h: 100, vw: 1000, vh: 800, margin: config.ui.contextMenu.margin };
    expect(placeContextMenu({ ...base, x: 100, y: 50 })).toEqual({ left: 100, top: 50 });
    expect(placeContextMenu({ ...base, x: 900, y: 50 })).toEqual({ left: 700, top: 50 }); // sağa taşar -> imlecin soluna
    expect(placeContextMenu({ ...base, x: 100, y: 780 })).toEqual({ left: 100, top: 680 }); // alta taşar -> imlecin yukarısına
    expect(placeContextMenu({ ...base, x: 1000, y: 800 })).toEqual({ left: 796, top: 696 });
    expect(placeContextMenu({ w: 200, h: 100, vw: 150, vh: 80, margin: 4, x: 10, y: 10 })).toEqual({ left: 4, top: 4 }); // pencere menüden küçük: kenar payı
  });
});
