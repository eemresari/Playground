// F9b-3b T74a: resizePatch / dropParams (K139)
import { describe, it, expect } from 'vitest';
import { HANDLE_SIGN, nodeCorners, resizePatch, dropParams } from '../../../src/ui/edit/edit-model.js';

const HANDLES = ['nw', 'ne', 'se', 'sw'];
const opp = (h) => HANDLES[(HANDLES.indexOf(h) + 2) % 4];
const POS = ['x', 'y'];
const shapeEntry = { manifest: { edit: { pos: POS, rotation: 'rotation', size: { w: 'width', h: 'height' } } } };

const corner = (center, b, rot, h) => nodeCorners(center, b, rot)[HANDLES.indexOf(h)];
const near = (a, b, d = 6) => { expect(a.x).toBeCloseTo(b.x, d); expect(a.y).toBeCloseTo(b.y, d); };

const shapeStart = (rot = 0, extra = {}) => ({
  center: { x: 0.3, y: -0.2 }, bounds: { w: 0.6, h: 0.4 }, rot,
  params: { width: 0.6, height: 0.4 }, ...extra,
});
const shapeNew = (patch, rot) => ({ center: { x: patch.x, y: patch.y }, b: { w: patch.width, h: patch.height }, rot });
const drag = (start, h, d) => {
  const c = corner(start.center, start.bounds, start.rot ?? 0, h);
  return { x: c.x + d.x, y: c.y + d.y };
};

describe('K139 resizePatch', () => {
  it('K139-1 döndürmesiz: karşı köşe sabit, width/height doğru (4 tutamaç)', () => {
    for (const h of HANDLES) {
      const st = shapeStart();
      const [sx, sy] = HANDLE_SIGN[h];
      const p = resizePatch(shapeEntry, st, h, drag(st, h, { x: sx * 0.2, y: sy * 0.1 }), {});
      expect(p.width).toBeCloseTo(0.8, 6);
      expect(p.height).toBeCloseTo(0.5, 6);
      const n = shapeNew(p, 0);
      near(corner(n.center, n.b, 0, opp(h)), corner(st.center, st.bounds, 0, opp(h)));
      near(corner(n.center, n.b, 0, h), drag(st, h, { x: sx * 0.2, y: sy * 0.1 }));
    }
  });

});

describe('resizePatch kayan nokta kıskacı (inceleme bulgusu)', () => {
  it('kıskaçlanan boyut spec sınırının dışına (1 ulp) düşmez: {w,h}, {s}, {w}', () => {
    const shape = { manifest: { edit: { pos: ['x', 'y'], rotation: 'rotation', size: { w: 'width', h: 'height' } } } };
    const text = { manifest: { edit: { pos: ['x', 'y'], rotation: 'rotation', size: { s: 'size' } } } };
    const line = { manifest: { edit: { pos: ['x', 'y'], rotation: 'rotation', size: { w: 'length' } } } };
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 400; i++) {
      const p = 0.05 + rnd() * 2;
      const min = 0.001 + rnd() * 0.04;
      const max = 2.1 + rnd() * 3;
      const spec = { min, max };
      const start = { center: { x: 0, y: 0 }, bounds: { w: p, h: p }, rot: 0, params: { x: 0, y: 0, width: p, height: p, size: p, length: p } };
      const specs = { width: spec, height: spec, size: spec, length: spec };
      for (const [entry, keys] of [[shape, ['width', 'height']], [text, ['size']], [line, ['length']]]) {
        const small = resizePatch(entry, start, 'se', { x: -50, y: 50 }, specs); // karşı köşeyi geç → min
        const big = resizePatch(entry, start, 'se', { x: 50, y: -50 }, specs); // → max
        for (const k of keys) {
          expect(small[k]).toBeGreaterThanOrEqual(min);
          expect(big[k]).toBeLessThanOrEqual(max);
        }
      }
    }
  });
});
