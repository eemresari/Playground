// distance.js: legacy distanceField testlerinin taşınmış hali (U-DIST-1..4 + dış uzaklık). Gerçek Mask ile birlikte sınanır.
import { describe, it, expect } from 'vitest';
import { createDistance } from '../../../src/core/inputs/distance.js';
import { createMask } from '../../../src/core/inputs/mask.js';
import { config } from '../../../src/config.js';

const THR = 0.5;
const DW = config.distanceField.width;
const MW = 320, MH = 180; // maske çözünürlüğü (16:9)
const make = () => createDistance(config.distanceField);

function testMaskField() {
  const store = createMask(config.mask);
  store.fillTestMask(MW, MH);
  const df = make();
  df.update(store, THR);
  return { store, df };
}

/** Gerçek Mask yerine yalnız update()'in okuduğu alanlar: width/height/cpu/hasMask. */
function fakeStore(w, h, fn) {
  const cpu = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cpu[y * w + x] = fn(x, y) ? 1 : 0;
  return { width: w, height: h, cpu, hasMask: true };
}

describe('distance', () => {
  it('U-DIST-1 test maskesi: dış 0, kenar ≈ 0, en iç nokta = 1', () => {
    const { df } = testMaskField();
    expect(df.width).toBe(DW);
    expect(df.height).toBe(Math.round((DW * MH) / MW));
    const T = config.mask.testShape;
    expect(df.sample(0.02, 0.02)).toBe(0);
    expect(df.sample(0.98, 0.02)).toBe(0);
    let max = 0, mx = 0, my = 0;
    for (let y = 0; y < df.height; y++) for (let x = 0; x < df.width; x++) {
      const v = df.dist[y * df.width + x];
      if (v > max) { max = v; mx = x; my = y; }
    }
    expect(max).toBe(1);
    expect(my / df.height).toBeGreaterThan(T.headY + T.headR); // en iç nokta gövdede
    expect(Math.abs((mx + 0.5) / df.width - 0.5) * (MW / MH)).toBeLessThan(T.torsoRx);
    const edgeU = 0.5 + T.torsoRx / (MW / MH);
    const texelU = 1 / df.width;
    expect(df.sample(edgeU + 2 * texelU, T.torsoY)).toBe(0);
    expect(df.sample(edgeU - 1.5 * texelU, T.torsoY)).toBeLessThan(0.15);
    expect(df.sample(0.5, T.torsoY)).toBeGreaterThan(0.85);
    expect(df.scale).toBeGreaterThan(0);
  });

  it('U-DIST-3/4 kadraja değmeyen küçük delik dolar; kadraja değen küçük boşluk ve büyük delik dolmaz', () => {
    const w = DW, h = 108;
    const maxArea = config.distanceField.holeMaxArea * w * h;
    expect(maxArea).toBeGreaterThan(9);
    const small = Math.max(2, Math.floor(Math.sqrt(maxArea * 0.5)));
    const big = Math.ceil(Math.sqrt(maxArea * 2)) + 1;
    const side = 3; // köşe boşluğu: alan 9 ≤ maxArea ama kadraja değiyor
    expect(small * small).toBeLessThanOrEqual(maxArea);
    expect(big * big).toBeGreaterThan(maxArea);
    const holes = { small: [90, 30], big: [30, 70] };
    const inBox = (x, y, [hx, hy], n) => x >= hx && x < hx + n && y >= hy && y < hy + n;
    const df = make();
    df.update(fakeStore(w, h, (x, y) =>
      !(inBox(x, y, holes.small, small) || inBox(x, y, holes.big, big) || (x < side && y < side))), THR);
    expect(df.width).toBe(w);
    expect(df.height).toBe(h);
    const at = (x, y) => df.dist[y * w + x];
    const c = (p, n) => [p[0] + (n >> 1), p[1] + (n >> 1)];
    expect(at(...c(holes.small, small))).toBeGreaterThan(0); // dolduruldu
    expect(at(1, 1)).toBe(0); // kadraja değen boşluk dolmaz
    expect(at(...c(holes.big, big))).toBe(0); // büyük delik dolmaz
  });

});
