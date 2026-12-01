// lab/varlik/page/page.js — T10b sınamaları (window.spike.*). Her işlev JSON döner; driver (run.mjs) toplar.
import * as THREE from '/three/build/three.module.js';
import { GLTFLoader } from '/three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from '/three/examples/jsm/loaders/DRACOLoader.js';

const V = 'varlik://depo/';
const violations = [];
document.addEventListener('securitypolicyviolation', (e) => {
  violations.push({ directive: e.effectiveDirective, blocked: e.blockedURI, sample: e.sample?.slice(0, 40) });
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const withTimeout = (p, ms, what) => Promise.race([p, wait(ms).then(() => { throw new Error(`${what}: ${ms} ms zaman aşımı`); })]);
const errStr = (e) => `${e?.name ?? 'Error'}: ${e?.message ?? e}`;

let gpu = null;
async function device() {
  if (gpu) return gpu;
  const adapter = await navigator.gpu.requestAdapter();
  gpu = { adapter, device: await adapter.requestDevice() };
  return gpu;
}

/** Kaynağı rgba8unorm dokusuna kopyalar, (x,y) pikselini okur. */
async function copyAndRead(source, w, h, x, y) {
  const { device: d } = await device();
  const tex = d.createTexture({ size: [w, h], format: 'rgba8unorm',
    usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC | GPUTextureUsage.RENDER_ATTACHMENT });
  d.queue.copyExternalImageToTexture({ source }, { texture: tex }, [w, h]);
  const buf = d.createBuffer({ size: 256, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = d.createCommandEncoder();
  enc.copyTextureToBuffer({ texture: tex, origin: [x, y] }, { buffer: buf, bytesPerRow: 256 }, [1, 1]);
  d.queue.submit([enc.finish()]);
  await buf.mapAsync(GPUMapMode.READ);
  const px = [...new Uint8Array(buf.getMappedRange()).slice(0, 4)];
  buf.unmap();
  tex.destroy();
  return px;
}

const once = (el, ev) => new Promise((res, rej) => {
  el.addEventListener(ev, res, { once: true });
  el.addEventListener('error', () => rej(new Error(`media error ${el.error?.code} ${el.error?.message ?? ''}`)), { once: true });
});

/** S1/S4: video oynatma, arama, döngü, WebGPU'ya kopya (CORS). */
async function video(name, query = '') {
  const out = { name, origin: location.origin };
  const v = document.createElement('video');
  v.crossOrigin = 'anonymous';
  v.muted = true;
  v.loop = true;
  v.playsInline = true;
  v.src = `${V}${name}${query}`;
  document.body.append(v);
  try {
    await withTimeout(once(v, 'loadeddata'), 5000, 'loadeddata');
    out.size = [v.videoWidth, v.videoHeight];
    out.duration = v.duration;
    await v.play();
    const t0 = v.currentTime;
    await wait(500);
    out.playing = v.currentTime > t0 + 0.2;
    out.tAfter500 = +v.currentTime.toFixed(3);
    const s0 = performance.now();
    out.seekTo = v.duration > 5 ? +(v.duration * 0.6).toFixed(1) : 1.0;
    v.currentTime = out.seekTo;
    await withTimeout(once(v, 'seeked'), 3000, 'seeked');
    out.seekedMs = +(performance.now() - s0).toFixed(1);
    // Döngü: sona yakın ara, currentTime'ın geri sarmasını bekle
    v.currentTime = Math.max(0, v.duration - 0.3);
    await withTimeout(once(v, 'seeked'), 3000, 'seeked2');
    const l0 = performance.now();
    let looped = false;
    while (performance.now() - l0 < 3000) {
      await wait(30);
      if (v.currentTime < 0.5 && !v.paused) { looped = true; break; }
    }
    out.looped = looped;
    out.loopMs = +(performance.now() - l0).toFixed(0);
    try {
      out.gpuPixel = await copyAndRead(v, v.videoWidth, v.videoHeight, 4, 4);
      out.gpuCopy = 'ok';
    } catch (e) { out.gpuCopy = errStr(e); }
  } catch (e) { out.error = errStr(e); }
  v.remove();
  return out;
}

/** S2: görsel → WebGPU dokusu (TextureLoader/<img crossOrigin> ve fetch → createImageBitmap). Beklenen 200,100,50. */
async function image(query = '') {
  const url = `${V}color.png${query}`;
  const out = { origin: location.origin, query };
  try {
    const tex = await withTimeout(new THREE.TextureLoader().loadAsync(url), 5000, 'TextureLoader');
    out.imgCrossOrigin = tex.image.crossOrigin;
    out.img = await copyAndRead(tex.image, tex.image.width, tex.image.height, 32, 32);
  } catch (e) { out.img = errStr(e); }
  try {
    const r = await fetch(url);
    const bmp = await createImageBitmap(await r.blob());
    out.fetch = await copyAndRead(bmp, bmp.width, bmp.height, 32, 32);
  } catch (e) { out.fetch = errStr(e); }
  return out;
}

/** S3: Draco (blob Worker + wasm) ve Meshopt (ana iş parçacığı wasm) üretim CSP'si altında. */
async function codecs() {
  const out = { origin: location.origin, csp: document.querySelector('meta[http-equiv]')?.content ?? null };
  const t0 = performance.now();
  try {
    const draco = new DRACOLoader().setDecoderPath('/three/examples/jsm/libs/draco/gltf/').setDecoderConfig({ type: 'wasm' });
    const loader = new GLTFLoader().setDRACOLoader(draco);
    const gltf = await withTimeout(loader.loadAsync(`${V}box-draco.glb`), 6000, 'Draco GLB');
    let verts = 0;
    gltf.scene.traverse((o) => { if (o.isMesh) verts += o.geometry.attributes.position.count; });
    out.draco = { ok: true, verts, ms: +(performance.now() - t0).toFixed(0) };
    draco.dispose();
  } catch (e) { out.draco = { ok: false, error: errStr(e) }; }
  try {
    const { MeshoptDecoder } = await import('/three/examples/jsm/libs/meshopt_decoder.module.js');
    await withTimeout(MeshoptDecoder.ready, 3000, 'Meshopt ready');
    const src = new Uint8Array(await (await fetch(`${V}meshopt.bin`)).arrayBuffer());
    const target = new Uint8Array(16 * 4);
    MeshoptDecoder.decodeVertexBuffer(target, 16, 4, src);
    const ok = target.every((b, i) => b === [0x11, 0x22, 0x33, 0x44][i % 4]);
    out.meshopt = { ok, supported: MeshoptDecoder.supported, first: [...target.slice(0, 4)] };
  } catch (e) { out.meshopt = { ok: false, error: errStr(e) }; }
  await wait(200);
  out.violations = [...violations];
  return out;
}

/** S4: codec sorgusu (Electron ve Chromium). */
const canPlay = () => {
  const v = document.createElement('video');
  return {
    mp4: v.canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"'),
    webmVp9: v.canPlayType('video/webm; codecs="vp9"'),
    webmVp8: v.canPlayType('video/webm; codecs="vp8"'),
  };
};

/** S5: dosya girişi ve bırakma. */
const fileEvents = [];
const record = async (via, files) => {
  for (const f of files) {
    const head = [...new Uint8Array(await f.slice(0, 4).arrayBuffer())];
    fileEvents.push({ via, name: f.name, size: f.size, type: f.type, head });
  }
};
document.getElementById('file').addEventListener('change', (e) => record('input', e.target.files));
const drop = document.getElementById('drop');
drop.addEventListener('dragover', (e) => e.preventDefault());
drop.addEventListener('drop', (e) => { e.preventDefault(); record('drop', e.dataTransfer.files); });
async function syntheticDrop() {
  const dt = new DataTransfer();
  dt.items.add(new File([new Uint8Array([1, 2, 3, 4, 5])], 'sentetik.png', { type: 'image/png' }));
  drop.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
  const accepted = !drop.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  await wait(50);
  return { accepted };
}

/** S6: totalMB veri, chunkMB parçalarla invoke; eşzamanlı ping gidiş-dönüş p95. */
async function ipc(totalMB = 256, chunkMB = 8) {
  const host = window.spikeHost;
  const chunk = new Uint8Array(chunkMB * 1024 * 1024);
  for (let i = 0; i < chunk.length; i += 4096) chunk[i] = i & 0xff;
  const blob = new Blob(Array.from({ length: totalMB / chunkMB }, () => chunk));
  const pings = [];
  let pinging = true;
  const pinger = (async () => {
    while (pinging) {
      const t = performance.now();
      await host.invoke('ping');
      pings.push(performance.now() - t);
      await wait(10);
    }
  })();
  // boşta ping tabanı
  const idle = [];
  for (let i = 0; i < 20; i++) { const t = performance.now(); await host.invoke('ping'); idle.push(performance.now() - t); }
  const t0 = performance.now();
  const id = await host.invoke('imp-begin');
  for (let off = 0; off < blob.size; off += chunk.length) {
    const part = new Uint8Array(await blob.slice(off, off + chunk.length).arrayBuffer());
    await host.invoke('imp-chunk', id, part);
  }
  const res = await host.invoke('imp-end', id);
  const ms = performance.now() - t0;
  pinging = false;
  await pinger;
  const p = (arr, q) => { const s = [...arr].sort((a, b) => a - b); return +s[Math.min(s.length - 1, Math.floor(q * s.length))].toFixed(2); };
  return { totalMB, chunkMB, bytes: res.bytes, ms: +ms.toFixed(0), MBps: +(totalMB / (ms / 1000)).toFixed(0),
    pingN: pings.length, pingP95: p(pings, 0.95), pingMax: p(pings, 1), idleP95: p(idle, 0.95) };
}

/** S7 */
async function limits() {
  const adapter = await navigator.gpu.requestAdapter();
  const info = adapter.info ?? {};
  return { maxTextureDimension2D: adapter.limits.maxTextureDimension2D, vendor: info.vendor, architecture: info.architecture,
    description: info.description, deviceDefault: (await adapter.requestDevice()).limits.maxTextureDimension2D };
}

/** S2 ek: CORS gerçekten uygulanıyor mu? crossOrigin'siz img/video (no-cors) kopyası ve ACAO'suz fetch'in tipi. */
async function corsProbe() {
  const out = {};
  try {
    const img = new Image();
    img.src = `${V}color.png?acao=none&p=nocors`;
    await img.decode();
    out.imgNoCrossOrigin = await copyAndRead(img, img.width, img.height, 1, 1);
  } catch (e) { out.imgNoCrossOrigin = errStr(e); }
  try {
    const v = document.createElement('video');
    v.muted = true;
    v.src = `${V}clip.webm?acao=none&p=nocors`;
    await withTimeout(once(v, 'loadeddata'), 5000, 'loadeddata');
    out.videoNoCrossOrigin = await copyAndRead(v, v.videoWidth, v.videoHeight, 1, 1);
  } catch (e) { out.videoNoCrossOrigin = errStr(e); }
  try {
    const r = await fetch(`${V}color.png?acao=none&p=fetchtype`);
    out.fetchNoAcao = { type: r.type, status: r.status, acaoVisible: r.headers.get('access-control-allow-origin') };
  } catch (e) { out.fetchNoAcao = errStr(e); }
  try {
    const r = await fetch(`${V}color.png?acao=star&p=fetchtype`);
    out.fetchStar = { type: r.type, status: r.status };
  } catch (e) { out.fetchStar = errStr(e); }
  return out;
}

window.spike = { corsProbe,  video, image, codecs, canPlay, syntheticDrop, fileEvents, ipc, limits, violations, ready: true };
document.getElementById('out').textContent = 'hazır';
