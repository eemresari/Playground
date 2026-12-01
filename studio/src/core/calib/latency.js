// latency.js: gecikme ölçümü (ADR-0023; legacy/app/src/calib/calibrationUI.js `measureLatency`, UI'sız): tam ekran beyaz flaş →
// kameranın parlak kareyi teslim etmesine kadar geçen süre, `trials` denemenin medyanı. Probe ve desen enjekte edilir (Node'da sahte).
//
// Legacy'den farklar: sonuç nesnesi (fırlatma yok); iptal `AbortSignal`; flaş zamanı desenin "gösterildi" sözünden gelir (render karesi,
// `pattern.fill(1)` Promise'i; legacy projektör penceresinin rAF'ından alıp saat farkını düzeltiyordu: burada render ve probe aynı
// JS bağlamında, tek `performance.now` saati). Desen kareyi hiç çizmezse (döngü durmuş) `shownTimeoutMs` sonra `now()` kullanılır.
// Sayılar `config.latency` (+ `shownTimeoutMs`: bu dosyada sabit değil, parametre; varsayılan `timeoutMs`).

import { config as defaultConfig } from '../../config.js';
import { AbortError, abortable, wait as defaultWait } from './probe.js';

/**
 * @param {object} o
 * @param {(width: number) => object} o.makeProbe  probe fabrikası; probe: nextFrame() → ms, mean(), width
 * @param {{ fill: Function, black: Function, off: Function }} o.pattern  `fill(level)` → Promise<ms> (gösterildiği an)
 * @param {object} [o.config]  `config.latency`
 * @param {AbortSignal} [o.signal]
 * @param {(ms: number) => Promise<void>} [o.wait]
 * @param {() => number} [o.now]
 * @param {(p: { phase: 'warmup'|'levels'|'trial', index: number, total: number }) => void} [o.onProgress]
 * @returns {Promise<{ ok: true, median: number, min: number, max: number, n: number, samples: number[] }
 *   | { ok: false, code: string, message: string }>}
 */
export async function measureLatency({
  makeProbe,
  pattern,
  config = defaultConfig.latency,
  signal,
  wait = defaultWait,
  now = () => performance.now(),
  onProgress,
}) {
  const L = config;
  const w = (ms) => abortable(wait(ms), signal);
  const g = (p) => abortable(p, signal);
  /** Desenin gösterilme zamanı; kare gelmezse `timeoutMs` sonra şimdiki zaman. */
  const shownAt = (p) => {
    let timer;
    const fallback = new Promise((res) => {
      timer = setTimeout(() => res(now()), L.timeoutMs);
    });
    return g(Promise.race([p, fallback])).finally(() => clearTimeout(timer));
  };
  try {
    const probe = makeProbe(L.probeWidth);
    onProgress?.({ phase: 'warmup', index: 0, total: L.trials });
    pattern.black();
    await w(L.warmupMs);
    const meanOf = async (n) => {
      let s = 0;
      for (let k = 0; k < n; k++) {
        await g(probe.nextFrame());
        s += probe.mean();
      }
      return s / n;
    };

    const dark = await meanOf(L.levelFrames);
    pattern.fill(1);
    await w(L.settleMs);
    const white = await meanOf(L.levelFrames);
    pattern.black();
    onProgress?.({ phase: 'levels', index: 0, total: L.trials });
    if (white - dark < L.minContrast) {
      return { ok: false, code: 'nocontrast', message: `kamera flaşı görmüyor (siyah ${dark.toFixed(3)} / beyaz ${white.toFixed(3)})` };
    }
    const thr = (dark + white) / 2;

    const out = [];
    for (let k = 0; k < L.trials; k++) {
      if (signal?.aborted) throw new AbortError();
      pattern.black();
      await w(L.gapMs);
      const t0 = await shownAt(pattern.fill(1));
      for (;;) {
        const tf = await g(probe.nextFrame());
        if (probe.mean() > thr) {
          out.push(tf - t0);
          break;
        }
        if (tf - t0 > L.timeoutMs) break;
      }
      onProgress?.({ phase: 'trial', index: k + 1, total: L.trials });
    }
    if (!out.length) return { ok: false, code: 'none', message: 'hiçbir denemede flaş algılanmadı' };
    const sorted = [...out].sort((a, b) => a - b);
    return { ok: true, median: sorted[sorted.length >> 1], min: sorted[0], max: sorted[sorted.length - 1], n: sorted.length, samples: out };
  } catch (e) {
    if (e instanceof AbortError || signal?.aborted) return { ok: false, code: 'abort', message: 'iptal edildi' };
    return { ok: false, code: 'error', message: String(e?.message ?? e) };
  } finally {
    pattern.off();
  }
}
