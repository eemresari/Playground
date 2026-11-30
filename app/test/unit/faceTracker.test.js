// FaceTracker: yalnız saf matematik (update/contains/setTest) sınanır. load/process MediaPipe + GPU/WASM ister
// (e2e-verifier'a not). @mediapipe/tasks-vision her durumda taklit edilir.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: vi.fn() },
  PoseLandmarker: { createFromOptions: vi.fn() },
}));

import { FaceTracker } from '../../src/input/faceTracker.js';
import { config } from '../../src/config.js';

const F = config.face;
const ASPECT = 16 / 9;

/** 33 noktalı pose dizisi; yüz noktaları (0..10) verilen kutudan. */
function landmarks({ noseX = 0.5, noseY = 0.3, xMin, xMax, yMin, yMax, visibility = 1 }) {
  const pts = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  pts[0] = { x: noseX, y: noseY, visibility };
  // 1..6 gözler, 7..8 kulaklar, 9..10 ağız: kutunun köşelerini ve aralarını doldur
  const xs = [xMin, xMax, xMin, xMax, xMin, xMax, xMin, xMax, (xMin + xMax) / 2, (xMin + xMax) / 2];
  const ys = [yMin, yMin, yMax, yMax, yMin, yMin, yMax, yMax, yMax, yMin];
  for (let i = 0; i < 10; i++) pts[i + 1] = { x: xs[i], y: ys[i], visibility };
  return pts;
}

