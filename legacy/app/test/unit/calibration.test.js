import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Calibration } from '../../src/calib/calibration.js';
import { IDENTITY, applyH, multiply } from '../../src/calib/homography.js';
import { config } from '../../src/config.js';
import { makeStorage, scaleTo1 } from './_helpers.js';

const CAM = { w: 640, h: 360 };
const SCREEN = { w: 1280, h: 720 };
const EXACT = 1e-9;
const PROJ = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]];
const CAMPTS = [[0.25, 0.22], [0.78, 0.18], [0.83, 0.79], [0.18, 0.84]];

function make() {
  const c = new Calibration();
  c.screenSize = () => SCREEN; // window yok (Node)
  return c;
}

describe('calibration', () => {
  let storage;
  beforeEach(() => {
    storage = makeStorage();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', { innerWidth: SCREEN.w, innerHeight: SCREEN.h });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('U-CAL-0 başlangıç: H = I, geçersiz, varsayılan noktalar', () => {
    const c = make();
    expect(c.valid).toBe(false);
    expect(c.H).toEqual([...IDENTITY]);
    expect(c.Heff).toEqual([...IDENTITY]);
    expect(c.proj).toEqual(config.calibration.defaultPoints);
    expect(c.proj).not.toBe(config.calibration.defaultPoints); // kopya
    const p = applyH(c.Heff, 0.3, 0.6);
    expect(p.x).toBeCloseTo(0.3, 12);
    expect(p.y).toBeCloseTo(0.6, 12);
  });

  it('U-CAL-2 4 noktadan solve: H noktaları eşler, errorPx ≈ 0, version++ ve kayıt', () => {
    const c = make();
    c.proj = PROJ.map((p) => [...p]);
    c.cam = CAMPTS.map((p) => [...p]);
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
    expect(c.errorPx).toBeLessThan(1e-6); // 4 noktada ~0 (kamera pikseli)
    // H ile Hinv tutarlı
    const q = applyH(c.H, 0.5, 0.5);
    const b = applyH(c.Hinv, q.x, q.y);
    expect(Math.abs(b.x - 0.5)).toBeLessThan(EXACT);
    expect(Math.abs(b.y - 0.5)).toBeLessThan(EXACT);
    expect(storage.getItem(config.calibration.storageKey)).not.toBeNull();
  });

  it('U-CAL-1 toJSON → fromJSON eşitliği (JSON gidiş-dönüşüyle)', () => {
    const a = make();
    a.proj = PROJ.map((p) => [...p]);
    a.cam = CAMPTS.map((p) => [...p]);
    a.solve(CAM, 'manuel');
    a.nudge.x = 0.01;
    a.nudge.y = -0.02;
    a.nudge.scale = 1.1;
    a.updateEffective();
    const json = JSON.parse(JSON.stringify(a.toJSON()));
    storage.clear(); // b yalnız fromJSON ile dolsun
    const b = make();
    b.fromJSON(json);
    expect(b.proj).toEqual(a.proj);
    expect(b.cam).toEqual(a.cam);
    expect(b.nudge).toEqual(a.nudge);
    expect(b.method).toBe('manuel');
    expect(b.camSize).toEqual(CAM);
    expect(b.valid).toBe(true);
    a.H.forEach((v, i) => expect(Math.abs(b.H[i] - v)).toBeLessThan(EXACT));
    a.Heff.forEach((v, i) => expect(Math.abs(b.Heff[i] - v)).toBeLessThan(EXACT));
    expect(json.version).toBe(1);
  });

  it('U-CAL-1b kayıtlı kalibrasyon yeni örnekte otomatik yüklenir; reset kaydı siler', () => {
    const a = make();
    a.proj = PROJ.map((p) => [...p]);
    a.cam = CAMPTS.map((p) => [...p]);
    a.solve(CAM);
    const b = make(); // constructor load() yapar
    expect(b.valid).toBe(true);
    b.H.forEach((v, i) => expect(Math.abs(a.H[i] - v)).toBeLessThan(EXACT));
    b.reset();
    expect(b.valid).toBe(false);
    expect(b.H).toEqual([...IDENTITY]);
    expect(storage.getItem(config.calibration.storageKey)).toBeNull();
    expect(b.nudge).toEqual({ x: 0, y: 0, scale: 1 });
  });

  it('U-CAL-1c fromJSON: geçersiz giriş ve dejenere nokta hata fırlatır, durumu bozmaz', () => {
    const c = make();
    expect(() => c.fromJSON(null)).toThrow();
    expect(() => c.fromJSON({ proj: [[0, 0]], cam: [[0, 0]] })).toThrow();
    expect(() => c.fromJSON({ proj: [[0, 0], [1, 0], [2, 0], [3, 0]], cam: [[0, 0], [1, 0], [2, 0], [3, 0]] })).toThrow();
    expect(c.valid).toBe(false);
  });

  it('U-CAL-3 nudge → Heff = H·N, HinvEff tersi', () => {
    const c = make();
    c.proj = PROJ.map((p) => [...p]);
    c.cam = CAMPTS.map((p) => [...p]);
    c.solve(CAM);
    const n = { x: 0.03, y: -0.015, scale: 1.2 };
    Object.assign(c.nudge, n);
    c.updateEffective();
    const cc = 0.5;
    const N = [1 / n.scale, 0, cc - (n.x + cc) / n.scale, 0, 1 / n.scale, cc - (n.y + cc) / n.scale, 0, 0, 1];
    const He = multiply(c.H, N);
    He.forEach((v, i) => expect(Math.abs(c.Heff[i] - v)).toBeLessThan(EXACT));
    // Anlam: çıktı pikseli p, kalibre uv'ye p' = c + (p - o - c)/s ile gider
    for (const [px, py] of [[0.3, 0.4], [0.5, 0.5], [0.9, 0.2]]) {
      const pp = [cc + (px - n.x - cc) / n.scale, cc + (py - n.y - cc) / n.scale];
      const want = applyH(c.H, pp[0], pp[1]);
      const got = applyH(c.Heff, px, py);
      expect(Math.abs(got.x - want.x)).toBeLessThan(EXACT);
      expect(Math.abs(got.y - want.y)).toBeLessThan(EXACT);
    }
    // HinvEff = Heff'in tersi (homojen ölçek farkına kadar): gidiş-dönüş ve çarpım ≈ I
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
    const c = make();
    c.nudge.scale = 0;
    c.updateEffective();
    expect(c.Heff.every(Number.isFinite)).toBe(true);
    expect(c.Heff).toEqual(multiply(c.H, [1, 0, 0, 0, 1, 0, 0, 0, 1]));
  });

  it('U-CAL-4 dejenere noktada solve false döner, önceki H ve version korunur', () => {
    const c = make();
    c.proj = PROJ.map((p) => [...p]);
    c.cam = CAMPTS.map((p) => [...p]);
    expect(c.solve(CAM)).toBe(true);
    const H = [...c.H], Hinv = [...c.Hinv], ver = c.version;
    c.proj = [[0.5, 0.5], [0.5, 0.5], [0.5, 0.5], [0.5, 0.5]]; // hepsi aynı nokta
    expect(c.solve(CAM)).toBe(false);
    expect(c.H).toEqual(H);
    expect(c.Hinv).toEqual(Hinv);
    expect(c.version).toBe(ver);
    expect(c.valid).toBe(true); // önceki geçerli çözüm duruyor
  });

  it('U-CAL-5 screenMismatch: kalibrasyon penceresi ile şimdiki boyut farklıysa true', () => {
    const c = make();
    expect(c.screenMismatch).toBe(false); // geçersizken uyarı yok
    c.proj = PROJ.map((p) => [...p]);
    c.cam = CAMPTS.map((p) => [...p]);
    c.solve(CAM);
    expect(c.screenMismatch).toBe(false);
    c.screenSize = () => ({ w: 1920, h: 1080 });
    expect(c.screenMismatch).toBe(true);
  });
});
