// segmenter.js: selfie segmentasyonu sarmalayıcısı (worker içinde çalışır; ADR-0024). legacy/app/src/input/segmenter.js'in
// segmenter koluna denk: parlaklık/kontrast girdi iyileştirme, kişiye kırpma (crop.js), maske kopyası, sınır kutusu.
// F21c (ADR-0047 §3-4): çıktı HER ZAMAN sabit boyutta (`mask.outWidth` × en-boyuttan yükseklik; kırpmalı ve kırpmasız), KİŞİ olasılığı
// (ters çevirme burada), zaman yumuşatması burada (uyarlamalı EMA, maskSmooth.js); yumuşatılmış Float32 + R8 bayt + sınır kutusu döner.
// Dönen diziler segmenter'ın durum dizileridir (sonraki kare üzerine yazılır): aktarılacaksa çağıran KOPYALAR (workerCore).
// MediaPipe görevi ENJEKTE edilir (`task.segmentForVideo(src, ts, cb)`): bu dosya @mediapipe/tasks-vision içe aktarmaz, Node'da
// sahte görevle test edilir. Kaynak `ImageBitmap` (worker) ya da video olabilir. Maske çıktısı çağırana ait yeni Float32Array
// (worker bunu ana iş parçacığına aktarır); MediaPipe'ın callback sonrası geçersiz tamponu kopyalanır.

import { createCropper, cropTouchesEdge, maskBBox } from './crop.js';
import { embedCropResampled, outSize, resampleFull } from './maskResample.js';
import { createSmoother, resetSmoother, smoothInto } from './maskSmooth.js';

const nowMs = () => performance.now();
const sizeOf = (src) => ({ W: src.videoWidth ?? src.width, H: src.videoHeight ?? src.height });

/**
 * @param {object} o
 * @param {{ segmentForVideo: Function }} o.task
 * @param {{ maskIndex: number, background: boolean }} o.spec  config.models.selfie
 * @param {{ brightness: number, contrast: number, crop: object }} o.cfg  config.inputs.vision.segmentation
 * @param {{ outWidth: number, alphaMin: number, d0: number, d1: number, invert: boolean, bboxThreshold: number }} o.mask  config.mask'tan
 *   (çıktı genişliği, uyarlamalı EMA, ters çevirme, kişi eşiği: hem kırpma kutusu hem çıktı bbox'ı)
 * @param {(w: number, h: number) => any} [o.makeCanvas]  kırpma/iyileştirme tuvali (varsayılan OffscreenCanvas)
 * @param {() => number} [o.now]
 * @param {boolean} [o.logModelSize]  F21 ölçümü: modelin gerçek maske boyutunu (her yeni boyut/yol için bir kez) console.info ile yaz; yalnız test kancası açıkken
 */
