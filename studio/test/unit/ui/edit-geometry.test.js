// edit-geometry.test.js: F9b-3 T59 çerçeve/ızgara geometrisi (K125, K126, K137). DOM yok.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fitRect } from '../../../src/core/render/previewGeometry.js';
import { frameRect, screenToWorld, worldToScreen, gridLines, gridPath, activeAspect } from '../../../src/ui/edit/edit-geometry.js';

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
});

describe('screenToWorld / worldToScreen', () => {
  const frame = frameRect({ x: 24, y: 24, w: 1000, h: 700 }, A169);
  it('geçersiz çerçeve/nokta -> null, NaN yok', () => {
    expect(screenToWorld({ x: 1, y: 1 }, null, A169)).toBeNull();
    expect(worldToScreen({ x: 1, y: 1 }, { x: 0, y: 0, w: 0, h: 0 }, A169)).toBeNull();
    expect(worldToScreen({ x: NaN, y: 1 }, frame, A169)).toBeNull();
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
});

describe('yapı (K137)', () => {
  it('three/core/render/DOM içe aktarmaz, renk sabiti yok', () => {
    const src = readFileSync(fileURLToPath(new URL('../../../src/ui/edit/edit-geometry.js', import.meta.url)), 'utf8');
    expect(src).not.toMatch(/^\s*import\s/m);
    expect(src).not.toMatch(/\b(document|window)\b/);
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
  });
});

describe('activeAspect (F20b2, yüzey içeriği görünümü)', () => {
  it('içerik kipinde yüzey en-boyu; kip yok ya da geçersiz yüzey en-boyunda çıktı en-boyu', () => {
    expect(activeAspect(A169, 's1', 1)).toBe(1);
    expect(activeAspect(A169, null, 1)).toBe(A169);
    expect(activeAspect(A169, undefined, 1)).toBe(A169);
    expect(activeAspect(A169, 's1', null)).toBe(A169);
    expect(activeAspect(A169, 's1', 0)).toBe(A169);
    expect(activeAspect(A169, 's1', NaN)).toBe(A169);
  });
  it('yüzey en-boyuyla oturan çerçevede dünya ⇄ ekran gidiş-dönüş tutar ve dikey [-1,1] korunur', () => {
    const box = { w: 800, h: 450 };
    const f = frameRect(box, 1); // kare yüzey: 450x450 ortada
    expect(f.w).toBeCloseTo(450);
    expect(f.h).toBeCloseTo(450);
    expect(screenToWorld({ x: f.x, y: f.y }, f, 1)).toEqual({ x: -1, y: 1 }); // sol-üst = (-aspect, 1)
    const p = worldToScreen({ x: 0.4, y: -0.3 }, f, 1);
    const w = screenToWorld(p, f, 1);
    expect(w.x).toBeCloseTo(0.4);
    expect(w.y).toBeCloseTo(-0.3);
  });
});
