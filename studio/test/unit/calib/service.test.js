// service.js: kalibrasyon hizmeti (T9b). Sahte ayar deposu, kamera, desen, çalıştırıcılar; gerçek Calibration + setup.js.
import { describe, it, expect, vi } from 'vitest';
import { createCalibrationService } from '../../../src/core/calib/service.js';
import { createCalibration } from '../../../src/core/calib/calibration.js';
import { createRunGuard } from '../../../src/core/calib/runner.js';
import { readSetup, makeSetup } from '../../../src/core/calib/setup.js';
import { config } from '../../../src/config.js';

const KEY = config.setup.settingsKey;
const PROJ = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]];
const CAM = [[0.25, 0.22], [0.78, 0.2], [0.8, 0.79], [0.22, 0.8]];

function fakeSettings(initial) {
  const store = new Map(initial === undefined ? [] : [[KEY, initial]]);
  return { store, get: (k) => store.get(k) ?? null, set: (k, v) => (store.set(k, structuredClone(v)), true) };
}
const pattern = { black: () => {}, dot: () => {}, fill: () => {}, off: () => {} };
const running = { status: 'running', video: {}, size: { w: 640, h: 360 } };

function make(over = {}) {
  const calibration = createCalibration({ config: config.calibration, screenSize: () => ({ w: 1920, h: 1080 }) });
  const settings = over.settings ?? fakeSettings();
  const notify = vi.fn();
  const svc = createCalibrationService({
    calibration, config, settings, notify, camera: running, pattern, makeProbe: () => ({}),
    nowIso: () => '2026-12-01T00:00:00.000Z', ...over,
  });
  return { svc, calibration, settings, notify };
}

describe('service: durum, kayıt, yükleme', () => {

  it('U-SVC-2 setPoints → çözülür; save → kurulum kaydında kalibrasyon var, kamera/segmentasyon korunur; load aynı H', () => {
    const settings = fakeSettings(makeSetup({ camera: { deviceId: 'cam-1' } }, config));
    const { svc, calibration } = make({ settings });
    expect(svc.setPoints(PROJ, CAM)).toMatchObject({ ok: true });
    expect(svc.status.state).toBe('ok');
    expect(svc.save()).toEqual({ ok: true });
    const { setup } = readSetup(settings.get(KEY), config);
    expect(setup.camera.deviceId).toBe('cam-1');
    expect(setup.calibration.proj).toEqual(PROJ);
    const H = [...calibration.H];
    const b = make({ settings });
    expect(b.svc.load()).toEqual({ ok: true, loaded: true });
    b.calibration.H.forEach((v, i) => expect(v).toBeCloseTo(H[i], 9));
  });




});

describe('service: çalıştırmalar', () => {


  it('U-SVC-9 ikinci istek busy; cancel sürmekte olanı iptal eder (AbortSignal)', async () => {
    let seen;
    const runAuto = ({ signal }) => new Promise((res) => {
      seen = signal;
      signal.addEventListener('abort', () => res({ ok: false, code: 'abort', message: 'iptal edildi' }));
    });
    const { svc } = make({ runAuto, guard: createRunGuard() });
    const p = svc.runAuto();
    await Promise.resolve();
    expect(svc.busy).toBe(true);
    expect(await svc.measureLatency()).toMatchObject({ ok: false, code: 'busy' });
    svc.cancel();
    expect(await p).toMatchObject({ code: 'abort' });
    expect(seen.aborted).toBe(true);
    expect(svc.busy).toBe(false);
  });

});

describe('service: dışa/içe aktarma', () => {
  it('U-SVC-11 export → import başka örnekte aynı kalibrasyonu ve gecikmeyi verir', async () => {
    const a = make({ measure: async () => ({ ok: true, median: 50, n: 3, min: 40, max: 60, samples: [] }) });
    a.svc.setPoints(PROJ, CAM);
    await a.svc.measureLatency();
    const text = a.svc.exportText();
    expect(text.endsWith('\n')).toBe(true);
    const b = make();
    expect(b.svc.importText(text)).toMatchObject({ ok: true, calibration: true, saved: true });
    b.calibration.H.forEach((v, i) => expect(v).toBeCloseTo(a.calibration.H[i], 9));
    expect(b.svc.status.latencyMs).toBe(50);
  });

});
