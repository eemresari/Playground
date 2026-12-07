// latency.js: gecikme ölçümü, sahte probe + sahte desenle (T10).
import { describe, it, expect } from 'vitest';
import { measureLatency } from '../../../src/core/calib/latency.js';
import { config } from '../../../src/config.js';

const L = { ...config.latency, trials: 5, warmupMs: 0, settleMs: 300, gapMs: 0, levelFrames: 2, timeoutMs: 1000 };

/** Sanal saat + desen + kamera: flaş `delay` ms sonra kameraya yansır; kamera 30 fps (33.3 ms) kare verir. */
function rig({ delay = 80, contrast = 0.6, shown = 0 } = {}) {
  const clock = { t: 0 };
  const st = { level: 0, flashAt: null, offCount: 0 };
  const pattern = {
    black() { st.level = 0; st.flashAt = null; return Promise.resolve(clock.t); },
    fill(level) { st.level = level; st.flashAt = level > 0 ? clock.t + shown : null; return Promise.resolve(clock.t + shown); },
    off() { st.offCount++; st.level = 0; return Promise.resolve(clock.t); },
  };
  let lastFrame = 0;
  const probe = {
    width: 16,
    async nextFrame() { lastFrame += 100 / 3; clock.t = Math.max(clock.t, lastFrame); lastFrame = clock.t; return clock.t; },
    mean() {
      const bright = st.level > 0 && (st.flashAt === null || clock.t >= st.flashAt + delay);
      return 0.1 + (bright ? contrast * st.level : 0);
    },
  };
  const wait = async (ms) => { clock.t += ms; };
  return { pattern, probe, clock, st, wait };
}

describe('latency: measureLatency', () => {
  it('U-LAT-1 medyan, flaştan kameranın parlak kareyi teslim etmesine kadar: gecikme ≤ ~1 kare payıyla çıkar', async () => {
    const { pattern, probe, clock, wait } = rig({ delay: 80 });
    const r = await measureLatency({ makeProbe: () => probe, pattern, config: L, wait, now: () => clock.t });
    expect(r.ok).toBe(true);
    expect(r.n).toBe(L.trials);
    expect(r.median).toBeGreaterThanOrEqual(80);
    expect(r.median).toBeLessThan(80 + 100 / 3 + 1);
    expect(r.min).toBeLessThanOrEqual(r.median);
    expect(r.max).toBeGreaterThanOrEqual(r.median);
    expect(r.samples).toHaveLength(L.trials);
  });


  it('U-LAT-3 kamera flaşı görmüyor (kontrast < minContrast) → nocontrast', async () => {
    const { pattern, probe, clock, wait } = rig({ contrast: L.minContrast / 2 });
    const r = await measureLatency({ makeProbe: () => probe, pattern, config: L, wait, now: () => clock.t });
    expect(r).toMatchObject({ ok: false, code: 'nocontrast' });
  });




});
