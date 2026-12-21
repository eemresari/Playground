// mask.js: legacy maskStore testlerinin taşınmış hali (U-MASK-1..5 + ek durumlar). Saat enjekte edilir (sahte zamanlayıcı yok).
import { describe, it, expect } from 'vitest';
import { createMask } from '../../../src/core/inputs/mask.js';
import { config } from '../../../src/config.js';
import { fakeClock } from '../support/vision-helpers.js';

const W = 8, H = 4;
const filled = (v, n = W * H) => new Float32Array(n).fill(v);
const make = () => {
  const clock = fakeClock();
  return { clock, s: createMask(config.mask, { now: clock.now }) };
};

describe('mask', () => {
  it('U-MASK-1 ilk güncelleme EMA uygulamadan kopyalar; bytes = round(255·değer)', () => {
    const { s } = make();
    const d = new Float32Array(W * H).map((_, i) => (i % 2 ? 0.9 : 0.1));
    s.update(d, W, H);
    for (let i = 0; i < d.length; i++) {
      expect(s.cpu[i]).toBeCloseTo(d[i], 6);
      expect(s.bytes[i]).toBe(Math.round(d[i] * 255));
    }
    expect(s.hasMask).toBe(true);
  });

  it('U-MASK-2 ikinci güncelleme emaAlpha ile karışır', () => {
    const { s } = make();
    const a = config.mask.emaAlpha;
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(1); // yoksa test bir şey sınamaz
    s.update(filled(0.2), W, H);
    s.update(filled(1.0), W, H);
    expect(s.cpu[0]).toBeCloseTo(0.2 + (1.0 - 0.2) * a, 6);
    s.update(filled(1.0), W, H);
    const second = 0.2 + 0.8 * a;
    expect(s.cpu[5]).toBeCloseTo(second + (1 - second) * a, 6);
  });

  it('U-MASK-3 isBackground ve invert XOR', () => {
    const cases = [
      { invert: false, bg: false, expected: 0.3 },
      { invert: false, bg: true, expected: 0.7 },
      { invert: true, bg: false, expected: 0.7 },
      { invert: true, bg: true, expected: 0.3 },
    ];
    for (const c of cases) {
      const { s } = make();
      s.invert = c.invert;
      s.update(filled(0.3), W, H, c.bg);
      expect(s.cpu[0], JSON.stringify(c)).toBeCloseTo(c.expected, 6);
    }
  });

  it('U-MASK-4 bbox normalize: (x1+1)/w, y aşağı', () => {
    const { s } = make();
    const d = new Float32Array(W * H);
    for (let y = 1; y <= 2; y++) for (let x = 2; x <= 5; x++) d[y * W + x] = 1; // x 2..5, y 1..2
    s.update(d, W, H);
    expect(s.bbox.empty).toBe(false);
    expect(s.bbox.x0).toBeCloseTo(2 / W, 12);
    expect(s.bbox.y0).toBeCloseTo(1 / H, 12);
    expect(s.bbox.x1).toBeCloseTo(6 / W, 12); // (5+1)/w
    expect(s.bbox.y1).toBeCloseTo(3 / H, 12); // (2+1)/h
  });

  it('U-MASK-4b bbox eşiği: eşik altı pikseller kutuya girmez', () => {
    const { s } = make();
    const d = new Float32Array(W * H);
    d[0] = config.mask.bboxThreshold - 0.05;
    d[W * 2 + 3] = config.mask.bboxThreshold + 0.05;
    s.update(d, W, H);
    expect(s.bbox.x0).toBeCloseTo(3 / W, 12);
    expect(s.bbox.y0).toBeCloseTo(2 / H, 12);
  });

  it('U-MASK-5 boş maske → bbox.empty; maske var ama kimse yok', () => {
    const { s } = make();
    s.update(filled(0), W, H);
    expect(s.bbox.empty).toBe(true);
    expect(s.hasMask).toBe(true);
  });

  it('U-MASK-6 data=null: holdMs boyunca tutar, sonra sıfırlar (bytes dahil)', () => {
    const { s, clock } = make();
    s.update(filled(1), W, H);
    const v0 = s.version;
    s.update(null, W, H); // kayıp başlar
    clock.advance(config.mask.holdMs - 1);
    s.update(null, W, H);
    expect(s.cpu[0]).toBeCloseTo(1, 6);
    expect(s.bbox.empty).toBe(false);
    expect(s.version).toBe(v0);
    clock.advance(2); // toplam > holdMs
    s.update(null, W, H);
    expect(s.cpu.every((x) => x === 0)).toBe(true);
    expect(s.bytes.every((x) => x === 0)).toBe(true);
    expect(s.bbox.empty).toBe(true);
    expect(s.version).toBe(v0 + 1);
  });

  it('U-MASK-6b kayıp sırasında geçerli kare gelirse sayaç sıfırlanır', () => {
    const { s, clock } = make();
    s.update(filled(1), W, H);
    s.update(null, W, H);
    clock.advance(config.mask.holdMs - 10);
    s.update(filled(1), W, H); // geri geldi
    s.update(null, W, H); // yeni kayıp başlangıcı
    clock.advance(config.mask.holdMs - 10);
    s.update(null, W, H);
    expect(s.bbox.empty).toBe(false);
  });

  it('U-MASK-7 frozen güncellemeyi yok sayar', () => {
    const { s } = make();
    s.update(filled(0.5), W, H);
    const v = s.version;
    s.setFrozen(true);
    s.update(filled(1), W, H);
    s.update(null, W, H);
    expect(s.cpu[0]).toBeCloseTo(0.5, 6);
    expect(s.version).toBe(v);
    s.setFrozen(false);
    s.update(filled(1), W, H);
    expect(s.version).toBe(v + 1);
  });

  it('U-MASK-8 fillTestMask: baş/gövde merkezi 1, köşe 0, ikili, alan analitik değere %2 içinde', () => {
    const w = 320, h = 180;
    const { s } = make();
    s.fillTestMask(w, h);
    const T = config.mask.testShape;
    const at = (u, v) => s.cpu[Math.min(h - 1, (v * h) | 0) * w + Math.min(w - 1, ((u / (w / h) + 0.5) * w) | 0)];
    expect(at(0, T.headY)).toBe(1);
    expect(at(0, T.torsoY)).toBe(1);
    expect(s.cpu[0]).toBe(0);
    expect(s.cpu[w * h - 1]).toBe(0);
    expect(s.cpu.every((x) => x === 0 || x === 1)).toBe(true);
    // Analitik alan: baş π r²; gövde elipsi v=1'de kadraj dışına taşar → rx·ry·[t1·√(1-t1²) + asin(t1) + π/2]
    const aspect = w / h;
    const t1 = (1 - T.torsoY) / T.torsoRy;
    expect(t1).toBeLessThan(1);
    const torso = T.torsoRx * T.torsoRy * (t1 * Math.sqrt(1 - t1 * t1) + Math.asin(t1) + Math.PI / 2);
    const expected = (Math.PI * T.headR * T.headR + torso) / aspect;
    let sum = 0;
    for (const x of s.cpu) sum += x;
    expect(Math.abs(sum / (w * h) - expected) / expected).toBeLessThan(0.02);
  });

  it('U-MASK-8b fillTestMask donmuşken de yazar ve donma durumunu korur', () => {
    const { s } = make();
    s.setFrozen(true);
    s.fillTestMask(64, 36);
    expect(s.frozen).toBe(true);
    expect(s.hasMask).toBe(true);
    expect(s.bbox.empty).toBe(false);
  });

  it('U-MASK-9 boyut değişimi sizeVersion++ ve yeni diziler; EMA yeniden başlar', () => {
    const { s } = make();
    expect(s.sizeVersion).toBe(0);
    s.update(filled(0.2), W, H);
    expect(s.sizeVersion).toBe(1); // 1x1 → W×H
    s.update(filled(0.2), W, H);
    expect(s.sizeVersion).toBe(1); // aynı boyut: değişmez
    const cpu = s.cpu, bytes = s.bytes;
    s.update(filled(0.9, 4 * W * H), 2 * W, 2 * H);
    expect(s.sizeVersion).toBe(2);
    expect(s.cpu).not.toBe(cpu);
    expect(s.bytes).not.toBe(bytes);
    expect(s.cpu.length).toBe(4 * W * H);
    expect(s.bytes.length).toBe(4 * W * H);
    expect(s.width).toBe(2 * W);
    expect(s.height).toBe(2 * H);
    expect(s.cpu[0]).toBeCloseTo(0.9, 6); // EMA yok: eski 0.2 ile karışmaz
  });

  it('U-MASK-10 version her başarılı güncellemede artar', () => {
    const { s } = make();
    expect(s.version).toBe(0);
    for (let i = 1; i <= 4; i++) {
      s.update(filled(0.5), W, H);
      expect(s.version).toBe(i);
    }
  });

  it('U-MASK-11 emaAlpha ve invert varsayılanı config\'ten; config donmuş kalır', () => {
    const { s } = make();
    expect(s.emaAlpha).toBe(config.mask.emaAlpha);
    expect(s.invert).toBe(config.mask.invert);
    expect(Object.isFrozen(config.mask)).toBe(true);
  });

  it('F21-L3 update stamp\'ı mask.stamp\'a yazar; verilmezse null', () => {
    const { s } = make();
    expect(s.stamp).toBeNull();
    s.update(filled(0.5), W, H, false, 1234.5);
    expect(s.stamp).toBe(1234.5);
    s.update(filled(0.5), W, H);
    expect(s.stamp).toBeNull();
  });
});

