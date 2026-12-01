// runner.js: otomatik kalibrasyon çalıştırıcısı (ADR-0023; legacy/app/src/calib/calibrationUI.js `runAuto`, UI'sız). Projektör ızgarasındaki
// noktaları desenle (render/pattern.js) tek tek yansıtır, kamerada (probe.js) fark görüntüsünden bulur, solver.js ile çözer.
// Her şey enjekte edilir (probe fabrikası, desen, bekleme, saat): Node'da sahte probe/desenle sınanır; three/DOM/platform yok.
//
// Sonuç hiçbir zaman fırlatmaz: `{ ok: true, ... }` ya da `{ ok: false, code, message }` (code: solver kodları + 'abort' | 'busy' | 'error').
// Kalite kapısı (ADR-0023 §3): hata `maxErrorPx` üstündeyse `calibration` verilmiş olsa bile ona DOKUNULMAZ (önceki H korunur).
// Desen her çıkışta (başarı, hata, iptal) kapatılır.
//
// Legacy'den farklar: hata fırlatmak yerine sonuç nesnesi; iptal `AbortSignal` ile (takılan kamera karesi beklemesi de kesilir);
// çözüm ve kalite kapısı `solveAuto`'da; ilerleme `onProgress` ile; kalibrasyon durumu isteğe bağlı `calibration` ile güncellenir.

import { config as defaultConfig } from '../../config.js';
import { AbortError, abortable, wait as defaultWait } from './probe.js';
import { blobToCam, findBlob, gridPoint, solveAuto } from './solver.js';

/**
 * @param {object} o
 * @param {(width: number) => object} o.makeProbe  probe fabrikası (`createCamProbe` bağlanmış); probe: width, height, readAvg(n), sourceSize?
 * @param {{ dot: Function, black: Function, off: Function }} o.pattern  desen denetimi (render/pattern.js `control`)
 * @param {object} [o.calibration]  verilirse başarıda noktalar yazılır ve çözülür (`Calibration`)
 * @param {object} [o.config]  `config.calibration`
 * @param {AbortSignal} [o.signal]
 * @param {(ms: number) => Promise<void>} [o.wait]
 * @param {(p: { phase: 'warmup'|'point'|'solve', index: number, total: number, found: number }) => void} [o.onProgress]
 * @returns {Promise<{ ok: true, proj: number[][], cam: number[][], keep: number[], errorPx: number, H: number[], Hinv: number[], found: number, total: number, applied: boolean }
 *   | { ok: false, code: string, message: string, errorPx?: number, found?: number, total?: number }>}
 */
export async function runAutoCalibration({
  makeProbe,
  pattern,
  calibration,
  config = defaultConfig.calibration,
  signal,
  wait = defaultWait,
  onProgress,
}) {
  const A = config.auto;
  const total = A.cols * A.rows;
  const w = (ms) => abortable(wait(ms), signal);
  const g = (p) => abortable(p, signal);
  try {
    const probe = makeProbe(A.probeWidth);
    onProgress?.({ phase: 'warmup', index: 0, total, found: 0 });
    pattern.black();
    await w(A.warmupMs);

    const proj = [], cam = [];
    let index = 0;
    for (let j = 0; j < A.rows; j++) {
      for (let i = 0; i < A.cols; i++, index++) {
        if (signal?.aborted) throw new AbortError();
        const [u, v] = gridPoint(i, j, A);
        // Her nokta için hemen önceki siyah kare referans: yavaş pozlama/ortam değişimi elenir.
        const base = await g(probe.readAvg(A.framesAvg));
        pattern.dot(u, v, A.dotRadius);
        await w(A.settleMs);
        const cur = await g(probe.readAvg(A.framesAvg));
        const c = findBlob(cur, base, probe.width, probe.height, A);
        if (c) {
          proj.push([u, v]);
          cam.push(blobToCam(c, probe.width, probe.height));
        }
        pattern.black();
        await w(A.gapMs);
        onProgress?.({ phase: 'point', index: index + 1, total, found: proj.length });
      }
    }

    onProgress?.({ phase: 'solve', index: total, total, found: proj.length });
    const size = probe.sourceSize?.w ? probe.sourceSize : { w: probe.width, h: probe.height };
    const r = solveAuto({ proj, cam, camSize: size, total, config });
    if (!r.ok) return { ...r, found: proj.length, total };
    let applied = false;
    if (calibration) {
      calibration.setPoints(r.proj, r.cam);
      if (!calibration.solve(size, 'otomatik')) {
        return { ok: false, code: 'degenerate', message: 'çözüm başarısız', found: proj.length, total };
      }
      applied = true;
    }
    return { ...r, found: proj.length, total, applied };
  } catch (e) {
    if (e instanceof AbortError || signal?.aborted) return { ok: false, code: 'abort', message: 'iptal edildi' };
    return { ok: false, code: 'error', message: String(e?.message ?? e) };
  } finally {
    pattern.off();
  }
}

/**
 * Tek seferde bir çalıştırma (otomatik kalibrasyon ve gecikme ölçümü aynı projektörü kullanır): ikinci istek 'busy' döner.
 * `main.js` bunu `window.studio.calibration.runAuto/measureLatency` arkasına bağlar.
 */
export function createRunGuard() {
  let controller = null;
  return {
    get busy() {
      return controller !== null;
    },
    /** @param {(signal: AbortSignal) => Promise<object>} fn */
    async run(fn) {
      if (controller) return { ok: false, code: 'busy', message: 'başka bir ölçüm sürüyor' };
      controller = new AbortController();
      try {
        return await fn(controller.signal);
      } finally {
        controller = null;
      }
    },
    /** Sürmekte olanı iptal eder (Esc / İptal düğmesi). */
    cancel() {
      controller?.abort();
    },
  };
}
