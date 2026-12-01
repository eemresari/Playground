// lab/vision/worker.js: module worker; MediaPipe görevleri burada (B/C yolu denemesi).
import { coverage, createTasks, runFrame } from './tasks.js';

let tasks = null;
let maskBuf = new Float32Array(256 * 256);
const err = (e) => String(e?.stack ?? e?.message ?? e).slice(0, 600);

self.onmessage = async (ev) => {
  const m = ev.data;
  if (m.type === 'init') {
    try {
      tasks = await createTasks({ ...m.opts, useModule: m.useModule, bust: m.bust });
      self.postMessage({ type: 'ready', info: tasks.info, hasGL: typeof OffscreenCanvas !== 'undefined' });
    } catch (e) {
      self.postMessage({ type: 'initError', error: err(e) });
    }
  } else if (m.type === 'frame') {
    const t0 = performance.now();
    try {
      const out = runFrame(tasks, m.bitmap, m.ts, m.plan, maskBuf);
      if (out.resize) maskBuf = new Float32Array(out.resize);
      if (out.cover === null && out.copyMs != null && m.n % 10 === 0) out.cover = coverage(maskBuf);
      m.bitmap.close();
      const t1 = performance.now();
      // 1 MB maske kopyası ana iş parçacığına (transfer): bu da gerçek hatta olacak maliyet
      const mask = out.copyMs != null ? maskBuf.slice() : null;
      out.sliceMs = performance.now() - t1;
      out.workerMs = performance.now() - t0;
      out.n = m.n;
      out.sentAt = m.sentAt;
      self.postMessage({ type: 'result', out, mask }, mask ? [mask.buffer] : []);
    } catch (e) {
      self.postMessage({ type: 'frameError', n: m.n, error: err(e) });
    }
  }
};
