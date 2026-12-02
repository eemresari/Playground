// service.js: karartma açıkken runAuto/measureLatency doğrudan çağrılsa da reddedilir (F9 K68; UI korumasıyla aynı ileti).
import { describe, it, expect, vi } from 'vitest';
import { createCalibrationService, BLACKOUT_MSG } from '../../../src/core/calib/service.js';
import { createCalibration } from '../../../src/core/calib/calibration.js';
import { BLACKOUT_MSG as UI_MSG } from '../../../src/ui/setup/step-calibration.js';
import { config } from '../../../src/config.js';

function make(on) {
  const calibration = createCalibration({ config: config.calibration, screenSize: () => ({ w: 1920, h: 1080 }) });
  const pattern = { black: vi.fn(), dot: vi.fn(), fill: vi.fn(), off: vi.fn() };
  const runAuto = vi.fn(async () => ({ ok: true, found: 9, total: 9, errorPx: 0.1 }));
  const measure = vi.fn(async () => ({ ok: true, median: 40, n: 5 }));
  const state = { on };
  const svc = createCalibrationService({
    calibration, config, settings: { get: () => null, set: () => true }, notify: () => {},
    camera: { status: 'running', video: {}, size: { w: 640, h: 360 } }, pattern, makeProbe: () => ({}),
    runAuto, measure, blackout: { get: () => state.on },
  });
  return { svc, runAuto, measure, state };
}

describe('kalibrasyon servisi karartma koruması', () => {
  it('ileti UI korumasıyla aynı', () => {
    expect(BLACKOUT_MSG).toBe(UI_MSG);
  });
  it('karartma açık: runAuto ve measureLatency reddedilir, desen/ölçüm hiç çalışmaz', async () => {
    const { svc, runAuto, measure } = make(true);
    expect(await svc.runAuto()).toEqual({ ok: false, code: 'blackout', message: BLACKOUT_MSG });
    expect(await svc.measureLatency()).toEqual({ ok: false, code: 'blackout', message: BLACKOUT_MSG });
    expect(runAuto).not.toHaveBeenCalled();
    expect(measure).not.toHaveBeenCalled();
    expect(svc.busy).toBe(false);
  });
  it('ölçüm sürerken karartma açılırsa süren çalıştırma iptal edilir', async () => {
    const calibration = createCalibration({ config: config.calibration, screenSize: () => ({ w: 1920, h: 1080 }) });
    const subs = new Set();
    const state = { on: false };
    const bo = { get: () => state.on, subscribe: (fn) => (subs.add(fn), () => subs.delete(fn)) };
    let seenSignal = null;
    const measure = vi.fn(({ signal }) => {
      seenSignal = signal;
      return new Promise((resolve) => signal.addEventListener('abort', () => resolve({ ok: false, code: 'abort', message: 'iptal' })));
    });
    const svc = createCalibrationService({
      calibration, config, settings: { get: () => null, set: () => true }, notify: () => {},
      camera: { status: 'running', video: {}, size: { w: 640, h: 360 } },
      pattern: { black: vi.fn(), dot: vi.fn(), fill: vi.fn(), off: vi.fn() }, makeProbe: () => ({}),
      measure, blackout: bo,
    });
    const p = svc.measureLatency();
    await Promise.resolve();
    expect(svc.busy).toBe(true);
    state.on = true;
    subs.forEach((fn) => fn(true));
    expect(seenSignal.aborted).toBe(true);
    expect((await p).code).toBe('abort');
    expect(svc.busy).toBe(false);
  });
  it('karartma kapalı: ölçüm çalışır; sonradan açılırsa yeniden reddedilir', async () => {
    const { svc, runAuto, state } = make(false);
    expect((await svc.runAuto()).ok).toBe(true);
    expect(runAuto).toHaveBeenCalledTimes(1);
    state.on = true;
    expect((await svc.runAuto()).code).toBe('blackout');
    expect(runAuto).toHaveBeenCalledTimes(1);
  });
});
