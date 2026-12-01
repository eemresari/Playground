// face.js: durumsuz yüz yardımcıları (poz → elips, yedek elips, bayatlık, içerme, sentetik elips). Durum makinesi (yumuşatma, tutma,
// yedek, sönme) faceSource.js'tedir ve test/unit/render/faceSource.test.js'te sınanır (T9a: FaceTracker kaldırıldı).
import { describe, it, expect } from 'vitest';
import { faceEllipseFromLandmarks, fallbackEllipse, isStale, faceContains, testEllipse, FACE_IDX } from '../../../src/core/inputs/face.js';
import { config } from '../../../src/config.js';

const F = config.safety.vision;
const ASPECT = 16 / 9;

/** 33 noktalı poz dizisi; yüz noktaları (0..10) verilen kutudan. */
function landmarks({ noseX = 0.5, noseY = 0.3, xMin, xMax, yMin, yMax, visibility = 1 }) {
  const pts = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  pts[0] = { x: noseX, y: noseY, visibility };
  const xs = [xMin, xMax, xMin, xMax, xMin, xMax, xMin, xMax, (xMin + xMax) / 2, (xMin + xMax) / 2];
  const ys = [yMin, yMin, yMax, yMax, yMin, yMin, yMax, yMax, yMax, yMin];
  for (let i = 0; i < 10; i++) pts[i + 1] = { x: xs[i], y: ys[i], visibility };
  return pts;
}
const BBOX = { empty: false, x0: 0.4, y0: 0.2, x1: 0.6, y1: 0.9 };

describe('face: poz → elips', () => {
  it('U-FACE-1 landmark → cx = burun.x, rx (scaleX) ve cy (centerShiftY)', () => {
    const e = faceEllipseFromLandmarks(landmarks({ noseX: 0.52, noseY: 0.3, xMin: 0.42, xMax: 0.62, yMin: 0.26, yMax: 0.34 }), ASPECT, F);
    const widthA = (0.62 - 0.42) * ASPECT;
    expect((widthA / 2) * F.scaleX).toBeGreaterThan((0.34 - 0.26) * F.minFromHeight); // dal kontrolü
    const rx = (widthA / 2) * F.scaleX;
    expect(e.cx).toBeCloseTo(0.52, 9);
    expect(e.cy).toBeCloseTo(0.3 + F.centerShiftY * widthA, 9);
    expect(e.rx).toBeCloseTo(rx, 9);
    expect(e.ry).toBeCloseTo(rx * F.aspectY, 9);
  });

  it('U-FACE-1b profil: dar yüzde rx alt sınırı yükseklikten (minFromHeight)', () => {
    const e = faceEllipseFromLandmarks(landmarks({ noseX: 0.5, noseY: 0.3, xMin: 0.49, xMax: 0.51, yMin: 0.2, yMax: 0.4 }), ASPECT, F);
    const fromWidth = ((0.02 * ASPECT) / 2) * F.scaleX;
    const fromHeight = (0.4 - 0.2) * F.minFromHeight;
    expect(fromHeight).toBeGreaterThan(fromWidth);
    expect(e.rx).toBeCloseTo(fromHeight, 9);
  });

  it('U-FACE-1c görünürlüğü minVisibility altındaki noktalar sayılmaz; burun yoksa kutu merkezi', () => {
    const lm = landmarks({ noseX: 0.9, noseY: 0.1, xMin: 0.4, xMax: 0.6, yMin: 0.25, yMax: 0.35 });
    lm[0].visibility = F.minVisibility - 0.1;
    expect(faceEllipseFromLandmarks(lm, ASPECT, F).cx).toBeCloseTo(0.5, 6);
  });

  it('U-FACE-1e faceEllipseFromLandmarks: yetersiz nokta ve null → null; yalnız FACE_IDX noktaları sayılır', () => {
    expect(faceEllipseFromLandmarks(null, ASPECT, F)).toBeNull();
    expect(FACE_IDX).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const few = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
    for (let i = 0; i < F.minPoints - 1; i++) few[i] = { x: 0.5, y: 0.3, visibility: 1 };
    expect(faceEllipseFromLandmarks(few, ASPECT, F)).toBeNull();
    for (let i = 11; i < 33; i++) few[i] = { x: 0.9, y: 0.9, visibility: 1 }; // yüz dışı noktalar yok sayılır
    expect(faceEllipseFromLandmarks(few, ASPECT, F)).toBeNull();
  });
});

