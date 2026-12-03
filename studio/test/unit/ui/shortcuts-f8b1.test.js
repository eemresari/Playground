// shortcuts-f8b1.test.js: önizleme görünümü / ayna / katman kısayolları (F8b1 T20; U-KEY-1..4, K30, K34).
import { describe, it, expect, vi } from 'vitest';
import { shortcutFor, bindShortcuts, PREVIEW_SHORTCUTS, VIEW_SHORTCUTS } from '../../../src/ui/shortcuts.js';
import { config } from '../../../src/config.js';

const WIN = { isMac: false };
const MAC = { isMac: true };

describe('U-KEY-1..2 shortcutFor: görünüm ve ayna', () => {
  it('1-5 görünüm adları config.ui.preview.views sırasıyla; `keys` tablosu tutarlı (F9b-3: 5 = Düzenle)', () => {
    const names = ['1', '2', '3', '4', '5'].map((k) => shortcutFor({ key: k, code: `Digit${k}` }, WIN));
    expect(names).toEqual(['viewSimulation', 'viewMask', 'viewAlign', 'viewOutput', 'viewEdit']);
    expect(config.ui.preview.views.at(-1)).toBe('edit');
    expect(config.ui.preview.keys.edit).toBe('5');
    expect(VIEW_SHORTCUTS).toHaveLength(5);
    const views = config.ui.preview.views;
    views.forEach((v, i) => expect(config.ui.preview.keys[v]).toBe(String(i + 1)));
    expect(names.map((n) => n.slice(4).toLowerCase())).toEqual(views);
    expect(shortcutFor({ key: 'm', code: 'KeyM' }, MAC)).toBe('toggleMirror');
    expect(shortcutFor({ key: 'M', code: 'KeyM' }, WIN)).toBe('toggleMirror'); // CapsLock
    expect(config.ui.preview.keys.mirror.toLowerCase()).toBe('m');
  });

  it('6 ve 0 görünüm değildir; Cmd/Ctrl/Alt ile rakam ve M kısayol değildir', () => {
    expect(shortcutFor({ key: '6', code: 'Digit6' }, WIN)).toBeNull();
    expect(shortcutFor({ key: '0', code: 'Digit0' }, WIN)).toBeNull();
    expect(shortcutFor({ key: '1', code: 'Digit1', ctrlKey: true }, WIN)).toBeNull();
    expect(shortcutFor({ key: '1', code: 'Digit1', metaKey: true }, MAC)).toBeNull();
    expect(shortcutFor({ key: '1', code: 'Digit1', altKey: true }, WIN)).toBeNull();
    expect(shortcutFor({ key: 'm', code: 'KeyM', ctrlKey: true }, WIN)).toBeNull();
    expect(shortcutFor({ key: 'M', code: 'KeyM', shiftKey: true }, WIN)).toBeNull();
  });
});

describe('U-KEY-3 Shift+Digit1..7 katman, klavye düzeninden bağımsız', () => {
  it('Shift+Digit1..7 → toggleLayer1..7 (key `!`, `\'`, AZERTY `&` olsa da code belirler; 7 = Sahne); Shift+8/Shift+0 yok', () => {
    const keys = ['!', "'", '^', '+', '%', '&', '/'];
    keys.forEach((k, i) => expect(shortcutFor({ key: k, code: `Digit${i + 1}`, shiftKey: true }, WIN)).toBe(`toggleLayer${i + 1}`));
    expect(shortcutFor({ key: '&', code: 'Digit1' }, WIN)).toBe('viewSimulation'); // AZERTY, Shift'siz
    expect(shortcutFor({ key: '(', code: 'Digit8', shiftKey: true }, WIN)).toBeNull();
    expect(shortcutFor({ key: ')', code: 'Digit0', shiftKey: true }, WIN)).toBeNull();
  });
});

describe('U-KEY-4 bindShortcuts: bastırma ve mevcut kısayollar', () => {
  function setup({ active = null } = {}) {
    const listeners = new Set();
    const target = { addEventListener: (t, fn) => t === 'keydown' && listeners.add(fn), removeEventListener: (t, fn) => t === 'keydown' && listeners.delete(fn) };
    const commands = Object.fromEntries([...PREVIEW_SHORTCUTS, 'undo'].map((n) => [n, vi.fn()]));
    const state = { active, dialog: false };
    bindShortcuts({ target, commands, isMac: false, activeElement: () => state.active, dialogOpen: () => state.dialog });
    const fire = (extra) => {
      const e = { defaultPrevented: false, isComposing: false, repeat: false, ...extra };
      e.preventDefault = vi.fn(() => { e.defaultPrevented = true; });
      for (const fn of [...listeners]) fn(e);
      return e;
    };
    return { commands, fire, state };
  }

  it('odak gövdedeyken 1-4/M/Shift+1 komutu çağırır ve preventDefault eder', () => {
    const s = setup({ active: { tagName: 'BODY' } });
    const e = s.fire({ key: '2', code: 'Digit2' });
    expect(s.commands.viewMask).toHaveBeenCalledTimes(1);
    expect(e.preventDefault).toHaveBeenCalled();
    s.fire({ key: 'm', code: 'KeyM' });
    s.fire({ key: '!', code: 'Digit1', shiftKey: true });
    expect(s.commands.toggleMirror).toHaveBeenCalledTimes(1);
    expect(s.commands.toggleLayer1).toHaveBeenCalledTimes(1);
  });

  it('odak metin/sayı alanındayken ve diyalog açıkken etkisiz, preventDefault yok', () => {
    const s = setup({ active: { tagName: 'INPUT', type: 'text', isContentEditable: false } });
    const num = { tagName: 'INPUT', type: 'number', isContentEditable: false };
    const events = [s.fire({ key: '1', code: 'Digit1' }), s.fire({ key: 'm', code: 'KeyM' })];
    s.state.active = num;
    events.push(s.fire({ key: '4', code: 'Digit4' }));
    s.state.active = { tagName: 'BODY' };
    s.state.dialog = true;
    events.push(s.fire({ key: '3', code: 'Digit3' }), s.fire({ key: '@', code: 'Digit2', shiftKey: true }));
    for (const n of PREVIEW_SHORTCUTS) expect(s.commands[n]).not.toHaveBeenCalled();
    for (const e of events) expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it('basılı tutulan tuş tekrarlanmaz; mevcut Ctrl+Z hâlâ çalışır', () => {
    const s = setup({ active: { tagName: 'BODY' } });
    s.fire({ key: '1', code: 'Digit1', repeat: true });
    expect(s.commands.viewSimulation).not.toHaveBeenCalled();
    s.fire({ key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(s.commands.undo).toHaveBeenCalledTimes(1);
  });
});
