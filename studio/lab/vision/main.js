// lab/vision/main.js: T1 spike sayfası. Sorgu: mode=off|main|worker|camera|workerinit, seconds, delegate, poseEvery, handEvery,
// handOffset, load, useModule, framesrc=video|bitmap. Sonuç: window.lab.ready (Promise<sonuç>); sayfa kendini onaylamaz.
import * as THREE from 'three/webgpu';
import { coverage, createTasks, runFrame, summarize } from './tasks.js';

const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? Number(q.get(k)) : d);
const opts = {
  mode: q.get('mode') ?? 'off',
  seconds: num('seconds', 10),
  warmupMs: num('warmupMs', 2500),
  delegate: q.get('delegate') ?? 'GPU',
  segEvery: num('segEvery', 1),
  poseEvery: num('poseEvery', 2),
  handEvery: num('handEvery', 2),
  handOffset: num('handOffset', 1),
  load: num('load', 400),
  useModule: q.get('useModule') !== '0',
  render: q.get('render') !== '0',
  bust: q.get('bust') !== '0',
  bare: q.get('bare') === '1',
  segW: num('segW', 0), // >0: segmentasyona video yerine bu genişlikte (16:9) küçültülmüş canvas ver (maske kopyası küçülür)
  nominalMs: num('nominalMs', 1000 / 60), // ekran yenileme periyodu (kayıp kare tahmini için)
};
const base = new URL('./', location.href).href;
const toolOpts = {
  wasmBase: new URL('mediapipe/wasm', base).href,
  models: { seg: new URL('models/selfie_segmenter.tflite', base).href, pose: new URL('models/pose_landmarker_lite.task', base).href, hand: new URL('models/hand_landmarker.task', base).href },
  delegate: opts.delegate,
};
const now = () => performance.now();
const log = (s) => { document.getElementById('log').textContent += `${s}\n`; };
const errs = [];
addEventListener('error', (e) => errs.push(`error: ${e.message}`));
addEventListener('unhandledrejection', (e) => errs.push(`rejection: ${e.reason?.message ?? e.reason}`));
document.addEventListener('securitypolicyviolation', (e) => errs.push(`CSP: ${e.violatedDirective} ${e.blockedURI}`));

// --- render yükü: ~üretim sahnesi hafifliğinde (400 mesh, 1280x720) -----------------------------------------------------
async function startRender() {
  const canvas = document.getElementById('c');
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false });
  await renderer.init();
  renderer.setPixelRatio(1);
  renderer.setSize(1280, 720, false);
  renderer.setClearColor(0x000000, 1);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100);
  cam.position.z = 14;
  scene.add(new THREE.DirectionalLight(0xffffff, 2), new THREE.AmbientLight(0x404040, 1));
  const geo = new THREE.IcosahedronGeometry(0.5, 2);
  const mat = new THREE.MeshStandardNodeMaterial({ color: 0x66aaff, roughness: 0.4 });
  const meshes = [];
  for (let i = 0; i < opts.load; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set((Math.random() - 0.5) * 22, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 6);
    scene.add(m);
    meshes.push(m);
  }
  const stats = { on: false, ts: [], cpu: [] };
  let last = 0;
  const frame = (_t) => {
    const t = _t;
    if (opts.render) {
      const c0 = now();
      for (let i = 0; i < meshes.length; i++) { const m = meshes[i]; m.rotation.x = t * 0.001 + i; m.rotation.y = t * 0.0007 + i; }
      renderer.render(scene, cam);
      if (stats.on) stats.cpu.push(now() - c0);
    }
    if (stats.on) stats.ts.push(now());
    last = t;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return { renderer, stats, backend: renderer.backend?.isWebGPUBackend ? 'webgpu' : 'webgl' };
}

