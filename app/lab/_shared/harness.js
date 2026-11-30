// harness.js: deneme sayfalarının ortak iskeleti (F4-plan T1).
//
// SÖZLEŞME (testler ve ana oturum bunu okur; sayfa kendini onaylamaz, eşik kararı testte verilir):
//   window.lab = { id, api, ready }
//     api   : denemenin test için açtığı işlevler/nesneler (sayfa kurulumu bitince dolar; ready'den önce okuma)
//     ready : Promise<Result>, HİÇBİR ZAMAN reddedilmez; hata → { ok:false, error }
//   Result = {
//     ok: boolean, error?: string, id,
//     threeRevision: string,                    // THREE.REVISION ('181' beklenir)
//     backend: 'webgpu'|'webgl'|null,           // renderer yoksa null
//     adapter: { vendor, architecture, description, isFallbackAdapter } | null,
//     metrics: { [etiket]: { frames, cpuMs:{n,min,max,mean,p50,p95,p99}, intervalMs:{...}, fps, gpuMs:{...}|null, gpuRejected } },
//     values: { ... }                           // denemeye özgü ham ölçümler
//   }
//   window.lab hemen (modül çalışınca) tanımlıdır; testler `await page.waitForFunction(() => window.lab)` sonra
//   `await page.evaluate(() => window.lab.ready)`.
//
// Kullanım:
//   import { defineLab } from '../_shared/harness.js';
//   defineLab({ id: 'ornek', async run(ctx) { const r = await ctx.createRenderer(); ...; return { values: {...} }; } });
//   ctx = { id, params: URLSearchParams, api, metrics, createRenderer(opts), measure(etiket, n, step, opts) }
import * as THREE from 'three/webgpu';
import { lab as cfg } from '../config.js';
import { summarize } from './stats.js';
import { analyzePixels } from './mask.js';

export { THREE };

export const labParams = () => new URLSearchParams(location.search);

const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

/** navigator.gpu adaptör bilgisi (yoksa null). Yeni Chrome'da alan GPUAdapterInfo'dadır (`adapter.info`). */
export async function adapterInfo() {
  const a = await navigator.gpu?.requestAdapter();
  if (!a) return null;
  const i = a.info ?? {};
  return { vendor: i.vendor ?? '', architecture: i.architecture ?? '', description: i.description ?? '', isFallbackAdapter: i.isFallbackAdapter ?? a.isFallbackAdapter ?? null };
}

/**
 * Kare maliyeti ölçümü. step(i) her karede rAF'ten sonra çağrılır (sync ya da async; await edilir).
 * cpuMs = step süresi (JS tarafı). intervalMs = ardışık rAF aralığı (fps). gpuMs = renderer verildiyse ve
 * `timestamp-query` varsa GPU ms/kare: her gpuBatch karede three'nin çözdüğü SON karenin render süresi örneklenir
 * (three resolveTimestampsAsync son karenin toplamını döner). Geçersiz örnek (negatif/NaN/≥ gpuMaxMs; Apple Metal'de
 * boş geçişlerde görüldü) atılır, sayısı gpuRejected'ta. Geçerli örnek yoksa gpuMs = null.
 * @param {number} n ölçülen kare
 * @param {(i:number)=>unknown} step
 * @param {{warmup?:number, renderer?:any, gpuBatch?:number}} [opts]
 */
export async function measureFrames(n, step, { warmup = cfg.measure.warmupFrames, renderer = null, gpuBatch = cfg.measure.gpuBatch } = {}) {
  const useGpu = !!renderer && renderer.backend?.trackTimestamp === true;
  const gpu = [];
  let gpuRejected = 0;
  let sinceResolve = 0;
  const resolveGpu = async () => {
    if (!useGpu || !sinceResolve) return;
    const ms = await renderer.resolveTimestampsAsync('render');
    if (Number.isFinite(ms) && ms >= 0 && ms < cfg.measure.gpuMaxMs) gpu.push(ms);
    else gpuRejected++;
    sinceResolve = 0;
  };
  for (let i = 0; i < warmup; i++) {
    await nextFrame();
    await step(-1 - i);
    if (useGpu && ++sinceResolve >= gpuBatch) await resolveGpu();
  }
  await resolveGpu();
  gpu.length = 0; // ısınma örnekleri ölçüme girmez
  gpuRejected = 0;
  const cpu = [];
  const interval = [];
  let prev = await nextFrame();
  for (let i = 0; i < n; i++) {
    const t = await nextFrame();
    interval.push(t - prev);
    prev = t;
    const t0 = performance.now();
    await step(i);
    cpu.push(performance.now() - t0);
    if (useGpu && ++sinceResolve >= gpuBatch) await resolveGpu();
  }
  await resolveGpu();
  const iv = summarize(interval);
  return { frames: n, cpuMs: summarize(cpu), intervalMs: iv, fps: 1000 / iv.mean, gpuMs: useGpu && gpu.length ? summarize(gpu) : null, gpuRejected };
}

