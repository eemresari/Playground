// setup.js: kurulum ayarı şeması (U-SET-1..): bozuk → yok sayılır, H yeniden hesap, sürüm, dışa/içe aktarma.
import { describe, it, expect } from 'vitest';
import { defaultSetup, makeSetup, parseSetup, readSetup, exportSetupText, importSetupText } from '../../../src/core/calib/setup.js';
import { createCalibration } from '../../../src/core/calib/calibration.js';
import { config } from '../../../src/config.js';

const CAM = { w: 640, h: 360 };
const PROJ = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]];
const CAMPTS = [[0.25, 0.22], [0.78, 0.18], [0.83, 0.79], [0.18, 0.84]];

function calibrationJSON(method = 'manuel') {
  const c = createCalibration({ screenSize: () => ({ w: 1280, h: 720 }) });
  c.setPoints(PROJ, CAMPTS);
  c.solve(CAM, method);
  c.setNudge({ x: 0.01, y: -0.02, scale: 1.1 });
  return c.toJSON('2026-12-01T00:00:00.000Z');
}
const full = () => makeSetup({ camera: { deviceId: 'cam-1' }, calibration: calibrationJSON(), latencyMs: 83 }, config);

describe('setup: varsayılan ve şema', () => {

  it('U-SET-1 dolu kurulum gidiş-dönüşü: export → import eşit; çıktı kanonik (2 boşluk, sonda \\n, sabit anahtar sırası)', () => {
    const s = full();
    const text = exportSetupText(s, config);
    expect(text.endsWith('\n')).toBe(true);
    expect(text).toContain('\n  "format": "studyo.kurulum"');
    expect(Object.keys(JSON.parse(text))).toEqual(['format', 'version', 'camera', 'segmentation', 'calibration', 'latencyMs']);
    const r = importSetupText(text, config);
    expect(r.ok).toBe(true);
    expect(r.value).toEqual(s);
    expect(exportSetupText(r.value, config)).toBe(text); // kararlı
  });


});

describe('setup: doğrulama (bozuk → yok sayılır)', () => {
  const bad = (mut) => {
    const o = JSON.parse(exportSetupText(full(), config));
    mut(o);
    return parseSetup(o, config);
  };

  it('U-SET-4 sürüm/biçim uyumsuz → hata', () => {
    expect(bad((o) => (o.version = 2)).ok).toBe(false);
    expect(bad((o) => delete o.version).ok).toBe(false);
    expect(bad((o) => (o.format = 'baska')).ok).toBe(false);
    expect(bad((o) => delete o.format).ok).toBe(false);
    expect(parseSetup(null, config).ok).toBe(false);
    expect(parseSetup([], config).ok).toBe(false);
    expect(parseSetup('x', config).ok).toBe(false);
  });

  it('U-SET-5 kalibrasyon: aralık dışı, NaN/Infinity yok, az nokta, eşit olmayan sayı, dejenere → hata', () => {
    expect(bad((o) => (o.calibration.proj[0][0] = 1.5)).ok).toBe(false);
    expect(bad((o) => (o.calibration.cam[1][1] = -0.1)).ok).toBe(false);
    expect(bad((o) => (o.calibration.cam[1][1] = '0.5')).ok).toBe(false);
    expect(bad((o) => { o.calibration.proj.pop(); o.calibration.cam.pop(); }).ok).toBe(false);
    expect(bad((o) => o.calibration.cam.pop()).ok).toBe(false);
    expect(bad((o) => { o.calibration.proj = [[0, 0], [0.5, 0], [1, 0], [0.25, 0]]; o.calibration.cam = o.calibration.proj; }).ok).toBe(false);
    expect(bad((o) => (o.calibration.method = 'yok')).ok).toBe(false);
    expect(bad((o) => (o.calibration.version = 2)).ok).toBe(false);
    expect(bad((o) => (o.calibration.nudge.scale = config.calibration.nudge.scaleMin / 2)).ok).toBe(false);
    expect(bad((o) => (o.calibration.screen.w = -1)).ok).toBe(false);
  });




});

describe('setup: okuma ve içe aktarma', () => {
  it('U-SET-9 readSetup: yok → varsayılan, uyarı yok; geçerli → aynen; bozuk/uyumsuz → varsayılan + tek uyarı', () => {
    expect(readSetup(null, config)).toEqual({ setup: defaultSetup(config), warning: null });
    expect(readSetup(undefined, config).warning).toBeNull();
    const s = full();
    expect(readSetup(s, config)).toEqual({ setup: s, warning: null });
    const broken = { ...s, version: 99 };
    const r = readSetup(broken, config);
    expect(r.setup).toEqual(defaultSetup(config));
    expect(r.warning).toMatch(/Kurulum ayarı okunamadı/);
    expect(readSetup('çöp', config).setup).toEqual(defaultSetup(config));
    expect(readSetup(42, config).warning).not.toBeNull();
  });


});
