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

  test('E54 sahte mikrofon: useMic ≤ 2 s running, level > 0; kamera (video) izni F8 ile verilir', async ({ studio }) => {
    const s = await studio.open();
    await s.api.addNode('audio');
    const t0 = Date.now();
    const res = await s.page.evaluate(() => window.studio.inputs.audio.useMic());
    const ms = Date.now() - t0;
    expect(res, JSON.stringify(res)).toMatchObject({ ok: true, status: 'running' });
    expect(ms, 'useMic → running süresi (ms)').toBeLessThanOrEqual(S.mic.runningMs);
    expect(await s.api.get('inputs.audio.source')).toBe('mic');
    // sahte cihaz periyodik bip üretir: bir süre içinde level > 0
    const level = await s.page.evaluate(
      async (waitMs) => {
        const t0 = performance.now();
        let max = 0;
        while (performance.now() - t0 < waitMs) {
          max = Math.max(max, window.studio.test.audioFrame()?.level ?? 0);
          if (max > 0) break;
          await new Promise((r) => requestAnimationFrame(r));
        }
        return { max, ms: performance.now() - t0 };
      },
      S.mic.levelWaitMs,
    );
    console.log(`[e2e] E54 electron mikrofon: running ${ms} ms, level ${level.max.toFixed(4)} (${level.ms.toFixed(0)} ms)`);
    recordMetric('electron.f7.E54', { runningMs: ms, level: round(level.max, 4), levelMs: round(level.ms, 0) });
    expect(level.max, 'sahte mikrofon seviyesi').toBeGreaterThan(0);

    // F8 (ADR-0021, K16): izin işleyicisi kamerayı da verir (['video'] ve ['audio','video']); eski beklenti (reddet) KASITLI değişti.
    // Bilinmeyen/boş tür reddi birim testinde (U-EL-CAM). Sahte aygıt bayrağı bu spec'te var; fake-ui yok → izin işleyicisi sınanır.
    const denied = await s.page.evaluate(async () => {
      const tryGet = async (c) => {
        try {
          const st = await navigator.mediaDevices.getUserMedia(c);
          st.getTracks().forEach((t) => t.stop());
          return 'verildi';
        } catch (e) {
          return e.name;
        }
      };
      return { video: await tryGet({ video: true }), both: await tryGet({ audio: true, video: true }) };
    });
    console.log(`[e2e] E54 kamera izni: video ${denied.video}, audio+video ${denied.both}`);
    recordMetric('electron.f7.E54cam', denied);
    expect(denied.video, 'kamera izni verilmeli (F8)').toBe('verildi');
    expect(denied.both, 'ses+kamera izni verilmeli (F8)').toBe('verildi');
    await s.page.evaluate(() => window.studio.inputs.audio.stop());
    expect(await s.api.get('inputs.audio.status')).toBe('off');
  });
});
