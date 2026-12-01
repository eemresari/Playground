// lab/vision/tasks.js: ana iş parçacığı ve worker'ın paylaştığı MediaPipe sarmalayıcısı (spike; legacy segmenter.js'ten sadeleşti).
import { FilesetResolver, HandLandmarker, ImageSegmenter, PoseLandmarker } from '@mediapipe/tasks-vision';

const now = () => performance.now();

/**
 * @param {{ wasmBase: string, models: {seg:string,pose:string,hand:string}, delegate: 'GPU'|'CPU', useModule?: boolean }} o
 * Her görev için GPU kurulamazsa CPU'ya düşer; hangi delegate'in tuttuğu ve hatalar döner.
 */
export async function createTasks({ wasmBase, models, delegate, useModule = false, bust = false }) {
  const info = { delegates: {}, errors: [], initMs: {} };
  const fileset0 = await FilesetResolver.forVisionTasks(wasmBase, useModule);
  info.fileset = fileset0.wasmLoaderPath;
  let seq = 0;
  // Module worker'da yükleyici import() ile alınır; aynı URL ikinci kez çalışmaz → 'ModuleFactory not set'. bust: her görev için benzersiz sorgu.
  const filesetFor = () => (bust ? { ...fileset0, wasmLoaderPath: `${fileset0.wasmLoaderPath}?k=${++seq}` } : fileset0);
  const make = async (name, factory) => {
    for (const d of delegate === 'GPU' ? ['GPU', 'CPU'] : ['CPU']) {
      const t0 = now();
      try {
        const task = await factory({ modelAssetPath: models[name], delegate: d }, filesetFor());
        info.delegates[name] = d;
        info.initMs[name] = Math.round(now() - t0);
        return task;
      } catch (e) {
        info.errors.push(`${name}/${d}: ${e?.message ?? e}`.slice(0, 300));
      }
    }
    return null;
  };
  const tasks = { info };
  tasks.seg = await make('seg', (b, fileset) => ImageSegmenter.createFromOptions(fileset, { baseOptions: b, runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false }));
  tasks.pose = await make('pose', (b, fileset) => PoseLandmarker.createFromOptions(fileset, { baseOptions: b, runningMode: 'VIDEO', numPoses: 1 }));
  tasks.hand = await make('hand', (b, fileset) => HandLandmarker.createFromOptions(fileset, { baseOptions: b, runningMode: 'VIDEO', numHands: 2 }));
  return tasks;
}

/** Bir kamera karesini işler. maskBuf: çağıran sahibi Float32Array (maske kopyası; getAsFloat32Array + set). */
export function runFrame(tasks, src, ts, { doSeg = true, doPose, doHand }, maskBuf, segSrc = null) {
  const out = { segMs: null, copyMs: null, poseMs: null, handMs: null, poseFound: null, hands: null, maskW: 0, maskH: 0, cover: null };
  if (doSeg && tasks.seg) {
    const t0 = now();
    tasks.seg.segmentForVideo(segSrc ?? src, ts, (r) => {
      const m = r.confidenceMasks?.[0];
      if (!m) return;
      const c0 = now();
      const a = m.getAsFloat32Array();
      if (maskBuf.length !== a.length) out.resize = a.length;
      else maskBuf.set(a);
      out.copyMs = now() - c0;
      out.maskW = m.width;
      out.maskH = m.height;
    });
    out.segMs = now() - t0;
  }
  if (doPose && tasks.pose) {
    const t0 = now();
    const r = tasks.pose.detectForVideo(src, ts);
    out.poseMs = now() - t0;
    out.poseFound = (r.landmarks?.length ?? 0) > 0;
    out.poseLm = r.landmarks?.[0]?.length ?? 0;
  }
  if (doHand && tasks.hand) {
    const t0 = now();
    const r = tasks.hand.detectForVideo(src, ts);
    out.handMs = now() - t0;
    out.hands = r.landmarks?.length ?? 0;
  }
  return out;
}

/** Maske kapsama oranı (>0.5 piksel payı) */
export function coverage(buf) {
  let n = 0;
  for (let i = 0; i < buf.length; i += 7) if (buf[i] > 0.5) n++;
  return n / Math.ceil(buf.length / 7);
}

export function summarize(a) {
  const v = a.filter((x) => x != null).sort((x, y) => x - y);
  if (!v.length) return { n: 0 };
  const q = (p) => v[Math.min(v.length - 1, Math.floor(p * v.length))];
  const mean = v.reduce((s, x) => s + x, 0) / v.length;
  return { n: v.length, mean: +mean.toFixed(2), p50: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), max: +v[v.length - 1].toFixed(2) };
}
