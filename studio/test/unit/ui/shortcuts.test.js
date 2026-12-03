// shortcuts.test.js: U-UI-5 kısayol eşlemesi (ui/shortcuts.js, saf). K6: metin alanında Delete/Cmd+Z graph'a gitmez.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  shortcutFor,
  isEditable,
  bindShortcuts,
  isBlackoutKey,
  detectMac,
  EDIT_SHORTCUTS,
  MENU_SHORTCUTS,
  GRAPH_SHORTCUTS,
} from '../../../src/ui/shortcuts.js';
import { studioRoot } from '../support/scan.js';
import { config } from '../../../src/config.js';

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

  it('Shift ya da Alt ile bu tuşlar null; ilgisiz tuş null', () => {
    expect(shortcutFor(key('Delete', { shiftKey: true }), MAC)).toBeNull();
    expect(shortcutFor(key('F2', { shiftKey: true }), WIN)).toBeNull();
    expect(shortcutFor(key('Escape', { altKey: true }), WIN)).toBeNull();
    expect(shortcutFor(key('a'), MAC)).toBeNull();
    expect(shortcutFor(key('Enter'), MAC)).toBeNull();
  });
});

describe('U-UI-5 shortcutFor: Cmd/Ctrl kısayolları', () => {
  it('Mac: Cmd+Z geri al, Shift+Cmd+Z yinele; Ctrl+Z ve Cmd+Y yok', () => {
    expect(shortcutFor(key('z', { metaKey: true }), MAC)).toBe('undo');
    expect(shortcutFor(key('Z', { metaKey: true, shiftKey: true }), MAC)).toBe('redo');
    expect(shortcutFor(key('z', { ctrlKey: true }), MAC)).toBeNull();
    expect(shortcutFor(key('y', { metaKey: true }), MAC)).toBeNull();
  });

  it('Windows/Linux: Ctrl+Z, Shift+Ctrl+Z, Ctrl+Y; Meta+Z yok', () => {
    expect(shortcutFor(key('z', { ctrlKey: true }), WIN)).toBe('undo');
    expect(shortcutFor(key('Z', { ctrlKey: true, shiftKey: true }), WIN)).toBe('redo');
    expect(shortcutFor(key('y', { ctrlKey: true }), WIN)).toBe('redo');
    expect(shortcutFor(key('y', { ctrlKey: true, shiftKey: true }), WIN)).toBeNull();
    expect(shortcutFor(key('z', { metaKey: true }), WIN)).toBeNull();
  });

  it('Cmd/Ctrl+N yeni, O aç, S kaydet, Shift+S farklı kaydet; Shift+N / Shift+O null; Cmd+Ctrl birlikte null', () => {
    for (const [o, mod] of [[MAC, 'metaKey'], [WIN, 'ctrlKey']]) {
      expect(shortcutFor(key('n', { [mod]: true }), o)).toBe('newProject');
      expect(shortcutFor(key('o', { [mod]: true }), o)).toBe('openProject');
      expect(shortcutFor(key('s', { [mod]: true }), o)).toBe('saveProject');
      expect(shortcutFor(key('S', { [mod]: true, shiftKey: true }), o)).toBe('saveProjectAs');
      expect(shortcutFor(key('n', { [mod]: true, shiftKey: true }), o)).toBeNull();
      expect(shortcutFor(key('o', { [mod]: true, shiftKey: true }), o)).toBeNull();
      expect(shortcutFor(key('z', { [mod]: true, altKey: true }), o)).toBeNull();
    }
    expect(shortcutFor(key('z', { metaKey: true, ctrlKey: true }), MAC)).toBeNull();
    expect(shortcutFor(key('z', { metaKey: true, ctrlKey: true }), WIN)).toBeNull();
  });

  it('Latin olmayan düzende fiziksel code (KeyZ) kullanılır; harf olmayan key ve code yoksa null', () => {
    expect(shortcutFor({ key: 'я', code: 'KeyZ', ctrlKey: true }, WIN)).toBe('undo');
    expect(shortcutFor({ key: 'ş', code: 'KeyS', metaKey: true }, MAC)).toBe('saveProject');
    expect(shortcutFor({ key: 'ş', code: '', metaKey: true }, MAC)).toBeNull();
  });
});

