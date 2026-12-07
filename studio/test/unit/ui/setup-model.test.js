import { describe, it, expect, vi } from 'vitest';
import { config } from '../../../src/config.js';
import { createSetupModel } from '../../../src/ui/setup-model.js';

function make(over = {}) {
  const camListeners = new Set();
  const camera = { status: 'off', subscribe: (fn) => (camListeners.add(fn), () => camListeners.delete(fn)) };
  const calibration = { status: { state: 'none' } };
  const projector = { connected: false };
  const model = createSetupModel({ config, camera, calibration, projector, ...over });
  return { model, camera, calibration, projector, camListeners };
}

describe('config.ui.setup / calibration.acceptPx', () => {
  it('3 adım sırası ve kabul sınırı maxErrorPx içinde', () => {
    expect(config.ui.setup.steps.map((s) => s.id)).toEqual(['kamera', 'projektor', 'kalibrasyon']);
    expect(config.calibration.acceptPx).toBe(3);
    expect(config.calibration.acceptPx).toBeLessThanOrEqual(config.calibration.auto.maxErrorPx);
  });
});

describe('createSetupModel: mod ve manuel noktalar', () => {
  it('varsayılan mod config.defaultMode; setMode doğrular', () => {
    const { model } = make();
    expect(model.mode()).toBe(config.ui.setup.defaultMode);
    expect(model.setMode('otomatik')).toBe(true);
    expect(model.mode()).toBe('otomatik');
    expect(model.setMode('x')).toBe(false);
    expect(model.mode()).toBe('otomatik');
  });

});

describe('createSetupModel: subscribe', () => {
  it('değişimde bildirir; değişmeyende bildirmez; kamera olayı iletilir; son abone kalkınca kaynak aboneliği bırakılır', () => {
    const { model, camListeners } = make();
    expect(camListeners.size).toBe(0);
    const fn = vi.fn();
    const off = model.subscribe(fn);
    expect(camListeners.size).toBe(1);
    model.next();
    expect(fn).toHaveBeenCalledTimes(1);
    model.setStep('projektor');
    expect(fn).toHaveBeenCalledTimes(1);
    model.setMode('manuel');
    expect(fn).toHaveBeenCalledTimes(1);
    [...camListeners][0]();
    expect(fn).toHaveBeenCalledTimes(2);
    off();
    expect(camListeners.size).toBe(0);
    model.next();
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
