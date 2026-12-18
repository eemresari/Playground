// surfaces.test.js: yüzey geometrisi (ADR-0046): doğrulama (graph/surfaces) + bükme matematiği (render/surfaceMath). Saf; GPU/DOM yok.
import { describe, it, expect } from 'vitest';
import { checkSurface, defaultCorners, createSurface, signedArea, isSimplePolygon } from '../../../src/core/graph/surfaces.js';
import { cornersToH, contentUvToClip, triangulateMask, contentSize } from '../../../src/core/render/surfaceMath.js';
import { applyH, invert } from '../../../src/core/calib/homography.js';
import { config } from '../../../src/config.js';

const RECT = [0.2, 0.2, 0.8, 0.2, 0.8, 0.8, 0.2, 0.8];
const TRAPEZOID = [0.3, 0.2, 0.7, 0.2, 0.9, 0.8, 0.1, 0.8];
const SQUARE_MASK = [0, 0, 1, 0, 1, 1, 0, 1];
const L_SHAPE = [0, 0, 1, 0, 1, 0.4, 0.4, 0.4, 0.4, 1, 0, 1]; // içbükey
const polyArea = (mask, idx) => {
  let s = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]].map((i) => [mask[2 * i], mask[2 * i + 1]]);
    s += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
  }
  return s;
};

describe('checkSurface: köşeler', () => {
  it.each([
    ['dikdörtgen', RECT, true, null],
    ['yamuk', TRAPEZOID, true, null],
    ['ters yön (ayna)', [0.2, 0.2, 0.2, 0.8, 0.8, 0.8, 0.8, 0.2], true, null],
    ['çıktı dışına taşan (sınırda)', [-0.5, -0.5, 1.5, -0.5, 1.5, 1.5, -0.5, 1.5], true, null],
    ['aralık dışı', [-0.6, 0.2, 0.8, 0.2, 0.8, 0.8, 0.2, 0.8], false, 'surface-corners-range'],
    ['7 sayı', RECT.slice(0, 7), false, 'surface-corners-range'],
    ['NaN', [NaN, ...RECT.slice(1)], false, 'surface-corners-range'],
    ['dizi değil', 'x', false, 'surface-corners-range'],
    ['içbükey (ok ucu)', [0.1, 0.1, 0.9, 0.1, 0.5, 0.3, 0.1, 0.9], false, 'surface-corners-concave'],
    ['kelebek (kendini keser)', [0.1, 0.1, 0.9, 0.6, 0.9, 0.1, 0.1, 0.9], false, 'surface-corners-concave'],
    ['üç köşe doğrusal', [0.1, 0.1, 0.5, 0.1, 0.9, 0.1, 0.1, 0.9], false, 'surface-corners-concave'],
    ['alan çok küçük', [0.5, 0.5, 0.52, 0.5, 0.52, 0.52, 0.5, 0.52], false, 'surface-corners-area'],
  ])('%s', (_, corners, ok, code) => {
    const r = checkSurface({ corners });
    expect(r.ok).toBe(ok);
    if (!ok) expect(r.code).toBe(code);
  });
});

describe('checkSurface: maske ve sayısal alanlar', () => {
  const sq = (n) => Array.from({ length: n }, (_, i) => [0.5 + 0.45 * Math.cos((2 * Math.PI * i) / n), 0.5 + 0.45 * Math.sin((2 * Math.PI * i) / n)]).flat();
  it.each([
    ['maske yok', { mask: null }, true, null],
    ['kare', { mask: SQUARE_MASK }, true, null],
    ['içbükey L (basit)', { mask: L_SHAPE }, true, null],
    ['16 nokta', { mask: sq(16) }, true, null],
    ['17 nokta', { mask: sq(17) }, false, 'surface-mask-points'],
    ['2 nokta', { mask: [0, 0, 1, 1] }, false, 'surface-mask-points'],
    ['tek sayı', { mask: [0, 0, 1, 0, 1, 1, 0] }, false, 'surface-mask-points'],
    ['tekrarlı nokta', { mask: [0, 0, 1, 0, 1, 0, 0, 1] }, false, 'surface-mask-points'],
    ['aralık dışı', { mask: [0, 0, 1.2, 0, 1, 1, 0, 1] }, false, 'surface-mask-range'],
    ['kelebek kesişimi', { mask: [0, 0, 1, 1, 1, 0, 0, 1] }, false, 'surface-mask-self-intersect'],
    ['geri katlanan kenar', { mask: [0, 0, 1, 0, 0.5, 0, 0.5, 1] }, false, 'surface-mask-self-intersect'],
    ['çok küçük maske alanı', { mask: [0.5, 0.5, 0.51, 0.5, 0.51, 0.51] }, false, 'surface-mask-area'],
    ['aspect 0 (çıktı)', { aspect: 0 }, true, null],
    ['aspect 1.78', { aspect: 1.78 }, true, null],
    ['aspect aralık dışı', { aspect: 5 }, false, 'surface-aspect'],
    ['aspect 0.1', { aspect: 0.1 }, false, 'surface-aspect'],
    ['quality 0.5', { quality: 0.5 }, true, null],
    ['quality 0.1', { quality: 0.1 }, false, 'surface-quality'],
    ['opacity 0', { opacity: 0 }, true, null],
    ['opacity 1.1', { opacity: 1.1 }, false, 'surface-opacity'],
    ['opacity -0.1', { opacity: -0.1 }, false, 'surface-opacity'],
  ])('%s', (_, extra, ok, code) => {
    const r = checkSurface({ corners: RECT, ...extra });
    expect(r.ok).toBe(ok);
    if (!ok) expect(r.code).toBe(code);
  });
});

