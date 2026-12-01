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

  it('U-LAT-2 desen kapatılır (ok ve hata yollarında)', async () => {
    const a = rig();
    await measureLatency({ makeProbe: () => a.probe, pattern: a.pattern, config: L, wait: a.wait, now: () => a.clock.t });
    expect(a.st.offCount).toBe(1);
    const b = rig({ contrast: 0 });
    await measureLatency({ makeProbe: () => b.probe, pattern: b.pattern, config: L, wait: b.wait, now: () => b.clock.t });
    expect(b.st.offCount).toBe(1);
  });

  it('U-LAT-3 kamera flaşı görmüyor (kontrast < minContrast) → nocontrast', async () => {
    const { pattern, probe, clock, wait } = rig({ contrast: L.minContrast / 2 });
    const r = await measureLatency({ makeProbe: () => probe, pattern, config: L, wait, now: () => clock.t });
    expect(r).toMatchObject({ ok: false, code: 'nocontrast' });
  });

  it('U-LAT-4 deneme zaman aşımında flaş yakalanamazsa o deneme atlanır; hiç yakalanmazsa none', async () => {
    // Seviye ölçümünde beyaz görünür ama denemelerde hiç parlamaz: gecikme sonsuz
    const { pattern, probe, clock, st, wait: rwait } = rig({ delay: 1e9 });
    let calls = 0;
    const mean = probe.mean;
    probe.mean = () => (calls++ < L.levelFrames * 2 ? (st.level > 0 ? 0.7 : 0.1) : mean());
    const r = await measureLatency({ makeProbe: () => probe, pattern, config: L, wait: rwait, now: () => clock.t });
    expect(r).toMatchObject({ ok: false, code: 'none' });
  });

  it('U-LAT-5 iptal → abort, desen kapanır', async () => {
    const { pattern, probe, clock, st, wait: rwait } = rig();
    const ac = new AbortController();
    let n = 0;
    const r = await measureLatency({
      makeProbe: () => probe, pattern, config: L, signal: ac.signal, now: () => clock.t,
      wait: async (ms) => { await rwait(ms); if (++n === 4) ac.abort(); },
    });
    expect(r).toMatchObject({ ok: false, code: 'abort' });
    expect(st.offCount).toBe(1);
  });

  it('U-LAT-6 flaş zamanı desenin "gösterildi" zamanından alınır (render gecikmesi sayılmaz)', async () => {
    const { pattern, probe, clock, wait } = rig({ delay: 50, shown: 40 }); // desen 40 ms sonra çiziliyor
    const r = await measureLatency({ makeProbe: () => probe, pattern, config: L, wait, now: () => clock.t });
    expect(r.ok).toBe(true);
    expect(r.median).toBeGreaterThanOrEqual(50);
    expect(r.median).toBeLessThan(50 + 100 / 3 + 1);
  });

  it('U-LAT-7 desen kareyi hiç çizmezse (döngü durmuş) flaş zamanı timeoutMs sonra now() olur, ölçüm takılmaz', async () => {
    const { pattern, probe, clock, wait } = rig({ delay: 0 });
    const fill = pattern.fill;
    let first = true;
    pattern.fill = (level) => {
      const p = fill(level);
      if (first) { first = false; return p; } // seviye ölçümü
      return new Promise(() => {});
    };
    const r = await measureLatency({
      makeProbe: () => probe, pattern, config: { ...L, trials: 1, timeoutMs: 20 }, wait, now: () => clock.t,
    });
    expect(r.ok).toBe(true);
    expect(r.n).toBe(1);
  });
});
