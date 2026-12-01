// calibration.js: legacy calibration testlerinin taşınmış hali (U-CAL-0..5; localStorage yok, saklama setup.js'te) + nudge, atomik fromJSON.
import { describe, it, expect } from 'vitest';
import { createCalibration } from '../../../src/core/calib/calibration.js';
import { IDENTITY, applyH, multiply } from '../../../src/core/calib/homography.js';
import { config } from '../../../src/config.js';
import { scaleTo1 } from '../support/vision-helpers.js';

const CAM = { w: 640, h: 360 };
const SCREEN = { w: 1280, h: 720 };
const EXACT = 1e-9;
const PROJ = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]];
const CAMPTS = [[0.25, 0.22], [0.78, 0.18], [0.83, 0.79], [0.18, 0.84]];

function make(screen = SCREEN) {
  let size = screen;
  const c = createCalibration({ screenSize: () => size });
  return { c, setScreen: (s) => (size = s) };
}
function solved() {
  const k = make();
  k.c.setPoints(PROJ, CAMPTS);
  expect(k.c.solve(CAM, 'manuel')).toBe(true);
  return k;
}

describe('calibration', () => {
  it('U-CAL-0 başlangıç: H = I, geçersiz, varsayılan noktalar (kopya); kalibrasyon yokken Heff birim', () => {
    const { c } = make();
    expect(c.valid).toBe(false);
    expect(c.method).toBe('yok');
    expect(c.H).toEqual([...IDENTITY]);
    expect(c.Heff).toEqual([...IDENTITY]);
    expect(c.HinvEff.map((x) => x + 0)).toEqual([...IDENTITY]); // -0 → 0
    expect(c.proj).toEqual(config.calibration.defaultPoints);
    expect(c.proj).not.toBe(config.calibration.defaultPoints);
    const p = applyH(c.Heff, 0.3, 0.6);
    expect(p.x).toBeCloseTo(0.3, 12);
    expect(p.y).toBeCloseTo(0.6, 12);
  });

  it('U-CAL-2 4 noktadan solve: H noktaları eşler, errorPx ≈ 0, version++, boyutlar', () => {
    const { c } = make();
    c.setPoints(PROJ, CAMPTS);
    const v0 = c.version;
    expect(c.solve(CAM, 'manuel')).toBe(true);
    expect(c.valid).toBe(true);
    expect(c.method).toBe('manuel');
    expect(c.version).toBe(v0 + 1);
    expect(c.camSize).toEqual(CAM);
    expect(c.screen).toEqual(SCREEN);
    PROJ.forEach(([x, y], i) => {
      const p = applyH(c.H, x, y);
      expect(Math.abs(p.x - CAMPTS[i][0])).toBeLessThan(EXACT);
      expect(Math.abs(p.y - CAMPTS[i][1])).toBeLessThan(EXACT);
    });
    expect(c.errorPx).toBeLessThan(1e-6);
    const q = applyH(c.H, 0.5, 0.5);
    const b = applyH(c.Hinv, q.x, q.y);
    expect(Math.abs(b.x - 0.5)).toBeLessThan(EXACT);
    expect(Math.abs(b.y - 0.5)).toBeLessThan(EXACT);
  });

  it('U-CAL-1 toJSON → fromJSON eşitliği (JSON gidiş-dönüşüyle); H taşınmaz, yeniden hesaplanır', () => {
    const { c: a } = solved();
    a.setNudge({ x: 0.01, y: -0.02, scale: 1.1 });
    const json = JSON.parse(JSON.stringify(a.toJSON('2026-12-01T00:00:00.000Z')));
    expect(json.version).toBe(1);
    expect(json.H).toBeUndefined();
    expect(json.date).toBe('2026-12-01T00:00:00.000Z');
    const { c: b } = make();
    b.fromJSON(json);
    expect(b.proj).toEqual(a.proj);
    expect(b.cam).toEqual(a.cam);
    expect(b.nudge).toEqual(a.nudge);
    expect(b.method).toBe('manuel');
    expect(b.camSize).toEqual(CAM);
    expect(b.date).toBe('2026-12-01T00:00:00.000Z');
    expect(b.valid).toBe(true);
    a.H.forEach((v, i) => expect(Math.abs(b.H[i] - v)).toBeLessThan(EXACT));
    a.Heff.forEach((v, i) => expect(Math.abs(b.Heff[i] - v)).toBeLessThan(EXACT));
  });

  it('U-CAL-1b fromJSON dosyadaki H\'yi yok sayar (bozuk H etkilemez)', () => {
    const { c: a } = solved();
    const json = { ...a.toJSON(), H: [9, 9, 9, 9, 9, 9, 9, 9, 9] };
    const { c: b } = make();
    b.fromJSON(json);
    a.H.forEach((v, i) => expect(Math.abs(b.H[i] - v)).toBeLessThan(EXACT));
  });

  it('U-CAL-1c fromJSON: geçersiz giriş, aralık dışı/NaN nokta ve dejenere nokta hata fırlatır; durum DEĞİŞMEZ', () => {
    const { c } = solved();
    const before = JSON.stringify(c.toJSON('x'));
    const ver = c.version;
    const bad = [
      null,
      { proj: [[0, 0]], cam: [[0, 0]] },
      { proj: PROJ, cam: CAMPTS.slice(0, 3) }, // sayı eşit değil
      { proj: [[0, 0], [1, 0], [2, 0], [3, 0]], cam: [[0, 0], [1, 0], [2, 0], [3, 0]] }, // [0,1] dışı
      { proj: PROJ, cam: [[0.1, 0.1], [0.2, NaN], [0.3, 0.3], [0.4, 0.4]] },
      { proj: PROJ, cam: [[0.1, 0.1], [0.2, '0.2'], [0.3, 0.3], [0.4, 0.4]] },
      { proj: [[0, 0], [0.5, 0], [1, 0], [0.25, 0]], cam: [[0, 0], [0.5, 0], [1, 0], [0.25, 0]] }, // doğrusal: dejenere
    ];
    for (const o of bad) expect(() => c.fromJSON(o), JSON.stringify(o)).toThrow();
    expect(JSON.stringify(c.toJSON('x'))).toBe(before);
    expect(c.version).toBe(ver);
    expect(make().c.valid).toBe(false);
  });

  it('U-CAL-1d fromJSON eksik/bozuk isteğe bağlı alanlar için varsayılan: nudge yok → birim, method yok → dosya, screen yok → şimdiki', () => {
    const { c } = make();
    c.fromJSON({ proj: PROJ, cam: CAMPTS });
    expect(c.nudge).toEqual({ x: 0, y: 0, scale: 1 });
    expect(c.method).toBe('dosya');
    expect(c.screen).toEqual(SCREEN);
    expect(c.camSize).toEqual({ w: 0, h: 0 });
    expect(c.errorPx).toBe(0);
  });

  it('U-CAL-1e reset: noktalar/H/nudge sıfırlanır, nudge nesnesi aynı kalır (panel bağlı), version++', () => {
    const { c } = solved();
    const nudgeRef = c.nudge;
    c.setNudge({ x: 0.05 });
    const v = c.version;
    c.reset();
    expect(c.valid).toBe(false);
    expect(c.H).toEqual([...IDENTITY]);
    expect(c.Heff).toEqual([...IDENTITY]);
    expect(c.method).toBe('yok');
    expect(c.proj).toEqual(config.calibration.defaultPoints);
    expect(c.nudge).toBe(nudgeRef);
    expect(c.nudge).toEqual({ x: 0, y: 0, scale: 1 });
    expect(c.version).toBe(v + 1);
  });

  it('U-CAL-3 nudge → Heff = H·N, HinvEff tersi', () => {
    const { c } = solved();
    const n = { x: 0.03, y: -0.015, scale: 1.2 };
    c.setNudge(n);
    const cc = 0.5;
    const N = [1 / n.scale, 0, cc - (n.x + cc) / n.scale, 0, 1 / n.scale, cc - (n.y + cc) / n.scale, 0, 0, 1];
    multiply(c.H, N).forEach((v, i) => expect(Math.abs(c.Heff[i] - v)).toBeLessThan(EXACT));
    for (const [px, py] of [[0.3, 0.4], [0.5, 0.5], [0.9, 0.2]]) {
      const want = applyH(c.H, cc + (px - n.x - cc) / n.scale, cc + (py - n.y - cc) / n.scale);
      const got = applyH(c.Heff, px, py);
      expect(Math.abs(got.x - want.x)).toBeLessThan(EXACT);
      expect(Math.abs(got.y - want.y)).toBeLessThan(EXACT);
    }
    for (const [px, py] of [[0.3, 0.4], [0.7, 0.8]]) {
      const q = applyH(c.Heff, px, py);
      const b = applyH(c.HinvEff, q.x, q.y);
      expect(Math.abs(b.x - px)).toBeLessThan(EXACT);
      expect(Math.abs(b.y - py)).toBeLessThan(EXACT);
    }
    const P = scaleTo1(multiply(c.Heff, c.HinvEff));
    IDENTITY.forEach((v, i) => expect(Math.abs(P[i] - v)).toBeLessThan(EXACT));
  });

  it('U-CAL-3b nudge scale ≈ 0 → güvenli (scale 1 sayılır, sonlu değerler)', () => {
    const { c } = make();
    c.nudge.scale = 0;
    c.updateEffective();
    expect(c.Heff.every(Number.isFinite)).toBe(true);
    expect(c.Heff).toEqual(multiply(c.H, [1, 0, 0, 0, 1, 0, 0, 0, 1]));
  });

  it('U-CAL-3c nudgeBy: adım = step, Shift = × bigStep, ölçek scaleMin altına inmez; version++', () => {
    const N = config.calibration.nudge;
    const { c } = make();
    const v = c.version;
    c.nudgeBy(1, 0, 0);
    c.nudgeBy(0, -1, 0, true);
    c.nudgeBy(0, 0, 1);
    expect(c.nudge.x).toBeCloseTo(N.step, 12);
    expect(c.nudge.y).toBeCloseTo(-N.step * N.bigStep, 12);
    expect(c.nudge.scale).toBeCloseTo(1 + N.scaleStep, 12);
    expect(c.version).toBe(v + 3);
    for (let i = 0; i < 1000; i++) c.nudgeBy(0, 0, -1, true);
    expect(c.nudge.scale).toBe(N.scaleMin);
    c.setNudge({ scale: 0.01, x: NaN });
    expect(c.nudge.scale).toBe(N.scaleMin);
    expect(Number.isFinite(c.nudge.x)).toBe(true);
  });

  it('U-CAL-4 dejenere noktada solve false döner, önceki H ve version korunur', () => {
    const { c } = solved();
    const H = [...c.H], Hinv = [...c.Hinv], ver = c.version;
    c.setPoints([[0.5, 0.5], [0.5, 0.5], [0.5, 0.5], [0.5, 0.5]], CAMPTS);
    expect(c.solve(CAM)).toBe(false);
    expect(c.H).toEqual(H);
    expect(c.Hinv).toEqual(Hinv);
    expect(c.version).toBe(ver);
    expect(c.valid).toBe(true);
  });

  it('U-CAL-5 screenMismatch: kalibrasyon boyutu ile şimdiki boyut farklıysa true; kalibrasyon silinmez', () => {
    const k = make();
    expect(k.c.screenMismatch).toBe(false);
    k.c.setPoints(PROJ, CAMPTS);
    k.c.solve(CAM);
    expect(k.c.screenMismatch).toBe(false);
    k.setScreen({ w: 1920, h: 1080 });
    expect(k.c.screenMismatch).toBe(true);
    expect(k.c.valid).toBe(true);
    k.c.setScreenSize(() => SCREEN);
    expect(k.c.screenMismatch).toBe(false);
  });

  it('U-CAL-6 solve screen kopyasını tutar (sonraki ekran değişimi kayıtlı boyutu etkilemez)', () => {
    const k = make();
    k.c.setPoints(PROJ, CAMPTS);
    k.c.solve(CAM);
    const s = { ...k.c.screen };
    k.setScreen({ w: 1, h: 1 });
    expect(k.c.screen).toEqual(s);
  });
});
