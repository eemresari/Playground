// MaskStore: three/webgpu Node'da içe aktarılabiliyor (doğrulandı), DataTexture taklidi gerekmedi.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MaskStore } from '../../src/input/maskStore.js';
import { config } from '../../src/config.js';

const W = 8, H = 4;
const filled = (v, n = W * H) => new Float32Array(n).fill(v);

describe('maskStore', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('U-MSK-1 ilk güncelleme EMA uygulamadan kopyalar', () => {
    const s = new MaskStore();
    const d = new Float32Array(W * H).map((_, i) => (i % 2 ? 0.9 : 0.1));
    s.update(d, W, H);
    for (let i = 0; i < d.length; i++) expect(s.cpu[i]).toBeCloseTo(d[i], 6);
    expect(s.hasMask).toBe(true);
  });

  it('U-MSK-2 ikinci güncelleme emaAlpha ile karışır', () => {
    const s = new MaskStore();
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

  it('U-MSK-3 isBackground ve invert XOR', () => {
    const cases = [
      { invert: false, bg: false, expected: 0.3 },
      { invert: false, bg: true, expected: 0.7 },
      { invert: true, bg: false, expected: 0.7 },
      { invert: true, bg: true, expected: 0.3 },
    ];
    for (const c of cases) {
      const s = new MaskStore();
      s.invert = c.invert;
      s.update(filled(0.3), W, H, c.bg);
      expect(s.cpu[0], JSON.stringify(c)).toBeCloseTo(c.expected, 6);
    }
  });

  it('U-MSK-4 bbox normalize: (x1+1)/w, y aşağı', () => {
    const s = new MaskStore();
    const d = new Float32Array(W * H);
    // x 2..5, y 1..2 dolu
    for (let y = 1; y <= 2; y++) for (let x = 2; x <= 5; x++) d[y * W + x] = 1;
    s.update(d, W, H);
    expect(s.bbox.empty).toBe(false);
    expect(s.bbox.x0).toBeCloseTo(2 / W, 12);
    expect(s.bbox.y0).toBeCloseTo(1 / H, 12);
    expect(s.bbox.x1).toBeCloseTo(6 / W, 12); // (5+1)/w
    expect(s.bbox.y1).toBeCloseTo(3 / H, 12); // (2+1)/h
  });

  it('U-MSK-4b bbox eşiği: eşik altı pikseller kutuya girmez', () => {
    const s = new MaskStore();
    const d = new Float32Array(W * H);
    d[0] = config.mask.bboxThreshold - 0.05; // altında
    d[W * 2 + 3] = config.mask.bboxThreshold + 0.05; // üstünde
    s.update(d, W, H);
    expect(s.bbox.x0).toBeCloseTo(3 / W, 12);
    expect(s.bbox.y0).toBeCloseTo(2 / H, 12);
  });

  it('U-MSK-5 boş maske → bbox.empty', () => {
    const s = new MaskStore();
    s.update(filled(0), W, H);
    expect(s.bbox.empty).toBe(true);
    expect(s.hasMask).toBe(true); // maske var ama kimse yok
  });

  it('U-MSK-6 data=null: holdMs boyunca tutar, sonra sıfırlar', () => {
    const s = new MaskStore();
    s.update(filled(1), W, H);
    const v0 = s.version;
    s.update(null, W, H); // kayıp başlar
    vi.advanceTimersByTime(config.mask.holdMs - 1);
    s.update(null, W, H);
    expect(s.cpu[0]).toBeCloseTo(1, 6);
    expect(s.bbox.empty).toBe(false);
    expect(s.version).toBe(v0);
    vi.advanceTimersByTime(2); // toplam > holdMs
    s.update(null, W, H);
    expect(s.cpu.every((x) => x === 0)).toBe(true);
    expect(s.bbox.empty).toBe(true);
    expect(s.version).toBe(v0 + 1);
  });

  it('U-MSK-6b kayıp sırasında geçerli kare gelirse sayaç sıfırlanır', () => {
    const s = new MaskStore();
    s.update(filled(1), W, H);
    s.update(null, W, H);
    vi.advanceTimersByTime(config.mask.holdMs - 10);
    s.update(filled(1), W, H); // geri geldi
    s.update(null, W, H); // yeni kayıp başlangıcı
    vi.advanceTimersByTime(config.mask.holdMs - 10);
    s.update(null, W, H);
    expect(s.bbox.empty).toBe(false);
  });

  it('U-MSK-7 frozen güncellemeyi yok sayar', () => {
    const s = new MaskStore();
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

  it('U-MSK-8 fillTestMask: baş merkezi 1, köşe 0, alan analitik değere %2 içinde', () => {
    const w = 320, h = 180;
    const s = new MaskStore();
    s.fillTestMask(w, h);
    const T = config.mask.testShape;
    const at = (u, v) => s.cpu[Math.min(h - 1, (v * h) | 0) * w + Math.min(w - 1, (((u / (w / h)) + 0.5) * w) | 0)];
    expect(at(0, T.headY)).toBe(1); // baş merkezi
    expect(at(0, T.torsoY)).toBe(1); // gövde merkezi
    expect(s.cpu[0]).toBe(0); // sol üst köşe
    expect(s.cpu[w * h - 1]).toBe(0); // sağ alt köşe
    // İkili maske
    expect(s.cpu.every((x) => x === 0 || x === 1)).toBe(true);
    // Analitik alan (kare alanı = aspect × 1, u-v birimi). Baş: π r². Gövde elipsi v=1'de kadraj dışına taşar:
    // alan = rx·ry·[t1·√(1-t1²) + asin(t1) + π/2], t1 = (1 - torsoY)/torsoRy. Baş-gövde örtüşmesi ihmal edilebilir.
    const aspect = w / h;
    const t1 = (1 - T.torsoY) / T.torsoRy;
    expect(t1).toBeLessThan(1);
    const torso = T.torsoRx * T.torsoRy * (t1 * Math.sqrt(1 - t1 * t1) + Math.asin(t1) + Math.PI / 2);
    const head = Math.PI * T.headR * T.headR;
    const expected = (head + torso) / aspect;
    let sum = 0;
    for (const x of s.cpu) sum += x;
    const frac = sum / (w * h);
    expect(Math.abs(frac - expected) / expected).toBeLessThan(0.02);
  });

  it('U-MSK-8b fillTestMask frozen durumunu korur ve donmuşken de yazar', () => {
    const s = new MaskStore();
    s.setFrozen(true);
    s.fillTestMask(64, 36);
    expect(s.frozen).toBe(true);
    expect(s.hasMask).toBe(true);
    expect(s.bbox.empty).toBe(false);
  });

  it('U-MSK-9 boyut değişimi textureVersion++, EMA sıfırlanır (hasMask=false ile yeniden başlar)', () => {
    const s = new MaskStore();
    expect(s.textureVersion).toBe(0);
    s.update(filled(0.2), W, H);
    expect(s.textureVersion).toBe(1); // 1x1 → W×H: boyut değişti
    s.update(filled(0.2), W, H);
    expect(s.textureVersion).toBe(1); // aynı boyut: değişmez
    const tex = s.texture;
    s.update(filled(0.9, 2 * W * 2 * H), 2 * W, 2 * H);
    expect(s.textureVersion).toBe(2);
    expect(s.texture).not.toBe(tex);
    expect(s.width).toBe(2 * W);
    expect(s.height).toBe(2 * H);
    // #resize hasMask'ı false yapar → yeni karede EMA yok, değer doğrudan kopyalanır (0.2 ile karışmaz).
    // (update sonunda hasMask yeniden true olur; etkisi cpu değerinden gözlenir.)
    expect(s.cpu[0]).toBeCloseTo(0.9, 6);
    // Eski texture bırakma zamanlayıcısı disposeDelayMs sonra çalışır (hata vermemeli)
    vi.advanceTimersByTime(config.mask.disposeDelayMs + 1);
  });

  it('U-MSK-10 version her başarılı güncellemede artar', () => {
    const s = new MaskStore();
    expect(s.version).toBe(0);
    for (let i = 1; i <= 4; i++) {
      s.update(filled(0.5), W, H);
      expect(s.version).toBe(i);
    }
  });
});