describe('F21 L12 Mask.adopt (ADR-0047 §3-4)', () => {
  const frameOf = (w, h, v, bbox = { empty: false, x0: 0.25, y0: 0.25, x1: 0.75, y1: 0.75 }) => ({
    cpu: new Float32Array(w * h).fill(v), bytes: new Uint8Array(w * h).fill(Math.round(v * 255)), bbox, width: w, height: h,
  });

  it('F21-L12 adopt aynı boyutta dizi kimliğini korur, sizeVersion sabit, version++, stamp/bbox işlenir', () => {
    const { s } = make();
    s.adopt(frameOf(W, H, 0.5), 10); // ilk boyut değişimi
    const cpu = s.cpu, bytes = s.bytes, sv = s.sizeVersion, v = s.version;
    s.adopt(frameOf(W, H, 0.8), 20);
    expect(s.cpu).toBe(cpu);
    expect(s.bytes).toBe(bytes);
    expect(s.sizeVersion).toBe(sv);
    expect(s.version).toBe(v + 1);
    expect(s.cpu[3]).toBeCloseTo(0.8, 6);
    expect(s.bytes[3]).toBe(204);
    expect(s.stamp).toBe(20);
    expect(s.bbox).toMatchObject({ empty: false, x0: 0.25, x1: 0.75 });
    expect(s.hasMask).toBe(true);
  });

  it('F21-L12 adopt farklı boyutta yeniden boyutlar (sizeVersion++, yeni diziler)', () => {
    const { s } = make();
    s.adopt(frameOf(W, H, 0.5));
    const old = s.cpu, sv = s.sizeVersion;
    s.adopt(frameOf(16, 9, 0.3));
    expect([s.width, s.height, s.cpu.length]).toEqual([16, 9, 144]);
    expect(s.cpu).not.toBe(old);
    expect(s.sizeVersion).toBe(sv + 1);
  });

  it('F21-L12 adopt donmuşken yok sayılır', () => {
    const { s } = make();
    s.adopt(frameOf(W, H, 0.5));
    const v = s.version;
    s.setFrozen(true);
    s.adopt(frameOf(W, H, 1));
    expect(s.version).toBe(v);
    expect(s.cpu[0]).toBeCloseTo(0.5, 6);
  });

  it('F21-L12 adopt cpu null: holdMs boyunca son maske tutulur, sonra boşaltılır (update(null) yolu)', () => {
    const { s, clock } = make();
    s.adopt(frameOf(W, H, 0.5));
    const v = s.version;
    s.adopt({ cpu: null, bytes: null, bbox: null, width: 0, height: 0 });
    expect(s.cpu[0]).toBeCloseTo(0.5, 6);
    expect(s.version).toBe(v);
    clock.advance(config.mask.holdMs + 1);
    s.adopt({ cpu: null, bytes: null, bbox: null, width: 0, height: 0 });
    expect(s.cpu[0]).toBe(0);
    expect(s.bbox.empty).toBe(true);
    expect(s.version).toBe(v + 1);
  });
});
