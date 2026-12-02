// F9 T37 / K68: karartma açıkken otomatik kalibrasyon başlamaz, "Karartma açık" mesajı döner, karartma kendiliğinden kalkmaz.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { config } from '../../../src/config.js';
import { createStep, BLACKOUT_MSG } from '../../../src/ui/setup/step-calibration.js';
import { installFakeDom } from '../support/fake-dom.js';

let restore;
beforeEach(() => (restore = installFakeDom()));
afterEach(() => restore());

function make(initial) {
  let on = initial;
  const subs = new Set();
  const blackout = {
    get: () => on,
    set: vi.fn((v) => {
      on = v;
      subs.forEach((f) => f(on));
    }),
    subscribe: (f) => (subs.add(f), () => subs.delete(f)),
    subs,
  };
  const calibration = {
    status: { busy: false, state: 'none' },
    runAuto: vi.fn(async () => ({ ok: true, found: 9, total: 9, errorPx: 1 })),
    cancel: vi.fn(),
    clearDot: vi.fn(),
    subscribe: () => () => {},
  };
  const camera = { status: 'running', size: { w: 640, h: 480 }, subscribe: () => () => {} };
  const modeState = { mode: 'otomatik' };
  const model = {
    mode: () => modeState.mode,
    setMode: (m) => (modeState.mode = m),
    subscribe: () => () => {},
    manual: { points: () => ({ cam: [[0, 0]], proj: [[0, 0]] }), canApply: () => false, setPoint() {}, nudge() {}, reset() {}, accept: () => false },
  };
  const step = createStep({ model, deps: { calibration, camera, ui: { tick: () => () => {} }, blackout }, config });
  step.onShow();
  const find = (a) => step.element.find((n) => n.dataset?.action === a);
  const text = () => step.element.find((n) => n.classList.contains('su-result')).textContent;
  return { step, blackout, calibration, find, text };
}

describe('kalibrasyon adımı: karartma (K68)', () => {
  it('karartma açıkken Otomatik başlatma düğmesi devre dışı ve ipucu "Karartma açık"', () => {
    const { find, step } = make(true);
    expect(find('auto').disabled).toBe(true);
    expect(step.element.find((n) => n.classList.contains('su-hint')).textContent).toContain('Karartma açık');
  });

  it('karartma açıkken runAuto çağrılmaz, mesaj gösterilir, karartma kalkmaz', () => {
    const { find, calibration, blackout, text } = make(true);
    find('auto').disabled = false; // devre dışı bırakmayı aşan doğrudan tıklama bile başlatmamalı
    find('auto').click();
    expect(calibration.runAuto).not.toHaveBeenCalled();
    expect(text()).toBe(BLACKOUT_MSG);
    expect(blackout.set).not.toHaveBeenCalled();
    expect(blackout.get()).toBe(true);
  });

  it('karartma kapalıyken ölçüm başlar; karartma sonradan açılınca düğme kapanır (abonelik)', async () => {
    const { find, calibration, blackout } = make(false);
    expect(find('auto').disabled).toBe(false);
    find('auto').click();
    expect(calibration.runAuto).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    blackout.set(true);
    expect(find('auto').disabled).toBe(true);
  });

  it('onHide aboneliği bırakır', () => {
    const { step, blackout } = make(false);
    expect(blackout.subs.size).toBe(1);
    step.onHide();
    expect(blackout.subs.size).toBe(0);
  });
});