describe('U-UI-5 sabit listeler', () => {
  it('EDIT_SHORTCUTS: graph + seçim eylemleri; menü kısayolları dosya komutları + geri al/yinele', () => {
    // F9 T36 (K66 kasıtlı değişiklik): toggleBlackout da metin alanında bastırılır
    // F8b2 (K54 kasıtlı değişiklik): Space/R (triggerSelection, resetSelection) de metin alanında bastırılır
    // F8b1 (K44 kasıtlı değişiklik): önizleme/vision kısayolları (görünüm, ayna, katman) metin alanında da bastırılır
    expect([...EDIT_SHORTCUTS].sort()).toEqual(
      ['clearSelection', 'deleteSelection', 'redo', 'renameSelection', 'resetSelection', 'triggerSelection', 'undo', 'toggleLayer1', 'toggleLayer2', 'toggleLayer3', 'toggleLayer4', 'toggleLayer5', 'toggleLayer6', 'toggleLayer7', 'toggleMirror', 'toggleBlackout', 'viewAlign', 'viewMask', 'viewOutput', 'viewSimulation', 'viewEdit'].sort(),
    );
    expect([...MENU_SHORTCUTS].sort()).toEqual(['newProject', 'openProject', 'redo', 'saveProject', 'saveProjectAs', 'undo']);
    expect([...GRAPH_SHORTCUTS]).toEqual(['undo', 'redo']);
  });

  it('Delete/F2/Esc menü listesinde yok (Delete metin alanını çalardı); EDIT_SHORTCUTS ile MENU_SHORTCUTS sayfa tarafında çakışmaz', () => {
    for (const n of ['deleteSelection', 'renameSelection', 'clearSelection']) expect(MENU_SHORTCUTS).not.toContain(n);
  });

  it('electron/main.js menüsünde Delete, Backspace, F2, Escape hızlandırıcısı yok; menü hızlandırıcıları MENU_SHORTCUTS adlarını çağırır', () => {
    const main = readFileSync(join(studioRoot, 'electron/main.js'), 'utf8');
    expect(main).not.toMatch(/accelerator:\s*['"][^'"]*\b(Delete|Backspace|F2|Esc|Escape)\b/);
    const called = [...main.matchAll(/accelerator:[^\n]*(?:callStudio|undoRedo)\('(\w+)'\)/g)].map((m) => m[1]);
    expect(called.length).toBeGreaterThanOrEqual(6);
    for (const c of called) expect(MENU_SHORTCUTS).toContain(c);
  });
});

describe('U-UI-5 isEditable', () => {
  const el = (tagName, extra = {}) => ({ tagName, isContentEditable: false, ...extra });
  it('textarea/select/metin input/contenteditable düzenlenebilir', () => {
    expect(isEditable(el('TEXTAREA'))).toBe(true);
    expect(isEditable(el('SELECT'))).toBe(true);
    expect(isEditable(el('INPUT', { type: 'text' }))).toBe(true);
    expect(isEditable(el('INPUT', { type: 'number' }))).toBe(true);
    expect(isEditable(el('DIV', { isContentEditable: true }))).toBe(true);
  });
  it('düğme türü input (range, checkbox, color, button...), div, null değil', () => {
    for (const t of ['button', 'checkbox', 'radio', 'range', 'color', 'file', 'submit', 'reset', 'image']) {
      expect(isEditable(el('INPUT', { type: t }))).toBe(false);
    }
    expect(isEditable(el('DIV'))).toBe(false);
    expect(isEditable(el('BUTTON'))).toBe(false);
    expect(isEditable(null)).toBe(false);
    expect(isEditable(undefined)).toBe(false);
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
  function setup({ isMac = false, skip = [], active = null, names = ['undo', 'redo', 'newProject', 'openProject', 'saveProject', 'saveProjectAs', 'deleteSelection', 'renameSelection', 'clearSelection'] } = {}) {
    const listeners = new Set();
    const target = {
      addEventListener: (t, fn) => t === 'keydown' && listeners.add(fn),
      removeEventListener: (t, fn) => t === 'keydown' && listeners.delete(fn),
    };
    const commands = Object.fromEntries(names.map((n) => [n, vi.fn()]));
    const state = { active, dialog: false };
    const off = bindShortcuts({ target, commands, isMac, skip, activeElement: () => state.active, dialogOpen: () => state.dialog });
    const fire = (k, extra = {}) => {
      const e = { ...key(k, extra), defaultPrevented: false, isComposing: false, repeat: false, ...extra };
      e.preventDefault = vi.fn(() => { e.defaultPrevented = true; });
      for (const fn of [...listeners]) fn(e);
      return e;
    };
    return { commands, fire, off, state, listeners };
  }
  const input = { tagName: 'INPUT', type: 'text', isContentEditable: false };

  it('eşleşen kısayol komutu bir kez çağırır ve preventDefault eder', () => {
    const s = setup();
    const e = s.fire('Delete');
    expect(s.commands.deleteSelection).toHaveBeenCalledTimes(1);
    expect(e.preventDefault).toHaveBeenCalledTimes(1);
    s.fire('z', { ctrlKey: true });
    expect(s.commands.undo).toHaveBeenCalledTimes(1);
  });

  it('K6 metin alanında Delete/Backspace/F2/Esc ve Ctrl+Z/Ctrl+Shift+Z graph komutu çağırmaz, preventDefault de yok', () => {
    const s = setup({ active: input });
    const events = [s.fire('Delete'), s.fire('Backspace'), s.fire('F2'), s.fire('Escape'), s.fire('z', { ctrlKey: true }), s.fire('Z', { ctrlKey: true, shiftKey: true }), s.fire('y', { ctrlKey: true })];
    for (const n of ['undo', 'redo', 'deleteSelection', 'renameSelection', 'clearSelection']) expect(s.commands[n]).not.toHaveBeenCalled();
    for (const e of events) expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it('metin alanında dosya kısayolları (Ctrl+S) çalışır', () => {
    const s = setup({ active: input });
    s.fire('s', { ctrlKey: true });
    expect(s.commands.saveProject).toHaveBeenCalledTimes(1);
  });

  it('silme kapsamı: odak kaydırıcı/düğme/onay kutusu/liste/select iken Delete+Backspace silmez; gövde ve canvas siler', () => {
    const s = setup();
    const outside = [
      { tagName: 'INPUT', type: 'range' },
      { tagName: 'INPUT', type: 'checkbox' },
      { tagName: 'BUTTON' },
      { tagName: 'DIV', role: 'slider' },
      { tagName: 'UL', role: 'listbox' },
      { tagName: 'SELECT' },
    ];
    for (const el of outside) {
      s.state.active = el;
      const d = s.fire('Delete');
      const b = s.fire('Backspace');
      expect(d.preventDefault).not.toHaveBeenCalled(); // tuş tarayıcıya/kontrole kalır
      expect(b.preventDefault).not.toHaveBeenCalled();
    }
    expect(s.commands.deleteSelection).not.toHaveBeenCalled();
    for (const el of [null, { tagName: 'BODY' }, { tagName: 'HTML' }, { tagName: 'CANVAS' }]) {
      s.state.active = el;
      s.fire('Backspace');
    }
    expect(s.commands.deleteSelection).toHaveBeenCalledTimes(4);
  });

  it('silme kapsamı yalnız Delete/Backspace içindir: kaydırıcı odaktayken Esc ve Ctrl+S çalışır', () => {
    const s = setup({ active: { tagName: 'DIV', role: 'slider' } });
    s.fire('Escape');
    s.fire('s', { ctrlKey: true });
    expect(s.commands.clearSelection).toHaveBeenCalledTimes(1);
    expect(s.commands.saveProject).toHaveBeenCalledTimes(1);
  });

  it('açık diyalog varken seçim kısayolları (Delete/F2/Esc) çalışmaz; dosya kısayolları çalışır', () => {
    const s = setup();
    s.state.dialog = true;
    for (const k of ['Delete', 'F2', 'Escape']) {
      const e = s.fire(k);
      expect(e.preventDefault).not.toHaveBeenCalled();
    }
    s.fire('s', { ctrlKey: true });
    expect(s.commands.deleteSelection).not.toHaveBeenCalled();
    expect(s.commands.renameSelection).not.toHaveBeenCalled();
    expect(s.commands.clearSelection).not.toHaveBeenCalled();
    expect(s.commands.saveProject).toHaveBeenCalledTimes(1);
    s.state.dialog = false;
    s.fire('Escape');
    expect(s.commands.clearSelection).toHaveBeenCalledTimes(1);
  });

  it('defaultPrevented (panel olayı işlediyse) ve isComposing → atlanır', () => {
    const s = setup();
    const listener = [...s.listeners][0];
    const prevented = { ...key('Delete'), defaultPrevented: true, preventDefault: vi.fn() };
    listener(prevented);
    const composing = { ...key('Delete'), defaultPrevented: false, isComposing: true, preventDefault: vi.fn() };
    listener(composing);
    expect(s.commands.deleteSelection).not.toHaveBeenCalled();
    expect(prevented.preventDefault).not.toHaveBeenCalled();
    expect(composing.preventDefault).not.toHaveBeenCalled();
  });

  it('skip: atlanan ad çağrılmaz ve preventDefault edilmez (Electron menüsü yakalasın); diğerleri çalışır', () => {
    const s = setup({ skip: MENU_SHORTCUTS });
    const e = s.fire('z', { ctrlKey: true });
    s.fire('s', { ctrlKey: true });
    expect(s.commands.undo).not.toHaveBeenCalled();
    expect(s.commands.saveProject).not.toHaveBeenCalled();
    expect(e.preventDefault).not.toHaveBeenCalled();
    s.fire('Delete');
    s.fire('F2');
    s.fire('Escape');
    expect(s.commands.deleteSelection).toHaveBeenCalledTimes(1);
    expect(s.commands.renameSelection).toHaveBeenCalledTimes(1);
    expect(s.commands.clearSelection).toHaveBeenCalledTimes(1);
  });

  it('basılı tutma (repeat): geri al/yinele yinelenir, Delete/Ctrl+S tek kez (olay yine de preventDefault edilir)', () => {
    const s = setup();
    s.fire('z', { ctrlKey: true, repeat: true });
    s.fire('z', { ctrlKey: true, repeat: true });
    expect(s.commands.undo).toHaveBeenCalledTimes(2);
    const e = s.fire('Delete', { repeat: true });
    s.fire('s', { ctrlKey: true, repeat: true });
    expect(s.commands.deleteSelection).not.toHaveBeenCalled();
    expect(s.commands.saveProject).not.toHaveBeenCalled();
    expect(e.preventDefault).toHaveBeenCalled();
  });

  it('komutu olmayan ad sessizce atlanır; bağ kaldırılınca dinleyici gider', () => {
    const s = setup({ names: ['undo'] });
    const e = s.fire('Delete');
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(s.listeners.size).toBe(1);
    s.off();
    expect(s.listeners.size).toBe(0);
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

  it('Shift/Cmd/Ctrl/Alt+B ve repeat tetiklemez', () => {
    for (const extra of [{ shiftKey: true }, { metaKey: true }, { ctrlKey: true }, { altKey: true }]) {
      for (const o of [MAC, WIN]) expect(shortcutFor(key('b', extra), o)).not.toBe('toggleBlackout');
      expect(isBlackoutKey(key('b', extra))).toBe(false);
    }
    expect(isBlackoutKey(key('b', { repeat: true }))).toBe(false);
    expect(isBlackoutKey(key('n'))).toBe(false);
  });

  it('EDIT_SHORTCUTS içinde; menüde değil', () => {
    expect(EDIT_SHORTCUTS).toContain('toggleBlackout');
    expect(MENU_SHORTCUTS).not.toContain('toggleBlackout');
  });

  it('bindShortcuts: gövdede çağrılır ve preventDefault eder; metin alanında çağrılmaz (yazım sürer)', () => {
    const s = mk(['toggleBlackout']);
    const e = s.fire('b');
    expect(s.commands.toggleBlackout).toHaveBeenCalledTimes(1);
    expect(e.preventDefault).toHaveBeenCalled();
    s.state.active = { tagName: 'INPUT', type: 'text', isContentEditable: false };
    const e2 = s.fire('b');
    expect(s.commands.toggleBlackout).toHaveBeenCalledTimes(1);
    expect(e2.preventDefault).not.toHaveBeenCalled();
    s.state.active = { tagName: 'TEXTAREA', isContentEditable: false };
    s.fire('b');
    s.state.active = { tagName: 'DIV', isContentEditable: true };
    s.fire('b');
    expect(s.commands.toggleBlackout).toHaveBeenCalledTimes(1);
  });

  it('düğme/kaydırıcı/canvas/liste odağında ve açık diyalogda da çalışır (Space/R gibi gövde kısıtı yok)', () => {
    const s = mk(['toggleBlackout']);
    for (const el of [{ tagName: 'BUTTON' }, { tagName: 'INPUT', type: 'range' }, { tagName: 'CANVAS' }, { tagName: 'UL' }, { tagName: 'INPUT', type: 'checkbox' }]) {
      s.state.active = el;
      s.fire('b');
    }
    s.state.active = { tagName: 'BUTTON' };
    s.state.dialog = true;
    s.fire('b');
    expect(s.commands.toggleBlackout).toHaveBeenCalledTimes(6);
  });

  it('basılı tutma (repeat) tek kez: ikinci olay çağırmaz', () => {
    const s = mk(['toggleBlackout']);
    s.fire('b');
    s.fire('b', { repeat: true });
    expect(s.commands.toggleBlackout).toHaveBeenCalledTimes(1);
  });

  it('tüm kısayollar tekil: iki farklı olay aynı ada, bir olay iki ada çözülmez (tuş çakışması yok)', () => {
    const events = [
      ['toggleBlackout', key('b')], ['toggleMirror', key('m')], ['resetSelection', key('r')], ['triggerSelection', key(' ', { code: 'Space' })],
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
