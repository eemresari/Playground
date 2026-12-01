// vision.worker.js: module worker; MediaPipe görevleri (selfie segmentasyon + poz-lite + el) burada çalışır (ADR-0024).
// Mantık workerCore.js'te (saf, test edilir); bu dosya yalnız @mediapipe/tasks-vision'ı yükler ve mesajları köprüler.
// Vite: `new Worker(new URL('./vision.worker.js', import.meta.url), { type: 'module' })` (vision.js).
//
// Bilinen tuzak (T1 spike, lab/vision/OLCUM.md): tasks-vision module worker'da wasm yükleyiciyi `import()` ile alır; aynı URL ikinci
// kez çalışmaz ('ModuleFactory not set.'). Her görev (ve her GPU→CPU yeniden denemesi) için `wasmLoaderPath`'e benzersiz `?k=n` eklenir.

import { FilesetResolver, HandLandmarker, ImageSegmenter, PoseLandmarker } from '@mediapipe/tasks-vision';
import { createWorkerCore } from './workerCore.js';

const now = () => performance.now();

/** Görev başına GPU (config.delegate) → CPU (fallbackDelegate) denemesi; hepsi başarısızsa null. */
async function loadTasks(m) {
  const info = { delegates: {}, errors: [] };
  const fileset0 = await FilesetResolver.forVisionTasks(m.wasmBase, true);
  let seq = 0;
  const filesetFor = () => ({ ...fileset0, wasmLoaderPath: `${fileset0.wasmLoaderPath}?k=${++seq}` });
  const order = [...new Set([m.delegate, m.fallbackDelegate].filter(Boolean))];

  const make = async (name, url, create) => {
    for (const delegate of order) {
      try {
        const task = await create(filesetFor(), { modelAssetPath: url, delegate });
        info.delegates[name] = delegate;
        return task;
      } catch (e) {
        info.errors.push(`${name}/${delegate}: ${e?.message ?? e}`.slice(0, 300));
      }
    }
    return null;
  };

  const { url: segUrl } = m.seg;
  const { url: poseUrl, ...poseOpts } = m.pose;
  const { url: handUrl, ...handOpts } = m.hand;
  const seg = await make('seg', segUrl, (fs, baseOptions) =>
    ImageSegmenter.createFromOptions(fs, { baseOptions, runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false }),
  );
  const pose = await make('pose', poseUrl, (fs, baseOptions) =>
    PoseLandmarker.createFromOptions(fs, { baseOptions, runningMode: 'VIDEO', ...poseOpts }),
  );
  const hand = await make('hand', handUrl, (fs, baseOptions) =>
    HandLandmarker.createFromOptions(fs, { baseOptions, runningMode: 'VIDEO', ...handOpts }),
  );
  return { seg, pose, hand, delegates: info.delegates, errors: info.errors };
}

const core = createWorkerCore({ loadTasks, post: (msg, transfer) => self.postMessage(msg, transfer ?? []), now });
self.onmessage = (ev) => {
  core.handle(ev.data);
};
