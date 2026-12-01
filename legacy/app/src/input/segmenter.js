// segmenter.js — MediaPipe sarmalayıcı: ImageSegmenter (selfie / multiclass) | PoseLandmarker (+maske).
// Maskeler sadece callback süresince geçerli; onMask içinde hemen kopyalanmalı.
// İsteğe bağlı girdi iyileştirme: kare, segmentasyondan önce parlaklık/kontrast filtresiyle bir canvas'a çizilir
// (karanlık odada modelin kişiyi görmesine yardım eder; ekrandaki görüntü değişmez).

import { FilesetResolver, ImageSegmenter, PoseLandmarker } from '@mediapipe/tasks-vision';
import { config } from '../config.js';

/** Panel etiketleri. Model ayrıntıları config.mediapipe.models'te. */
export const SEG_MODELS = {
  selfie: 'Segmenter · selfie (yakın plan)',
  multiclass: 'Segmenter · multiclass (kaliteli)',
  poseLite: 'Pose · lite',
  poseFull: 'Pose · full (tüm vücut)',
  poseHeavy: 'Pose · heavy (en iyi, ağır)',
};

let filesetPromise = null;
function getFileset() {
  filesetPromise ??= FilesetResolver.forVisionTasks(config.mediapipe.wasmPath);
  return filesetPromise;
}

export class Segmenter {
  model = null;
  task = null;
  delegate = new URLSearchParams(location.search).get('delegate') || config.mediapipe.delegate;
  lastMs = 0; // son segmentasyon çağrısının süresi (maske kopyası dahil)
  landmarks = null; // NormalizedLandmark[] | null (sadece pose)
  /** Girdi iyileştirme (1 = kapalı). */
  enhance = { brightness: config.input.brightness, contrast: config.input.contrast };
  #spec = null;
  #lastTs = -1;
  #loggedShape = false;
  #canvas = document.createElement('canvas');
  #ctx = this.#canvas.getContext('2d');

  /**
   * @param {(data: Float32Array|null, width: number, height: number, isBackground?: boolean) => void} onMask
   */
  constructor(onMask) {
    this.onMask = onMask;
  }

  async load(model) {
    if (!(model in SEG_MODELS)) model = config.mediapipe.defaultModel;
    const spec = config.mediapipe.models[model];
    const fileset = await getFileset();
    const old = this.task;
    this.task = null;
    old?.close();

    const baseOptions = { modelAssetPath: spec.path, delegate: this.delegate };
    const t0 = performance.now();
    if (spec.kind === 'segmenter') {
      this.task = await ImageSegmenter.createFromOptions(fileset, {
        baseOptions,
        runningMode: 'VIDEO',
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      });
    } else {
      this.task = await PoseLandmarker.createFromOptions(fileset, {
        baseOptions,
        runningMode: 'VIDEO',
        outputSegmentationMasks: true,
        ...config.mediapipe.pose,
      });
    }
    this.model = model;
    this.#spec = spec;
    this.landmarks = null;
    this.#loggedShape = false;
    console.info(`[segmenter] ${SEG_MODELS[model]} yüklendi (${(performance.now() - t0).toFixed(0)} ms)`);
  }

