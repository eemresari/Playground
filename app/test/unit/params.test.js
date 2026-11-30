import { describe, it, expect } from 'vitest';
import { getPath, setPath, assignDeep, clone } from '../../src/engine/params.js';

describe('params', () => {
  it('U-PAR-1 getPath: iç içe ve eksik yol → undefined', () => {
    const o = { a: { b: { c: 7 } }, z: 0, n: null };
    expect(getPath(o, 'a.b.c')).toBe(7);
    expect(getPath(o, 'z')).toBe(0);
    expect(getPath(o, 'a.b.x')).toBeUndefined();
    expect(getPath(o, 'x.y.z')).toBeUndefined();
    expect(getPath(o, 'n.k')).toBeUndefined(); // null ara düğüm
  });

  it('U-PAR-2 setPath: iç içe yola yazar, kardeşleri korur', () => {
    const o = { a: { b: { c: 1, d: 2 } } };
    setPath(o, 'a.b.c', 9);
    expect(o.a.b).toEqual({ c: 9, d: 2 });
    setPath(o, 'top', 'x');
    expect(o.top).toBe('x');
  });

  it('U-PAR-3 assignDeep: tür uyuşmazlığını atlar', () => {
    const t = { n: 1, s: 'a', b: true, o: { k: 2 } };
    assignDeep(t, { n: '5', s: 3, b: 0, o: 'x' });
    expect(t).toEqual({ n: 1, s: 'a', b: true, o: { k: 2 } });
    assignDeep(t, { n: 5, s: 'z', b: false });
    expect(t).toEqual({ n: 5, s: 'z', b: false, o: { k: 2 } });
  });

  it('U-PAR-4 assignDeep: bilinmeyen anahtarı yok sayar', () => {
    const t = { a: 1 };
    assignDeep(t, { a: 2, yeni: 3, baska: { x: 1 } });
    expect(t).toEqual({ a: 2 });
    expect('yeni' in t).toBe(false);
  });

  it('U-PAR-5 assignDeep: iç içe nesneyi yerinde günceller (referans korunur)', () => {
    const inner = { x: 1, y: 2 };
    const arr = [1, 2];
    const t = { inner, arr };
    const ret = assignDeep(t, { inner: { x: 10 }, arr: [5, 6] });
    expect(ret).toBe(t);
    expect(t.inner).toBe(inner);
    expect(t.arr).toBe(arr);
    expect(inner).toEqual({ x: 10, y: 2 }); // y src'te yok: korunur
    expect(arr).toEqual([5, 6]);
  });

  it('U-PAR-6 assignDeep: diziler kısa/uzun, nesne elemanları', () => {
    const t = { a: [1, 2, 3], b: [1, 2], o: [{ p: 1, q: 2 }, { p: 3, q: 4 }], d: [1, 2] };
    assignDeep(t, { a: [9], b: [7, 8, 9, 10], o: [{ p: 5 }], d: 'dizi değil' });
    expect(t.a).toEqual([9, 2, 3]); // kısa src: kalan elemanlar korunur
    expect(t.b).toEqual([7, 8]); // uzun src: hedef uzunluğu aşılmaz
    expect(t.b).toHaveLength(2);
    expect(t.o).toEqual([{ p: 5, q: 2 }, { p: 3, q: 4 }]); // nesne elemanı yerinde, kısmi
    expect(t.d).toEqual([1, 2]); // dizi olmayan src atlanır
    const t2 = { a: [1, 2] };
    assignDeep(t2, { a: ['x', 5] }); // eleman türü uyuşmazlığı atlanır
    expect(t2.a).toEqual([1, 5]);
  });

  it('U-PAR-7 assignDeep: src null/undefined/ilkel → target aynen', () => {
    const t = { a: 1, o: { b: 2 } };
    const snap = structuredClone(t);
    expect(assignDeep(t, null)).toBe(t);
    expect(assignDeep(t, undefined)).toBe(t);
    expect(assignDeep(t, 5)).toBe(t);
    expect(assignDeep(t, 'str')).toBe(t);
    expect(t).toEqual(snap);
  });

  it('U-PAR-8 clone: derin kopya', () => {
    const o = { a: { b: [1, { c: 2 }] }, d: 'x' };
    const c = clone(o);
    expect(c).toEqual(o);
    expect(c).not.toBe(o);
    expect(c.a).not.toBe(o.a);
    expect(c.a.b).not.toBe(o.a.b);
    expect(c.a.b[1]).not.toBe(o.a.b[1]);
    c.a.b[1].c = 99;
    expect(o.a.b[1].c).toBe(2);
  });
});
