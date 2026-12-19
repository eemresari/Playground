// core/render: WebGPURenderer, program sahnesi, güvenlik bileşimi (yüz koruma), projektör bağlantısı, kare döngüsü.
// Graph → render köprüsü ayrı modülde (bridge.js); main.js ikisini bağlar:
//
//   const r = await createRenderer({ canvas, config, test, assets: { resolveUrl, releaseUrl } });
//   const bridge = createBridge({ store, registry, scene: r.scene, context: r.context, config, body: r.body });
//   r.start((frame) => { /* vision.update, r.body.update(frame) */ bridge.update(frame); });
//   r.projector.open();
//
// Çizim düzeni (tek renderer, iki CanvasTarget; legacy engine.js'ten sadeleştirildi):
//   0) clearColor 0x000000 yeniden uygulanır (ADR-0006): kare başında, update'ten sonra ve güvenlik bileşiminden
//      önce (frame.js runFrame; operatör zemini değiştirse bile bileşim siyah zeminle çizilir)
//   1) kare güncellemesi (köprü: sinyaller → nesne update)
//   2) program sahnesi → program hedefi (projektör çözünürlüğü; projektör yokken config'teki sanal boyut). Gövde quad'ı
//      (body.js) beden düğümü varken bu sahnenin en altındadır.
//   2b) son işlem (postfx.js; bloom vb.) program hedefini yerinde işler: YALNIZ açık `needs: ['body']` düğümü varken
//      (ADR-0021 §5); yoksa bu geçiş atlanır ve postfx hiç kurulmaz (çıktı bayt bayt aynı)
//   2c) kalibrasyon deseni (pattern.js, ADR-0023 §6): YALNIZ otomatik kalibrasyon/gecikme ölçümü sırasında; program içeriğinin
//      önünde, güvenlik bileşiminin gerisinde (yüz kısması desene de uygulanır); kapalıyken hiçbir şey çizmez
//   3) güvenlik bileşimi (yüz kısması) → projektör canvas'ı (bağlıysa)
//   4) güvenlik bileşimi → önizleme canvas'ı ("contain"; pencere gizliyse atlanır). Görünüm ≠ Çıktı ise (F8b1; preview.js) kamera/maske/
//      simülasyon bileşimi çizilir; YALNIZ önizleme canvas'ı etkilenir, 3) projektör yolu aynı kalır
// Operatör yalnız 1)–2)'yi bilir; 3)–4)'e, canvas'lara ve clearColor'a erişemez (ADR-0018 §4).
// Döngü projektör bağlıyken onun requestAnimationFrame'iyle döner (kontrol penceresi örtülse de çıktı donmasın).

import { CanvasTarget, Vector2 } from 'three/webgpu';
import { createWebGPURenderer } from './renderer.js';
import { runFrame } from './frame.js';
import { createProgram, drawingSize } from './program.js';
import { createSafetyComposite, createTestFaceSource } from './safety.js';
import { withTestPriority } from './faceSource.js';
import { createProjector } from './output.js';
import { createAssets } from './assets.js';
import { createBody } from './body.js';
import { createPostfx } from './postfx.js';
import { createPattern } from './pattern.js';
import { createFx } from './fx.js';
import { createFxLayers, createFxPingpong } from './fxLayers.js';
import { createSurfaces } from './surfaces.js';
import { createPreview } from './preview.js';
import { createFramePacer } from './pacer.js';

export { createBridge } from './bridge.js';
export { createBody } from './body.js';
export { createPostfx } from './postfx.js';
export { clampFaceDim, faceDimFor, faceFactorAt, isEllipse, createBlackout } from './safety.js';