describe('varsayılanlar', () => {
  it.each([0, 1, 3, 5, 6, 12])('defaultCorners(%i) geçerli ve çıktı içinde', (i) => {
    const c = defaultCorners(i);
    expect(checkSurface({ corners: c }).ok).toBe(true);
    expect(c.every((v) => v >= 0 && v <= 1)).toBe(true);
  });
  it('defaultCorners(0) tam ortada; sonraki yüzey kayar; döngü başa döner', () => {
    expect(defaultCorners(0)).toEqual([0.25, 0.25, 0.75, 0.25, 0.75, 0.75, 0.25, 0.75]);
    expect(defaultCorners(1)[0]).toBeGreaterThan(defaultCorners(0)[0]);
    expect(defaultCorners(config.surface.defaultStepCycle)).toEqual(defaultCorners(0));
  });
  it('createSurface varsayılanları ve geçersiz kılma', () => {
    const s = createSurface({ id: 's_abcd', name: 'Duvar' });
    expect(s).toMatchObject({ id: 's_abcd', name: 'Duvar', enabled: true, opacity: 1, mask: null, aspect: 0, quality: 1 });
    expect(checkSurface(s).ok).toBe(true);
    expect(createSurface({ id: 'x', name: 'y', opacity: 0.4, corners: RECT }).corners).toEqual(RECT);
    expect('index' in createSurface({ id: 'x', name: 'y', index: 2 })).toBe(false);
  });
});

describe('çokgen yardımcıları', () => {
  it.each([
    ['birim kare', [[0, 0], [1, 0], [1, 1], [0, 1]], 1],
    ['ters yön', [[0, 0], [0, 1], [1, 1], [1, 0]], -1],
  ])('signedArea: %s', (_, pts, area) => expect(signedArea(pts)).toBeCloseTo(area, 12));
  it.each([
    ['kare', [[0, 0], [1, 0], [1, 1], [0, 1]], true],
    ['kelebek', [[0, 0], [1, 1], [1, 0], [0, 1]], false],
  ])('isSimplePolygon: %s', (_, pts, simple) => expect(isSimplePolygon(pts)).toBe(simple));
});

describe('cornersToH', () => {
  it.each([['dikdörtgen', RECT], ['yamuk', TRAPEZOID], ['ters yön', [0.2, 0.2, 0.2, 0.8, 0.8, 0.8, 0.8, 0.2]]])('%s: birim kare köşelerini tam eşler', (_, corners) => {
    const H = cornersToH(corners);
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => {
      const p = applyH(H, u, v);
      expect(p.x).toBeCloseTo(corners[2 * i], 9);
      expect(p.y).toBeCloseTo(corners[2 * i + 1], 9);
    });
  });
  it.each([
    ['dört köşe aynı', [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]],
    ['hepsi doğrusal', [0.1, 0.5, 0.4, 0.5, 0.7, 0.5, 0.9, 0.5]],
    ['yanlış uzunluk', [0, 0, 1, 1]],
  ])('dejenere → null: %s', (_, corners) => expect(cornersToH(corners)).toBeNull());
  // K3: içerik merkezi (0.5, 0.5) perspektifte köşegenlerin kesişimine gider; tersi aynı noktayı geri verir.
  it.each([['dikdörtgen', RECT], ['yamuk', TRAPEZOID], ['eğik', [0.1, 0.2, 0.9, 0.05, 0.7, 0.95, 0.2, 0.7]]])('%s: merkez → köşegen kesişimi, ters dönüşür', (_, c) => {
    const H = cornersToH(c);
    const [x0, y0, x1, y1, x2, y2, x3, y3] = c;
    // Köşegen 0→2 ile 1→3 kesişimi (doğru-doğru).
    const d = (x0 - x2) * (y1 - y3) - (y0 - y2) * (x1 - x3);
    const a = x0 * y2 - y0 * x2;
    const b = x1 * y3 - y1 * x3;
    const ix = (a * (x1 - x3) - (x0 - x2) * b) / d;
    const iy = (a * (y1 - y3) - (y0 - y2) * b) / d;
    const p = applyH(H, 0.5, 0.5);
    expect(p.x).toBeCloseTo(ix, 6);
    expect(p.y).toBeCloseTo(iy, 6);
    const back = applyH(invert(H), p.x, p.y);
    expect(back.x).toBeCloseTo(0.5, 6);
    expect(back.y).toBeCloseTo(0.5, 6);
  });
});

