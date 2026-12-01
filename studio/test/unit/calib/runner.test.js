// runner.js: otomatik kalibrasyon çalıştırıcısı, sahte probe + sahte desenle (T10). Gerçek projektif dönüşümle sentetik kamera.
import { describe, it, expect } from 'vitest';
import { runAutoCalibration, createRunGuard } from '../../../src/core/calib/runner.js';
import { createCalibration } from '../../../src/core/calib/calibration.js';
import { applyH } from '../../../src/core/calib/homography.js';
import { config } from '../../../src/config.js';

const C = { ...config.calibration, auto: { ...config.calibration.auto, warmupMs: 0, settleMs: 0, gapMs: 0, framesAvg: 1 } };
const A = C.auto;
const PW = 160, PH = 90;
const H_TRUE = [0.8, 0.05, 0.08, -0.04, 0.82, 0.07, 0.02, 0.03, 1];

/** Sahte desen: son çağrıyı tutar; kamera bu duruma göre kare üretir. */
function fakePattern() {
  const log = [];
  const p = { dotAt: null, offCount: 0, log };
  p.dot = (u, v, r) => { p.dotAt = [u, v, r]; log.push('dot'); return Promise.resolve(0); };
  p.black = () => { p.dotAt = null; log.push('black'); return Promise.resolve(0); };
  p.fill = () => Promise.resolve(0);
  p.off = () => { p.dotAt = null; p.offCount++; return Promise.resolve(0); };
  return p;
}

/** Sahte probe: desen noktası açıksa H_TRUE ile yansıyan Gauss leke, yoksa sabit karanlık (+ isteğe bağlı sabit kaynak). */
function fakeProbe(pattern, { H = H_TRUE, drop = () => false, source } = {}) {
  let k = -1;
  return {
    width: PW,
    height: PH,
    sourceSize: { w: 640, h: 360 },
    async nextFrame() { return 0; },
    async readAvg() {
      const f = new Float32Array(PW * PH).fill(0.1);
      if (pattern.dotAt) {
        k++;
        if (!drop(k)) {
          const q = applyH(H, pattern.dotAt[0], pattern.dotAt[1]);
          const cx = q.x * PW - 0.5, cy = q.y * PH - 0.5;
          for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) f[y * PW + x] += 0.5 * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / 18);
        }
      }
      return f;
    },
  };
}

