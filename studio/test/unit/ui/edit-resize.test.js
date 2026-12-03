// F9b-3b T74a: resizePatch / dropParams (K139)
import { describe, it, expect } from 'vitest';
import { HANDLE_SIGN, nodeCorners, resizePatch, dropParams } from '../../../src/ui/edit/edit-model.js';

const HANDLES = ['nw', 'ne', 'se', 'sw'];
const opp = (h) => HANDLES[(HANDLES.indexOf(h) + 2) % 4];
const POS = ['x', 'y'];
const shapeEntry = { manifest: { edit: { pos: POS, rotation: 'rotation', size: { w: 'width', h: 'height' } } } };
const imageEntry = { manifest: { edit: { pos: POS, size: { h: 'height' } } } };
const textEntry = { manifest: { edit: { pos: POS, size: { s: 'size' } } } };
const lineEntry = { manifest: { edit: { pos: POS, size: { w: 'length' } } } };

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

  it('K139-2 30° döndürülmüş: karşı köşe sabit', () => {
    const rot = Math.PI / 6;
    for (const h of HANDLES) {
      const st = shapeStart(rot);
      const p = resizePatch(shapeEntry, st, h, drag(st, h, { x: 0.13, y: -0.21 }), {});
      const n = shapeNew(p, rot);
      near(corner(n.center, n.b, rot, opp(h)), corner(st.center, st.bounds, rot, opp(h)));
    }
  });

  it('K139-3 min/max kıskacı; imleç karşı köşeyi geçince min, asla <=0', () => {
    const st = shapeStart();
    const specs = { width: { min: 0.1, max: 1 }, height: { min: 0.05, max: 0.5 } };
    const big = resizePatch(shapeEntry, st, 'se', drag(st, 'se', { x: 5, y: -5 }), specs);
    expect(big.width).toBeCloseTo(1, 9);
    expect(big.height).toBeCloseTo(0.5, 9);
    const past = resizePatch(shapeEntry, st, 'se', drag(st, 'se', { x: -5, y: 5 }), specs);
    expect(past.width).toBeCloseTo(0.1, 9);
    expect(past.height).toBeCloseTo(0.05, 9);
    const noSpec = resizePatch(shapeEntry, st, 'ne', drag(st, 'ne', { x: -5, y: -5 }), {});
    expect(noSpec.width).toBeGreaterThan(0);
    expect(noSpec.height).toBeGreaterThan(0);
  });

  it('K139-4 Shift: en-boy oranı korunur, kıskaçta da', () => {
    const st = shapeStart();
    const r0 = 0.6 / 0.4;
    const a = resizePatch(shapeEntry, st, 'ne', drag(st, 'ne', { x: 0.4, y: 0.05 }), {}, { shift: true });
    expect(a.width / a.height).toBeCloseTo(r0, 6);
    const specs = { height: { max: 0.45 } };
    const b = resizePatch(shapeEntry, st, 'ne', drag(st, 'ne', { x: 3, y: 3 }), specs, { shift: true });
    expect(b.height).toBeCloseTo(0.45, 9);
    expect(b.width / b.height).toBeCloseTo(r0, 6);
    const c = resizePatch(shapeEntry, st, 'ne', drag(st, 'ne', { x: -3, y: -3 }), { width: { min: 0.3 } }, { shift: true });
    expect(c.width / c.height).toBeCloseTo(r0, 6);
    expect(c.width).toBeGreaterThanOrEqual(0.3 - 1e-9);
  });

  it('K139-5 {h}: yalnız height değişir, ölçek W/w0 = H/h0', () => {
    const st = { center: { x: 0, y: 0 }, bounds: { w: 0.8, h: 0.5 }, rot: 0, params: { height: 0.5 } };
    const p = resizePatch(imageEntry, st, 'ne', drag(st, 'ne', { x: 0.3, y: 0.3 }), {});
    expect(Object.keys(p).sort()).toEqual(['height', 'x', 'y']);
    const k = p.height / 0.5;
    const nb = { w: 0.8 * k, h: 0.5 * k };
    near(corner({ x: p.x, y: p.y }, nb, 0, 'sw'), corner(st.center, st.bounds, 0, 'sw'));
    expect(nb.w / 0.8).toBeCloseTo(nb.h / 0.5, 9);
  });

  it('K139-6 {s}: size = p0 × k, karşı köşe sabit (bounds ≠ param birimi)', () => {
    const rot = 0.4;
    const st = { center: { x: 0.1, y: 0.2 }, bounds: { w: 1.2, h: 0.3 }, rot, params: { size: 0.2 } };
    const target = drag(st, 'nw', { x: -0.2, y: 0.1 });
    const p = resizePatch(textEntry, st, 'nw', target, {});
    const k = p.size / 0.2;
    expect(k).not.toBeCloseTo(1, 3);
    const nb = { w: 1.2 * k, h: 0.3 * k };
    near(corner({ x: p.x, y: p.y }, nb, rot, 'se'), corner(st.center, st.bounds, rot, 'se'));
  });

  it('K139-7 {w}: yalnız length, karşı kenar sabit, yükseklik değişmez', () => {
    const rot = Math.PI / 6;
    const st = { center: { x: 0, y: 0 }, bounds: { w: 0.6, h: 0.05 }, rot, params: { length: 0.6 } };
    const p = resizePatch(lineEntry, st, 'ne', drag(st, 'ne', { x: 0.2, y: 0.4 }), {});
    expect(Object.keys(p).sort()).toEqual(['length', 'x', 'y']);
    const nb = { w: p.length, h: 0.05 };
    const oldSw = corner(st.center, st.bounds, rot, 'sw');
    const oldNw = corner(st.center, st.bounds, rot, 'nw');
    near(corner({ x: p.x, y: p.y }, nb, rot, 'sw'), oldSw);
    near(corner({ x: p.x, y: p.y }, nb, rot, 'nw'), oldNw);
  });

  it('K139-8 kilitli boyut → {}; kilitli x → yamada x yok', () => {
    const st = shapeStart();
    const pt = drag(st, 'se', { x: 0.1, y: -0.1 });
    expect(resizePatch(shapeEntry, st, 'se', pt, {}, { locked: new Set(['width']) })).toEqual({});
    expect(resizePatch(shapeEntry, st, 'se', pt, {}, { locked: new Set(['height']) })).toEqual({});
    const p = resizePatch(shapeEntry, st, 'se', pt, {}, { locked: new Set(['x']) });
    expect(p).not.toHaveProperty('x');
    for (const k of ['y', 'width', 'height']) expect(p).toHaveProperty(k);
  });

  it('K139-9 offset: konum = yeni merkez − döndürülmüş ölçekli ofset', () => {
    const rot = Math.PI / 6;
    const st = shapeStart(rot, { offset: { ox: 0.1, oy: -0.05 } });
    const p = resizePatch(shapeEntry, st, 'ne', drag(st, 'ne', { x: 0.2, y: 0.3 }), {});
    const kw = p.width / 0.6;
    const kh = p.height / 0.4;
    const ox = 0.1 * kw;
    const oy = -0.05 * kh;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    // yeni merkez: karşı köşe (sw) sabit → merkez = sw + döndürülmüş (W/2, H/2)
    const sw = corner(st.center, st.bounds, rot, 'sw');
    const ncx = sw.x + (p.width / 2) * c - (p.height / 2) * s;
    const ncy = sw.y + (p.width / 2) * s + (p.height / 2) * c;
    expect(p.x).toBeCloseTo(ncx - (ox * c - oy * s), 6);
    expect(p.y).toBeCloseTo(ncy - (ox * s + oy * c), 6);
  });

  it('K139-10 geçersiz girdi → {}', () => {
    const st = shapeStart();
    const pt = { x: 1, y: 1 };
    expect(resizePatch(shapeEntry, st, 'zz', pt, {})).toEqual({});
    expect(resizePatch(shapeEntry, st, 'ne', { x: NaN, y: 0 }, {})).toEqual({});
    expect(resizePatch(shapeEntry, st, 'ne', undefined, {})).toEqual({});
    expect(resizePatch({ manifest: {} }, st, 'ne', pt, {})).toEqual({});
    expect(resizePatch(undefined, st, 'ne', pt, {})).toEqual({});
  });
});

describe('K139 dropParams', () => {
  const entry = { manifest: { edit: { pos: POS } } };
  it('çerçeve içi nokta aynen', () => {
    expect(dropParams(entry, { x: 0.5, y: -0.3 }, 16 / 9, {})).toEqual({ x: 0.5, y: -0.3 });
  });
  it('çerçeve dışı çerçeveye, sonra spec kıskacı', () => {
    expect(dropParams(entry, { x: 9, y: -9 }, 2, {})).toEqual({ x: 2, y: -1 });
    expect(dropParams(entry, { x: 9, y: 0.5 }, 2, { x: { max: 1.5 } })).toEqual({ x: 1.5, y: 0.5 });
  });
  it('edit yok / NaN → {}', () => {
    expect(dropParams({ manifest: {} }, { x: 0, y: 0 }, 1, {})).toEqual({});
    expect(dropParams(entry, { x: NaN, y: 0 }, 1, {})).toEqual({});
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
