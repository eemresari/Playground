// testHooks.js (F8 T9a): sentetik gövde fabrikası, maskStats, kanca bağlaması. Gerçek Mask + config; GPU/DOM yok.
import { describe, it, expect, vi } from 'vitest';
import { createSyntheticBody, maskStats, installTestHooks } from '../../src/testHooks.js';
import { createMask } from '../../src/core/inputs/mask.js';
import { config } from '../../src/config.js';

const SIZE = config.mask.testSize;
function make() {
  let t = 1000;
  const now = () => t;
  const mask = createMask(config.mask, { now });
  const onChange = vi.fn();
  const syn = createSyntheticBody({ config, mask, now, onChange });
  return { syn, mask, onChange, advance: (ms) => (t += ms) };
}

describe('createSyntheticBody', () => {
  it('U-SYN-1 set(true): maske dolar (bbox, kapsama), kare ve elips üretilir, onChange(true)', () => {
    const { syn, mask, onChange } = make();
    syn.set(true);
    expect(syn.active).toBe(true);
    expect(onChange).toHaveBeenCalledWith(true);
    expect(mask.width).toBe(SIZE.width);
    expect(mask.bbox.empty).toBe(false);
    const st = maskStats(mask, config.mask.bboxThreshold);
    expect(st.coverage).toBeGreaterThan(0.05);
    expect(st.coverage).toBeLessThan(0.6);
    expect(syn.camAspect()).toBeCloseTo(SIZE.width / SIZE.height, 12);
    expect(syn.frame()).toMatchObject({ width: SIZE.width, height: SIZE.height });
  });

  it('U-SYN-3 set(null): maske anında boşalır (bbox.empty, kapsama 0), onChange(false); ikinci kapatma etkisiz', () => {
    const { syn, mask, onChange } = make();
    syn.set(true);
    syn.set(null);
    expect(syn.active).toBe(false);
    expect(mask.bbox.empty).toBe(true);
    expect(maskStats(mask, config.mask.bboxThreshold).coverage).toBe(0);
    expect(onChange).toHaveBeenLastCalledWith(false);
    syn.set(null);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

});


describe('maskStats F21', () => {
  it('F21-L3 maskStats.sizeVersion: boyut değişince artar, aynı boyutta sabit', () => {
    const { syn, mask } = make();
    syn.set(true);
    const a = maskStats(mask, config.mask.bboxThreshold).sizeVersion;
    expect(a).toBe(mask.sizeVersion);
    mask.update(new Float32Array(16).fill(0.5), 4, 4);
    const b = maskStats(mask, config.mask.bboxThreshold).sizeVersion;
    expect(b).toBeGreaterThan(a);
    mask.update(new Float32Array(16).fill(0.6), 4, 4);
    expect(maskStats(mask, config.mask.bboxThreshold).sizeVersion).toBe(b);
  });
});

describe('installTestHooks surfaces (F20a2 Y9)', () => {
  it('U-SURF-HOOK: add/update/assign store komutlarına, testPattern/stats/frameMs yüzey modülüne gider; reddedilen komut atar', () => {
    const dispatch = vi.fn((c) => (c.type === 'surface.add' ? { ok: true, id: 's1' } : c.id === 'bad' ? { ok: false } : { ok: true }));
    const sf = { setTestPattern: vi.fn(), stats: vi.fn(() => ({ active: 1, targets: 1, skippedFx: 0, builds: 1 })) };
    const h = installTestHooks({
      store: { dispatch, state: {} },
      renderer: { test: {}, surfaces: sf, lastFrameMs: 3.5, frames: 0 },
      bridge: {},
      audio: {},
    });
    expect(h.surfaces.add({ name: 'A' })).toBe('s1');
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'surface.add', name: 'A' });
    h.surfaces.update('s1', { opacity: 0.5 });
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'surface.update', id: 's1', patch: { opacity: 0.5 } });
    h.surfaces.assign('n1', 's1');
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'node.setSurface', id: 'n1', surface: 's1' });
    h.surfaces.assign('n1', null);
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'node.setSurface', id: 'n1', surface: null });
    h.surfaces.testPattern('all');
    expect(sf.setTestPattern).toHaveBeenLastCalledWith('all');
    expect(h.surfaces.stats()).toEqual({ active: 1, targets: 1, skippedFx: 0, builds: 1 });
    expect(h.surfaces.frameMs()).toBe(3.5);
    expect(() => h.surfaces.update('bad', {})).toThrow(/reddedildi/);
  });
});
