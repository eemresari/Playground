// edit-model.test.js: Düzenle görünümü saf modeli (F9b-3a; K130, K131, K133, K135, K137).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { nodeBounds, nodeCorners, hitTest, movePatch, lockedKeys, DEFAULT_THICKNESS } from '../../../src/ui/edit/edit-model.js';

const shape = { manifest: { edit: { pos: ['x', 'y'], rotation: 'rotation', size: { w: 'width', h: 'height' } } } };
const image = { manifest: { edit: { pos: ['x', 'y'], rotation: 'rotation', size: { h: 'height' } } } };
const text = { manifest: { edit: { pos: ['x', 'y'], rotation: 'rotation', size: { s: 'size' } } } };
const line = { manifest: { edit: { pos: ['x', 'y'], rotation: 'rotation', size: { w: 'length' } } } };
const plain = { manifest: {} };
const D = Math.PI / 180;

describe('nodeBounds (K130)', () => {
  it('edit yoksa null', () => expect(nodeBounds(plain, { width: 1, height: 1 }, { w: 1, h: 1 })).toBeNull());
  it('{w,h} params', () => expect(nodeBounds(shape, { width: 0.5, height: 0.25 })).toEqual({ w: 0.5, h: 0.25 }));
  it('bounds() önceliklidir', () => expect(nodeBounds(shape, { width: 1, height: 1 }, { w: 2, h: 3 })).toEqual({ w: 2, h: 3 }));
  it('geçersiz bounds() size ye düşer', () => {
    expect(nodeBounds(shape, { width: 1, height: 2 }, { w: NaN, h: 1 })).toEqual({ w: 1, h: 2 });
    expect(nodeBounds(shape, { width: 1, height: 2 }, { w: 0, h: 1 })).toEqual({ w: 1, h: 2 });
  });
  it('{s} kare', () => expect(nodeBounds(text, { size: 0.3 })).toEqual({ w: 0.3, h: 0.3 }));
  it('{h} yalnız: bounds() yoksa null, varsa onu kullanır', () => {
    expect(nodeBounds(image, { height: 0.5 })).toBeNull();
    expect(nodeBounds(image, { height: 0.5 }, { w: 0.8, h: 0.5 })).toEqual({ w: 0.8, h: 0.5 });
  });
  it('{w} kalınlıkla', () => {
    expect(nodeBounds(line, { length: 1 })).toEqual({ w: 1, h: DEFAULT_THICKNESS });
    expect(nodeBounds(line, { length: 1 }, undefined, undefined, { thickness: 0.1 })).toEqual({ w: 1, h: 0.1 });
  });
  it('devre dışı ya da hazır olmayan null', () => {
    expect(nodeBounds(shape, { width: 1, height: 1 }, null, { enabled: false })).toBeNull();
    expect(nodeBounds(shape, { width: 1, height: 1 }, null, { enabled: true, status: 'loading' })).toBeNull();
    expect(nodeBounds(shape, { width: 1, height: 1 }, null, { enabled: true, status: 'ready' })).toEqual({ w: 1, h: 1 });
  });
});

describe('nodeCorners', () => {
  it('döndürmesiz: nw, ne, se, sw', () => {
    expect(nodeCorners({ x: 1, y: 2 }, { w: 2, h: 4 }, 0)).toEqual([{ x: 0, y: 4 }, { x: 2, y: 4 }, { x: 2, y: 0 }, { x: 0, y: 0 }]);
  });
  it('90 derece döndürme', () => {
    const [nw] = nodeCorners({ x: 0, y: 0 }, { w: 2, h: 4 }, 90 * D);
    expect(nw.x).toBeCloseTo(-2, 9);
    expect(nw.y).toBeCloseTo(-1, 9);
  });
});

