// shortcuts.test.js: U-UI-5 kısayol eşlemesi (ui/shortcuts.js, saf). K6: metin alanında Delete/Cmd+Z graph'a gitmez.
import { describe, it, expect, vi } from 'vitest';
import { shortcutFor, bindShortcuts, isBlackoutKey, detectMac, EDIT_SHORTCUTS, MENU_SHORTCUTS, GRAPH_SHORTCUTS } from '../../../src/ui/shortcuts.js';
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

  it('K6 metin alanında Delete/F2/Esc/Ctrl+Z komut çağırmaz, preventDefault de yok', () => {
    const s = setup({ active: input });
    const events = [s.fire('Delete'), s.fire('F2'), s.fire('Escape'), s.fire('z', { ctrlKey: true })];
    for (const n of ['undo', 'deleteSelection', 'renameSelection', 'clearSelection']) expect(s.commands[n]).not.toHaveBeenCalled();
    for (const e of events) expect(e.preventDefault).not.toHaveBeenCalled();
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
