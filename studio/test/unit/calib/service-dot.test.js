// service.js: showDot/clearDot (U-CAL-9, K51) ve setPoints maxErrorPx reddi (K48). Sahte desen/ayar deposu, gerçek Calibration.
import { describe, it, expect, vi } from 'vitest';
import { createCalibrationService } from '../../../src/core/calib/service.js';
import { createCalibration } from '../../../src/core/calib/calibration.js';
import { createRunGuard } from '../../../src/core/calib/runner.js';
import { config } from '../../../src/config.js';

const PROJ = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]];
const GOOD = [[0.25, 0.25], [0.75, 0.25], [0.75, 0.75], [0.25, 0.75]]; // ölçek 0,5 + öteleme: hata ~0
// 4 nokta her zaman tam oturur (hata 0); hata için 5. nokta tutarsız olmalı
const PROJ5 = [...PROJ, [0.5, 0.5]];
const NOISY = [...GOOD, [0.9, 0.1]]; // 5. nokta doğrusal modele uymaz: errorPx > 0
const CAMSIZE = { w: 640, h: 360 };
const running = { status: 'running', video: {}, size: CAMSIZE };

function make(over = {}) {
  const calibration = createCalibration({ config: config.calibration, screenSize: () => ({ w: 1920, h: 1080 }) });
  const pattern = { black: vi.fn(), dot: vi.fn(), fill: vi.fn(), off: vi.fn() };
  const settings = { get: vi.fn(() => null), set: vi.fn(() => true) };
  const guard = over.guard ?? createRunGuard();
  const svc = createCalibrationService({
    calibration, config, settings, camera: running, pattern, makeProbe: () => ({}), guard,
    nowIso: () => '2026-12-01T00:00:00.000Z', ...over,
  });
  return { svc, calibration, pattern, settings, guard };
}

describe('U-CAL-9 showDot/clearDot (K51)', () => {
  it('showDot: siyah zemin + nokta çizer, ok true; clearDot desen kapatır; ikinci clearDot etkisiz', () => {
    const { svc, pattern } = make();
    expect(svc.showDot(0.3, 0.4, 12)).toEqual({ ok: true });
    expect(pattern.black).toHaveBeenCalledTimes(1);
    expect(pattern.dot).toHaveBeenCalledWith(0.3, 0.4, 12);
    svc.clearDot();
    svc.clearDot();
    expect(pattern.off).toHaveBeenCalledTimes(1);
  });




});

describe('setPoints maxErrorPx (K48 reddedildi, önceki kalibrasyon korunur)', () => {

  it('sınırı aşan çözüm → rejected + errorPx; önceden kalibrasyon yoksa valid=false (none)', () => {
    const { svc, calibration, settings } = make();
    const r = svc.setPoints(PROJ5, NOISY, CAMSIZE, { maxErrorPx: 1e-6 });
    expect(r).toMatchObject({ ok: false, code: 'rejected' });
    expect(r.errorPx).toBeGreaterThan(1e-6);
    expect(calibration.valid).toBe(false);
    expect(svc.status.state).toBe('none');
    expect(settings.set).not.toHaveBeenCalled();
  });

  it('reddedilince önceki geçerli kalibrasyon (H/proj/cam) bellekte aynen döner; ayar deposuna yazılmaz', () => {
    const { svc, calibration, settings } = make();
    expect(svc.setPoints(PROJ, GOOD, CAMSIZE).ok).toBe(true);
    const H = [...calibration.H];
    const before = calibration.toJSON('x');
    const r = svc.setPoints(PROJ5, NOISY, CAMSIZE, { maxErrorPx: 1e-6 });
    expect(r).toMatchObject({ ok: false, code: 'rejected' });
    expect(calibration.valid).toBe(true);
    calibration.H.forEach((v, i) => expect(v).toBeCloseTo(H[i], 9));
    const after = calibration.toJSON('x');
    expect(after.proj).toEqual(before.proj);
    expect(after.cam).toEqual(before.cam);
    expect(settings.set).not.toHaveBeenCalled();
  });
});
