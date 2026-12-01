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

describe('createSetupModel: adımlar', () => {
  it('ilk adım kamera; next/back/skip sınırlarda durur', () => {
    const { model } = make();
    expect(model.step()).toBe('kamera');
    expect(model.isFirst()).toBe(true);
    expect(model.back()).toBe(false);
    expect(model.next()).toBe(true);
    expect(model.step()).toBe('projektor');
    expect(model.skip()).toBe(true);
    expect(model.step()).toBe('kalibrasyon');
    expect(model.isLast()).toBe(true);
    expect(model.next()).toBe(false);
    expect(model.skip()).toBe(false);
    expect(model.back()).toBe(true);
    expect(model.step()).toBe('projektor');
  });

  it('setStep kimlik ya da sıra kabul eder, geçersizi reddeder', () => {
    const { model } = make();
    expect(model.setStep('kalibrasyon')).toBe(true);
    expect(model.index()).toBe(2);
    expect(model.setStep(0)).toBe(true);
    expect(model.setStep('yok')).toBe(false);
    expect(model.setStep(9)).toBe(false);
    expect(model.step()).toBe('kamera');
  });

  it('adım listesi donmuş', () => {
    const { model } = make();
    expect(Object.isFrozen(model.steps())).toBe(true);
    expect(model.steps().map((s) => s.label)).toEqual(['Kamera', 'Projektör', 'Kalibrasyon']);
  });
});

describe('createSetupModel: complete (türetilir)', () => {
  it('kamera, projektör ve kalibrasyon kaynaktan okunur; projektör işlev de olabilir', () => {
    const { model, camera, calibration, projector } = make();
    expect([model.complete('kamera'), model.complete('projektor'), model.complete('kalibrasyon')]).toEqual([false, false, false]);
    camera.status = 'running';
    projector.connected = true;
    calibration.status = { state: 'ok' };
    expect([model.complete('kamera'), model.complete('projektor'), model.complete('kalibrasyon')]).toEqual([true, true, true]);
    expect(model.complete('bilinmeyen')).toBe(false);
    const viaFn = make({ projector: () => ({ connected: true }) });
    expect(viaFn.model.complete('projektor')).toBe(true);
    expect(make({ projector: () => null }).model.complete('projektor')).toBe(false);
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

  it('başlangıç noktaları defaultPoints (kopya), canApply true', () => {
    const { model } = make();
    const p = model.manual.points();
    expect(p.cam).toEqual(config.calibration.defaultPoints);
    expect(p.proj).toEqual(config.calibration.defaultPoints);
    p.cam[0][0] = 0.9; // kopya: modeli etkilemez
    expect(model.manual.points().cam[0][0]).toBe(config.calibration.defaultPoints[0][0]);
    expect(model.manual.canApply()).toBe(true);
  });

  it('setPoint [0,1] kıstırır ve geçersizi reddeder', () => {
    const { model } = make();
    expect(model.manual.setPoint('cam', 1, [1.5, -2])).toBe(true);
    expect(model.manual.points().cam[1]).toEqual([1, 0]);
    expect(model.manual.setPoint('cam', 9, [0, 0])).toBe(false);
    expect(model.manual.setPoint('cam', 0, [NaN, 0])).toBe(false);
    expect(() => model.manual.setPoint('x', 0, [0, 0])).toThrow(RangeError);
  });

  it('nudge: handleStep, Shift handleBigStep, sınırda kıstırma', () => {
    const { model } = make();
    const [u0, v0] = config.calibration.defaultPoints[0];
    model.manual.nudge('proj', 0, 1, 0);
    expect(model.manual.points().proj[0][0]).toBeCloseTo(u0 + config.ui.setup.handleStep, 10);
    model.manual.nudge('proj', 0, 0, -1, true);
    expect(model.manual.points().proj[0][1]).toBeCloseTo(v0 - config.ui.setup.handleBigStep, 10);
    for (let i = 0; i < 400; i++) model.manual.nudge('proj', 0, -1, 0, true);
    expect(model.manual.points().proj[0][0]).toBe(0);
    model.manual.reset();
    expect(model.manual.points().proj).toEqual(config.calibration.defaultPoints);
  });

  it('accept: errorPx <= acceptPx', () => {
    const { model } = make();
    const a = config.calibration.acceptPx;
    expect(model.manual.accept(a)).toBe(true);
    expect(model.manual.accept(a - 0.01)).toBe(true);
    expect(model.manual.accept(a + 0.01)).toBe(false);
    expect(model.manual.accept(NaN)).toBe(false);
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
