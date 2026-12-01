// segmenter.js: selfie segmentasyonu sarmalayıcısı (worker içinde çalışır; ADR-0024). legacy/app/src/input/segmenter.js'in
// segmenter koluna denk: parlaklık/kontrast girdi iyileştirme, kişiye kırpma (crop.js), maske kopyası, sınır kutusu.
// MediaPipe görevi ENJEKTE edilir (`task.segmentForVideo(src, ts, cb)`): bu dosya @mediapipe/tasks-vision içe aktarmaz, Node'da
// sahte görevle test edilir. Kaynak `ImageBitmap` (worker) ya da video olabilir. Maske çıktısı çağırana ait yeni Float32Array
// (worker bunu ana iş parçacığına aktarır); MediaPipe'ın callback sonrası geçersiz tamponu kopyalanır.

import { createCropper, embedCropped, maskBBox } from './crop.js';

const nowMs = () => performance.now();
const sizeOf = (src) => ({ W: src.videoWidth ?? src.width, H: src.videoHeight ?? src.height });

/**
 * @param {object} o
 * @param {{ segmentForVideo: Function }} o.task
 * @param {{ maskIndex: number, background: boolean }} o.spec  config.models.selfie
 * @param {{ brightness: number, contrast: number, crop: object }} o.cfg  config.inputs.vision.segmentation
 * @param {number} [o.bboxThreshold]  kırpma için kişi eşiği (config.mask.bboxThreshold ile aynı varsayılan)
 * @param {(w: number, h: number) => any} [o.makeCanvas]  kırpma/iyileştirme tuvali (varsayılan OffscreenCanvas)
 * @param {() => number} [o.now]
 */
export function createSegmenter({ task, spec, cfg, bboxThreshold = 0.5, makeCanvas = (w, h) => new OffscreenCanvas(w, h), now = nowMs }) {
  const cropper = createCropper(cfg.crop);
  let bbox = null; // önceki maskenin kutusu (kırpma girdisi)
  let canvas = null;
  let ctx = null;
  let full = null;
  const isBackground = !!spec.background;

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
    /**
     * Bir kareyi bölütler. Zaman damgası (ms) monoton artmalı.
     * @returns {{ data: Float32Array|null, width: number, height: number, isBackground: boolean,
     *   crop: {x:number,y:number,w:number,h:number}|null, segMs: number, copyMs: number|null }}
     */
    segment(src, ts) {
      const { W, H } = sizeOf(src);
      const rect = cropper.rect(bbox, W, H);
      const input = source(src, rect, W, H);
      const out = { data: null, width: 0, height: 0, isBackground, crop: rect, segMs: 0, copyMs: null };
      const t0 = now();
      task.segmentForVideo(input, ts, (result) => {
        const mask = result.confidenceMasks?.[spec.maskIndex];
        if (!mask) return;
        const c0 = now();
        const a = mask.getAsFloat32Array();
        if (rect) {
          // Tam kare tampon her seferinde yeni (aktarılacak); dışı "kişi yok"
          full = new Float32Array(W * H);
          cropper.done(embedCropped(a, mask.width, mask.height, rect, W, H, isBackground, full, cfg.crop.edgePx));
          out.data = full;
          out.width = W;
          out.height = H;
        } else {
          out.data = a.slice(); // MediaPipe tamponu callback sonrası geçersiz
          out.width = mask.width;
          out.height = mask.height;
          cropper.done(false);
        }
        out.copyMs = now() - c0;
      });
      out.segMs = now() - t0;
      if (out.data) bbox = maskBBox(out.data, out.width, out.height, isBackground, bboxThreshold);
      else {
        bbox = null;
        cropper.lost();
      }
      return out;
    },
    /** Kırpma durumunu sıfırla (kamera yeniden başlayınca). */
    reset() {
      bbox = null;
      cropper.reset();
    },
  };
}
