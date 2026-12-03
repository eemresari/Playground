// overlay-geometry.test.js: F8b1 T24 2B overlay saf geometrisi (U-OV-1..).
import { describe, it, expect } from 'vitest';
import { cameraRect, calibrationShapes, createSampler, cropToPx, edgeToRgba, effectiveMirror, ellipseToPx, handShapes, landmarkShapes, poseShapes } from '../../../src/ui/overlay/geometry.js';
import { HAND_CONNECTIONS, POSE_BODY_POINTS, POSE_CONNECTIONS } from '../../../src/core/inputs/landmarkTopology.js';
import { mirrorU } from '../../../src/core/render/previewGeometry.js';

const rect = { x: 10, y: 0, w: 160, h: 90 };

describe('ayna ve oturtma', () => {
  it('Çıktı görünümü hiç aynalanmaz; diğerleri ayara uyar', () => {
    expect(effectiveMirror('output', true)).toBe(false);
    expect(effectiveMirror('edit', true)).toBe(false);
    expect(effectiveMirror('mask', true)).toBe(true);
    expect(effectiveMirror('mask', false)).toBe(false);
  });
  it('cameraRect: kare oranı korunur (contain), kare yoksa yedek oran', () => {
    expect(cameraRect({ w: 200, h: 90 }, { width: 1280, height: 720 }, 4 / 3)).toEqual({ x: 20, y: 0, w: 160, h: 90 });
    expect(cameraRect({ w: 200, h: 90 }, null, 16 / 9)).toEqual({ x: 20, y: 0, w: 160, h: 90 });
  });
});

describe('yüz elipsi', () => {
  it('merkez uv → px; yarıçap yükseklik biriminde; ayna u = 1 - u kuralı', () => {
    const e = { cx: 0.25, cy: 0.5, rx: 0.1, ry: 0.13 };
    const a = ellipseToPx(e, rect, false);
    expect(a).toEqual({ x: 10 + 0.25 * 160, y: 45, rx: 9, ry: 0.13 * 90 });
    const b = ellipseToPx(e, rect, true);
    expect(b.x).toBeCloseTo(10 + mirrorU(0.25) * 160, 9);
  });
  it('geçersiz/yok elips null', () => {
    expect(ellipseToPx(null, rect, false)).toBeNull();
    expect(ellipseToPx({ cx: 0.5, cy: 0.5, rx: 0, ry: 0.1 }, rect, false)).toBeNull();
    expect(ellipseToPx({ cx: NaN, cy: 0.5, rx: 0.1, ry: 0.1 }, rect, false)).toBeNull();
  });
});

describe('iskelet ve el', () => {
  const lm = Array.from({ length: 33 }, (_, i) => ({ x: i / 33, y: 0.5, z: 0, visibility: 1 }));
  it('görünür tüm noktalar: gövde noktaları ve tüm bağlantılar', () => {
    const s = poseShapes(lm, rect, false, 0.5);
    expect(s.points).toHaveLength(POSE_BODY_POINTS.length);
    expect(s.segments).toHaveLength(POSE_CONNECTIONS.length);
    expect(s.points[0]).toEqual({ x: 10 + (11 / 33) * 160, y: 45 });
  });
  it('düşük görünürlük: nokta ve ona bağlı çizgiler atlanır', () => {
    const l2 = lm.map((p, i) => (i === 13 ? { ...p, visibility: 0.1 } : p));
    const s = poseShapes(l2, rect, false, 0.5);
    expect(s.points).toHaveLength(POSE_BODY_POINTS.length - 1);
    expect(s.segments).toHaveLength(POSE_CONNECTIONS.length - 2); // 11-13 ve 13-15
  });
  it('landmark yok → boş; NaN nokta atlanır', () => {
    expect(poseShapes(null, rect, false, 0.5)).toEqual({ points: [], segments: [] });
    expect(landmarkShapes([{ x: NaN, y: 0 }], [], null, rect, false, 0).points).toHaveLength(0);
  });
  it('el: 21 nokta ve 21 bağlantı (görünürlük süzgeci yok); iki el birleşir', () => {
    const hand = { landmarks: Array.from({ length: 21 }, (_, i) => ({ x: i / 21, y: 0.2, z: 0 })) };
    const s = handShapes({ hands: [hand, hand] }, rect, true);
    expect(s.points).toHaveLength(42);
    expect(s.segments).toHaveLength(2 * HAND_CONNECTIONS.length);
    expect(handShapes(null, rect, false).points).toHaveLength(0);
  });
  it('bağlantı indeksleri geçerli aralıkta', () => {
    expect(POSE_CONNECTIONS.flat().every((i) => i >= 0 && i < 33)).toBe(true);
    expect(HAND_CONNECTIONS.flat().every((i) => i >= 0 && i < 21)).toBe(true);
  });
});

describe('kırpma', () => {
  it('uv dikdörtgen → px; ayna x aralığını çevirir; geçersiz null', () => {
    expect(cropToPx({ x: 0.25, y: 0.1, w: 0.5, h: 0.5 }, rect, false)).toEqual({ x: 10 + 40, y: 9, w: 80, h: 45 });
    expect(cropToPx({ x: 0, y: 0, w: 0.25, h: 1 }, rect, true)).toEqual({ x: 10 + 120, y: 0, w: 40, h: 90 });
    expect(cropToPx(null, rect, false)).toBeNull();
    expect(cropToPx({ x: 0, y: 0, w: 0, h: 1 }, rect, false)).toBeNull();
  });
});

describe('kalibrasyon', () => {
  const calib = { valid: true, cam: [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]], Heff: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
  it('noktalar ve (birim H ile) çıktı çerçevesi köşeleri kare köşeleri', () => {
    const s = calibrationShapes(calib, rect, false);
    expect(s.points).toHaveLength(4);
    expect(s.frame).toEqual([{ x: 10, y: 0 }, { x: 170, y: 0 }, { x: 170, y: 90 }, { x: 10, y: 90 }]);
  });
  it('geçersiz kalibrasyon null', () => {
    expect(calibrationShapes({ ...calib, valid: false }, rect, false)).toBeNull();
    expect(calibrationShapes(null, rect, false)).toBeNull();
  });
});

describe('kenar alanı tonu', () => {
  it('gövde dışı şeffaf, kenara yakın en opak, derin iç şeffaf; sayaç alfası > 0 pikselleri sayar', () => {
    const bytes = Uint8Array.from([0, 1, 128, 255]);
    const out = new Uint8ClampedArray(16);
    const n = edgeToRgba(bytes, 4, 1, [10, 20, 30], 0.5, out);
    expect(n).toBe(2);
    expect([out[3], out[7], out[11], out[15]]).toEqual([0, 127, 64, 0].map((v, i) => (i === 1 ? Math.round(255 * 0.5 * (1 - 1 / 255)) : i === 2 ? Math.round(255 * 0.5 * (1 - 128 / 255)) : v)));
    expect([out[0], out[1], out[2]]).toEqual([10, 20, 30]);
  });
  it('alfa 0 → hiç piksel', () => {
    expect(edgeToRgba(Uint8Array.from([5, 9]), 2, 1, [0, 0, 0], 0, new Uint8ClampedArray(8))).toBe(0);
  });
});

describe('çizim süresi örnekleyici', () => {
  it('p95 ve pencere', () => {
    const s = createSampler(100);
    expect(s.p95()).toBe(0);
    for (let i = 1; i <= 100; i++) s.add(i);
    expect(s.p95()).toBe(96);
    for (let i = 0; i < 100; i++) s.add(1);
    expect(s.p95()).toBe(1);
    expect(s.n).toBe(100);
  });
});