describe('faceTracker', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('U-FACE-1 landmark → valid, cx = burun.x, rx (scaleX) ve cy (centerShiftY)', () => {
    const t = new FaceTracker();
    // Geniş yüz: yatay genişlik baskın → rx = yarı genişlik × scaleX
    const lm = landmarks({ noseX: 0.52, noseY: 0.3, xMin: 0.42, xMax: 0.62, yMin: 0.26, yMax: 0.34 });
    t.update(lm, ASPECT);
    const widthA = (0.62 - 0.42) * ASPECT; // en-boy düzeltilmiş genişlik
    const heightV = 0.34 - 0.26;
    expect((widthA / 2) * F.scaleX).toBeGreaterThan(heightV * F.minFromHeight); // dal kontrolü
    const rx = (widthA / 2) * F.scaleX;
    expect(t.face.valid).toBe(true);
    expect(t.face.strength).toBe(1);
    expect(t.face.cx).toBeCloseTo(0.52, 9);
    expect(t.face.cy).toBeCloseTo(0.3 + F.centerShiftY * widthA, 9);
    expect(t.face.rx).toBeCloseTo(rx, 9);
    expect(t.face.ry).toBeCloseTo(rx * F.aspectY, 9);
  });

  it('U-FACE-1b profil: dar yüzde rx alt sınırı yükseklikten (minFromHeight)', () => {
    const t = new FaceTracker();
    const lm = landmarks({ noseX: 0.5, noseY: 0.3, xMin: 0.49, xMax: 0.51, yMin: 0.2, yMax: 0.4 });
    t.update(lm, ASPECT);
    const widthA = 0.02 * ASPECT;
    const fromWidth = (widthA / 2) * F.scaleX;
    const fromHeight = (0.4 - 0.2) * F.minFromHeight;
    expect(fromHeight).toBeGreaterThan(fromWidth); // dal kontrolü
    expect(t.face.rx).toBeCloseTo(fromHeight, 9);
  });

  it('U-FACE-1c görünürlüğü minVisibility altındaki noktalar sayılmaz; burun yoksa kutu merkezi kullanılır', () => {
    const t = new FaceTracker();
    const lm = landmarks({ noseX: 0.9, noseY: 0.1, xMin: 0.4, xMax: 0.6, yMin: 0.25, yMax: 0.35 });
    lm[0].visibility = F.minVisibility - 0.1; // burun görünmez (diğer noktalar x 0.4..0.6 kutusunda)
    t.update(lm, ASPECT);
    expect(t.face.valid).toBe(true);
    expect(t.face.cx).toBeCloseTo(0.5, 6); // (x0+x1)/2/aspect = kutu merkezi, burun (0.9) değil
  });

  it('U-FACE-1d EMA: ilk karede doğrudan, sonra smooth ile karışır', () => {
    const t = new FaceTracker();
    expect(F.smooth).toBeLessThan(1);
    t.update(landmarks({ noseX: 0.4, noseY: 0.3, xMin: 0.3, xMax: 0.5, yMin: 0.25, yMax: 0.35 }), ASPECT);
    expect(t.face.cx).toBeCloseTo(0.4, 9);
    t.update(landmarks({ noseX: 0.6, noseY: 0.3, xMin: 0.5, xMax: 0.7, yMin: 0.25, yMax: 0.35 }), ASPECT);
    expect(t.face.cx).toBeCloseTo(0.4 + (0.6 - 0.4) * F.smooth, 9);
  });

  it('U-FACE-2 nokta < minPoints: holdMs boyunca geçerli kalır, sonra valid=false', () => {
    const t = new FaceTracker();
    t.update(landmarks({ xMin: 0.4, xMax: 0.6, yMin: 0.25, yMax: 0.35 }), ASPECT);
    expect(t.face.valid).toBe(true);
    // Yalnız (minPoints - 1) görünür nokta
    const few = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
    for (let i = 0; i < F.minPoints - 1; i++) few[i] = { x: 0.5, y: 0.3, visibility: 1 };
    t.update(few, ASPECT); // kayıp başlar
    expect(t.face.valid).toBe(true);
    vi.advanceTimersByTime(F.holdMs - 1);
    t.update(few, ASPECT);
    expect(t.face.valid).toBe(true);
    expect(t.face.strength).toBe(1); // hold boyunca kısma azalmaz
    vi.advanceTimersByTime(2);
    t.update(null, ASPECT);
    expect(t.face.valid).toBe(false);
  });

  it('U-FACE-3 strength fadeStep ile azalır, 0 altına inmez', () => {
    const t = new FaceTracker();
    t.update(landmarks({ xMin: 0.4, xMax: 0.6, yMin: 0.25, yMax: 0.35 }), ASPECT);
    t.update(null, ASPECT);
    vi.advanceTimersByTime(F.holdMs + 1);
    t.update(null, ASPECT); // valid=false olur, aynı çağrıda ilk azalma
    expect(t.face.valid).toBe(false);
    expect(t.face.strength).toBeCloseTo(1 - F.fadeStep, 9);
    t.update(null, ASPECT);
    expect(t.face.strength).toBeCloseTo(1 - 2 * F.fadeStep, 9);
    const steps = Math.ceil(1 / F.fadeStep) + 5;
    for (let i = 0; i < steps; i++) t.update(null, ASPECT);
    expect(t.face.strength).toBe(0);
  });

  it('U-FACE-3b yüz geri gelince valid=true ve strength=1', () => {
    const t = new FaceTracker();
    t.update(null, ASPECT);
    vi.advanceTimersByTime(F.holdMs + 1);
    t.update(null, ASPECT);
    expect(t.face.valid).toBe(false);
    t.update(landmarks({ xMin: 0.4, xMax: 0.6, yMin: 0.25, yMax: 0.35 }), ASPECT);
    expect(t.face.valid).toBe(true);
    expect(t.face.strength).toBe(1);
  });

  it('U-FACE-4 contains: içeri/dışarı/margin', () => {
    const t = new FaceTracker();
    t.face = { valid: true, cx: 0.5, cy: 0.3, rx: 0.1, ry: 0.13, strength: 1 };
    expect(t.contains(0.5, 0.3, ASPECT)).toBe(true); // merkez
    expect(t.contains(0.5 + 0.09 / ASPECT, 0.3, ASPECT)).toBe(true); // yatayda 0.9 rx
    expect(t.contains(0.5, 0.3 + 0.12, ASPECT)).toBe(true); // dikeyde 0.92 ry
    expect(t.contains(0.5 + 0.11 / ASPECT, 0.3, ASPECT)).toBe(false); // 1.1 rx: dışarı
    expect(t.contains(0.9, 0.9, ASPECT)).toBe(false);
    // margin: 1.1 rx noktası margin 0.2 ile içeri girer, margin 0.05 ile girmez
    expect(t.contains(0.5 + 0.11 / ASPECT, 0.3, ASPECT, 0.2)).toBe(true);
    expect(t.contains(0.5 + 0.11 / ASPECT, 0.3, ASPECT, 0.05)).toBe(false);
    // negatif margin elipsi küçültür
    expect(t.contains(0.5 + 0.09 / ASPECT, 0.3, ASPECT, -0.2)).toBe(false);
  });

  it('U-FACE-4b contains: geçersiz yüz ya da rx=0 → false', () => {
    const t = new FaceTracker();
    expect(t.contains(0.5, 0.3, ASPECT)).toBe(false); // başlangıç: valid=false
    t.face = { valid: true, cx: 0.5, cy: 0.3, rx: 0, ry: 0, strength: 1 };
    expect(t.contains(0.5, 0.3, ASPECT)).toBe(false);
  });

  it('U-FACE-SYN setTest(testShape): valid, cx 0.5, cy headY, rx = headR·scaleX, ry = rx·aspectY', () => {
    const t = new FaceTracker();
    const T = config.mask.testShape;
    t.setTest(T);
    expect(t.face.valid).toBe(true);
    expect(t.face.cx).toBe(0.5);
    expect(t.face.cy).toBe(T.headY);
    expect(t.face.rx).toBeCloseTo(T.headR * F.scaleX, 12);
    expect(t.face.ry).toBeCloseTo(T.headR * F.scaleX * F.aspectY, 12);
    expect(t.face.strength).toBe(1);
    // Elips, sentetik başın içinde kalır (scaleX < 1) ve baş merkezini kapsar
    expect(t.contains(0.5, T.headY, ASPECT)).toBe(true);
  });

  it('U-FACE-SYN-b setTest sonrası update(null) hold süresi dolunca elipsi düşürür (segmentFrame testmask\'te update çağırmaz)', () => {
    const t = new FaceTracker();
    t.setTest(config.mask.testShape);
    t.update(null, ASPECT);
    expect(t.face.valid).toBe(true); // hold
  });
});
