// workerCore.js: vision worker'ının mesaj işleyicisi (ADR-0024). Saf mantık: MediaPipe görevleri `loadTasks` ile, çıktı `post` ile
// ENJEKTE edilir; bu dosya paket/DOM içe aktarmaz → Node'da sahte görevlerle ve ana iş parçacığı testinde döngü (loopback) olarak
// çalışır. Gerçek yükleme `vision.worker.js`'te.
//
// Mesaj protokolü
//   ana → worker
//     { type: 'init', wasmBase, delegate, fallbackDelegate,
//       seg:  { url, maskIndex, background, brightness, contrast, crop, bboxThreshold },
//       mask: { outWidth, alphaMin, d0, d1, invert, bboxThreshold },   (F21c, ADR-0047 §3-4: çıktı boyutu + uyarlamalı EMA + ters çevirme)
//       pose: { url, ...poseOptions }, hand: { url, ...handOptions } }
//     { type: 'frame', n, ts, plan: { seg, pose, hand }, bitmap, sentAt }   bitmap: ImageBitmap (aktarılır; worker kapatır)
//     { type: 'maskConfig', alphaMin?, invert? }          (F21c: canlı ayar; yumuşatıcı durumu korunur)
//     { type: 'reset' }                                  (kamera yeniden başladı: kırpma + yumuşatıcı sıfırlanır)
//     { type: 'close' }
//   worker → ana
//     { type: 'ready', delegates: { seg, pose, hand }, errors: string[], hand: boolean }
//     { type: 'initError', error }                       seg ya da poz kurulamadı (el isteğe bağlı)
//     { type: 'maskResult', n, ts, sentAt,                (F21b, ADR-0047 §2: yalnız plan.seg ise; seg biter bitmez, poz/el BEKLENMEDEN)
//       seg: { width, height, isBackground, empty, crop },  (width/height = SABİT çıktı boyutu; isBackground yalnız bilgi)
//       mask: Float32Array | null (yumuşatılmış KİŞİ olasılığı, kopya, aktarılır; seg.empty ⇒ null),
//       bytes: Uint8Array | null (R8 kopya, aktarılır), bbox: { empty, x0, y0, x1, y1 } | null (çıktı uzayında normalize),
//       width, height, smoothed: true,
//       ms: { seg, copy } }
//     { type: 'result', n, ts, sentAt,                    (kare bitti: busy yalnız bunla düşer; frame().id yalnız bunla artar)
//       seg: null | { width, height, isBackground, empty, crop },  (özet; maske ALANI yok: mask maskResult'ta)
//       pose: null | { found, score, landmarks },  hand: null | { hands },
//       ms: { seg, copy, pose, hand, worker } }
//     { type: 'frameError', n, error }                    maskResult'tan sonra da gelebilir (poz/el fırlatırsa)
//   Sıra (aynı n için): maskResult → result | frameError. plan.seg yoksa maskResult yok.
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
  let maskOverride = {}; // init bitmeden gelen maskConfig kaybolmasın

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
        mask: { ...m.mask, ...maskOverride },
        logModelSize: !!m.seg.logModelSize,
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
      const out = { type: 'result', n: m.n, ts: m.ts, sentAt: m.sentAt, seg: null, pose: null, hand: null, ms: {} };
      if (plan.seg) {
        const r = segmenter.segment(bitmap, ts);
        out.seg = { width: r.width, height: r.height, isBackground: r.isBackground, empty: !r.data, crop: r.crop };
        out.ms.seg = r.segMs;
        out.ms.copy = r.copyMs;
        // Maske önceliği: poz/el çalışırken ana iş parçacığı maskeyi şimdiden uygulayabilsin. Segmenter durum dizilerini tutar:
        // aktarılacak kopya alınır (~1,2 MB bellekten belleğe).
        const mask = r.data ? r.data.slice() : null;
        const bytes = r.bytes ? r.bytes.slice() : null;
        post(
          {
            type: 'maskResult', n: m.n, ts: m.ts, sentAt: m.sentAt, seg: out.seg, mask, bytes, bbox: r.bbox ? { ...r.bbox } : null,
            width: r.width, height: r.height, smoothed: true, ms: { seg: r.segMs, copy: r.copyMs },
          },
          mask ? [mask.buffer, bytes.buffer] : [],
        );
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
      post(out);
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
      if (m.type === 'maskConfig') {
        const p = {};
        if (m.alphaMin !== undefined) p.alphaMin = m.alphaMin;
        if (m.invert !== undefined) p.invert = m.invert;
        maskOverride = { ...maskOverride, ...p };
        segmenter?.setParams(p);
        return undefined;
      }
      if (m.type === 'reset') {
        segmenter?.reset();
        return undefined;
      }
      if (m.type === 'close') {
        segmenter = pose = hand = null;
      }
      return undefined;
    },
  };
}
