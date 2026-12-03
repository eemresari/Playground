// edit-geometry.test.js: F9b-3 T59 çerçeve/ızgara geometrisi (K125, K126, K137). DOM yok.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fitRect } from '../../../src/core/render/previewGeometry.js';
import { frameRect, screenToWorld, worldToScreen, gridLines, gridPath, handlePoints } from '../../../src/ui/edit/edit-geometry.js';

const A169 = 16 / 9;
const A219 = 21 / 9;

describe('frameRect', () => {
  it.each([A169, A219])('fitRect(outAspect,1,w,h) ile eşit (%f)', (a) => {
    for (const [w, h] of [[1920, 1080], [800, 900], [1000, 300]]) {
      const f = frameRect({ w, h }, a);
      const r = fitRect(a, 1, w, h, 'contain');
      for (const k of ['x', 'y', 'w', 'h']) expect(Math.abs(f[k] - r[k])).toBeLessThan(1e-9);
      expect(Math.abs(f.w / f.h - a)).toBeLessThan(1e-9);
    }
  });
  it('kutu ofseti eklenir', () => {
    const f = frameRect({ x: 24, y: 10, w: 1920, h: 1080 }, A169);
    expect(f).toEqual({ x: 24, y: 10, w: 1920, h: 1080 });
  });
  it('geçersiz/sıfır kutu ve oran -> null', () => {
    for (const b of [null, undefined, {}, { w: 0, h: 10 }, { w: 10, h: 0 }, { w: -1, h: 5 }, { w: NaN, h: 5 }, { w: Infinity, h: 5 }]) {
      expect(frameRect(b, A169)).toBeNull();
    }
    expect(frameRect({ w: 10, h: 10 }, 0)).toBeNull();
    expect(frameRect({ w: 10, h: 10 }, NaN)).toBeNull();
  });
});

describe('screenToWorld / worldToScreen', () => {
  const frame = frameRect({ x: 24, y: 24, w: 1000, h: 700 }, A169);
  it('merkez (0,0); sol-üst (-a,+1); sağ-alt (+a,-1)', () => {
    const c = screenToWorld({ x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 }, frame, A169);
    expect(Math.abs(c.x)).toBeLessThan(1e-9);
    expect(Math.abs(c.y)).toBeLessThan(1e-9);
    const tl = screenToWorld({ x: frame.x, y: frame.y }, frame, A169);
    expect(Math.abs(tl.x + A169)).toBeLessThan(1e-9);
    expect(Math.abs(tl.y - 1)).toBeLessThan(1e-9);
    const br = screenToWorld({ x: frame.x + frame.w, y: frame.y + frame.h }, frame, A169);
    expect(Math.abs(br.x - A169)).toBeLessThan(1e-9);
    expect(Math.abs(br.y + 1)).toBeLessThan(1e-9);
  });
  it('gidiş-dönüş hatası < 1e-9', () => {
    for (const a of [A169, A219]) {
      const f = frameRect({ x: 5, y: 7, w: 1234.5, h: 678.9 }, a);
      for (const p of [{ x: 0, y: 0 }, { x: -a, y: 1 }, { x: 0.37, y: -0.81 }, { x: 2.5, y: 1.4 }]) {
        const q = screenToWorld(worldToScreen(p, f, a), f, a);
        expect(Math.abs(q.x - p.x)).toBeLessThan(1e-9);
        expect(Math.abs(q.y - p.y)).toBeLessThan(1e-9);
      }
    }
  });
  it('y yukarı pozitif (ekranda yukarı = küçük y)', () => {
    expect(worldToScreen({ x: 0, y: 0.5 }, frame, A169).y).toBeLessThan(worldToScreen({ x: 0, y: 0 }, frame, A169).y);
  });
  it('geçersiz çerçeve/nokta -> null, NaN yok', () => {
    expect(screenToWorld({ x: 1, y: 1 }, null, A169)).toBeNull();
    expect(worldToScreen({ x: 1, y: 1 }, { x: 0, y: 0, w: 0, h: 0 }, A169)).toBeNull();
    expect(worldToScreen({ x: NaN, y: 1 }, frame, A169)).toBeNull();
  });
});