export function createSegmenter({ task, spec, cfg, mask: maskCfg, makeCanvas = (w, h) => new OffscreenCanvas(w, h), now = nowMs, logModelSize = false }) {
  const cropper = createCropper(cfg.crop);
  const params = { ...maskCfg }; // alphaMin/invert canlı değişir (setParams); diğerleri sabit
  const smoother = createSmoother();
  let bbox = null; // önceki karenin ham kişi maskesi kutusu (kırpma girdisi; yumuşatmadan bağımsız, ters çevirmeden önce)
  let canvas = null;
  let ctx = null;
  let person = new Float32Array(0); // çıktı boyutunda ham kişi olasılığı (yumuşatma girdisi; durum dizisi, aktarılmaz)
  const isBackground = !!spec.background;
  const loggedSizes = new Set();

  /** Girdi iyileştirme/kırpma gerekiyorsa tuval, değilse özgün kaynak. */
  const source = (src, rect, W, H) => {
    const { brightness: b, contrast: c } = cfg;
    if (b === 1 && c === 1 && !rect) return src;
    const r = rect ?? { x: 0, y: 0, w: W, h: H };
    if (!canvas || canvas.width !== r.w || canvas.height !== r.h) {
      canvas = makeCanvas(r.w, r.h);
      ctx = canvas.getContext('2d');
    }
    ctx.filter = b === 1 && c === 1 ? 'none' : `brightness(${b}) contrast(${c})`;
    ctx.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); // 1:1 piksel, ölçek yok
    return canvas;
  };

  return {
    /** Canlı ayar (yumuşatıcı durumu korunur). */
    setParams(p) {
      if (p.alphaMin !== undefined) params.alphaMin = p.alphaMin;
      if (p.invert !== undefined) params.invert = !!p.invert;
    },
    /**
     * Bir kareyi bölütler. Zaman damgası (ms) monoton artmalı.
     * @returns {{ data: Float32Array|null, bytes: Uint8Array|null, bbox: object|null, width: number, height: number, isBackground: boolean,
     *   crop: {x:number,y:number,w:number,h:number}|null, segMs: number, copyMs: number|null }}
     *   data: yumuşatılmış kişi olasılığı (durum dizisi!), bytes: R8, bbox: çıktı uzayında normalize; `isBackground` yalnız modelin
     *   ham kanal türü (bilgi; çıktı zaten kişi olasılığıdır). Maske yoksa data/bytes/bbox null (yumuşatıcı sıfırlanır).
     */
    segment(src, ts) {
      const { W, H } = sizeOf(src);
      const rect = cropper.rect(bbox, W, H);
      const input = source(src, rect, W, H);
      const out = { data: null, bytes: null, bbox: null, width: 0, height: 0, isBackground, crop: rect, segMs: 0, copyMs: null };
      const t0 = now();
      task.segmentForVideo(input, ts, (result) => {
        const mask = result.confidenceMasks?.[spec.maskIndex];
        if (!mask) return;
        const c0 = now();
        const a = mask.getAsFloat32Array(); // MediaPipe tamponu callback sonrası geçersiz: aşağıda hedefe yazılır, saklanmaz
        if (logModelSize) {
          const key = `${mask.width}x${mask.height}${rect ? 'k' : 't'}`;
          if (!loggedSizes.has(key)) {
            loggedSizes.add(key);
            console.info(`[vision] model maskesi ${mask.width}x${mask.height} (veri ${a.length}), girdi ${W}x${H}, ${rect ? `kırpma ${rect.w}x${rect.h}` : 'tam kare'}`);
          }
        }
        const { width: ow, height: oh } = outSize(W, H, params.outWidth);
        if (person.length !== ow * oh) person = new Float32Array(ow * oh);
        if (rect) {
          // Kenar denetimi model/kırpma boyutundaki veride; sonra sabit boyuta yerleştirme (dışı "kişi yok")
          cropper.done(cropTouchesEdge(a, mask.width, mask.height, rect, W, H, isBackground, cfg.crop.edgePx));
          embedCropResampled(a, mask.width, mask.height, rect, W, H, person, ow, oh, isBackground);
        } else {
          resampleFull(a, mask.width, mask.height, person, ow, oh, isBackground);
          cropper.done(false);
        }
        bbox = maskBBox(person, ow, oh, false, params.bboxThreshold);
        if (params.invert) for (let i = 0; i < person.length; i++) person[i] = 1 - person[i];
        smoothInto(smoother, person, ow, oh, params);
        out.data = smoother.cpu;
        out.bytes = smoother.bytes;
        out.bbox = smoother.bbox;
        out.width = ow;
        out.height = oh;
        out.copyMs = now() - c0;
      });
      out.segMs = now() - t0;
      if (!out.data) {
        bbox = null;
        resetSmoother(smoother);
        cropper.lost();
      }
      return out;
    },
    /** Kırpma durumunu sıfırla (kamera yeniden başlayınca). */
    reset() {
      bbox = null;
      resetSmoother(smoother);
      cropper.reset();
    },
  };
}
