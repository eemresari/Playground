// testHooks.js: `window.studio.test` (ADR-0016 §3, F6 T5). Yalnız `?test=1` ve paketsiz derlemede kurulur.
// main.js bunu `if (__STUDIO_TEST_HOOKS__ && testQuery) await import('./testHooks.js')` ile yükler; `--mode paket`
// derlemesinde sabit `false` olduğundan bu dosya ve renderer'daki test dalı derlemeye girmez (K18, vite.config.js).
// Saf bağlama: gerçek nesneler parametreyle verilir (Vitest sahtelerle sınar); GPU/DOM burada yok.
// F8 (T9a/T9b): `vision` (sentetik gövde, maske/yüz/kare yaşı teşhisi) ve `operators.verify` kancaları; sentetik gövde fabrikası
// `createSyntheticBody` (kamerasız beden efekti testi: eski `?testmask=1`) buradadır ve main.js'te yalnız test derlemesinde yüklenir.
import { createMask } from './core/inputs/mask.js';
import { testEllipse } from './core/inputs/face.js';

/**
 * Sentetik gövde (kameraya ihtiyaç duymaz): `config.mask.testShape` silüetini maske deposuna yazar, kare kimliğini her karede
 * tazeler (bayat olmasın) ve (shape.face !== false ise) yüz elipsi üretir. Kısma yine platformdadır: elips yalnız faceSource
 * üzerinden güvenlik bileşimine gider. Gerçek kamera açıkken de sentetik öncelikli olur (maske alıcısı ayrılır, kare/yüz yerine geçer).
 * @param {object} o
 * @param {object} o.config  tam config (mask.testShape/testSize, safety.vision)
 * @param {{ update: Function, emaAlpha: number }} o.mask  Mask
 * @param {() => number} [o.now]  ms saati (body/faceSource ile aynı)
 * @param {(active: boolean) => void} [o.onChange]  etkinlik değişimi (main: vision.maskSink ayrılır/geri verilir)
 */
export function createSyntheticBody({ config, mask, now = () => performance.now(), onChange = () => {} }) {
  const size = config.mask.testSize;
  let active = false;
  let seq = 0;
  let lastAt = -1;
  let ellipse = null;
  const faceToken = Object.freeze({ synthetic: true });

  /** Maskeyi yumuşatmasız yazar (EMA geçici olarak kapanır: şekil değişimi anında oturur). */
  function write(data) {
    const a = mask.emaAlpha;
    mask.emaAlpha = 1;
    try {
      mask.update(data, size.width, size.height);
    } finally {
      mask.emaAlpha = a;
    }
  }

  const api = {
    get active() {
      return active;
    },

    /**
     * @param {null | undefined | false | true | Partial<typeof config.mask.testShape>} shape  null/false → kapat; true → `config.mask.testShape`;
     *   nesne → testShape üstüne bindirilir (headR, headY, torsoRx, torsoRy, torsoY, face)
     */
    set(shape) {
      if (shape === null || shape === undefined || shape === false) {
        if (!active) return;
        active = false;
        ellipse = null;
        write(new Float32Array(size.width * size.height)); // maske anında boşalır (bbox.empty)
        onChange(false);
        return;
      }
      if (shape !== true && (typeof shape !== 'object' || Array.isArray(shape))) throw new TypeError('setSyntheticBody(shape): null, true ya da testShape nesnesi');
      const merged = { ...config.mask.testShape, ...(shape === true ? {} : shape) };
      const tmp = createMask({ ...config.mask, testShape: merged });
      tmp.fillTestMask(size.width, size.height); // ilk güncelleme yumuşatmasız: cpu = tam şekil
      write(tmp.cpu);
      ellipse = merged.face === false ? null : Object.freeze(testEllipse(merged, config.safety.vision));
      const was = active;
      active = true;
      lastAt = now();
      if (!was) onChange(true);
    },

    /** Her render karesinde (main: vision.update'ten sonra): sentetik kare yeni sayılır. */
    tick() {
      if (!active) return;
      seq++;
      lastAt = now();
    },

    /** body.js `inputs.lastFrameAt` için: etkinken şimdi, değilse null. */
    lastFrameAt: () => (active ? lastAt : null),

    /** Sentetik kare (etkin değilse null). */
    frame: () => (active ? Object.freeze({ id: `syn-${seq}`, t: lastAt / 1000, width: size.width, height: size.height }) : null),

    /** faceSource'a verilen vision cephesi: etkinken sentetik kare/yüz, değilse gerçek vision. */
    wrapVision(vision) {
      return {
        frame: () => (active ? api.frame() : vision.frame?.() ?? null),
        face: () => (active ? (ellipse ? faceToken : null) : vision.face?.() ?? null),
      };
    },

    /** faceSource'a verilen `faces`: sentetik yüz işaretçisi sentetik elipse, gerisi gerçek türetmeye gider. */
    wrapFaces(faces) {
      return {
        ...faces,
        ellipseFromLandmarks: (lm, aspect, cfg) => (lm === faceToken ? ellipse : faces.ellipseFromLandmarks(lm, aspect, cfg)),
      };
    },

    /** Kamera en/boy oranı (etkin değilse null: gerçek kamera/varsayılan). */
    camAspect: () => (active ? size.width / size.height : null),
  };
  return api;
}