describe('gridLines', () => {
  const lines = gridLines(A169, 0.25, 4);
  const v = lines.filter((l) => l.axis === 'v');
  const h = lines.filter((l) => l.axis === 'h');
  it('16:9, 0.25: dikey 15 + yatay 9 = 24', () => {
    expect(v).toHaveLength(15);
    expect(h).toHaveLength(9);
    expect(lines).toHaveLength(24);
  });
  it('hepsi çerçeve içinde, merkezden simetrik', () => {
    for (const l of v) expect(Math.abs(l.pos)).toBeLessThanOrEqual(A169);
    for (const l of h) expect(Math.abs(l.pos)).toBeLessThanOrEqual(1);
    for (const set of [v, h]) {
      const ps = set.map((l) => l.pos).sort((a, b) => a - b);
      ps.forEach((p, i) => expect(Math.abs(p + ps[ps.length - 1 - i])).toBeLessThan(1e-12));
      expect(ps).toContain(0);
    }
  });
  it('majör: merkez ekseni ve her 4. çizgi', () => {
    expect(v.filter((l) => l.major).map((l) => l.pos).sort((a, b) => a - b)).toEqual([-1, 0, 1]);
    expect(h.filter((l) => l.major).map((l) => l.pos).sort((a, b) => a - b)).toEqual([-1, 0, 1]);
  });
  it('adım ve majorEvery çağırandan gelir', () => {
    expect(gridLines(A169, 0.5, 2).filter((l) => l.axis === 'h')).toHaveLength(5);
    expect(gridLines(A169, 0.5, 2).filter((l) => l.axis === 'h' && l.major).map((l) => l.pos).sort((a, b) => a - b)).toEqual([-1, 0, 1]);
  });
  it('geçersiz girdi -> boş', () => {
    expect(gridLines(0, 0.25, 4)).toEqual([]);
    expect(gridLines(A169, 0, 4)).toEqual([]);
    expect(gridLines(A169, NaN, 4)).toEqual([]);
  });
});

describe('gridPath', () => {
  const frame = frameRect({ x: 24, y: 24, w: 1000, h: 700 }, A169);
  const lines = gridLines(A169, 0.25, 4);
  it('yalnız sonlu sayı ve M/L komutu; çizgi başına bir M', () => {
    const d = gridPath(lines, frame, A169);
    expect(d).toMatch(/^(M-?[\d.]+ -?[\d.]+L-?[\d.]+ -?[\d.]+)+$/);
    expect(d).not.toMatch(/NaN|Infinity|undefined/);
    expect(d.match(/M/g)).toHaveLength(24);
  });
  it('major süzgeci: majör 6, minör 18', () => {
    expect(gridPath(lines, frame, A169, { major: true }).match(/M/g)).toHaveLength(6);
    expect(gridPath(lines, frame, A169, { major: false }).match(/M/g)).toHaveLength(18);
  });
  it('geçersiz çerçeve -> boş dizge', () => {
    expect(gridPath(lines, null, A169)).toBe('');
  });
});

describe('handlePoints', () => {
  const frame = frameRect({ w: 1920, h: 1080 }, A169);
  const corners = [{ x: -0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.5, y: -0.5 }, { x: -0.5, y: -0.5 }];
  it('nw/ne/se/sw ekran noktaları', () => {
    const p = handlePoints(corners, frame, A169);
    expect(Object.keys(p)).toEqual(['nw', 'ne', 'se', 'sw']);
    expect(p.nw.x).toBeLessThan(p.ne.x);
    expect(p.nw.y).toBeLessThan(p.sw.y);
    expect(p.se.x).toBeCloseTo(p.ne.x, 9);
    expect(p.se.y).toBeCloseTo(p.sw.y, 9);
    expect(p.nw).toEqual(worldToScreen(corners[0], frame, A169));
  });
  it('nesne biçimi kabul edilir; eksik/geçersiz -> null', () => {
    expect(handlePoints({ nw: corners[0], ne: corners[1], se: corners[2], sw: corners[3] }, frame, A169)).toEqual(handlePoints(corners, frame, A169));
    expect(handlePoints(corners.slice(0, 3), frame, A169)).toBeNull();
    expect(handlePoints(null, frame, A169)).toBeNull();
    expect(handlePoints(corners, null, A169)).toBeNull();
  });
});

describe('yapı (K137)', () => {
  it('three/core/render/DOM içe aktarmaz, renk sabiti yok', () => {
    const src = readFileSync(fileURLToPath(new URL('../../../src/ui/edit/edit-geometry.js', import.meta.url)), 'utf8');
    expect(src).not.toMatch(/^\s*import\s/m);
    expect(src).not.toMatch(/\b(document|window)\b/);
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
  });
});
