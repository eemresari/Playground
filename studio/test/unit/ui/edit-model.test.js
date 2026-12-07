// edit-model.test.js: Düzenle görünümü saf modeli (F9b-3a; K130, K131, K133, K135, K137).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { nodeBounds, hitTest, movePatch, DEFAULT_THICKNESS } from '../../../src/ui/edit/edit-model.js';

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

describe('yapı (K137)', () => {
  it('three/core/render/DOM içe aktarmaz', () => {
    const src = readFileSync(new URL('../../../src/ui/edit/edit-model.js', import.meta.url), 'utf8');
    const imports = [...src.matchAll(/^\s*import\s[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1]);
    expect(imports).toEqual(['../../config.js']);
    expect(src).not.toMatch(/\b(document|window)\./);
  });
});