/**
 * Maske deposu özeti (test kancası `vision.maskStats`): boyut, sürüm, sınır kutusu ve eşiğin üstündeki piksel oranı.
 * @param {{ width: number, height: number, cpu: Float32Array, hasMask: boolean, version: number, frozen?: boolean,
 *   bbox: { empty: boolean, x0: number, y0: number, x1: number, y1: number } }} mask
 * @param {number} threshold  gövde eşiği (config.mask.bboxThreshold)
 */
export function maskStats(mask, threshold) {
  const { cpu } = mask;
  let n = 0;
  for (let i = 0; i < cpu.length; i++) if (cpu[i] > threshold) n++;
  return {
    width: mask.width,
    height: mask.height,
    hasMask: mask.hasMask,
    version: mask.version,
    sizeVersion: mask.sizeVersion ?? 0,
    frozen: Boolean(mask.frozen),
    bbox: { ...mask.bbox },
    coverage: cpu.length ? n / cpu.length : 0,
  };
}

/**
 * @param {object} deps
 * @param {{ dispatch: Function, state: object }} deps.store
 * @param {{ test: object | null, frames: number }} deps.renderer  createRenderer({ test: true }) sonucu
 * @param {{ get: Function, resolved: Function, outputs: Function, stats: Function, signalOrder: Function }} deps.bridge
 * @param {{ frame: Function, stats: Function }} deps.audio  createAudioInput sonucu
 * @param {object} [deps.lyrics]  createLyricsInput sonucu: `test.lyrics` (play({ track, lrc, startAtMs, state }) sahte host kurar; stop(); frame(); status)
 * @param {object} [deps.ui]  T6: { selection, stats, layout } işlevleri (varsa `ui` olarak eklenir)
 * @param {{ setSyntheticBody: Function, maskStats: Function, faceEllipse: Function, frameAge: Function }} [deps.vision]
 *   F8: `test.vision` (setSyntheticBody(shape|null), maskStats(), faceEllipse() → kamera uzayı { cx, cy, rx, ry } | null,
 *   frameAge() → ms | Infinity)
 * @param {{ view: Function, setView?: Function, mirror: Function }} [deps.preview]  F8b1: `test.preview` (view() → 'simulation'|'mask'|'align'|'output',
 *   mirror() → boolean; T20 gerekirse piksel/teşhis alanları ekler)
 * @param {{ stats: Function }} [deps.overlay]  F8b1: `test.overlay.stats()` → { view, frames, draws: {katman: çizilen öğe}, drawMs }
 * @param {{ open: Function, close: Function, isOpen: Function, step: Function, setStep: Function, state: Function }} [deps.setup]  F8b2:
 *   `test.setup` (open(), close(), isOpen(), step() → adım kimliği, setStep(kimlik|sıra), state() → { open, step, stepIndex, mode, complete,
 *   patternActive, busy })
 * @param {{ set(id: string|null): boolean }} [deps.surfacePattern]  F20b2: yüzey test deseni tutucusu (`createTestPatternHolder`, main.js); verilirse `test.surfaces.testPattern` UI ile aynı oturum durumunu kullanır
 * @param {{ verify: Function }} [deps.operators]  F8: `test.operators.verify(nodeId)` (gommage verifyNoise; yoksa null)
 * @returns {Readonly<object> | null} renderer test kancası yoksa null
 */
