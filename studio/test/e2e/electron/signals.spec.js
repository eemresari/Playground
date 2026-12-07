// E47p · ses üretim modunda (studio://app, CSP açık): worklet (realtime-bpm-analyzer) yüklenir, bpm 120 ± 2 ≤ 8 s,
// konsol hatası 0 (fixture denetler). Test kancaları üretim derlemesinde YOK: yalnız window.studio.inputs.audio okunur.
// E54 · Electron sahte mikrofon: izin işleyicisi mikrofonu verir (≤ 2 s running, level > 0), kamerayı vermez.
// Yalnız Electron projesi. Sayılar e2e.config.js signals.
import { test, expect } from '../helpers/studio.js';
import { useFixture } from '../helpers/signals.js';
import { recordMetric } from '../helpers/metrics.js';
import { round } from '../helpers/scene.js';
import { e2e } from '../e2e.config.js';

const S = e2e.signals;

test.describe('Electron ses', () => {
  test('E47p üretim modu (studio://): worklet yüklenir, bpm 120 ± 2 ≤ 8 s, konsol temiz', async ({ studio }) => {
    const s = await studio.open({ electron: { mode: 'production' }, settleMs: 0 });
    const info = await s.page.evaluate(() => ({ protocol: location.protocol, hooks: !!window.studio.test, platform: window.studio.platform }));
    expect(info.protocol, 'üretim modu').toBe('studio:');
    expect(info.hooks, 'üretimde test kancası yok').toBe(false);
    // bağlı sahne de kurulsun (köprü + ses birlikte çalışsın)
    const shape = await s.api.addNode('shape', e2e.scenes.shape.params);
    const audio = await s.api.addNode('audio');
    await s.api.dispatchOk({ type: 'connection.add', from: { node: audio, output: 'beat' }, to: { node: shape, param: 'opacity' } });
    const run = await useFixture(s);
    expect(run.result.ok, JSON.stringify(run.result)).toBe(true);
    const got = await s.page.evaluate(
      async ({ waitMs, pollMs, target, tol }) => {
        const a = window.studio.inputs.audio;
        const t0 = performance.now();
        while (performance.now() - t0 < waitMs) {
          if (Math.abs(a.bpm - target) <= tol) break;
          await new Promise((r) => setTimeout(r, pollMs));
        }
        return { bpm: a.bpm, ms: performance.now() - t0, bpmStatus: a.bpmStatus, status: a.status, error: a.error };
      },
      { waitMs: S.bpm.waitMs, pollMs: S.bpm.pollMs, target: S.bpm.target, tol: S.bpm.tol },
    );
    console.log(`[e2e] E47p electron üretim: bpm ${got.bpm.toFixed(2)} (${got.ms.toFixed(0)} ms), bpmStatus ${got.bpmStatus}, useFile ${run.ms.toFixed(0)} ms`);
    recordMetric('electron.f7.E47p', { bpm: round(got.bpm, 2), bpmMs: round(got.ms, 0), bpmStatus: got.bpmStatus, useFileMs: round(run.ms, 0) });
    await s.shot('e47p-uretim', 'control');
    expect(got.status).toBe('running');
    expect(got.error, 'ses hatası yok').toBeNull();
    expect(got.bpmStatus, 'worklet (BPM analizörü) üretim modunda yüklenmeli').toBe('ready');
    expect(Math.abs(got.bpm - S.bpm.target), `bpm ${got.bpm}`).toBeLessThanOrEqual(S.bpm.tol);
    expect(s.external, `dış ağ isteği: ${JSON.stringify(s.external)}`).toEqual([]);
  });

});
