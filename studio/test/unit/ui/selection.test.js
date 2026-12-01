// selection.test.js: F6 T2 seçim (ui/selection.js, saf + abonelik). Sahte store ile.
import { describe, it, expect, vi } from 'vitest';
import { createSelection, reconcileSelection } from '../../../src/ui/selection.js';

function fakeStore(nodes = {}) {
  const subs = new Set();
  const store = {
    state: { nodes },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    emit(nodes2, origin = 'dispatch') {
      store.state = { nodes: nodes2 };
      for (const fn of [...subs]) fn({ state: store.state, origin });
    },
    get subscribers() {
      return subs.size;
    },
  };
  return store;
}

describe('reconcileSelection', () => {
  it('düğüm varsa aynı kimlik, yoksa null', () => {
    const state = { nodes: { a: {}, b: {} } };
    expect(reconcileSelection('a', state)).toBe('a');
    expect(reconcileSelection('x', state)).toBeNull();
    expect(reconcileSelection(null, state)).toBeNull();
    expect(reconcileSelection(undefined, state)).toBeNull();
    expect(reconcileSelection('toString', state)).toBeNull(); // prototip anahtarı düğüm değildir
  });
});

describe('createSelection', () => {
  it('başta null; set/get; değişince aboneler bir kez çağrılır', () => {
    const store = fakeStore({ a: {}, b: {} });
    const sel = createSelection({ store });
    const fn = vi.fn();
    sel.subscribe(fn);
    expect(sel.get()).toBeNull();
    expect(sel.set('a')).toBe(true);
    expect(sel.get()).toBe('a');
    expect(sel.set('a')).toBe(false); // aynı → bildirim yok
    sel.set('b');
    sel.set(null);
    expect(fn.mock.calls.map((c) => c[0])).toEqual(['a', 'b', null]);
  });

  it('store\'da olmayan kimlik null sayılır', () => {
    const sel = createSelection({ store: fakeStore({ a: {} }) });
    sel.set('a');
    expect(sel.set('yok')).toBe(true);
    expect(sel.get()).toBeNull();
  });

  it('seçili düğüm silinince (ya da ekleme geri alınınca, proje yüklenince) seçim null', () => {
    const store = fakeStore({ a: {}, b: {} });
    const sel = createSelection({ store });
    const fn = vi.fn();
    sel.subscribe(fn);
    sel.set('a');
    store.emit({ a: {}, b: {}, c: {} }); // başka değişiklik: seçim korunur
    expect(sel.get()).toBe('a');
    store.emit({ b: {}, c: {} });
    expect(sel.get()).toBeNull();
    sel.set('b');
    store.emit({ x: {} }, 'load');
    expect(sel.get()).toBeNull();
    expect(fn.mock.calls.map((c) => c[0])).toEqual(['a', null, 'b', null]);
  });

  it('abonelik kaldırılır; hata veren abone diğerlerini durdurmaz; dispose store aboneliğini bırakır', () => {
    const store = fakeStore({ a: {} });
    const sel = createSelection({ store });
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const bad = vi.fn(() => {
      throw new Error('x');
    });
    const good = vi.fn();
    const offBad = sel.subscribe(bad);
    sel.subscribe(good);
    sel.set('a');
    expect(good).toHaveBeenCalledWith('a');
    expect(err).toHaveBeenCalledTimes(1);
    offBad();
    sel.set(null);
    expect(bad).toHaveBeenCalledTimes(1);
    expect(store.subscribers).toBe(1);
    sel.dispose();
    expect(store.subscribers).toBe(0);
    err.mockRestore();
  });
});
