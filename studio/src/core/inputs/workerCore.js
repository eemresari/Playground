// workerCore.js: vision worker'ının mesaj işleyicisi (ADR-0024). Saf mantık: MediaPipe görevleri `loadTasks` ile, çıktı `post` ile
// ENJEKTE edilir; bu dosya paket/DOM içe aktarmaz → Node'da sahte görevlerle ve ana iş parçacığı testinde döngü (loopback) olarak
// çalışır. Gerçek yükleme `vision.worker.js`'te.
//
// Mesaj protokolü
//   ana → worker
//     { type: 'init', wasmBase, delegate, fallbackDelegate,
//       seg:  { url, maskIndex, background, brightness, contrast, crop, bboxThreshold },
//       pose: { url, ...poseOptions }, hand: { url, ...handOptions } }
//     { type: 'frame', n, ts, plan: { seg, pose, hand }, bitmap, sentAt }   bitmap: ImageBitmap (aktarılır; worker kapatır)
//     { type: 'close' }
//   worker → ana
//     { type: 'ready', delegates: { seg, pose, hand }, errors: string[], hand: boolean }
//     { type: 'initError', error }                       seg ya da poz kurulamadı (el isteğe bağlı)
//     { type: 'result', n, ts, sentAt,
//       seg: null | { width, height, isBackground, empty, crop },  mask: Float32Array | null (aktarılır; seg.empty ⇒ null)
//       pose: null | { found, score, landmarks },  hand: null | { hands },
//       ms: { seg, copy, pose, hand, worker } }
//     { type: 'frameError', n, error }
// `loadTasks(initMsg)` → { seg, pose, hand, delegates: {seg,pose,hand}, errors: string[] }  (kurulamayan görev null).

import { createHand } from './hand.js';
import { createPose } from './pose.js';
import { createSegmenter } from './segmenter.js';

const errText = (e) => String(e?.stack ?? e?.message ?? e).slice(0, 600);

/**
 * @param {object} o
 * @param {(init: object) => Promise<object>} o.loadTasks
 * @param {(msg: object, transfer?: Transferable[]) => void} o.post
 * @param {() => number} [o.now]
 * @param {(w: number, h: number) => any} [o.makeCanvas]
 */
export function createWorkerCore({ loadTasks, post, now = () => performance.now(), makeCanvas }) {
  let segmenter = null;
  let pose = null;
  let hand = null;
  let lastTs = -Infinity;

  async function init(m) {
    try {
      const t = await loadTasks(m);
      if (!t.seg || !t.pose) {
        const miss = [!t.seg && 'segmentasyon', !t.pose && 'poz'].filter(Boolean).join(' + ');
        post({ type: 'initError', error: `${miss} görevi kurulamadı: ${(t.errors ?? []).join(' | ')}`.slice(0, 600) });
        return;
      }
      segmenter = createSegmenter({
        task: t.seg,
        spec: { maskIndex: m.seg.maskIndex, background: m.seg.background },
        cfg: { brightness: m.seg.brightness, contrast: m.seg.contrast, crop: m.seg.crop },
        bboxThreshold: m.seg.bboxThreshold,
        makeCanvas,
        now,
      });
      pose = createPose({ task: t.pose, now });
      hand = t.hand ? createHand({ task: t.hand, now }) : null;
      post({ type: 'ready', delegates: t.delegates ?? {}, errors: t.errors ?? [], hand: !!hand });
    } catch (e) {
      post({ type: 'initError', error: errText(e) });
    }
  }

  function frame(m) {
    const t0 = now();
    const { bitmap, plan } = m;
    try {
      if (!segmenter) throw new Error('worker hazır değil');
      const ts = Math.max(m.ts, lastTs + 1); // MediaPipe VIDEO modu: zaman damgası kesin artan
      lastTs = ts;
      const out = { type: 'result', n: m.n, ts: m.ts, sentAt: m.sentAt, seg: null, pose: null, hand: null, mask: null, ms: {} };
      const transfer = [];
      if (plan.seg) {
        const r = segmenter.segment(bitmap, ts);
        out.seg = { width: r.width, height: r.height, isBackground: r.isBackground, empty: !r.data, crop: r.crop };
        out.mask = r.data;
        if (r.data) transfer.push(r.data.buffer);
        out.ms.seg = r.segMs;
        out.ms.copy = r.copyMs;
      }
      if (plan.pose) {
        const r = pose.run(bitmap, ts);
        out.pose = { found: !!r.pose, score: r.pose?.score ?? 0, landmarks: r.pose?.landmarks ?? null };
        out.ms.pose = r.ms;
      }
      if (plan.hand && hand) {
        const r = hand.run(bitmap, ts);
        out.hand = { hands: r.hands };
        out.ms.hand = r.ms;
      }
      out.ms.worker = now() - t0;
      post(out, transfer);
    } catch (e) {
      post({ type: 'frameError', n: m.n, error: errText(e) });
    } finally {
      bitmap?.close?.();
    }
  }

  return {
    /** Ana iş parçacığından gelen bir mesajı işler. */
    handle(m) {
      if (m.type === 'init') return init(m);
      if (m.type === 'frame') return frame(m);
      if (m.type === 'close') {
        segmenter = pose = hand = null;
      }
      return undefined;
    },
  };
}
