// edit-model.test.js: Düzenle görünümü saf modeli (F9b-3a; K130, K131, K133, K135, K137).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { nodeBounds, inSurfaceView, hitTest, movePatch, rotatePatch, rotateHandlePoint, wrapDeg, DEFAULT_THICKNESS } from '../../../src/ui/edit/edit-model.js';

const shape = { manifest: { edit: { pos: ['x', 'y'], rotation: 'rotation', size: { w: 'width', h: 'height' } } } };
const line = { manifest: { edit: { pos: ['x', 'y'], rotation: 'rotation', size: { w: 'length' } } } };
const plain = { manifest: {} };
const D = Math.PI / 180;

describe('nodeBounds (K130)', () => {
  it('edit yoksa null', () => expect(nodeBounds(plain, { width: 1, height: 1 }, { w: 1, h: 1 })).toBeNull());
  it('{w} kalınlıkla', () => {
    expect(nodeBounds(line, { length: 1 })).toEqual({ w: 1, h: DEFAULT_THICKNESS });
    expect(nodeBounds(line, { length: 1 }, undefined, undefined, { thickness: 0.1 })).toEqual({ w: 1, h: 0.1 });
  });
});

describe('hitTest (K131)', () => {
  const A = { id: 'a', center: { x: 0, y: 0 }, bounds: { w: 1, h: 1 }, rot: 0 };
  const B = { id: 'b', center: { x: 0.2, y: 0 }, bounds: { w: 1, h: 1 }, rot: 0 };
  it('üst dışta kalırsa alttaki', () => expect(hitTest([A, B], { x: -0.4, y: 0 }, 0)).toBe('a'));
});

describe('movePatch (K133, K135)', () => {
  const specs = { x: { min: -3, max: 3 }, y: { min: -1.5, max: 1.5 } };
  it('aralığa kıskaç', () => {
    expect(movePatch(shape, {}, { x: 2.9, y: 1.4 }, { x: 1, y: 1 }, specs)).toEqual({ x: 3, y: 1.5 });
    expect(movePatch(shape, {}, { x: -2.9, y: -1.4 }, { x: -1, y: -1 }, specs)).toEqual({ x: -3, y: -1.5 });
  });
});

describe('rotatePatch (F19a K1)', () => {
  const C = { x: 0, y: 0 };
  const at = (deg, r = 1) => ({ x: r * Math.cos(deg * D), y: r * Math.sin(deg * D) });
  const rot = (startDeg, from, to, o) => rotatePatch(shape, { center: C, startPoint: at(from), deg: startDeg }, at(to), o);
  it('imleç sağ/üst/sol: fark ±0,01°, pozitif = saat yönünün tersi', () => {
    expect(rot(0, 0, 90).rotation).toBeCloseTo(90, 2);
    expect(rot(0, 90, 0).rotation).toBeCloseTo(-90, 2);
    expect(rot(0, 0, 180).rotation).toBeCloseTo(180, 2);
    expect(rot(10, 90, 135).rotation).toBeCloseTo(55, 2);
  });
  it('zıplama yok: imleç başlangıçta ise mevcut derece', () => {
    expect(rot(33, 70, 70).rotation).toBeCloseTo(33, 6);
  });
  it('merkezden uzaklık sonucu etkilemez', () => {
    expect(rotatePatch(shape, { center: { x: 1, y: 1 }, startPoint: { x: 3, y: 1 }, deg: 0 }, { x: 1, y: 1.3 }).rotation).toBeCloseTo(90, 2);
  });
  it('[-180,180] sarma', () => {
    expect(rot(170, 0, 11).rotation).toBeCloseTo(-179, 2);
    expect(rot(-170, 0, -11).rotation).toBeCloseTo(179, 2);
    expect(wrapDeg(181)).toBeCloseTo(-179, 9);
    expect(wrapDeg(180)).toBe(180);
    expect(Math.abs(wrapDeg(540))).toBe(180);
  });
  it('Shift: 15° katı (config), snapDeg geçersiz kılınır', () => {
    expect(rot(0, 0, 38, { shift: true }).rotation).toBe(45);
    expect(rot(0, 0, 37, { shift: true }).rotation).toBe(30);
    expect(rot(0, 0, 38, { shift: true, snapDeg: 10 }).rotation).toBe(40);
    expect(rot(0, 0, 0.2, { shift: true }).rotation).toBe(0);
    expect(Object.is(rot(0, 0, -1, { shift: true }).rotation, 0)).toBe(true);
  });
  it('spec min/max kıskacı', () => {
    expect(rot(0, 0, 90, { spec: { min: -45, max: 45 } }).rotation).toBe(45);
  });
  it('bağlı parametre → null; edit.rotation yok → null; merkezde → null', () => {
    expect(rot(0, 0, 90, { locked: new Set(['rotation']) })).toBeNull();
    expect(rot(0, 0, 90, { locked: true })).toBeNull();
    expect(rot(0, 0, 90, { locked: new Set(['x']) })).not.toBeNull();
    expect(rotatePatch(plain, { center: C, startPoint: at(0), deg: 0 }, at(90))).toBeNull();
    expect(rotatePatch(shape, { center: C, startPoint: at(0), deg: 0 }, C)).toBeNull();
  });
});

describe('rotateHandlePoint (F19a K2)', () => {
  const B = { w: 2, h: 1 };
  const P = (rotDeg, c = { x: 0.5, y: -0.25 }) => rotateHandlePoint(c, B, rotDeg * D, 0.1);
  it('rot 0: üst kenar ortasının 0,1 üstü', () => {
    const p = P(0);
    expect(p.x).toBeCloseTo(0.5, 6);
    expect(p.y).toBeCloseTo(-0.25 + 0.5 + 0.1, 6);
  });
  it('rot 90: döndürülmüş yukarı = -x', () => {
    const p = P(90);
    expect(p.x).toBeCloseTo(0.5 - 0.6, 6);
    expect(p.y).toBeCloseTo(-0.25, 6);
  });
  it('rot 45: merkezden 0,6 uzaklıkta, yukarı ekseni yönünde', () => {
    const p = P(45);
    expect(p.x).toBeCloseTo(0.5 - 0.6 * Math.SQRT1_2, 6);
    expect(p.y).toBeCloseTo(-0.25 + 0.6 * Math.SQRT1_2, 6);
    expect(Math.hypot(p.x - 0.5, p.y + 0.25)).toBeCloseTo(0.6, 6);
  });
});

describe('yapı (K137)', () => {
  it('three/core/render/DOM içe aktarmaz', () => {
    const src = readFileSync(new URL('../../../src/ui/edit/edit-model.js', import.meta.url), 'utf8');
    const imports = [...src.matchAll(/^\s*import\s[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1]);
    expect(imports).toEqual(['../../config.js']);
    expect(src).not.toMatch(/\b(document|window)\./);
  });
});

describe('inSurfaceView (F20b2)', () => {
  it('içerik yüzeyi yoksa süzme yok; varsa yalnız o yüzeyin nesneleri', () => {
    expect(inSurfaceView({ surface: 's1' }, null)).toBe(true);
    expect(inSurfaceView({}, undefined)).toBe(true);
    expect(inSurfaceView({ surface: 's1' }, 's1')).toBe(true);
    expect(inSurfaceView({ surface: 's2' }, 's1')).toBe(false);
    expect(inSurfaceView({ surface: null }, 's1')).toBe(false);
    expect(inSurfaceView({}, 's1')).toBe(false);
  });
});
