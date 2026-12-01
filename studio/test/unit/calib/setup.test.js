// setup.js: kurulum ayarı şeması (U-SET-1..): bozuk → yok sayılır, H yeniden hesap, sürüm, dışa/içe aktarma.
import { describe, it, expect } from 'vitest';
import {
  createSetupSchema, defaultSetup, makeSetup, parseSetup, readSetup, exportSetupText, importSetupText,
} from '../../../src/core/calib/setup.js';
import { createCalibration } from '../../../src/core/calib/calibration.js';
import { applyH } from '../../../src/core/calib/homography.js';
import { config } from '../../../src/config.js';

const S = config.setup;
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
  it('U-SET-0 varsayılan kurulum şemadan geçer; değerler config\'ten; anahtar/biçim/sürüm config\'ten', () => {
    const d = defaultSetup(config);
    const r = parseSetup(d, config);
    expect(r.ok).toBe(true);
    expect(r.value).toEqual(d);
    expect(d.format).toBe('studyo.kurulum');
    expect(d.version).toBe(1);
    expect(S.settingsKey).toBe('studyo.kurulum');
    expect(d.segmentation.maskLo).toBe(config.mask.lo);
    expect(d.segmentation.maskHi).toBe(config.mask.hi);
    expect(d.segmentation.emaAlpha).toBe(config.mask.emaAlpha);
    expect(d.segmentation.crop).toEqual(config.inputs.vision.segmentation.crop);
    expect(d.segmentation.crop).not.toBe(config.inputs.vision.segmentation.crop); // kopya (config donmuş)
    expect(d.calibration).toBeNull();
    expect(d.latencyMs).toBeNull();
    expect(createSetupSchema(config)).toBeTruthy();
  });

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

  it('U-SET-2 kalibrasyon: dosyadaki H yok sayılır, Calibration.fromJSON noktalardan yeniden hesaplar', () => {
    const o = JSON.parse(exportSetupText(full(), config));
    o.calibration.H = [7, 7, 7, 7, 7, 7, 7, 7, 7]; // eski uygulama biçimi / bozuk
    const r = parseSetup(o, config);
    expect(r.ok).toBe(true);
    expect(r.value.calibration.H).toBeUndefined();
    const c = createCalibration();
    c.fromJSON(r.value.calibration);
    PROJ.forEach(([x, y], i) => {
      const p = applyH(c.H, x, y);
      expect(Math.abs(p.x - CAMPTS[i][0])).toBeLessThan(1e-9);
      expect(Math.abs(p.y - CAMPTS[i][1])).toBeLessThan(1e-9);
    });
    expect(c.nudge).toEqual({ x: 0.01, y: -0.02, scale: 1.1 });
  });

  it('U-SET-3 eksik bölümler varsayılana düşer; bilinmeyen alan atılır', () => {
    const r = parseSetup({ format: 'studyo.kurulum', version: 1, extra: 1, camera: { deviceId: null, junk: 2 } }, config);
    expect(r.ok).toBe(true);
    expect(r.value).toEqual(defaultSetup(config));
    expect(r.value.extra).toBeUndefined();
    // her çağrıda yeni nesne (paylaşılan varsayılan yok)
    const a = parseSetup({ format: 'studyo.kurulum', version: 1 }, config).value, b = parseSetup({ format: 'studyo.kurulum', version: 1 }, config).value;
    expect(a.segmentation).not.toBe(b.segmentation);
    expect(a.segmentation.crop).not.toBe(b.segmentation.crop);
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

  it('U-SET-5b otomatik kalibrasyon errorPx > maxErrorPx → hata; manuelde yalnız sonlu ve ≥ 0 olmalı', () => {
    const over = config.calibration.auto.maxErrorPx + 0.5;
    expect(bad((o) => { o.calibration.method = 'otomatik'; o.calibration.errorPx = over; }).ok).toBe(false);
    expect(bad((o) => { o.calibration.method = 'otomatik'; o.calibration.errorPx = config.calibration.auto.maxErrorPx; }).ok).toBe(true);
    expect(bad((o) => { o.calibration.method = 'manuel'; o.calibration.errorPx = over; }).ok).toBe(true);
    expect(bad((o) => (o.calibration.errorPx = -1)).ok).toBe(false);
  });

  it('U-SET-6 segmentasyon: maskLo ≥ maskHi, aralık dışı, ölçü ≤ 0, boş model → hata', () => {
    expect(bad((o) => (o.segmentation.maskLo = o.segmentation.maskHi)).ok).toBe(false);
    expect(bad((o) => (o.segmentation.maskHi = 1.2)).ok).toBe(false);
    expect(bad((o) => (o.segmentation.emaAlpha = 0)).ok).toBe(false);
    expect(bad((o) => (o.segmentation.brightness = 0)).ok).toBe(false);
    expect(bad((o) => (o.segmentation.model = '')).ok).toBe(false);
    expect(bad((o) => (o.segmentation.crop.enabled = 'evet')).ok).toBe(false);
    expect(bad((o) => (o.segmentation.crop.margin = -1)).ok).toBe(false);
  });

  it('U-SET-7 kamera ve gecikme: deviceId metin/null; latencyMs sonlu ≥ 0 ya da null', () => {
    expect(bad((o) => (o.camera.deviceId = 5)).ok).toBe(false);
    expect(bad((o) => (o.camera.deviceId = '')).ok).toBe(false);
    expect(bad((o) => (o.latencyMs = -3)).ok).toBe(false);
    expect(bad((o) => (o.latencyMs = 'x')).ok).toBe(false);
    expect(bad((o) => (o.latencyMs = null)).ok).toBe(true);
    expect(bad((o) => (o.calibration = null)).ok).toBe(true);
  });

  it('U-SET-8 hata mesajları Türkçe ve yol içerir', () => {
    const r = bad((o) => (o.segmentation.maskLo = 5));
    expect(r.ok).toBe(false);
    expect(r.errors[0].path).toBe('segmentation.maskLo');
    expect(r.errors[0].message).toMatch(/en çok 1/);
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

  it('U-SET-10 içe aktarma: bozuk JSON, boyut sınırı, boş metin, metin olmayan', () => {
    expect(importSetupText('{', config)).toMatchObject({ ok: false, errors: [{ code: 'parse' }] });
    expect(importSetupText('', config).ok).toBe(false);
    expect(importSetupText(null, config).ok).toBe(false);
    const big = JSON.stringify({ format: 'studyo.kurulum', version: 1, pad: 'x'.repeat(S.maxBytes) });
    expect(importSetupText(big, config)).toMatchObject({ ok: false, errors: [{ code: 'too-large' }] });
    const multi = `{"format":"studyo.kurulum","version":1,"pad":"${'ü'.repeat(S.maxBytes / 2 + 1)}"}`; // karakter sayısı sınır altı, UTF-8 bayt üstü
    expect(multi.length).toBeLessThan(S.maxBytes);
    expect(importSetupText(multi, config)).toMatchObject({ ok: false, errors: [{ code: 'too-large' }] });
    expect(importSetupText('{"format":"studyo.kurulum","version":1}', config).ok).toBe(true);
  });

  it('U-SET-11 eski uygulamanın kalibrasyon dosyası (format yok) kurulum olarak kabul edilmez; makeSetup varsayılanı bozmaz', () => {
    const legacy = JSON.stringify({ version: 1, proj: PROJ, cam: CAMPTS, H: [1, 0, 0, 0, 1, 0, 0, 0, 1] });
    const r = importSetupText(legacy, config);
    expect(r.ok).toBe(false);
    expect(r.errors[0].message).toMatch(/Playground kurulum ayarı değil|format/);
    const d = defaultSetup(config);
    makeSetup({ camera: { deviceId: 'x' }, segmentation: { crop: { margin: 0.9 } } }, config);
    expect(defaultSetup(config)).toEqual(d);
    expect(makeSetup({ segmentation: { crop: { margin: 0.9 } } }, config).segmentation.crop).toEqual({ ...d.segmentation.crop, margin: 0.9 });
  });
});
