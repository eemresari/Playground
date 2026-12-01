// F8b2 K54: Space/R kısayol eşlemesi (saf shortcutFor) + bağlama kuralları.
import { describe, it, expect, vi } from 'vitest';
import { shortcutFor, bindShortcuts, EDIT_SHORTCUTS } from '../../../src/ui/shortcuts.js';

const sf = (e, isMac = true) => shortcutFor(e, { isMac });

describe('shortcutFor Space/R (U-KEY2)', () => {
  it('Space tetikler, R sıfırlar (key ve fiziksel code)', () => {
    expect(sf({ key: ' ', code: 'Space' })).toBe('triggerSelection');
    expect(sf({ code: 'Space' })).toBe('triggerSelection');
    expect(sf({ key: 'r', code: 'KeyR' })).toBe('resetSelection');
  });
  it('hiçbir değiştirici ile çalışmaz', () => {
    for (const mod of ['metaKey', 'ctrlKey', 'altKey', 'shiftKey']) {
      expect(sf({ key: 'r', code: 'KeyR', [mod]: true }, true)).toBeNull();
      expect(sf({ key: 'r', code: 'KeyR', [mod]: true }, false)).toBeNull();
      expect(sf({ key: ' ', code: 'Space', [mod]: true }, true)).toBeNull();
    }
  });
  it('mevcut kısayollar bozulmaz', () => {
    expect(sf({ key: 'm', code: 'KeyM' })).toBe('toggleMirror');
    expect(sf({ key: 'Delete' })).toBe('deleteSelection');
    expect(sf({ key: 'z', metaKey: true })).toBe('undo');
    expect(sf({ code: 'Digit1', key: '1' })).toBe('viewSimulation');
  });
  it('EDIT_SHORTCUTS Space/R içerir', () => {
    expect(EDIT_SHORTCUTS).toContain('triggerSelection');
    expect(EDIT_SHORTCUTS).toContain('resetSelection');
  });
});

describe('bindShortcuts Space/R kuralları', () => {
  function setup({ active = { tagName: 'BODY' }, dialog = false } = {}) {
    const target = new EventTarget();
    const commands = { triggerSelection: vi.fn(), resetSelection: vi.fn() };
    bindShortcuts({ target, commands, isMac: true, activeElement: () => active, dialogOpen: () => dialog });
    const press = (init) => {
      const e = new Event('keydown', { cancelable: true });
      Object.assign(e, init);
      target.dispatchEvent(e);
      return e;
    };
    return { commands, press };
  }
  it('gövde odağında çağrılır, tekrar yok sayılır', () => {
    const { commands, press } = setup();
    const e = press({ key: ' ', code: 'Space' });
    expect(commands.triggerSelection).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(true);
    press({ key: ' ', code: 'Space', repeat: true });
    press({ key: 'r', code: 'KeyR' });
    press({ key: 'r', code: 'KeyR', repeat: true });
    expect(commands.triggerSelection).toHaveBeenCalledTimes(1);
    expect(commands.resetSelection).toHaveBeenCalledTimes(1);
  });
  it('Cmd+R geçer (çağrılmaz, engellenmez)', () => {
    const { commands, press } = setup();
    const e = press({ key: 'r', code: 'KeyR', metaKey: true });
    expect(commands.resetSelection).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
  });
  it('metin alanı, düğme odakta ya da diyalog açıkken etkisiz', () => {
    for (const s of [{ active: { tagName: 'INPUT', type: 'text' } }, { active: { tagName: 'BUTTON' } }, { dialog: true }]) {
      const { commands, press } = setup(s);
      press({ key: ' ', code: 'Space' });
      press({ key: 'r', code: 'KeyR' });
      expect(commands.triggerSelection).not.toHaveBeenCalled();
      expect(commands.resetSelection).not.toHaveBeenCalled();
    }
  });
  it('Önizleme canvas odağında çalışır', () => {
    const { commands, press } = setup({ active: { tagName: 'CANVAS' } });
    press({ key: 'r', code: 'KeyR' });
    expect(commands.resetSelection).toHaveBeenCalledTimes(1);
  });
});
