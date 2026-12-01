// HTML Kaynak (deneme) — aynı origin, ekran dışı bir iframe içindeki WebGL2 sayfasının canvas'ı her kare WebGPU texture'a
// kopyalanır (CanvasTexture + needsUpdate → copyExternalImageToTexture) ve gövde maskesiyle ışık olarak çizilir.
// Zemin siyah kalır (ışık × maske); yüz koruma platformda uygulanır (efekt ışığı gövde quad'ında kısılır).
// Kopya süresi stats()'ta, ayrıntılı ölçüm measure()'da (DEV: window.gommage.layer('htmlSource').measure()).

import * as THREE from 'three/webgpu';
import { uniform, uv, texture } from 'three/tsl';
import { htmlSourceConfig, modes, resolutions, ranges, source, stats as statsCfg, measure as measureCfg } from './config.js';
import { summarize, percentile } from './stats.js';
import thumbnail from './thumb.svg?raw';

const resolutionOf = (key) => resolutions.find((r) => r.value === key) ?? resolutions[0];
const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '—');

export default {
  id: 'htmlSource',
  name: 'HTML Kaynak (deneme)',
  description: 'Bir HTML/WebGL sayfasının çıktısını bedenin üzerine ışık olarak düşürür. Kopya maliyeti ölçülür.',
  tags: ['deneme', 'html', 'ölçüm'],
  thumbnail,
  order: 90,
  ranges,
  defaults: () => structuredClone(htmlSourceConfig),

  basic: [
    { type: 'segmented', key: 'mode', label: 'Mod', hint: 'Bölünmüş: sol kırmızı, sağ mavi. Beyaz: yüz koruma testi. Plazma: hareketli.', options: modes },
    { type: 'segmented', key: 'resolution', label: 'Çözünürlük', hint: 'Kaynak canvas boyutu. Büyüdükçe kopya maliyeti artar.', options: resolutions.map(({ label, value }) => ({ label, value })) },
    { key: 'intensity', label: 'Yoğunluk', hint: 'Işığın gücü.', min: 0, max: 2, step: 0.01, format: 'pct' },
  ],
  advanced: [],

  /** @param {import('../types.js').EffectContext} ctx */
  create(ctx) {
    const params = structuredClone(htmlSourceConfig);
    const renderer = ctx.renderer;

    // --- ışık ----------------------------------------------------------------------------------------------------
    const uIntensity = uniform(params.intensity);
    const uReady = uniform(0); // kaynak hazır değilken (yükleniyor) ışık yok
    const placeholder = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    placeholder.needsUpdate = true;
    const texNode = texture(placeholder);
    // Quad uv'si v yukarı; CanvasTexture flipY=true → canvas'ın üstü v=1. Projektör uzayında doğrudan örneklenir.
    const light = texNode.sample(uv()).rgb.mul(ctx.nodes.mask).mul(uIntensity).mul(uReady);

    // --- kaynak iframe -------------------------------------------------------------------------------------------
    let iframe = null;
    let win = null;
    let canvas = null;
    let canvasTex = null;
    let loadedKey = '';
    let wantKey = '';
    let loadToken = 0;
    let readyPromise = Promise.resolve();
    let disposed = false;

    // --- istatistik ----------------------------------------------------------------------------------------------
    const copyRing = [];
    let srcFrames0 = 0;
    let srcT0 = performance.now();
    let srcFps = 0;
    let m = null; // aktif ölçüm fazı

    // copyExternalImageToTexture süresi: yalnız bizim canvas'ımız için sarılır (CPU'da çağrının süresi).
    const queue = renderer.backend?.device?.queue ?? null;
    let wrapper = null;
    if (queue && typeof queue.copyExternalImageToTexture === 'function') {
      const orig = queue.copyExternalImageToTexture;
      wrapper = function (src, ...rest) {
        if (!canvas || src?.source !== canvas) return orig.call(this, src, ...rest);
        const t0 = performance.now();
        try {
          return orig.call(this, src, ...rest);
        } finally {
          const ms = performance.now() - t0;
          copyRing.push(ms);
          if (copyRing.length > statsCfg.copyWindow) copyRing.shift();
          if (m && m.recording) m.rec.copyMs.push(ms);
        }
      };
      queue.copyExternalImageToTexture = wrapper;
    }

    function removeFrame() {
      if (iframe) iframe.remove();
      iframe = win = canvas = null;
    }

    function load() {
      const res = resolutionOf(params.resolution);
      const mode = modes.some((x) => x.value === params.mode) ? params.mode : modes[0].value;
      const key = `${mode}|${res.value}`;
      if (key === wantKey) return readyPromise;
      wantKey = key;
      const token = ++loadToken;
      uReady.value = 0;
      readyPromise = new Promise((resolve, reject) => {
        // Başarısız yükleme: yarım kalan iframe kaldırılır, wantKey sıfırlanır → aynı ayarla yeniden denenebilir
        const failLoad = (err) => {
          f.remove();
          if (token === loadToken) wantKey = '';
          reject(err);
        };
        const f = document.createElement('iframe');
        f.setAttribute('aria-hidden', 'true');
        f.tabIndex = -1;
        f.title = 'HTML Kaynak';
        f.style.cssText = `position:fixed;left:${source.offscreenLeftPx}px;top:0;width:${res.w}px;height:${res.h}px;border:0;pointer-events:none;`;
        const timer = setTimeout(() => failLoad(new Error('HTML Kaynak: iframe yüklenemedi (zaman aşımı)')), source.loadTimeoutMs);
        f.addEventListener('load', () => {
          clearTimeout(timer);
          if (disposed || token !== loadToken) {
            f.remove();
            return resolve();
          }
          const w = f.contentWindow;
          const c = w?.studioCanvas ?? w?.document?.querySelector('canvas');
          if (!c) return failLoad(new Error('HTML Kaynak: sayfada canvas yok'));
          const tex = new THREE.CanvasTexture(c);
          tex.colorSpace = THREE.SRGBColorSpace; // ışık lineer iş akışında; çıkışta sRGB'ye geri kodlanır
          tex.generateMipmaps = false;
          tex.minFilter = THREE.LinearFilter;
          tex.magFilter = THREE.LinearFilter;
          const oldFrame = iframe;
          const oldTex = canvasTex;
          iframe = f;
          win = w;
          canvas = c;
          canvasTex = tex;
          loadedKey = key;
          srcFrames0 = w.studioFrames ?? 0;
          srcT0 = performance.now();
          texNode.value = tex;
          uReady.value = 1;
          oldFrame?.remove();
          oldTex?.dispose();
          resolve();
        });
        const q = new URLSearchParams({ mode, w: String(res.w), h: String(res.h), drive: source.drive });
        f.src = `${source.url}?${q}`;
        document.body.appendChild(f);
      });
      readyPromise.catch((e) => console.error(e));
      return readyPromise;
    }

    load();

    // --- ölçüm ---------------------------------------------------------------------------------------------------
    function beginPhase(active, frames) {
      return new Promise((resolve, reject) => {
        const rec = { frameMs: [], updateMs: [], copyMs: [], gpuMs: [] };
        m = { active, warm: measureCfg.warmupFrames, need: frames, rec, recording: false, prevNow: null, n: 0, resolve, gpuBusy: false };
        const timeout = measureCfg.timeoutBaseMs + frames * measureCfg.timeoutPerFrameMs;
        m.timer = setTimeout(() => {
          m = null;
          reject(new Error('HTML Kaynak ölçümü: kare akmıyor (katman kapalı mı?)'));
        }, timeout);
      });
    }

    function stepPhase(frame, updateMs) {
      const p = m;
      if (!p) return;
      if (p.warm > 0) {
        p.warm--;
        p.prevNow = frame.now;
        if (p.warm === 0) p.recording = true;
        return;
      }
      if (p.prevNow !== null) p.rec.frameMs.push(frame.now - p.prevNow);
      p.prevNow = frame.now;
      p.rec.updateMs.push(updateMs);
      p.n++;
      if (p.gpuTrack && p.n % measureCfg.gpuEveryFrames === 0 && !p.gpuBusy) {
        p.gpuBusy = true;
        renderer
          .resolveTimestampsAsync('render')
          .then((ms) => {
            if (Number.isFinite(ms) && ms > 0 && p.recording) p.rec.gpuMs.push(ms);
          })
          .catch(() => {})
          .finally(() => {
            p.gpuBusy = false;
          });
      }
      if (p.rec.frameMs.length >= p.need) {
        p.recording = false;
        clearTimeout(p.timer);
        m = null;
        p.resolve(p.rec);
      }
    }

    const sum = (rec) => ({
      frameMs: summarize(rec.frameMs),
      updateMs: summarize(rec.updateMs),
      copyMs: summarize(rec.copyMs),
      gpuMs: summarize(rec.gpuMs),
    });

    /**
     * 300 (config.measure.frames) kare: önce kaynak kapalı (render + kopya yok), sonra açık. Katman açık olmalı.
     * @param {{frames?:number, mode?:string, resolution?:string}} [opts]
     */
    async function measure(opts = {}) {
      const frames = opts.frames ?? measureCfg.frames;
      const saved = { mode: params.mode, resolution: params.resolution };
      params.mode = opts.mode ?? measureCfg.mode;
      params.resolution = opts.resolution ?? params.resolution;
      const res = resolutionOf(params.resolution);
      const hasTs = typeof renderer.hasFeature === 'function' && renderer.hasFeature('timestamp-query');
      const backend = renderer.backend;
      const prevTrack = backend?.trackTimestamp;
      try {
        applyParams();
        await Promise.race([
          readyPromise,
          new Promise((_, rej) => setTimeout(() => rej(new Error('HTML Kaynak: hazır olmadı')), measureCfg.readyTimeoutMs)),
        ]);
        if (hasTs) backend.trackTimestamp = true;
        const runOne = async (active) => {
          const pr = beginPhase(active, frames);
          m.gpuTrack = hasTs;
          return pr;
        };
        const offRec = await runOne(false);
        const onRec = await runOne(true);
        const off = sum(offRec);
        const on = sum(onRec);
        return {
          mode: params.mode,
          resolution: `${res.w}x${res.h}`,
          frames,
          backend: backend?.isWebGPUBackend ? 'webgpu' : 'webgl',
          gpuTimestamp: hasTs,
          copyApi: !!wrapper,
          off,
          on,
          // Ölçüm: açık - kapalı. frameMs rAF aralığıdır (vsync'e kilitliyse fark ~0 çıkar, taşma varsa görünür).
          delta: {
            frameMsMean: on.frameMs.mean - off.frameMs.mean,
            frameMsP50: on.frameMs.p50 - off.frameMs.p50,
            frameMsP95: on.frameMs.p95 - off.frameMs.p95,
            updateMsMean: on.updateMs.mean - off.updateMs.mean,
            gpuMsMean: on.gpuMs.mean - off.gpuMs.mean,
            frameMsPct: ((on.frameMs.mean - off.frameMs.mean) / off.frameMs.mean) * 100,
          },
          sourceFps: srcFps,
        };
      } finally {
        if (hasTs) backend.trackTimestamp = prevTrack ?? false;
        params.mode = saved.mode;
        params.resolution = saved.resolution;
        applyParams();
      }
    }

    async function measureAll(opts = {}) {
      const out = {};
      for (const r of resolutions) out[r.value] = await measure({ ...opts, resolution: r.value });
      return out;
    }

    function applyParams() {
      uIntensity.value = params.intensity;
      load();
    }

    return {
      params,
      light,
      objects: [],
      applyParams,
      update(frame) {
        const t0 = performance.now();
        const run = !(m && !m.active);
        if (run && win && canvas && canvasTex) {
          if (source.drive === 'host') win.studioRender(frame.now / 1000);
          canvasTex.needsUpdate = true;
        }
        stepPhase(frame, performance.now() - t0);
      },
      phase: () => 'SÜREKLİ',
      stats() {
        const now = performance.now();
        if (win && now - srcT0 >= statsCfg.fpsMinIntervalMs) {
          const f = win.studioFrames ?? 0;
          srcFps = ((f - srcFrames0) * 1000) / (now - srcT0);
          srcFrames0 = f;
          srcT0 = now;
        }
        return [
          {
            label: 'Kopya',
            value: copyRing.length ? `${fmt(percentile(copyRing, 50))} ms` : '—',
            sub: `p95 ${fmt(percentile(copyRing, 95))} ms`,
          },
          { label: 'Kaynak', value: `${fmt(srcFps, 0)} fps`, sub: `${resolutionOf(params.resolution).label} · ${loadedKey.split('|')[0] || '—'}` },
        ];
      },
      measure,
      measureAll,
      dispose() {
        disposed = true;
        loadToken++;
        if (m) {
          clearTimeout(m.timer);
          m = null;
        }
        if (queue && wrapper && queue.copyExternalImageToTexture === wrapper) delete queue.copyExternalImageToTexture;
        removeFrame();
        canvasTex?.dispose();
        placeholder.dispose();
      },
    };
  },
};
