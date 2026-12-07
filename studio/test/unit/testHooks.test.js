// testHooks.js (F8 T9a): sentetik gövde fabrikası, maskStats, kanca bağlaması. Gerçek Mask + config; GPU/DOM yok.
import { describe, it, expect, vi } from 'vitest';
import { createSyntheticBody, maskStats } from '../../src/testHooks.js';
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