/**
 * WebGPURenderer + canvas (1280×720, DPR 1, clearColor 0x000000). Geri döner:
 *   { THREE, renderer, canvas, width, height, backend, hasTimestamp,
 *     render(scene, camera)        → canvas'a çizer (sync),
 *     readPixels(scene, camera)    → 8 bit RenderTarget'a çizer, RGBA döner (satır 0 = üst),
 *     analyze(scene, camera)       → readPixels + analyzePixels (köşeler, maske içi luma),
 *     measureFrames(scene|fn, n, opts) → measureFrames; scene+camera verilirse her karede render }
 * timestamps: true → GPU ms ölçümü (trackTimestamp). Dikkat: açıkken render'lar yalnız measureFrames içinde çözülür;
 * sorgu havuzu 256 → çözmeden ~128 render sonrası uyarı verir. Ölçmeyen sayfalarda false bırak.
 */
export async function createRenderer({ width = cfg.resolution.width, height = cfg.resolution.height, canvas = null, append = true, timestamps = false } = {}) {
  if (!navigator.gpu) throw new Error('WebGPU yok (navigator.gpu); Chrome/Edge/Electron gerekli');
  const cv = canvas ?? document.createElement('canvas');
  const renderer = new THREE.WebGPURenderer({ canvas: cv, antialias: false, trackTimestamp: timestamps });
  await renderer.init();
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  cv.style.display = 'block';
  cv.style.width = `${width}px`;
  cv.style.height = `${height}px`;
  renderer.setClearColor(cfg.render.clearColor, cfg.render.clearAlpha);
  if (append && !canvas) document.body.appendChild(cv);

  const backend = renderer.backend?.isWebGPUBackend === true ? 'webgpu' : 'webgl';
  const hasTimestamp = timestamps && renderer.backend?.trackTimestamp === true;
  const rt = new THREE.RenderTarget(width, height, { type: THREE.UnsignedByteType, depthBuffer: true });

  const self = {
    THREE, renderer, canvas: cv, width, height, backend, hasTimestamp,
    render(scene, camera) {
      renderer.render(scene, camera);
    },
    async readPixels(scene, camera) {
      renderer.setRenderTarget(rt);
      renderer.setClearColor(cfg.render.clearColor, cfg.render.clearAlpha);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      const px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, width, height);
      return new Uint8Array(px.buffer, px.byteOffset, px.byteLength);
    },
    async analyze(scene, camera) {
      return analyzePixels(await self.readPixels(scene, camera), width, height, cfg);
    },
    measureFrames(target, n = cfg.measure.frames, opts = {}) {
      const step = typeof target === 'function' ? target : () => renderer.render(target.scene, target.camera);
      return measureFrames(n, step, { renderer, ...opts });
    },
    dispose() {
      rt.dispose();
      renderer.dispose();
    },
  };
  return self;
}

/** Sözleşmeyi kurar ve window.lab'i hemen tanımlar. run(ctx) → { values?, metrics? } | void. */
export function defineLab({ id, run }) {
  const api = {};
  const metrics = {};
  const params = labParams();
  let rendererRef = null;
  const ctx = {
    id,
    params,
    api,
    metrics,
    async createRenderer(opts) {
      rendererRef = await createRenderer(opts);
      return rendererRef;
    },
    /** Sayfa içi ölçüm: sonuç metrics[etiket]'e yazılır (renderer varsa GPU ms de). */
    async measure(label, n, step, opts = {}) {
      const m = await measureFrames(n, step, { renderer: rendererRef?.renderer ?? null, ...opts });
      metrics[label] = m;
      return m;
    },
  };
  const ready = (async () => {
    const head = { id, threeRevision: THREE.REVISION };
    try {
      const adapter = await adapterInfo();
      const out = (await run(ctx)) ?? {};
      return { ok: true, ...head, backend: rendererRef?.backend ?? null, adapter, metrics: { ...metrics, ...(out.metrics ?? {}) }, values: out.values ?? {} };
    } catch (e) {
      console.error(`[lab:${id}]`, e);
      return {
        ok: false, error: String(e?.stack ?? e?.message ?? e), ...head,
        backend: rendererRef?.backend ?? null, adapter: await adapterInfo().catch(() => null), metrics, values: {},
      };
    }
  })();
  window.lab = { id, api, ready };
  return window.lab;
}
