// core/render: WebGPURenderer, program sahnesi, güvenlik bileşimi (yüz koruma), projektör bağlantısı, kare döngüsü.
// Graph → render köprüsü ayrı modülde (bridge.js); main.js ikisini bağlar:
//
//   const r = await createRenderer({ canvas, config, test, assets: { resolveUrl, releaseUrl } });
//   const bridge = createBridge({ store, registry, scene: r.scene, context: r.context, config });
//   r.start((frame) => bridge.update(frame));
//   r.projector.open();
//
// Çizim düzeni (tek renderer, iki CanvasTarget; legacy engine.js'ten sadeleştirildi):
//   0) clearColor 0x000000 yeniden uygulanır (ADR-0006): kare başında, update'ten sonra ve güvenlik bileşiminden
//      önce (frame.js runFrame; operatör zemini değiştirse bile bileşim siyah zeminle çizilir)
//   1) kare güncellemesi (köprü: sinyaller → nesne update)
//   2) program sahnesi → program hedefi (projektör çözünürlüğü; projektör yokken config'teki sanal boyut)
//   3) güvenlik bileşimi (yüz kısması) → projektör canvas'ı (bağlıysa)
//   4) güvenlik bileşimi → önizleme canvas'ı ("contain"; pencere gizliyse atlanır)
// Operatör yalnız 1)–2)'yi bilir; 3)–4)'e, canvas'lara ve clearColor'a erişemez (ADR-0018 §4).
// Döngü projektör bağlıyken onun requestAnimationFrame'iyle döner (kontrol penceresi örtülse de çıktı donmasın).

import { CanvasTarget } from 'three/webgpu';
import { createWebGPURenderer } from './renderer.js';
import { runFrame } from './frame.js';
import { createProgram, drawingSize } from './program.js';
import { createSafetyComposite, createTestFaceSource } from './safety.js';
import { createProjector } from './output.js';
import { createAssets } from './assets.js';

export { createBridge } from './bridge.js';
export { clampFaceDim, faceDimFor, faceFactorAt, isEllipse } from './safety.js';

/**
 * @param {object} o
 * @param {HTMLCanvasElement} o.canvas önizleme canvas'ı (kontrol penceresi)
 * @param {object} o.config platform config (src/config.js)
 * @param {boolean} [o.test] test kancaları (yalnız `?test=1` ve paketsiz; karar main.js'te, ayrıca derleme sabiti)
 * @param {object} [o.assets] varlık URL çözücüsü (ADR-0020 §9; main.js platform.assets'ten enjekte eder, çekirdek
 *   platformu içe aktarmaz): `resolveUrl(id) → Promise<string|null>` (null → 'missing'), `releaseUrl(id)` (kimliğin son
 *   kaynağı bırakılınca; tarayıcıda blob URL)
 */