/**
 * @param {object} o
 * @param {HTMLCanvasElement} o.canvas önizleme canvas'ı (kontrol penceresi)
 * @param {object} o.config platform config (src/config.js)
 * @param {boolean} [o.test] test kancaları (yalnız `?test=1` ve paketsiz; karar main.js'te, ayrıca derleme sabiti)
 * @param {object} [o.assets] varlık URL çözücüsü (ADR-0020 §9; main.js platform.assets'ten enjekte eder, çekirdek
 *   platformu içe aktarmaz): `resolveUrl(id) → Promise<string|null>` (null → 'missing'), `releaseUrl(id)` (kimliğin son
 *   kaynağı bırakılınca; tarayıcıda blob URL)
 * @param {{ current(outAspect: number): object | null }} [o.faceSource] yüz koruma kaynağı (faceSource.js createVisionFaceSource; ADR-0022).
 *   Güvenlik bileşimi her karede BİR kez çağırır (`safety.update`); main.js `current()`'ı çağırmaz. Verilmezse yüz yok kaynağı
 *   (F5 davranışı). `?test=1`'de test elipsi önceliklidir (`withTestPriority`); kısma sayılarına dokunulamaz
 * @param {object} [o.bodySources] gövde katmanı kaynakları (ADR-0021; main.js enjekte eder): `{ mask, dist, calibration,
 *   inputs: { camAspect, faceEllipse, lastFrameAt }, notify, clock, loaders }`. Boşsa maske yoktur (beden ışığı 0);
 *   `r.body.setSources(...)` ile sonradan bağlanır
 */
