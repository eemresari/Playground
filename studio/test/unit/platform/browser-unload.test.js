// F9 T40 · K72: tarayıcıda kirli projede beforeunload iptal edilir, temizde edilmez.
import { describe, it, expect, vi } from 'vitest';
import { bindUnloadGuard } from '../../../src/platform/browser.js';

function fakeTarget() {
  const handlers = new Map();
  return {
    addEventListener: (type, fn) => handlers.set(type, fn),
    removeEventListener: (type, fn) => handlers.get(type) === fn && handlers.delete(type),
    fire(type) {
      const e = { preventDefault: vi.fn(), returnValue: undefined };
      handlers.get(type)?.(e);
      return e;
    },
    has: (type) => handlers.has(type),
  };
}

describe('bindUnloadGuard (K72)', () => {
  it('kirliyse preventDefault + returnValue', () => {
    const t = fakeTarget();
    bindUnloadGuard(t, () => true);
    const e = t.fire('beforeunload');
    expect(e.preventDefault).toHaveBeenCalledOnce();
    expect(e.returnValue).toBe('');
  });

  it('temizse dokunmaz', () => {
    const t = fakeTarget();
    bindUnloadGuard(t, () => false);
    const e = t.fire('beforeunload');
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(e.returnValue).toBeUndefined();
  });


});