  /** Girdi iyileştirme gerekiyorsa filtreli canvas, değilse video. */
  #source(video, rect) {
    const { brightness: b, contrast: c } = this.enhance;
    if (b === 1 && c === 1 && !rect) return video;
    const W = video.videoWidth, H = video.videoHeight;
    const r = rect ?? { x: 0, y: 0, w: W, h: H };
    const cv = this.#canvas;
    if (cv.width !== r.w || cv.height !== r.h) {
      cv.width = r.w;
      cv.height = r.h;
    }
    this.#ctx.filter = b === 1 && c === 1 ? 'none' : `brightness(${b}) contrast(${c})`;
    this.#ctx.drawImage(video, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); // 1:1 piksel, ölçek yok
    return cv;
  }

  /** Kırpma durumu (HUD için): null = tam kare. */
  crop = null;
  #cropF = null; // yumuşatılmış kutu (piksel, float)
  #fullNext = true;
  #full = new Float32Array(0);

  /**
   * Önceki maskenin sınır kutusundan kare kırpma bölgesi (piksel). Kişi yoksa / kenara değdiyse null (tam kare).
   * @param {{empty:boolean,x0:number,y0:number,x1:number,y1:number}} bbox normalize, v aşağı
   */
  #cropRect(bbox, W, H) {
    const C = config.input.crop;
    if (!C.enabled || this.#spec.kind !== 'segmenter' || !bbox || bbox.empty || this.#fullNext) {
      this.#cropF = null;
      return null;
    }
    const bx0 = bbox.x0 * W, bx1 = bbox.x1 * W, by0 = bbox.y0 * H, by1 = bbox.y1 * H;
    let side = Math.max(bx1 - bx0, by1 - by0) * (1 + 2 * C.margin);
    side = Math.min(Math.max(side, C.minSize * H), H, W);
    const target = { cx: (bx0 + bx1) / 2, cy: (by0 + by1) / 2, s: side };
    const f = this.#cropF;
    if (f) {
      f.cx += (target.cx - f.cx) * C.smooth;
      f.cy += (target.cy - f.cy) * C.smooth;
      // Büyüme anında (uzuv kaçmasın), küçülme yumuşak.
      f.s = target.s > f.s ? target.s : f.s + (target.s - f.s) * C.smooth;
    } else this.#cropF = target;
    const g = this.#cropF;
    const s = Math.round(Math.min(g.s, H, W));
    const x = Math.round(Math.min(Math.max(g.cx - s / 2, 0), W - s));
    const y = Math.round(Math.min(Math.max(g.cy - s / 2, 0), H - s));
    return { x, y, w: s, h: s };
  }

  /** Bir video karesini işler. Zaman damgası monoton artmalı. @param bbox önceki maskenin kutusu (kırpma için) */
  process(video, bbox) {
    if (!this.task) return;
    let ts = performance.now();
    if (ts <= this.#lastTs) ts = this.#lastTs + 1;
    this.#lastTs = ts;

    const t0 = performance.now();
    const spec = this.#spec;
    const W = video.videoWidth, H = video.videoHeight;
    const rect = this.#cropRect(bbox, W, H);
    this.crop = rect;
    this.#fullNext = false;
    const src = this.#source(video, rect);
    if (spec.kind === 'segmenter') {
      this.task.segmentForVideo(src, ts, (result) => {
        const masks = result.confidenceMasks;
        const mask = masks?.[spec.maskIndex];
        if (rect && mask) this.#emitCropped(mask, rect, W, H, spec.background);
        else this.#emit(masks, mask, spec.background);
      });
    } else {
      this.task.detectForVideo(src, ts, (result) => {
        this.landmarks = result.landmarks?.[0] ? result.landmarks[0].map((l) => ({ ...l })) : null;
        const masks = result.segmentationMasks;
        this.#emit(masks, masks?.[0], false);
      });
    }
    this.lastMs = performance.now() - t0;
  }

  /** Kırpılmış maskeyi tam kare tampona yerleştirir; dışı "kişi yok". Maske kırpma kenarına değiyorsa sonraki kare tam. */
  #emitCropped(mask, r, W, H, isBackground) {
    const data = mask.getAsFloat32Array();
    const mw = mask.width, mh = mask.height;
    if (this.#full.length !== W * H) this.#full = new Float32Array(W * H);
    const full = this.#full;
    full.fill(isBackground ? 1 : 0);
    const cw = Math.min(mw, W - r.x), ch = Math.min(mh, H - r.y);
    for (let y = 0; y < ch; y++) full.set(data.subarray(y * mw, y * mw + cw), (r.y + y) * W + r.x);

    // Kenar kontrolü: kırpma kenarı kare kenarı değilse ve orada kişi varsa → kaçan parça olabilir.
    const E = config.input.crop.edgePx;
    const person = (v) => (isBackground ? 1 - v : v) > 0.5;
    const hit = (x, y) => person(data[y * mw + x]);
    let touch = false;
    for (let k = 0; k < E && !touch; k++) {
      for (let x = 0; x < cw && !touch; x += 2) {
        if ((r.y > 0 && hit(x, k)) || (r.y + mh < H && hit(x, mh - 1 - k))) touch = true;
      }
      for (let y = 0; y < ch && !touch; y += 2) {
        if ((r.x > 0 && hit(k, y)) || (r.x + mw < W && hit(mw - 1 - k, y))) touch = true;
      }
    }
    this.#fullNext = touch;
    this.onMask(full, W, H, isBackground);
  }

  #emit(masks, mask, isBackground) {
    if (!mask) {
      this.onMask(null, 0, 0);
      return;
    }
    const data = mask.getAsFloat32Array();
    if (!this.#loggedShape) {
      this.#loggedShape = true;
      console.info(`[segmenter] maske sayısı=${masks.length}, boyut=${mask.width}x${mask.height}`);
    }
    this.onMask(data, mask.width, mask.height, isBackground);
  }
}
