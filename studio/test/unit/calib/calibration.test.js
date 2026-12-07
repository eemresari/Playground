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





});