export async function createRenderer({ canvas, config, test = false, assets: assetSource = {}, bodySources = {}, faceSource = null }) {
  const renderer = await createWebGPURenderer(canvas, config);
  const previewTarget = renderer.getCanvasTarget();
  const program = createProgram(config);
  const safety = createSafetyComposite({ source: program.target.texture, faceConfig: config.safety.face });
  if (faceSource) safety.setFaceSource(faceSource);

  let outTarget = null;
  let outKey = '';
  let previewKey = '';
  let previewSurfaceId = null; // önizleme "yüzey içeriği" kipi (F20b2): yüzey kimliği ya da null; oturum durumu
  let update = null;
  let running = false;
  let lastT = 0;
  const pacer = createFramePacer(config.render); // kare hızı sınırı (pacer.js)
  let frames = 0;
  let lastFrameStart = 0;
  let lastFrameMs = 0; // son tam karenin çizim süresi (CPU, ms; test kancası frameMs)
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
  // Gövde katmanı (ADR-0021 §3): kaynaklar enjekte; uygulama içi model yükleyicisi assets.js'ten (GLTFLoader tek yerde, K40)
  const body = createBody({
    config,
    program,
    ...bodySources,
    loaders: { gltf: assets.builtinGltf, ...bodySources.loaders },
    assets: { acquire: assets.acquire }, // görsel kaynaklı beden maskesi: varlık kirası (F9b-4)
  });
  // Son işlem: ilk gereken karede kurulur (beden düğümü yokken hiç oluşturulmaz)
  let postfx = null;
  let postfxFrames = 0;
  // Çıktı efekti zinciri (fx.js, ADR-0030): ilk boş olmayan listede kurulur (fx düğümü yokken hiç oluşturulmaz, çıktı bayt bayt aynı)
  let fx = null;
  let fxFrames = 0;
  // Hedefli (nesneye özel) fx katmanları (fxLayers.js, ADR-0042): hedefli fx yokken hiç kurulmaz. Ara hedef çifti tüm-çıktı zinciriyle
  // ve katmanlarla paylaşılır (sıralı kullanım); ilk gereken anda tembel yaratılır.
  let fxPool = null;
  let fxLayers = null;
  let fxLayerFrames = 0;
  const pingpongPool = () => (fxPool ??= createFxPingpong({ config, program }));
  /** Tüm-çıktı zinciri ve katmanlar boşken çift bırakılır (fx yokken eski davranış: ara hedef bellekte durmaz). */
  const releaseIdlePool = () => {
    if ((fx?.stats().active ?? 0) === 0 && (fxLayers?.stats().rings ?? 0) === 0) fxPool?.dispose();
  };
  const fxLayer = Object.freeze({
    /** Köprü kare başında çağırır (`createBridge({ fx: r.fx })`). */
    setChain(list) {
      if (!fx) {
        if (!list.length) return;
        fx = createFx({ config, program, pingpong: () => pingpongPool().pair });
      }
      fx.setChain(list);
      if (!list.length) releaseIdlePool();
    },
    /** Hedefli fx katman kümesi: `[{ key, items }]` (items = setChain öğeleri). Boş ve hiç kurulmadıysa hiçbir şey yaratılmaz. */
    setLayers(specs) {
      if (!fxLayers) {
        if (!specs.length) return;
        fxLayers = createFxLayers({ config, program, pingpong: pingpongPool() });
      }
      fxLayers.setLayers(specs);
      if (!specs.length) releaseIdlePool();
    },
    /** Katman sahnesi (köprü hedef gruplarını buraya taşır); katman yok ya da halkası kurulamadıysa null. */
    sceneOf: (key) => fxLayers?.sceneOf(key) ?? null,
    update(frame) {
      fx?.update(frame);
      fxLayers?.update(frame);
    },
    /** Teşhis: `{ builds, active, skipped }`; zincir hiç kurulmadıysa null. */
    stats: () => fx?.stats() ?? null,
    /** Teşhis: `{ active, rings }` (kurulu katman ve halka); hedefli fx hiç kurulmadıysa null. */
    layerStats: () => fxLayers?.stats() ?? null,
  });
  // Yüzey mapping (surfaces.js, ADR-0046): yüzey yokken sıfır kurulum. Köprü `createBridge({ surfaces: r.surfaces })`; çizim `drawProgram`'da
  const surfaces = createSurfaces({ renderer, config, program });
  const pattern = createPattern();
  // Önizleme görünümleri (F8b1): durum/kamera main.js'ten `api.preview.setSources`; ilk kullanıma dek GPU nesnesi yok
  const preview = createPreview({ config, mask: bodySources.mask });
  const previewPx = new Vector2();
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
    surfaces.resize(); // yüzey içerik hedefleri program boyutuna uyar (boyut değişmediyse karşılaştırmadan ibaret)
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
    if (!pacer.tick(t)) return; // kare hızı sınırı (config.render.maxFps): 120 Hz ekranda her ikinci rAF atlanır
    const raw = lastT ? (t - lastT) / 1000 : 0;
    const dt = Number.isFinite(config.render.maxDt) ? Math.min(raw, config.render.maxDt) : raw;
    lastT = t;
    const now = t / 1000; // frame.now saniyedir (operators/types.js Frame; ADR-0019 §2)
    frames++;
    lastFrameStart = t;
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
        // 2a') hedefli fx katmanları (ADR-0042 §3): taban → katman sahnesi → katman fx → screen bileşim; katman yokken hiçbir şey çizilmez
        if (fxLayers?.length) runFxLayers();
        // 2b) son işlem (yalnız açık beden düğümü varken)
        if (body.active) runPostfx();
        // 2b'') yüzey bileşimi (ADR-0046 §2): her yüzeyin içeriği bükülüp program hedefine screen ile eklenir; tüm-çıktı fx ve güvenlik bundan sonra.
        // Yüzey yokken `render` hemen döner (hedef/çizim yok).
        if (surfaces.length > 0) withFxCanvas(() => surfaces.render(renderer));
        // 2b') çıktı efektleri (ADR-0030): postfx'ten sonra, desenden önce; zincir boşsa hiçbir şey çizilmez
        if (fx?.active) runFx();
        // 2c) kalibrasyon deseni (ADR-0023 §6): kapalıyken çizmez; açıkken güvenlik bileşiminin gerisinde, program içeriğinin önünde
        pattern.render(renderer, program);
      },
      composite: () => composite(outAspect),
    });
    lastFrameMs = performance.now() - lastFrameStart;
  }

  /** 2b) program hedefi → son işlem → program hedefi. Kapalıysa (tüm efektler kapalı) hiçbir şey çizilmez. */
  function runPostfx() {
    postfx ??= createPostfx({ config, program, body, face: safety.faceUniforms });
    if (!postfx.active) return;
    // Yüz uniform'ları önceki karenin güvenlik güncellemesinden (safety.update kare başına BİR kez: kaynak durumlu); postfx kısması
    // yalnız ek azaltmadır, asıl kısma bu karedeki bileşimde.
    postfx.setSize(program.width, program.height);
    // Pass'ler çizim tamponu boyutunu aktif canvas hedefinden alır: projektör bağlıysa o (eski motorla aynı)
    const out = outTarget && projector.connected;
    if (out) {
      renderer.setCanvasTarget(outTarget);
      syncOutTarget();
    }
    postfx.render(renderer);
    renderer.setCanvasTarget(previewTarget);
    postfxFrames++;
  }

  /** 2b') program hedefi → fx zinciri → program hedefi (postfx emsali: aktif canvas hedefi). */
  function runFx() {
    withFxCanvas(() => fx.render(renderer));
    fxFrames++;
  }

  /** 2a') hedefli fx katmanları (fx halkaları da aktif canvas hedefinde çizim tamponu boyutunu kullanır; runFx emsali). */
  function runFxLayers() {
    withFxCanvas(() => fxLayers.render(renderer, program.camera));
    fxLayerFrames++;
  }

  function withFxCanvas(draw) {
    const out = outTarget && projector.connected;
    if (out) {
      renderer.setCanvasTarget(outTarget);
      syncOutTarget();
    }
    try {
      draw();
    } finally {
      renderer.setCanvasTarget(previewTarget);
    }
  }

  /** 3)–4) güvenlik bileşimi → projektör ve önizleme. */
  function composite(outAspect) {
    // 3) güvenlik bileşimi → projektör
    safety.update(outAspect);
    if (outTarget && projector.connected) {
      renderer.setCanvasTarget(outTarget);
      syncOutTarget();
      safety.render(renderer, outAspect, outAspect, true); // karartma yalnız projektörde
      serviceReads('projector', projector.canvas);
    } else if (reads.some((r) => r.which === 'projector')) {
      for (const r of reads.filter((x) => x.which === 'projector')) r.reject(new Error('Projektör bağlı değil.'));
      reads = reads.filter((r) => r.which !== 'projector');
    }

    // 4) güvenlik bileşimi → önizleme
    renderer.setCanvasTarget(previewTarget);
    if (!document.hidden && canvas.clientWidth > 0) {
      const a = syncPreviewSize();
      const contentTex = previewSurfaceId ? surfaces.previewTexture(previewSurfaceId) : null;
      if (contentTex) {
        // "Yüzey içeriği" kipi (F20b2): yalnız önizleme canvas'ı; projektör (yukarıda çizildi) ve güvenlik bileşimi etkilenmez.
        // Karartma açıkken içerik kipi de siyah çizilir (operatör içeriği görüp projektörün karardığını sanmasın).
        preview.renderContent(renderer, { texture: contentTex, contentAspect: surfaces.aspectOf(previewSurfaceId), aspect: a });
      } else if (preview.isOutput) {
        safety.render(renderer, a, outAspect);
      } else {
        previewTarget.getDrawingBufferSize(previewPx);
        const drawn = preview.render(renderer, {
          safety,
          aspect: a,
          outAspect,
          pxW: Math.max(1, previewPx.x),
          pxH: Math.max(1, previewPx.y),
        });
        if (!drawn) safety.render(renderer, a, outAspect); // Simülasyon, kamera yok: Çıktı ile aynı
      }
      serviceReads('preview', canvas);
    }
  }

  const api = {
    renderer,
    /**
     * Karartma (F9 T35): `get() → boolean`, `set(on) → boolean`, `toggle() → boolean` (dönüş yeni durum),
     * `subscribe(fn(on: boolean)) → unsubscribe` (yalnız değişimde). Oturum durumu: projeye/undo'ya/ayara girmez, açılışta kapalı;
     * yalnız projektör çıktısı saf siyah olur, önizleme değil. Operatöre açılmaz (ctx'te yok).
     */
    blackout: safety.blackout,
    backend: 'webgpu',
    /** Program sahnesi: köprü düğüm gruplarını buraya ekler. */
    scene: program.scene,
    /** Operatör bağlamının ortak kısmı (ADR-0018 §3); `opacity` düğüm başına köprüden eklenir. */
    context,
    /**
     * Gövde katmanı (body.js): köprüye `createBridge({ body: r.body })`; main her karede `r.body.update(frame)`
     * (vision/mask/dist'ten sonra, bridge.update'ten önce); `setSources`, `maskToWorld`, `stats`.
     */
    body,
    /** Kalibrasyon desen denetimi (dot/fill/black/off; ADR-0023 §6): yalnız kalibrasyon çalıştırıcıları için, operatöre açık değil. */
    pattern: pattern.control,
    /**
     * Önizleme görünümleri (F8b1): `setSources({ state() → { view, mirror, visible, opacity }, video() → <video>|null })` (main.js),
     * `stats() → { compose, direct, plan }`. Yalnız önizleme canvas'ını etkiler; projektör yolu değişmez.
     */
    preview: Object.freeze({ setSources: (s) => preview.setSources(s), stats: () => preview.stats() }),
    /**
     * Önizleme "yüzey içeriği" kipi (F20b2, ADR-0046): kimlik verilince önizleme canvas'ı program yerine o yüzeyin bükülmemiş içerik tuvalini yüzey
     * en-boyuyla (letterbox siyah) çizer; `null` → normal görünüm. Yalnız önizleme; projektör çıktısı ve yüz koruma değişmez. Yüzey yok/etkin
     * değil/köşe dejenereyse sessizce normal görünüme düşer (kimlik saklı kalır).
     */
    setPreviewSurface(id) {
      previewSurfaceId = typeof id === 'string' && id !== '' ? id : null;
    },
    get previewSurface() {
      return previewSurfaceId;
    },
    /**
     * Çıktı efekti zinciri alıcısı (fx.js): köprüye `createBridge({ fx: r.fx })`; köprü her karede `setChain` + `update` çağırır.
     * `stats() → { builds, active, skipped } | null`.
     */
    fx: fxLayer,
    /** Yüzey alıcısı (köprüye verilir). Bileşim `drawProgram`'da (postfx'ten sonra); test kancası testHooks.js `surfaces`. */
    surfaces,
    /** Hedefli fx katmanlarının çizildiği kare sayısı (hedefli fx yokken artmaz). */
    get fxLayerFrames() {
      return fxLayerFrames;
    },
    /** Çıktı efektinin çizildiği kare sayısı (fx düğümü yokken artmaz). */
    get fxFrames() {
      return fxFrames;
    },
    /** Son işlemin çizildiği kare sayısı (E101: beden düğümü yokken artmaz). */
    get postfxFrames() {
      return postfxFrames;
    },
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
    /** Son karenin CPU süresi (ms; `frame()` başından bitişine; test kancası `surfaces.frameMs()`). */
    get lastFrameMs() {
      return lastFrameMs;
    },
    /** Çizilen kare sayısı (e2e: "≤ 3 kare içinde"). */
    get frames() {
      return frames;
    },

    /** Döngüyü başlatır; `fn(frame)` program render'ından önce her karede (köprü update). */
    start(fn) {
      update = fn ?? null;
      running = true;
      lastT = 0;
      pacer.reset();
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
      postfx?.dispose();
      fx?.dispose();
      fxLayers?.dispose();
      surfaces.dispose();
      fxPool?.dispose();
      pattern.dispose();
      preview.dispose();
      body.dispose();
      safety.dispose();
      program.dispose();
      renderer.dispose();
    },
  };

  // Test dalı: `__STUDIO_TEST_HOOKS__` derleme sabiti (vite.config.js define); `--mode paket` derlemesinde false →
  // dal ve içindeki adlar (setFace, readOutput…) ağaç sallamayla düşer (K18, ADR-0016 §3).
  if (__STUDIO_TEST_HOOKS__ && test) {
    const testFace = createTestFaceSource();
    safety.setFaceSource(faceSource ? withTestPriority(testFace, faceSource) : testFace);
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
