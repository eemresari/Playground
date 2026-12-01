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
  it('U-SVC-1 başlangıç: kalibrasyon yok (state none), birim matris, gecikme null', () => {
    const { svc, calibration } = make();
    expect(svc.status).toMatchObject({ state: 'none', valid: false, latencyMs: null, busy: false });
    expect(calibration.Heff).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });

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

  it('U-SVC-3 setPoints geçersiz (aralık dışı / az nokta): ok false, durum değişmez', () => {
    const { svc } = make();
    expect(svc.setPoints([[0, 0], [2, 0], [1, 1], [0, 1]], CAM)).toMatchObject({ ok: false, code: 'invalid' });
    expect(svc.setPoints(PROJ.slice(0, 3), CAM.slice(0, 3)).ok).toBe(false);
    expect(svc.status.state).toBe('none');
  });

  it('U-SVC-4 reset: birim matris, kayıtta kalibrasyon null', () => {
    const { svc, settings } = make();
    svc.setPoints(PROJ, CAM);
    svc.save();
    expect(svc.reset()).toMatchObject({ ok: true, saved: true });
    expect(svc.status.state).toBe('none');
    expect(readSetup(settings.get(KEY), config).setup.calibration).toBeNull();
  });

  it('U-SVC-5 nudge: adım uygulanır ve yeni ince ayar döner; abonelere bildirilir', () => {
    const { svc } = make();
    const fn = vi.fn();
    svc.subscribe(fn);
    const n = svc.nudge(1, 0, 0);
    expect(n.x).toBeCloseTo(config.calibration.nudge.step, 12);
    expect(fn).toHaveBeenCalled();
  });

  it('U-SVC-6 bozuk kayıt: tek uyarı, varsayılan; load fırlatmaz', () => {
    const { svc, notify } = make({ settings: fakeSettings({ bozuk: true }) });
    expect(svc.load()).toEqual({ ok: true, loaded: false });
    svc.load();
    expect(notify.mock.calls.filter(([l]) => l === 'warn')).toHaveLength(1);
  });
});

describe('service: çalıştırmalar', () => {
  it('U-SVC-7 runAuto: kamera kapalı → no-camera; açıkken başarı kaydeder', async () => {
    const off = make({ camera: { status: 'off', video: null } });
    expect(await off.svc.runAuto()).toMatchObject({ ok: false, code: 'no-camera' });
    const ok = { ok: true, found: 20, total: 20, errorPx: 1.2 };
    const runAuto = vi.fn(async ({ calibration }) => (calibration.setPoints(PROJ, CAM), calibration.solve({ w: 640, h: 360 }, 'otomatik'), ok));
    const { svc, settings } = make({ runAuto });
    expect(await svc.runAuto()).toBe(ok);
    expect(readSetup(settings.get(KEY), config).setup.calibration).not.toBeNull();
    expect(svc.status.last).toMatchObject({ kind: 'auto', ok: true });
  });

  it('U-SVC-8 runAuto başarısız: kayıt yok, uyarı; iptal uyarı vermez', async () => {
    const fail = make({ runAuto: async () => ({ ok: false, code: 'error-high', message: 'hata yüksek' }) });
    await fail.svc.runAuto();
    expect(fail.settings.store.has(KEY)).toBe(false);
    expect(fail.notify).toHaveBeenCalledWith('warn', expect.stringContaining('hata yüksek'));
    const abort = make({ runAuto: async () => ({ ok: false, code: 'abort', message: 'iptal edildi' }) });
    await abort.svc.runAuto();
    expect(abort.notify).not.toHaveBeenCalled();
  });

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

  it('U-SVC-10 measureLatency: medyan latencyMs olur ve kaydedilir', async () => {
    const { svc, settings } = make({ measure: async () => ({ ok: true, median: 83, n: 10, min: 70, max: 99, samples: [] }) });
    await svc.measureLatency();
    expect(svc.status.latencyMs).toBe(83);
    expect(readSetup(settings.get(KEY), config).setup.latencyMs).toBe(83);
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

  it('U-SVC-12 geçersiz metin: ok false, durum ve kayıt değişmez', () => {
    const { svc, settings } = make();
    svc.setPoints(PROJ, CAM);
    expect(svc.importText('{ bozuk')).toMatchObject({ ok: false, code: 'parse' });
    expect(svc.importText(JSON.stringify({ format: 'baska', version: 1 })).ok).toBe(false);
    expect(svc.status.state).toBe('ok');
    expect(settings.store.has(KEY)).toBe(false);
  });
});