describe('hitTest (K131)', () => {
  const A = { id: 'a', center: { x: 0, y: 0 }, bounds: { w: 1, h: 1 }, rot: 0 };
  const B = { id: 'b', center: { x: 0.2, y: 0 }, bounds: { w: 1, h: 1 }, rot: 0 };
  it('üstteki (sonraki) kazanır', () => expect(hitTest([A, B], { x: 0.1, y: 0 }, 0)).toBe('b'));
  it('üst dışta kalırsa alttaki', () => expect(hitTest([A, B], { x: -0.4, y: 0 }, 0)).toBe('a'));
  it('boş null', () => {
    expect(hitTest([A, B], { x: 5, y: 5 }, 0)).toBeNull();
    expect(hitTest([], { x: 0, y: 0 }, 0)).toBeNull();
  });
  it('slop payı', () => {
    expect(hitTest([A], { x: 0.53, y: 0 }, 0)).toBeNull();
    expect(hitTest([A], { x: 0.53, y: 0 }, 0.05)).toBe('a');
  });
  it('45 derece: iç isabet, köşe dışı ıska', () => {
    const R = { id: 'r', center: { x: 0, y: 0 }, bounds: { w: 1, h: 1 }, rot: 45 * D };
    expect(hitTest([R], { x: 0.6, y: 0 }, 0)).toBe('r'); // elmas köşesi (yarı köşegen 0,707)
    expect(hitTest([R], { x: 0.45, y: 0.45 }, 0)).toBeNull(); // kareydi içeride, elmasta dışarıda
  });
  it('döndürmesiz bu nokta isabet olurdu (kontrol)', () => expect(hitTest([A], { x: 0.45, y: 0.45 }, 0)).toBe('a'));
});

describe('movePatch (K133, K135)', () => {
  const specs = { x: { min: -3, max: 3 }, y: { min: -1.5, max: 1.5 } };
  it('başlangıç + delta', () => {
    expect(movePatch(shape, {}, { x: 0.1, y: 0.2 }, { x: 0.3, y: -0.1 }, specs)).toEqual({ x: expect.closeTo(0.4, 9), y: expect.closeTo(0.1, 9) });
  });
  it('aralığa kıskaç', () => {
    expect(movePatch(shape, {}, { x: 2.9, y: 1.4 }, { x: 1, y: 1 }, specs)).toEqual({ x: 3, y: 1.5 });
    expect(movePatch(shape, {}, { x: -2.9, y: -1.4 }, { x: -1, y: -1 }, specs)).toEqual({ x: -3, y: -1.5 });
  });
  it('kilitli anahtar yamaya girmez', () => {
    expect(movePatch(shape, {}, { x: 0, y: 0 }, { x: 1, y: 1 }, specs, new Set(['x']))).toEqual({ y: 1 });
    expect(movePatch(shape, {}, { x: 0, y: 0 }, { x: 1, y: 1 }, specs, new Set(['x', 'y']))).toEqual({});
  });
  it('edit yoksa boş; dizi başlangıç; sonsuz delta atlanır', () => {
    expect(movePatch(plain, {}, { x: 0, y: 0 }, { x: 1, y: 1 }, specs)).toEqual({});
    expect(movePatch(shape, {}, [0.5, 0.5], { x: 0.5, y: 0 }, specs)).toEqual({ x: 1, y: 0.5 });
    expect(movePatch(shape, { x: 0, y: 0 }, null, { x: NaN, y: 1 }, specs)).toEqual({ y: 1 });
  });
  it('özel pos anahtarları', () => {
    const e = { manifest: { edit: { pos: ['cx', 'cy'] } } };
    expect(movePatch(e, {}, { x: 0, y: 0 }, { x: 1, y: 2 }, {})).toEqual({ cx: 1, cy: 2 });
  });
});

describe('lockedKeys (K135)', () => {
  const state = {
    connections: {
      c1: { from: { node: 'lfo', output: 'value' }, to: { node: 'n1', param: 'x' } },
      c2: { from: { node: 'lfo', output: 'value' }, to: { node: 'n2', param: 'y' } },
      c3: { from: { node: 'lfo', output: 'value' }, to: { node: 'n1', param: 'width' } },
    },
  };
  it('yalnız o düğümün bağlı anahtarları', () => {
    expect([...lockedKeys(state, 'n1')].sort()).toEqual(['width', 'x']);
    expect(lockedKeys(state, 'yok').size).toBe(0);
    expect(lockedKeys({}, 'n1').size).toBe(0);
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