// --- kamera ---------------------------------------------------------------------------------------------------------------
async function startCamera() {
  const video = document.getElementById('v');
  const stream = await navigator.mediaDevices.getUserMedia({ video: opts.bare ? true : { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: false });
  video.srcObject = stream;
  await video.play();
  await new Promise((r) => { const w = () => (video.videoWidth > 0 ? r() : setTimeout(w, 20)); w(); });
  return { video, stream, track: stream.getVideoTracks()[0] };
}

// --- (c)(d) kamera kabul testi -------------------------------------------------------------------------------------------
async function cameraMode() {
  const out = {};
  try {
    const cam = await startCamera();
    const { video } = cam;
    out.size = [video.videoWidth, video.videoHeight];
    out.settings = cam.track.getSettings();
    out.label = cam.track.label;
    let frames = 0;
    const t0 = now();
    await new Promise((res) => {
      const on = () => { frames++; if (now() - t0 < 1500) video.requestVideoFrameCallback(on); else res(); };
      video.requestVideoFrameCallback(on);
    });
    out.rvfcPerSec = +(frames / ((now() - t0) / 1000)).toFixed(1);
    const c = new OffscreenCanvas(64, 64).getContext('2d');
    c.drawImage(video, 0, 0, 64, 64);
    const d = c.getImageData(0, 0, 64, 64).data;
    let sum = 0, nonBlack = 0;
    for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; sum += l; if (l > 8) nonBlack++; }
    out.meanLuma = +(sum / (d.length / 4)).toFixed(1);
    out.nonBlackFrac = +(nonBlack / (d.length / 4)).toFixed(3);
    cam.stream.getTracks().forEach((t) => t.stop());
  } catch (e) {
    out.error = `${e.name}: ${e.message}`;
  }
  return out;
}

// --- ölçüm ----------------------------------------------------------------------------------------------------------------
const plan = (n) => ({
  doSeg: n % opts.segEvery === 0,
  doPose: n % opts.poseEvery === 0,
  doHand: n % opts.handEvery === opts.handOffset % opts.handEvery,
});

async function visionMain(cam, rec) {
  const tasks = await createTasks({ ...toolOpts, useModule: false });
  rec.init = tasks.info;
  let maskBuf = new Float32Array(256 * 256);
  let n = 0, lastTs = 0, segCv = null, segCx = null;
  const loop = () => {
    n++;
    let ts = now(); if (ts <= lastTs) ts = lastTs + 1; lastTs = ts;
    const t0 = now();
    if (opts.segW) {
      if (!segCv) { segCv = document.createElement('canvas'); segCv.width = opts.segW; segCv.height = Math.round(opts.segW * 9 / 16); segCx = segCv.getContext('2d'); }
      segCx.drawImage(cam.video, 0, 0, segCv.width, segCv.height);
    }
    const out = runFrame(tasks, cam.video, ts, plan(n), maskBuf, opts.segW ? segCv : null);
    if (out.resize) maskBuf = new Float32Array(out.resize);
    if (out.copyMs != null && n % 10 === 0) out.cover = coverage(maskBuf);
    const total = now() - t0;
    if (rec.on) { out.total = total; rec.frames.push(out); }
    cam.video.requestVideoFrameCallback(loop);
  };
  cam.video.requestVideoFrameCallback(loop);
}

async function visionWorker(cam, rec) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  rec.workerErrors = [];
  worker.onerror = (e) => rec.workerErrors.push(`onerror: ${e.message} ${e.filename}:${e.lineno}`);
  const ready = await new Promise((resolve) => {
    const to = setTimeout(() => resolve({ type: 'timeout' }), 30000);
    worker.onmessage = (ev) => { if (ev.data.type === 'ready' || ev.data.type === 'initError') { clearTimeout(to); resolve(ev.data); } };
    worker.postMessage({ type: 'init', opts: toolOpts, useModule: opts.useModule, bust: opts.bust });
  });
  rec.workerReady = ready;
  if (ready.type !== 'ready') return false;
  rec.init = ready.info;
  let busy = false, n = 0, skipped = 0;
  worker.onmessage = (ev) => {
    const m = ev.data;
    if (m.type === 'result') {
      busy = false;
      const o = m.out;
      o.rtt = now() - o.sentAt;
      o.mask = m.mask ? m.mask.length : 0;
      if (rec.on) rec.frames.push(o);
    } else if (m.type === 'frameError') { busy = false; rec.workerErrors.push(`frame ${m.error}`); }
  };
  rec.skipped = () => skipped;
  const loop = async () => {
    n++;
    if (busy) { if (rec.on) skipped++; cam.video.requestVideoFrameCallback(loop); return; }
    busy = true;
    const t0 = now();
    const bitmap = await createImageBitmap(cam.video);
    const bitmapMs = now() - t0;
    if (rec.on) rec.bitmapMs.push(bitmapMs);
    worker.postMessage({ type: 'frame', bitmap, ts: now(), n, plan: plan(n), sentAt: now() }, [bitmap]);
    cam.video.requestVideoFrameCallback(loop);
  };
  cam.video.requestVideoFrameCallback(loop);
  return true;
}