describe('contentUvToClip', () => {
  it('köşeler klip köşelerine karşılık gelir (bölünce)', () => {
    const H = cornersToH(TRAPEZOID);
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => {
      const c = contentUvToClip(H, u, v);
      expect(c[2]).toBe(0);
      expect(c[0] / c[3]).toBeCloseTo(2 * TRAPEZOID[2 * i] - 1, 9);
      expect(c[1] / c[3]).toBeCloseTo(1 - 2 * TRAPEZOID[2 * i + 1], 9);
    });
  });
  it('perspektif doğru: yamukta içerik ortası ekran ortasına değil, uzak (kısa) kenara doğru kayar', () => {
    const H = cornersToH(TRAPEZOID); // üst kenar kısa (uzak), alt kenar geniş
    const c = contentUvToClip(H, 0.5, 0.5);
    const yUv = 0.5 - (c[1] / c[3]) / 2; // çıktı uv y
    expect(yUv).toBeLessThan(0.5 - 0.05); // doğrusal ara değer 0.5 verirdi
    expect(yUv).toBeGreaterThan(0.2);
  });
  it('doğrusal ara değer ≠ homojen: ağ köşesi w farklı', () => {
    const H = cornersToH(TRAPEZOID);
    expect(contentUvToClip(H, 0, 0)[3]).not.toBeCloseTo(contentUvToClip(H, 0, 1)[3], 3);
  });
  it('dikdörtgende w sabit (afin)', () => {
    const H = cornersToH(RECT);
    expect(contentUvToClip(H, 0, 0)[3]).toBeCloseTo(contentUvToClip(H, 1, 1)[3], 9);
  });
});

describe('triangulateMask', () => {
  const ngon = (n) => Array.from({ length: n }, (_, i) => [0.5 + 0.4 * Math.cos((2 * Math.PI * i) / n), 0.5 + 0.4 * Math.sin((2 * Math.PI * i) / n)]).flat();
  it.each([3, 4, 5, 8, 12, 16])('dışbükey %i-gen: n-2 üçgen, alan korunur', (n) => {
    const m = ngon(n);
    const idx = triangulateMask(m);
    expect(idx).toHaveLength(3 * (n - 2));
    expect(polyArea(m, idx)).toBeCloseTo(Math.abs(signedArea(Array.from({ length: n }, (_, i) => [m[2 * i], m[2 * i + 1]]))), 9);
  });
  it.each([
    ['L şekli', L_SHAPE, 0.64],
    ['L şekli ters yön', [0, 0, 0, 1, 0.4, 1, 0.4, 0.4, 1, 0.4, 1, 0], 0.64],
    ['ok başı (içbükey)', [0, 0, 1, 0.5, 0, 1, 0.4, 0.5], 0.3],
    ['eş doğrulu köşeli kare', [0, 0, 0.5, 0, 1, 0, 1, 1, 0, 1], 1],
  ])('içbükey/özel: %s', (_, m, area) => {
    const idx = triangulateMask(m);
    expect(idx).toHaveLength(3 * (m.length / 2 - 2));
    expect(polyArea(m, idx)).toBeCloseTo(area, 9);
    expect(idx.every((i) => Number.isInteger(i) && i >= 0 && i < m.length / 2)).toBe(true);
  });
  it.each([
    ['kelebek', [0, 0, 1, 1, 1, 0, 0, 1]],
    ['2 nokta', [0, 0, 1, 1]],
    ['sıfır alan', [0, 0, 0.5, 0, 1, 0]],
  ])('üçgenlenemez → null: %s', (_, m) => expect(triangulateMask(m)).toBeNull());
});

describe('contentSize', () => {
  const base = { programWidth: 1920, programHeight: 1080 };
  it.each([
    ['varsayılan: çıktı boyu', {}, 1920, 1080],
    ['quality 0.5', { quality: 0.5 }, 960, 540],
    ['aspect 1 (kare)', { aspect: 1 }, 1080, 1080],
    ['aspect 0.5 + quality 0.5', { aspect: 0.5, quality: 0.5 }, 270, 540],
    ['üst sınır maxContentHeight', { programWidth: 7680, programHeight: 4320 }, (config.surface.maxContentHeight * 16) / 9, config.surface.maxContentHeight],
    ['küçük tuval ≥ 1', { programWidth: 1, programHeight: 1, quality: 0.25 }, 1, 1],
    ['tamsayıya yuvarlanır', { programWidth: 1000, programHeight: 333, quality: 0.5 }, 502, 167],
  ])('%s', (_, extra, w, h) => {
    const s = contentSize({ ...base, ...extra });
    expect(s).toEqual({ width: w, height: h });
    expect(Number.isInteger(s.width) && Number.isInteger(s.height)).toBe(true);
  });
});