export function installTestHooks({ store, renderer, bridge, audio, lyrics, ui, vision, operators, preview, overlay, setup, surfacePattern = null }) {
  const t = renderer.test;
  if (!t) return null;
  const hooks = {
    dispatch: (cmd, opts) => store.dispatch(cmd, opts),
    get state() {
      return store.state;
    },
    readOutput: (which) => t.readOutput(which),
    setFace: (e) => t.setFace(e),
    faceDim: () => t.faceDim(),
    /** Köprüdeki düğüm durumu (teşhis): { status, error } | null. */
    node: (id) => {
      const e = bridge.get(id);
      return e ? { status: e.status, error: e.error ? String(e.error?.message ?? e.error) : null } : null;
    },
    get frames() {
      return renderer.frames;
    },
    /** Çıktı efekti teşhisi (F10a1 e2e): fx çizilen kare sayısı ve zincir sayaçları ({ builds, active, skipped } | null). */
    get fxFrames() {
      return renderer.fxFrames ?? 0;
    },
    fxStats: () => renderer.fx?.stats?.() ?? null,
    /** Hedefli fx katmanı teşhisi (F19b1 e2e): { active, rings, skipped } (köprü; hedefli fx yokken sıfırlar). */
    fxLayers: () => ({ ...bridge.stats().layers }),
    /** Hedefli fx katmanlarının çizildiği kare sayısı. */
    get fxLayerFrames() {
      return renderer.fxLayerFrames ?? 0;
    },
    /** Düğüm grubunun bulunduğu sahne: 'program' (taban) | 'layer' (hedefli fx katmanı) | null (grup yok). */
    nodeScene: (id) => {
      const g = bridge.get(id)?.group;
      if (!g) return null;
      return g.parent === renderer.scene ? 'program' : g.parent ? 'layer' : null;
    },
    /** Operatör örneğinin teşhisi (F18b K22): `stats()` ([{label,value}]) ve `bounds()` kopyaları; örnek yoksa null. */
    instanceInfo: (id) => {
      const i = bridge.get(id)?.instance;
      if (!i) return null;
      return { stats: i.stats ? i.stats().map((r) => ({ ...r })) : null, bounds: i.bounds ? { ...i.bounds() } : null };
    },
    /** Düğümün çözülmüş (bağlama uygulanmış, donmuş) parametreleri ya da null; taban için `state`. */
    resolved: (id) => bridge.resolved(id),
    /** Sinyal düğümünün bu kareki çıkışları ya da null. */
    outputs: (id) => bridge.outputs(id),
    /** Beden efekti düğümünün evresi (`phase()`; yoksa/geçersiz ''). K23 e2e. */
    phase: (id) => bridge.phase(id),
    /** { updateMs, orderBuilds, budgetMs, signalOrder } */
    signalStats: () => ({ ...bridge.stats(), signalOrder: [...bridge.signalOrder()] }),
    /** Gövde katmanı teşhisi (body.stats()): `sources = { count, builds, lastBuildMs, ... }` dahil (F9b-4 e2e). */
    bodyStats: () => renderer.body?.stats?.() ?? null,
    /** Beden efekti düğümünün maske kaynağı durumu: 'camera'|'ready'|'loading'|'missing'|null. */
    bodySourceStatus: (id) => bridge.bodySourceView?.status(id) ?? null,
    /** Ses sağlayıcısının son kare öznitelikleri ya da null. */
    audioFrame: () => audio.frame(),
    /** Ses sağlayıcısı update() süresi, son config.inputs.audio.statsWindow karenin p95'i (ms). */
    audioUpdateMs: () => audio.stats().p95Ms,
  };
  if (lyrics) {
    // Sahte host (gerçek Spotify/ağ yok; ADR-0041 §12): konum = startAtMs + geçen süre (state 'playing'), 'paused'ta sabit.
    // Yoklama için ≥1 tüketici (lirik/text düğümü) gerekir; stop() özgün host'u geri koyar.
    const originalHost = lyrics.host;
    hooks.lyrics = Object.freeze({
      /** @param {{ track: { name, artist, album, durationMs }, lrc: string, plain?: string, startAtMs?: number, state?: 'playing'|'paused' }} o */
      play: ({ track, lrc, plain, startAtMs = 0, state = 'playing' }) => {
        const t0 = performance.now();
        lyrics.setHost({
          nowPlaying: async () => ({ state, track: { ...track }, positionMs: startAtMs + (state === 'playing' ? performance.now() - t0 : 0) }),
          get: async () => ({ status: 'ready', synced: lrc, plain }),
        });
      },
      stop: () => lyrics.setHost(originalHost),
      frame: () => lyrics.frame(),
      get status() {
        return lyrics.status;
      },
      setSettings: (s) => lyrics.setSettings(s),
    });
  }
  const sf = renderer.surfaces;
  if (sf) {
    // Yüzey mapping (ADR-0046; F20a kapısında kullanıcı arayüzü yok). Test deseni oturum durumudur: dosyaya/undo'ya girmez.
    const run = (cmd) => {
      const r = store.dispatch(cmd);
      if (!r?.ok) throw new Error(`surfaces: ${cmd.type} reddedildi: ${JSON.stringify(r)}`);
      return r;
    };
    hooks.surfaces = Object.freeze({
      /** `surface.add` ({ name?, corners?, mask?, aspect?, opacity?, quality?, enabled? }) → yeni yüzey kimliği. */
      add: (spec = {}) => run({ type: 'surface.add', ...spec }).id,
      /** `surface.update` (kısmi alanlar). */
      update: (id, patch) => void run({ type: 'surface.update', id, patch }),
      /** `node.setSurface`: düğümü yüzeye ata (`null` → ana katman). */
      assign: (nodeId, surfaceId) => void run({ type: 'node.setSurface', id: nodeId, surface: surfaceId ?? null }),
      /** Test deseni: yüzey kimliği, 'all' ya da null (kapalı). */
      testPattern: (id) => void (surfacePattern ? surfacePattern.set(id ?? null) : sf.setTestPattern(id ?? null)),
      /** Önizleme "yüzey içeriği" kipi: yüzey kimliği ya da null (F20b2). Yalnız önizleme canvas'ı; çıktı değişmez. */
      previewSurface: (id) => renderer.setPreviewSurface(id ?? null),
      /** { active, targets, skippedFx, builds } */
      stats: () => ({ ...sf.stats() }),
      /** Son karenin CPU süresi (ms). */
      frameMs: () => renderer.lastFrameMs ?? 0,
    });
  }
  if (ui) hooks.ui = Object.freeze({ ...ui });
  if (vision) {
    hooks.vision = Object.freeze({
      /** null → kapat; true ya da testShape nesnesi → kamerasız sentetik gövde (maske + yüz elipsi). */
      setSyntheticBody: (shape) => vision.setSyntheticBody(shape),
      /** { width, height, hasMask, version, frozen, bbox, coverage } */
      maskStats: () => vision.maskStats(),
      /** Yumuşatılmış yüz elipsi, kamera/maske uzayı ({ cx, cy, rx, ry }) ya da null. */
      faceEllipse: () => vision.faceEllipse(),
      /** Son vision karesinin yaşı (ms); hiç kare yoksa Infinity. */
      frameAge: () => vision.frameAge(),
      /** Vision katmanları (liste sırası): { id, label, token, locked, visible, opacity }; yuzKoruma locked=true, visible=true (F8b1, K35). */
      layers: () => (vision.layers ? vision.layers() : []),
    });
  }
  if (preview) hooks.preview = Object.freeze({ ...preview });
  if (overlay) hooks.overlay = Object.freeze({ ...overlay });
  if (setup) hooks.setup = Object.freeze({ ...setup });
  if (operators) {
    hooks.operators = Object.freeze({
      /** Düğümün GPU/CPU doğrulaması (gommage verifyNoise sonucu); düğüm yok/hazır değil/doğrulama yok → null. */
      verify: (nodeId) => operators.verify(nodeId),
    });
  }
  // Varlık yükleyicileri (F6b T12a): kaynak sayaçları ve düğümün <video> bilgisi. videoInfo'ya HTMLVideoElement
  // adlarıyla `videoWidth`/`videoHeight` de eklenir (e2e test/e2e/helpers/assets.js bu adları okur).
  const ta = t.assets;
  if (ta) {
    hooks.assets = Object.freeze({
      /** { textures, videos, gltf, refs, urls } */
      stats: () => ta.stats(),
      /** { currentTime, duration, paused, playbackRate, readyState, loop, muted, width, height, videoWidth, videoHeight, frames } | null */
      videoInfo: (nodeId) => {
        const v = ta.videoInfo(nodeId);
        return v ? { ...v, videoWidth: v.width, videoHeight: v.height } : null;
      },
    });
  }
  return Object.freeze(hooks);
}
