// DistanceField: three/webgpu Node'da içe aktarılabiliyor, taklit gerekmedi. Gerçek MaskStore ile birlikte sınanır.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DistanceField } from '../../src/engine/distanceField.js';
import { MaskStore } from '../../src/input/maskStore.js';
import { config } from '../../src/config.js';

const THR = 0.5;
const DW = config.distanceField.width;
const MW = 320, MH = 180; // maske çözünürlüğü (16:9)

function testMaskField() {
  const store = new MaskStore();
  store.fillTestMask(MW, MH);
  const df = new DistanceField();
  df.update(store, THR);
  return { store, df };
}

/** Gerçek MaskStore yerine yalnız update()'in okuduğu alanlar: width/height/cpu/hasMask. */
function fakeStore(w, h, fn) {
  const cpu = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cpu[y * w + x] = fn(x, y) ? 1 : 0;
  return { width: w, height: h, cpu, hasMask: true };
}

describe('distanceField', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('U-DST-1 testmask: dış 0, kenar ≈ 0, en iç nokta = 1', () => {
    const { df } = testMaskField();
    expect(df.width).toBe(DW);
    expect(df.height).toBe(Math.round((DW * MH) / MW));
    const T = config.mask.testShape;
    // Siluet dışı (sol üst köşe, sağ üst köşe) = 0
    expect(df.sample(0.02, 0.02)).toBe(0);
    expect(df.sample(0.98, 0.02)).toBe(0);
    // En iç nokta tam 1 (normalizasyon max'a göre)
    let max = 0, mx = 0, my = 0;
    for (let y = 0; y < df.height; y++) for (let x = 0; x < df.width; x++) {
      const v = df.dist[y * df.width + x];
      if (v > max) { max = v; mx = x; my = y; }
    }
    expect(max).toBe(1);
    // En iç nokta gövdede (baş küçük, kenara yakın)
    expect(my / df.height).toBeGreaterThan(T.headY + T.headR);
    const du = Math.abs((mx + 0.5) / df.width - 0.5) * (MW / MH);
    expect(du).toBeLessThan(T.torsoRx);
    // Kenar piksellerinde ince uzaklık: gövde sınırının hemen içi birkaç texel'de ≪ 1
    const edgeU = 0.5 + T.torsoRx / (MW / MH); // gövdenin sağ kenarı (v = torsoY'de)
    const texelU = 1 / df.width;
    expect(df.sample(edgeU + 2 * texelU, T.torsoY)).toBe(0); // dışarı
    expect(df.sample(edgeU - 1.5 * texelU, T.torsoY)).toBeLessThan(0.15); // kenarın hemen içi
    // Merkezde yüksek (kenara göre)
    expect(df.sample(0.5, T.torsoY)).toBeGreaterThan(0.85);
    expect(df.scale).toBeGreaterThan(0);
  });

  it('U-DST-2 sample texel merkezlerinde bytes/255 ile aynı', () => {
    const { df } = testMaskField();
    const picks = [[0, 0], [10, 10], [96, 54], [95, 70], [df.width - 1, df.height - 1], [100, 30], [60, 90]];
    for (const [x, y] of picks) {
      const u = (x + 0.5) / df.width, v = (y + 0.5) / df.height;
      const expected = df.bytes[y * df.width + x] / 255;
      expect(Math.abs(df.sample(u, v) - expected), `texel ${x},${y}`).toBeLessThan(1e-6);
      expect(Math.abs(df.dist[y * df.width + x] - expected)).toBeLessThan(1e-6); // dist = bytes/255
    }
  });

  it('U-DST-2b sample iki texel arasında lineer, uçlarda kenara kenetlenir', () => {
    const { df } = testMaskField();
    const y = 60, x = 90;
    const a = df.dist[y * df.width + x], b = df.dist[y * df.width + x + 1];
    const v = (y + 0.5) / df.height;
    expect(df.sample((x + 1) / df.width, v)).toBeCloseTo((a + b) / 2, 6);
    expect(df.sample(-5, 0.5)).toBeCloseTo(df.sample(0.5 / df.width, 0.5), 6); // ClampToEdge
    expect(df.sample(5, 0.5)).toBeCloseTo(df.sample(1 - 0.5 / df.width, 0.5), 6);
  });

  it('U-DST-3/4 kadraja değmeyen küçük delik dolar; kadraja değen küçük boşluk dolmaz; büyük delik dolmaz', () => {
    const w = DW, h = 108; // maske = uzaklık alanı çözünürlüğü (1:1 örnekleme)
    const maxArea = config.distanceField.holeMaxArea * w * h;
    expect(maxArea).toBeGreaterThan(9);
    const small = Math.max(2, Math.floor(Math.sqrt(maxArea * 0.5))); // alan < maxArea
    const big = Math.ceil(Math.sqrt(maxArea * 2)) + 1; // alan > maxArea
    const side = 3; // köşe boşluğu: alan = 9 ≤ maxArea ama kadraja değiyor
    expect(small * small).toBeLessThanOrEqual(maxArea);
    expect(big * big).toBeGreaterThan(maxArea);
    const holes = { small: [90, 30], big: [30, 70] };
    const inBox = (x, y, [hx, hy], n) => x >= hx && x < hx + n && y >= hy && y < hy + n;
    const store = fakeStore(w, h, (x, y) =>
      !(inBox(x, y, holes.small, small) || inBox(x, y, holes.big, big) || (x < side && y < side)));
    const df = new DistanceField();
    df.update(store, THR);
    expect(df.width).toBe(w);
    expect(df.height).toBe(h);
    const at = (x, y) => df.dist[y * w + x];
    const c = (p, n) => [p[0] + (n >> 1), p[1] + (n >> 1)];
    // U-DST-3: delik içi tam kenar olurdu (0); dolduruldu → pozitif uzaklık
    expect(at(...c(holes.small, small))).toBeGreaterThan(0);
    // U-DST-4: kadraja değen boşluk dolmaz → 0
    expect(at(1, 1)).toBe(0);
    // Büyük delik (alan > holeMaxArea) dolmaz → 0
    expect(at(...c(holes.big, big))).toBe(0);
  });

  it('U-DST-5 outward: gövdenin sağ kenarında x > 0, sola kenarında x < 0', () => {
    const { df } = testMaskField();
    const T = config.mask.testShape;
    const aspect = MW / MH;
    const out = { x: 0, y: 0 };
    const rightU = 0.5 + T.torsoRx / aspect;
    const leftU = 0.5 - T.torsoRx / aspect;
    const e = 1.5 / df.width;
    df.outward(rightU - e, T.torsoY, aspect, out);
    expect(out.x).toBeGreaterThan(0.9); // sağa, yataya yakın
    expect(Math.abs(out.y)).toBeLessThan(0.3);
    expect(Math.hypot(out.x, out.y)).toBeCloseTo(1, 6); // normalize
    df.outward(leftU + e, T.torsoY, aspect, out);
    expect(out.x).toBeLessThan(-0.9);
  });

  it('U-DST-5b düz bölgede (gradyan 0) outward sıfır vektör', () => {
    const { df } = testMaskField();
    const out = { x: 9, y: 9 };
    df.outward(0.02, 0.02, MW / MH, out); // silüet dışı, uzak: alan 0 sabit
    expect(out).toEqual({ x: 0, y: 0 });
  });

  it('U-DST-6 maske yokken update hiçbir şey yapmaz', () => {
    const df = new DistanceField();
    df.update({ hasMask: false, width: 4, height: 4, cpu: new Float32Array(16) }, THR);
    expect(df.width).toBe(1);
    expect(df.textureVersion).toBe(0);
  });

  it('U-DST-7 dış uzaklık: gövdede 0, dışarıda kenardan uzaklıkla artar ve outsideRange\'de doyar', () => {
    const W = 192, H = 108, bodyX0 = 80, bodyX1 = 112;
    const df = new DistanceField();
    df.update(fakeStore(W, H, (x) => x >= bodyX0 && x < bodyX1), THR); // dikey şerit gövde
    const at = (x) => df.outBytes[50 * W + x];
    const range = config.distanceField.outsideRange * H; // texel
    expect(at(95)).toBe(0); // gövdede
    expect(at(bodyX0 - 1)).toBe(Math.round((1 / range) * 255)); // kenar komşusu 1 texel
    const d20 = at(bodyX0 - 20);
    expect(d20).toBe(Math.round((20 / range) * 255)); // 20 texel uzakta (düz çizgi: chamfer tam)
    expect(at(bodyX1 + 19)).toBe(d20); // simetri
    expect(at(0)).toBeGreaterThan(d20);
  });

  it('U-DST-8 dış uzaklık outsideRange ötesinde 255 ile doyar; gövde yoksa 0 (sınırlama kapalı)', () => {
    const W = 192, H = 108;
    const df = new DistanceField();
    df.update(fakeStore(W, H, (x, y) => x < 4 && y < 4), THR);
    expect(df.outBytes[(H - 1) * W + (W - 1)]).toBe(255);
    df.update(fakeStore(W, H, () => false), THR);
    expect(df.outBytes.every((b) => b === 0)).toBe(true);
  });
});
