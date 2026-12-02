// F9 T37 / K67: Projektör kartı "Karart" düğmesi (aria-pressed, etiket, projektör bağlı değilken de çalışır, abonelik bırakılır).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { config } from '../../../src/config.js';
import { createProjectorPanel, blackoutButtonView } from '../../../src/ui/panels/projector.js';
import { installFakeDom } from '../support/fake-dom.js';

let restore;
beforeEach(() => (restore = installFakeDom()));
afterEach(() => restore());

function fakeBlackout(initial = false) {
  let on = initial;
  const subs = new Set();
  const set = (v) => {
    if (v === on) return;
    on = v;
    subs.forEach((f) => f(on));
  };
  return {
    get: () => on,
    set,
    toggle: () => (set(!on), on),
    subscribe: (f) => (subs.add(f), () => subs.delete(f)),
    subs,
  };
}
const ui = { tick: () => () => {} };
const btnOf = (panel) => panel.element.find((n) => n.classList.contains('projector-blackout'));

describe('blackoutButtonView', () => {
  it('etiket ve title durumdan gelir; kısayol ipucu B', () => {
    expect(blackoutButtonView(false)).toMatchObject({ pressed: false, label: 'Karart' });
    expect(blackoutButtonView(true)).toMatchObject({ pressed: true, label: 'Karartmayı kaldır' });
    expect(blackoutButtonView(false).title).toContain('B');
  });
});

describe('createProjectorPanel: Karart düğmesi (K67)', () => {
  it('aria-pressed ve etiket çekirdek durumunu izler; is-active sınıfı', () => {
    const b = fakeBlackout();
    const panel = createProjectorPanel({ projector: null, blackout: b, config, ui });
    const btn = btnOf(panel);
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    expect(btn.textContent).toBe('Karart');
    expect(btn.classList.contains('is-active')).toBe(false);
    b.set(true); // kısayoldan değişim de yansır
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    expect(btn.textContent).toBe('Karartmayı kaldır');
    expect(btn.classList.contains('is-active')).toBe(true);
  });

  it('projektör bağlı değilken de tıklama karartmayı açar/kapatır', () => {
    const b = fakeBlackout();
    const panel = createProjectorPanel({ projector: { connected: false, message: '' }, blackout: b, config, ui });
    const btn = btnOf(panel);
    expect(btn.disabled).toBe(false);
    btn.click();
    expect(b.get()).toBe(true);
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    btn.click();
    expect(b.get()).toBe(false);
    expect(btn.getAttribute('aria-pressed')).toBe('false');
  });

  it('projektör yüzü hiç yokken (null) de çalışır; dokunma hedefi >= 32 px', () => {
    const b = fakeBlackout(true);
    const panel = createProjectorPanel({ projector: () => null, blackout: b, config, ui });
    const btn = btnOf(panel);
    expect(btn.getAttribute('aria-pressed')).toBe('true'); // durum tutulur
    expect(btn.disabled).toBe(false);
    expect(Number(btn.style.cssText.match(/min-height:\s*(\d+)px/)?.[1] ?? 0)).toBeGreaterThanOrEqual(32);
  });

  it('dispose aboneliği bırakır', () => {
    const b = fakeBlackout();
    const panel = createProjectorPanel({ projector: null, blackout: b, config, ui });
    expect(b.subs.size).toBe(1);
    panel.dispose();
    expect(b.subs.size).toBe(0);
  });
});