describe('face: contains', () => {
  const FACE = { valid: true, cx: 0.5, cy: 0.3, rx: 0.1, ry: 0.13 };
  it('U-FACE-4 içeri/dışarı/margin', () => {
    const c = (u, v, m) => faceContains(FACE, u, v, ASPECT, m);
    expect(c(0.5, 0.3)).toBe(true);
    expect(c(0.5 + 0.09 / ASPECT, 0.3)).toBe(true);
    expect(c(0.5, 0.3 + 0.12)).toBe(true);
    expect(c(0.5 + 0.11 / ASPECT, 0.3)).toBe(false);
    expect(c(0.9, 0.9)).toBe(false);
    expect(c(0.5 + 0.11 / ASPECT, 0.3, 0.2)).toBe(true);
    expect(c(0.5 + 0.11 / ASPECT, 0.3, 0.05)).toBe(false);
    expect(c(0.5 + 0.09 / ASPECT, 0.3, -0.2)).toBe(false);
  });

  it('U-FACE-4b contains: geçersiz yüz ya da rx=0 → false', () => {
    expect(faceContains({ ...FACE, valid: false }, 0.5, 0.3, ASPECT)).toBe(false);
    expect(faceContains({ ...FACE, rx: 0, ry: 0 }, 0.5, 0.3, ASPECT)).toBe(false);
    expect(faceContains(null, 0.5, 0.3, ASPECT)).toBe(false);
  });

  it('U-FACE-SYN testEllipse(testShape): cx 0.5, cy headY, rx = headR·scaleX, ry = rx·aspectY; sentetik başı kapsar', () => {
    const T = config.mask.testShape;
    const e = testEllipse(T, F);
    expect(e).toMatchObject({ cx: 0.5, cy: T.headY });
    expect(e.rx).toBeCloseTo(T.headR * F.scaleX, 12);
    expect(e.ry).toBeCloseTo(T.headR * F.scaleX * F.aspectY, 12);
    expect(faceContains({ valid: true, ...e }, 0.5, T.headY, ASPECT)).toBe(true);
  });
});

describe('face: yedek elips (ADR-0022 B1)', () => {
  it('U-FACE-5 fallbackEllipse: merkez kutu üstünden topFrac, yarıçap widthFrac × genişlik × aspect', () => {
    const e = fallbackEllipse(BBOX, ASPECT, F);
    const w = 0.2, h = 0.7;
    expect(e.cx).toBeCloseTo(0.5, 12);
    expect(e.cy).toBeCloseTo(0.2 + F.fallback.topFrac * h, 12);
    expect(e.rx).toBeCloseTo(F.fallback.widthFrac * w * ASPECT, 12);
    expect(e.ry).toBeCloseTo(e.rx * F.aspectY, 12);
  });

  it('U-FACE-5b fallbackEllipse: boş/yok/dejenere kutu → null', () => {
    expect(fallbackEllipse(null, ASPECT, F)).toBeNull();
    expect(fallbackEllipse({ ...BBOX, empty: true }, ASPECT, F)).toBeNull();
    expect(fallbackEllipse({ empty: false, x0: 0.5, x1: 0.5, y0: 0.1, y1: 0.9 }, ASPECT, F)).toBeNull();
    expect(fallbackEllipse({ empty: false, x0: 0.1, x1: 0.9, y0: 0.5, y1: 0.4 }, ASPECT, F)).toBeNull();
  });
});

describe('face: bayat vision (ADR-0022 B2)', () => {
  it('U-FACE-6 isStale: staleMs içinde taze, sonra bayat; hiç kare yok → bayat', () => {
    expect(isStale(1000, 1000 + F.staleMs, F.staleMs)).toBe(false); // tam sınır: bayat değil
    expect(isStale(1000, 1000 + F.staleMs + 1, F.staleMs)).toBe(true);
    expect(isStale(1000, 1010, F.staleMs)).toBe(false);
    expect(isStale(null, 0, F.staleMs)).toBe(true);
    expect(isStale(undefined, 0, F.staleMs)).toBe(true);
    expect(isStale(NaN, 0, F.staleMs)).toBe(true);
    expect(F.staleMs).toBeGreaterThan(0);
  });
});