describe('runner: runAutoCalibration', () => {
  it('U-RUN-1 20 noktanın hepsi bulunur, H_TRUE geri çıkar, kalibrasyon güncellenir, desen kapanır', async () => {
    const pattern = fakePattern();
    const cal = createCalibration({ config: C });
    const progress = [];
    const r = await runAutoCalibration({
      makeProbe: () => fakeProbe(pattern), pattern, calibration: cal, config: C, onProgress: (p) => progress.push(p.phase),
    });
    expect(r.ok).toBe(true);
    expect(r.found).toBe(A.cols * A.rows);
    expect(r.total).toBe(20);
    expect(r.errorPx).toBeLessThan(config.calibration.auto.maxErrorPx);
    expect(r.applied).toBe(true);
    expect(cal.valid).toBe(true);
    expect(cal.method).toBe('otomatik');
    const q = applyH(cal.H, 0.5, 0.5), t = applyH(H_TRUE, 0.5, 0.5);
    expect(Math.hypot(q.x - t.x, q.y - t.y) * 640).toBeLessThan(1);
    expect(pattern.offCount).toBe(1);
    expect(pattern.dotAt).toBeNull();
    expect(progress[0]).toBe('warmup');
    expect(progress.at(-1)).toBe('solve');
  });

  it('U-RUN-2 desen sırası: her nokta öncesi/sonrası siyah, nokta yarıçapı config.dotRadius', async () => {
    const pattern = fakePattern();
    await runAutoCalibration({ makeProbe: () => fakeProbe(pattern), pattern, config: C });
    expect(pattern.log.filter((x) => x === 'dot')).toHaveLength(20);
    for (let i = 0; i < pattern.log.length - 1; i++) if (pattern.log[i] === 'dot') expect(pattern.log[i + 1]).toBe('black');
    expect(pattern.log[0]).toBe('black'); // ısınma siyah ekranda
  });

  it('U-RUN-3 yaygın bulunamayan noktalar (4\'ten az) → few, kalibrasyona dokunulmaz', async () => {
    const pattern = fakePattern();
    const cal = createCalibration({ config: C });
    const before = cal.version;
    const r = await runAutoCalibration({
      makeProbe: () => fakeProbe(pattern, { drop: (k) => k >= 3 }), pattern, calibration: cal, config: C,
    });
    expect(r).toMatchObject({ ok: false, code: 'few', found: 3, total: 20 });
    expect(cal.valid).toBe(false);
    expect(cal.version).toBe(before);
    expect(pattern.offCount).toBe(1);
  });

  it('U-RUN-4 hata > maxErrorPx: kayıt yok (önceki H korunur)', async () => {
    const pattern = fakePattern();
    const cal = createCalibration({ config: C });
    // Her noktayı rastgele sapmış yerde göster: tutarsız eşleşmeler, aykırı eleme yetmez
    let n = 0;
    const probe = fakeProbe(pattern);
    const base = probe.readAvg;
    probe.readAvg = async () => {
      if (pattern.dotAt) {
        n++;
        const d = pattern.dotAt;
        pattern.dotAt = [d[0] + Math.sin(n * 12.9898) * 0.25, d[1] + Math.cos(n * 78.233) * 0.25, d[2]];
        const f = await base();
        pattern.dotAt = d;
        return f;
      }
      return base();
    };
    const before = cal.version;
    const r = await runAutoCalibration({ makeProbe: () => probe, pattern, calibration: cal, config: C });
    expect(r.ok).toBe(false);
    expect(['error', 'few', 'degenerate']).toContain(r.code);
    expect(cal.valid).toBe(false);
    expect(cal.version).toBe(before);
  });

  it('U-RUN-5 iptal: AbortSignal → abort, desen kapanır, çözüm yok', async () => {
    const pattern = fakePattern();
    const ac = new AbortController();
    let dots = 0;
    const origDot = pattern.dot;
    pattern.dot = (...a) => {
      if (++dots === 3) ac.abort();
      return origDot(...a);
    };
    const cal = createCalibration({ config: C });
    const r = await runAutoCalibration({ makeProbe: () => fakeProbe(pattern), pattern, calibration: cal, config: C, signal: ac.signal });
    expect(r).toMatchObject({ ok: false, code: 'abort' });
    expect(dots).toBe(3);
    expect(pattern.offCount).toBe(1);
    expect(cal.valid).toBe(false);
  });

  it('U-RUN-6 kamera karesi takılırsa iptal bekleyen çağrıyı keser', async () => {
    const pattern = fakePattern();
    const ac = new AbortController();
    const probe = { width: PW, height: PH, readAvg: () => new Promise(() => {}) }; // hiç dönmez
    setTimeout(() => ac.abort(), 5);
    const r = await runAutoCalibration({ makeProbe: () => probe, pattern, config: C, signal: ac.signal });
    expect(r.code).toBe('abort');
    expect(pattern.offCount).toBe(1);
  });

  it('U-RUN-7 probe hatası fırlatmaz: error + desen kapanır', async () => {
    const pattern = fakePattern();
    const r = await runAutoCalibration({ makeProbe: () => { throw new Error('kamera yok'); }, pattern, config: C });
    expect(r).toMatchObject({ ok: false, code: 'error', message: 'kamera yok' });
    expect(pattern.offCount).toBe(1);
  });

  it('U-RUN-8 probe genişliği config.probeWidth ile istenir', async () => {
    const pattern = fakePattern();
    const asked = [];
    await runAutoCalibration({ makeProbe: (w) => { asked.push(w); return fakeProbe(pattern); }, pattern, config: C });
    expect(asked).toEqual([A.probeWidth]);
  });
});

describe('runner: createRunGuard', () => {
  it('U-RUN-9 tek seferde bir çalıştırma: ikinci istek busy, bitince serbest; cancel sürmekte olanı iptal eder', async () => {
    const guard = createRunGuard();
    let release;
    const first = guard.run((signal) => new Promise((res) => { release = () => res({ ok: true, aborted: signal.aborted }); signal.addEventListener('abort', () => res({ ok: false, code: 'abort' })); }));
    expect(guard.busy).toBe(true);
    expect(await guard.run(async () => ({ ok: true }))).toMatchObject({ ok: false, code: 'busy' });
    guard.cancel();
    expect(await first).toMatchObject({ code: 'abort' });
    expect(guard.busy).toBe(false);
    const again = await guard.run(async () => ({ ok: true }));
    expect(again.ok).toBe(true);
    void release;
  });
});