export async function createRenderer({ canvas, config, test = false, assets: assetSource = {} }) {
  const renderer = await createWebGPURenderer(canvas, config);
  const previewTarget = renderer.getCanvasTarget();
  const program = createProgram(config);
  const safety = createSafetyComposite({ source: program.target.texture, faceConfig: config.safety.face });

  let outTarget = null;
  let outKey = '';
  let previewKey = '';
  let update = null;
  let running = false;
  let lastT = 0;
  let frames = 0;
  /** @type {{which: string, resolve: Function, reject: Function}[]} */
  let reads = [];

  function setLoopContext(ctx) {
    const a = renderer._animation; // three Animation.setContext (resmi API; alan adı alt çizgili, legacy ile aynı)
    if (!a || a.getContext() === ctx) return;
    try {
      a.stop();
    } catch {
      /* kapanmış pencere */
    }
    a.setContext(ctx);
    if (running) a.start();
  }

  const projector = createProjector({
    config,
    onConnect(win, c) {
      outTarget = new CanvasTarget(c);
      outKey = '';
      setLoopContext(win);
    },
    onDisconnect() {
      outTarget = null;
      setLoopContext(window);
    },
  });

  const assets = createAssets({
    config: config.assets,
    resolveUrl: assetSource.resolveUrl,
    releaseUrl: assetSource.releaseUrl,
  });
  // Ön ısıtma: atlaslar beklemeden yüklenir (hata yalnız uyarı; operatör kendi yüklemesinde yine dener)
  for (const id of config.assets.preloadFonts ?? []) {
    assets.font(id).catch((e) => console.warn(`[assets] ön yükleme başarısız: ${id}`, e));
  }
  const context = Object.freeze({
    renderer,
    space: Object.freeze({ outAspect: () => program.outAspect }),
    // Yerel yükleyiciler (assets.js). Köprü her düğüme `forNode` ile kendi ctx.assets'ini verir (font, texture, video,
    // gltf, release, placeholder); forNode ve dispose operatöre açık değil (ctx.assets köprüde değiştirilir).
    assets: Object.freeze({ font: assets.font, forNode: assets.forNode }),
    face: safety.faceUniforms,
  });

  function syncProgramSize() {
    const s = projector.size();
    const d = s
      ? drawingSize(s.w, s.h, s.dpr)
      : { w: config.output.virtualWidth, h: config.output.virtualHeight };
    program.setSize(d.w, d.h);
  }

  function syncOutTarget() {
    const s = projector.size();
    const key = `${s.w}x${s.h}@${s.dpr}`;
    if (key === outKey) return;
    outKey = key;
    outTarget.setPixelRatio(s.dpr);
    outTarget.setSize(s.w, s.h, false);
  }

  function syncPreviewSize() {
    const cw = Math.max(1, canvas.clientWidth);
    const ch = Math.max(1, canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, config.render.maxPixelRatio);
    const key = `${cw}x${ch}@${dpr}`;
    if (key !== previewKey) {
      previewKey = key;
      previewTarget.setPixelRatio(dpr);
      previewTarget.setSize(cw, ch, false);
    }
    return cw / ch;
  }

  function serviceReads(which, source) {
    if (!reads.length) return;
    const mine = reads.filter((r) => r.which === which);
    if (!mine.length) return;
    reads = reads.filter((r) => r.which !== which);
    let result;
    try {
      result = readCanvas(source);
    } catch (err) {
      for (const r of mine) r.reject(err);
      return;
    }
    for (const r of mine) r.resolve(result);
  }

  function frame() {
    const t = performance.now(); // ms
    const raw = lastT ? (t - lastT) / 1000 : 0;
    const dt = Number.isFinite(config.render.maxDt) ? Math.min(raw, config.render.maxDt) : raw;
    lastT = t;
    const now = t / 1000; // frame.now saniyedir (operators/types.js Frame; ADR-0019 §2)
    frames++;
    assets.tick(t); // video dokusu yedek güncellemesi (requestVideoFrameCallback gelmezse)

    syncProgramSize();
    const outAspect = program.outAspect;
    runFrame({
      renderer,
      config,
      update: update && (() => update({ dt, now, outAspect })),
      drawProgram() {
        // 2) program → hedef
        renderer.setRenderTarget(program.target);
        renderer.render(program.scene, program.camera);
        renderer.setRenderTarget(null);
      },
      composite: () => composite(outAspect),
    });
  }

  /** 3)–4) güvenlik bileşimi → projektör ve önizleme. */
  function composite(outAspect) {
    // 3) güvenlik bileşimi → projektör
    safety.update(outAspect);
    if (outTarget && projector.connected) {
      renderer.setCanvasTarget(outTarget);
      syncOutTarget();
      safety.render(renderer, outAspect, outAspect);
      serviceReads('projector', projector.canvas);
    } else if (reads.some((r) => r.which === 'projector')) {
      for (const r of reads.filter((x) => x.which === 'projector')) r.reject(new Error('Projektör bağlı değil.'));
      reads = reads.filter((r) => r.which !== 'projector');
    }

    // 4) güvenlik bileşimi → önizleme
    renderer.setCanvasTarget(previewTarget);
    if (!document.hidden && canvas.clientWidth > 0) {
      const a = syncPreviewSize();
      safety.render(renderer, a, outAspect);
      serviceReads('preview', canvas);
    }
  }

  const api = {
    renderer,
    backend: 'webgpu',
    /** Program sahnesi: köprü düğüm gruplarını buraya ekler. */
    scene: program.scene,
    /** Operatör bağlamının ortak kısmı (ADR-0018 §3); `opacity` düğüm başına köprüden eklenir. */
    context,
    projector: {
      open: () => projector.open(),
      close: () => projector.close(),
      get connected() {
        return projector.connected;
      },
      get message() {
        return projector.message;
      },
      /**
       * Projektör penceresinin boyutu (bağlı değilse null): CSS piksel `w×h`, piksel oranı ve tam ekran mı
       * (belge tam ekranı ya da pencere ekranı kaplıyor: Electron'da çerçevesiz ekran 2 penceresi).
       * @returns {{ w: number, h: number, dpr: number, fullscreen: boolean } | null}
       */
      size() {
        const s = projector.size();
        if (!s) return null;
        const win = projector.window;
        const scr = win?.screen;
        const fullscreen = Boolean(win?.document?.fullscreenElement) ||
          Boolean(scr && s.w >= scr.width && s.h >= scr.height);
        return { w: s.w, h: s.h, dpr: s.dpr, fullscreen };
      },
    },
    get outAspect() {
      return program.outAspect;
    },
    /**
     * Varlık durum görünümü (S5, salt okunur): `status(nodeId) → { state, id, code?, message? } | null` (değeri '' olan
     * ya da varlık istemeyen düğüm null), `revision` her durum değişiminde artar (paneller ui.tick'te karşılaştırır).
     */
    assetsView: Object.freeze({
      status: (nodeId) => assets.status(nodeId),
      get revision() {
        return assets.revision;
      },
    }),
    /**
     * Varlık deposu değişti (içe aktarma sonrası): durumu 'missing' olan ve kimliği listede olan düğümler yeniden
     * yüklenir (aynı içerik = aynı kimlik; ADR-0020 §10).
     * @param {string|string[]} ids
     */
    refreshAssets: (ids) => assets.refresh(ids),
    /** Çizilen kare sayısı (e2e: "≤ 3 kare içinde"). */
    get frames() {
      return frames;
    },

    /** Döngüyü başlatır; `fn(frame)` program render'ından önce her karede (köprü update). */
    start(fn) {
      update = fn ?? null;
      running = true;
      lastT = 0;
      renderer.setAnimationLoop(frame);
    },
    stop() {
      running = false;
      renderer.setAnimationLoop(null);
    },
    dispose() {
      api.stop();
      projector.dispose();
      for (const r of reads) r.reject(new Error('Renderer kapatıldı.'));
      reads = [];
      assets.dispose();
      safety.dispose();
      program.dispose();
      renderer.dispose();
    },
  };

  // Test dalı: `__STUDIO_TEST_HOOKS__` derleme sabiti (vite.config.js define); `--mode paket` derlemesinde false →
  // dal ve içindeki adlar (setFace, readOutput…) ağaç sallamayla düşer (K18, ADR-0016 §3).
  if (__STUDIO_TEST_HOOKS__ && test) {
    const testFace = createTestFaceSource();
    safety.setFaceSource(testFace);
    api.test = Object.freeze({
      /**
       * Sentetik yüz elipsi GİRDİSİ (projektör uzayı, dünya birimi: { cx, cy, rx, ry }); null → yüz yok.
       * Kısmayı kapatmanın yolu değildir: elips verildiğinde kısma config'teki dim (≥ dimMin).
       */
      setFace: (e) => testFace.set(e),
      /** O karede uygulanan kısma (0 = yüz yok). */
      faceDim: () => safety.dim,
      /**
       * Bileşim sonrası 8 bit pikseller, canvas'ın kendisinden (sRGB kodlu, çizildiği karede okunur).
       * @param {'projector'|'preview'} [which]
       * @returns {Promise<{ width:number, height:number, data:Uint8ClampedArray }>}
       */
      readOutput: (which = 'projector') =>
        new Promise((resolve, reject) => {
          if (which !== 'projector' && which !== 'preview') {
            reject(new TypeError(`Bilinmeyen çıktı: ${which}`));
            return;
          }
          reads.push({ which, resolve, reject });
        }),
      /**
       * Varlık kaynak sayaçları ve video oynatma bilgisi (K22, K39):
       * `stats() → { textures, videos, gltf, refs, urls }`, `videoInfo(nodeId) → { currentTime, paused, playbackRate,
       * frames, … } | null`.
       */
      assets: Object.freeze({
        stats: () => assets.stats(),
        videoInfo: (nodeId) => assets.videoInfo(nodeId),
      }),
    });
  }

  return api;
}

/** WebGPU canvas'ını çizildiği görevde 2B canvas'a kopyalayıp okur. */
function readCanvas(source) {
  const w = source.width;
  const h = source.height;
  const doc = source.ownerDocument ?? document;
  const c = doc.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(source, 0, 0);
  return { width: w, height: h, data: g.getImageData(0, 0, w, h).data };
}