async function run() {
  const res = { opts, errs, userAgent: navigator.userAgent };
  if (opts.mode === 'camera') { res.camera = await cameraMode(); res.errs = errs; return res; }
  if (opts.mode === 'workerinit') {
    // yalnız worker içinde MediaPipe kurulumu (B yolu: çalışıyor mu)
    const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    res.workerErrors = [];
    worker.onerror = (e) => res.workerErrors.push(`onerror: ${e.message} ${e.filename}:${e.lineno}`);
    res.ready = await new Promise((resolve) => {
      const to = setTimeout(() => resolve({ type: 'timeout' }), 30000);
      worker.onmessage = (ev) => { clearTimeout(to); resolve(ev.data); };
      worker.postMessage({ type: 'init', opts: toolOpts, useModule: opts.useModule, bust: opts.bust });
    });
    res.errs = errs;
    return res;
  }
  const r = await startRender();
  res.backend = r.backend;
  const cam = opts.mode === 'off' ? null : await startCamera();
  if (cam) res.cam = { size: [cam.video.videoWidth, cam.video.videoHeight] };
  const rec = { on: false, frames: [], bitmapMs: [] };
  if (opts.mode === 'main') await visionMain(cam, rec);
  else if (opts.mode === 'worker') {
    const ok = await visionWorker(cam, rec);
    if (!ok) { res.workerReady = rec.workerReady; res.workerErrors = rec.workerErrors; res.errs = errs; return res; }
  }
  await new Promise((s) => setTimeout(s, opts.warmupMs));
  rec.on = true; r.stats.on = true;
  const t0 = now();
  await new Promise((s) => setTimeout(s, opts.seconds * 1000));
  const dur = (now() - t0) / 1000;
  rec.on = false; r.stats.on = false;
  // render
  const ts = r.stats.ts, iv = [];
  for (let i = 1; i < ts.length; i++) iv.push(ts[i] - ts[i - 1]);
  const median = summarize(iv).p50;
  res.render = {
    seconds: +dur.toFixed(2), frames: ts.length, fps: +(ts.length / dur).toFixed(1), interval: summarize(iv), cpuMs: summarize(r.stats.cpu),
    longFrames: iv.filter((x) => x > opts.nominalMs * 1.5).length, // nominal periyodun 1,5 katını aşan aralık (takılma)
    // gerçek vsync'li ekranda kaybolacak kare tahmini: her aralık için round(aralık/nominal)-1 (headless rAF geriye dönük yetişir, bu yüzden fps sayısı tek başına yanıltır)
    droppedEst: iv.reduce((s, x) => s + Math.max(0, Math.round(x / opts.nominalMs) - 1), 0),
  };
  res.render.smoothRatio = +(res.render.frames / (res.render.frames + res.render.droppedEst)).toFixed(3);
  if (cam) {
    const f = rec.frames;
    res.vision = {
      camFrames: f.length + (rec.skipped?.() ?? 0), processed: f.length, skipped: rec.skipped?.() ?? 0,
      init: rec.init, errors: rec.workerErrors,
      totalMs: summarize(f.map((x) => x.total)), segMs: summarize(f.map((x) => x.segMs)), copyMs: summarize(f.map((x) => x.copyMs)),
      poseMs: summarize(f.map((x) => x.poseMs)), handMs: summarize(f.map((x) => x.handMs)),
      poseFound: f.filter((x) => x.poseFound).length, poseRuns: f.filter((x) => x.poseMs != null).length,
      handFound: f.filter((x) => x.hands > 0).length, handRuns: f.filter((x) => x.handMs != null).length,
      handsMax: Math.max(0, ...f.map((x) => x.hands ?? 0)),
      maskSize: f.find((x) => x.maskW)?.maskW ? [f.find((x) => x.maskW).maskW, f.find((x) => x.maskW).maskH] : null,
      cover: summarize(f.map((x) => x.cover)),
    };
    if (opts.mode === 'worker') {
      res.vision.workerMs = summarize(f.map((x) => x.workerMs));
      res.vision.rttMs = summarize(f.map((x) => x.rtt));
      res.vision.bitmapMs = summarize(rec.bitmapMs);
      res.vision.sliceMs = summarize(f.map((x) => x.sliceMs));
    }
  }
  res.errs = errs;
  return res;
}

window.lab = { opts, ready: run().catch((e) => ({ fatal: String(e?.stack ?? e), errs })) };
