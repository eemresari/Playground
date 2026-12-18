// pacer.js: render kare hızı sınırı (120/144/60/60,5 Hz rAF, duraklama, kapalı).
import { describe, expect, it } from 'vitest';
import { createFramePacer } from '../../../src/core/render/pacer.js';
import { config } from '../../../src/config.js';

/** `hz` rAF'ı `sec` saniye sürer, çizilen kare sayısı / saniye. */
function rate(pacer, hz, sec = 2, t0 = 1000) {
  let n = 0;
  const frames = Math.round(hz * sec);
  for (let i = 0; i < frames; i++) if (pacer.tick(t0 + (i * 1000) / hz)) n++;
  return n / sec;
}

describe('createFramePacer', () => {
  const cfg = { maxFps: 60, paceSlackMs: 2 };
  it('config varsayılanı 60', () => {
    expect(config.render.maxFps).toBe(60);
  });
  it('120 Hz → 60, 60 Hz → 60, 60,5 Hz → atlama yok, 144 Hz → ~60', () => {
    expect(rate(createFramePacer(cfg), 120)).toBe(60);
    expect(rate(createFramePacer(cfg), 60)).toBe(60);
    expect(rate(createFramePacer(cfg), 60.5)).toBe(60.5);
    const r144 = rate(createFramePacer(cfg), 144);
    expect(r144).toBeGreaterThanOrEqual(55);
    expect(r144).toBeLessThanOrEqual(62);
  });
  it('120 Hz titremeli rAF (±1 ms) yine 60', () => {
    const p = createFramePacer(cfg);
    let n = 0;
    for (let i = 0; i < 240; i++) if (p.tick(1000 + i * (1000 / 120) + (i % 2 ? 0.9 : -0.9))) n++;
    expect(n).toBe(120);
  });
  it('uzun duraklamadan sonra kare patlaması yok', () => {
    const p = createFramePacer(cfg);
    p.tick(1000);
    expect(p.tick(1500)).toBe(true); // 500 ms duraklama
    expect(p.tick(1508.3)).toBe(false);
    expect(p.tick(1516.7)).toBe(true);
  });
  it('maxFps 0 → her rAF çizilir; reset ilk kareyi çizer', () => {
    expect(rate(createFramePacer({ maxFps: 0 }), 120)).toBe(120);
    const p = createFramePacer(cfg);
    p.tick(1000);
    p.reset();
    expect(p.tick(1001)).toBe(true);
  });
});
