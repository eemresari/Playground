// vision.js: vision sağlayıcısı, ANA iş parçacığı yüzü (ADR-0021 §2–4, ADR-0024). Segmentasyon + poz-lite + el tek module worker'da
// (vision.worker.js) çalışır; burada: kare aktarımı (ImageBitmap), zamanlayıcı, sonuçların 1€ filtreden geçirilip donmuş
// olarak sunulması, istatistik, hata durumları. Worker meşgulse yeni kamera karesi ATLANIR (kuyruk yok, en yeni kare kazanır).
// F21b (ADR-0047 §1-3): render döngüsünden bağımsız. Kare, kamera rVFC geri çağrısında (hat boşsa) gönderilir; worker mesajları
// `onmessage`'da işlenir: `maskResult` (seg biter bitmez) → maske sink'e + cropRect; `result` (poz/el sonrası) → landmark/filtre,
// frame().id++, hat serbest. `update()` yalnız yaşam döngüsü (kamera durdu, bekçi, worker kurma) + rVFC yoksa yoklama yedeği.
// Kendiliğinden başlamaz: worker, kamera ilk kez 'running' olunca kurulur.
//
// Katman: three/platform/ui içe aktarmaz; config içe aktarmaz (parametre alır). Worker, saat, bitmap üretimi enjekte edilir.
// Worker kurulamazsa/GPU+CPU delegate başarısızsa: status 'error' + tek uyarı; ana iş parçacığına geri düşülmez (bütçeyi bozar).
// Mesaj protokolü: workerCore.js başlığı.
//
// createVision({ camera, config, notify, now, workerFactory?, createBitmap?, baseUrl?, maskSink?, logModelSize? }) →  (logModelSize: test kancası açıkken model maske boyutunu worker günlüğüne yazar)
//   update(frame)           render karesinde çağrılır: yaşam döngüsü + bekçi (+ rVFC yoksa gönderim yoklaması); zaman `now()` saatinden
//   frame()                 null | { id, t, width, height }   son TAM işlenen kamera karesi (id yalnız `result` işlenince artar; t saniye)
//   face()                  null | landmarks[33]  son poz karesi (süzgeçsiz, donmuş; yüz elipsi için, faceSource)
//   hands()                 null | { hands: [{ handedness, score, landmarks: 21×{x,y,z} }] }   1€ süzgeçli, donmuş
//   pose()                  null | { score, landmarks: 33×{x,y,z,visibility} }                  1€ süzgeçli, donmuş
//   cropRect()              null | { x, y, w, h }  son segmentasyonun kişiye kırpma bölgesi, kamera uzayı uv [0,1] (v aşağı); tam kare/kapalı → null (2B overlay, salt okunur)
//   maskSink                atanabilir: (data|null, w, h, isBackground, stamp) => void ya da { update(data, w, h, isBackground, stamp), adopt?(
//                           { cpu, bytes, bbox, width, height }, stamp) } (Mask; stamp = kareyi tetikleyen kamera geri çağrısı zamanı, ms;
//                           ölçüm içindir). Worker maskeyi sabit boyutta, ters çevrilmiş ve zaman yumuşatılmış (`smoothed`) yollar: `adopt`
//                           varsa o, yoksa kişi olasılığı `update`/işleve isBackground=false ile gider; maske yoksa (null) `update(null,..)`.
//   setMaskParams({ alphaMin?, invert? })   yumuşatma alt sınırı ve ters çevirme (worker `maskConfig`; yumuşatıcı durumu korunur)
//   status                  'idle' | 'starting' | 'running' | 'error'
//   stats()                 { segMs, copyMs, poseMs, handMs, workerMs, rttMs: {n,p50,p95}, sent, processed, dropped, delegates, error,
//                             F21 ölçüm: glassToApplyMs, glassToMaskMs, maskApplyMs, camLagMs (hepsi {n,p50,p95} ms), camHz, visionHz (Hz) }
//   markUploaded(stamp)     body.js yeni maske sürümünü yükleme için ilk gördüğünde (bodyInputs.maskUploaded): glassToMask penceresi
//                           (aynı stamp iki kez sayılmaz; null yok sayılır)
//   setDemand({seg?, hand?})  kullanılmayan görevleri atla (poz her zaman çalışır: yüz koruma); varsayılan hepsi açık
//   dispose()               worker'ı sonlandırır
// config: `{ vision, models }` (config.inputs.vision + config.models) ya da tüm config kökü.
// Kamera: { status, video } (createCameraInput); yalnız status 'running' iken kare gönderilir, aksi halde çıktılar null.

import { createHandsFilter, createLandmarkFilter } from './landmarkFilter.js';

const noop = () => {};

// --- Saf parçalar --------------------------------------------------------------------------------------------------------

/**
 * Kamera kaynağı yokken maske deposunu boşaltır (kamera durdu, koptu, izin yok): `Mask.update(null)` tutma süresinden (`holdMs`)
 * sonra maskeyi ve sınır kutusunu boşaltır; kutu boşalınca çağrı bırakılır (her karede sürüm artıp CPU işi çıkarmaz).
 * main.js kare başında, kamera çalışmıyorken ve sentetik gövde yokken çağırır. Gövde ışığı bayatlıkla (ADR-0022 B2) zaten kapanır.
 * @param {{ bbox: { empty: boolean }, update: (data: null, w: number, h: number, isBackground: boolean) => void } | null} mask
 * @returns {boolean} boşaltma çağrısı yapıldı mı
 */
export function releaseMask(mask) {
  if (!mask || mask.bbox.empty) return false;
  mask.update(null, 0, 0, false);
  return true;
}

/** Her iki alan da ≥ 1 tamsayı (0/NaN → 1). */
const every = (v) => Math.max(1, Math.floor(Number(v)) || 1);

/**
 * Zamanlayıcı: işlenen (gönderilen) karelere göre seg her `segEvery`, poz her `poseEvery`, el her `handEvery` karede.
 * Poz ilk karede; el, poz karesiyle çakışmasın diye 1 kare kaydırılır (handEvery 1 ise aynı kare). `next` yalnız gerçekten
 * gönderilecek kare için çağrılır (atlanan kareler sayılmaz → "her N işlenen karede").
 * @param {{ segEvery: number, poseEvery: number, handEvery: number }} cfg
 */
export function createScheduler(cfg) {
  const segN = every(cfg.segEvery);
  const poseN = every(cfg.poseEvery);
  const handN = every(cfg.handEvery);
  const handOffset = handN > 1 ? 1 : 0;
  let k = 0;
  return {
    /** @param {{ seg?: boolean, hand?: boolean }} [demand] @returns {{ seg: boolean, pose: boolean, hand: boolean }} */
    next(demand = {}) {
      const i = k++;
      return {
        seg: demand.seg !== false && i % segN === 0,
        pose: i % poseN === 0, // yüz koruma: poz her zaman
        hand: demand.hand !== false && i % handN === handOffset,
      };
    },
    reset() {
      k = 0;
    },
  };
}

/** Kayan pencere süre istatistiği (p50/p95). `add(null)` yok sayılır. */
export function createWindowStats(size) {
  const buf = [];
  return {
    add(v) {
      if (v == null || !Number.isFinite(v)) return;
      buf.push(v);
      if (buf.length > size) buf.shift();
    },
    summary() {
      if (!buf.length) return { n: 0, p50: null, p95: null };
      const s = [...buf].sort((a, b) => a - b);
      const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
      return { n: s.length, p50: q(0.5), p95: q(0.95) };
    },
  };
}

/** Kayan zaman penceresinde olay hızı (Hz). `tick(t)` olay zamanı (ms), `hz(t)` o ana kadarki pencere hızı; pencere dışı olaylar atılır. */
export function createRateMeter(windowMs) {
  let times = [];
  const prune = (t) => {
    const lo = t - windowMs;
    let i = 0;
    while (i < times.length && times[i] < lo) i++;
    if (i) times = times.slice(i);
  };
  return {
    tick(t) {
      times.push(t);
      prune(t);
    },
    hz(t) {
      prune(t);
      if (times.length < 2) return 0;
      const span = times[times.length - 1] - times[0];
      return span > 0 ? ((times.length - 1) * 1000) / span : 0;
    },
    reset() {
      times = [];
    },
  };
}

/**
 * Kare algılayıcı: yeni kamera karesi var mı? requestVideoFrameCallback varsa onunla, yoksa `currentTime` değişimiyle.
 * F21 ölçümü: son rVFC geri çağrı zamanı (`cbAt`, ms; rVFC yoksa yeni kare görüldüğü an) ve varsa `metadata.captureTime` ile
 * geri çağrı arasındaki fark (`camLag`, ms). `onTick(t)` her kamera karesinde (rVFC geri çağrısı / yoklamada yeni kare) çağrılır.
 * F21b: `attach(video)` rVFC zincirini kurar ve rVFC varsa true döner; zincirde her kare `onFrame(video)` çağırır (gönderim burada).
 * rVFC yoksa attach false döner ve çağıran `hasNew(video)` ile yoklar (yedek).
 */
function createFrameWatcher(now = () => performance.now(), onTick = noop, onFrame = noop) {
  let watched = null;
  let useRvfc = false;
  let lastTime = -1;
  let cbAt = null;
  let camLag = null;
  return {
    /** Son kamera karesi zamanı (ms) ya da null. */
    cbAt: () => cbAt,
    /** Son kare için geri çağrı − captureTime (ms), metadata yoksa null. */
    camLag: () => camLag,
    /** Videoyu izlemeye alır (rVFC zincirini kurar). @returns {boolean} rVFC kullanılıyor mu (true ⇒ `onFrame` geri çağrıda tetiklenir) */
    attach(video) {
      if (!video) return false;
      if (video !== watched) {
        watched = video;
        lastTime = -1;
        cbAt = null;
        camLag = null;
        useRvfc = typeof video.requestVideoFrameCallback === 'function';
        if (useRvfc) {
          const cb = (_t, meta) => {
            if (watched !== video) return; // video değişti: zincir biter
            cbAt = now();
            camLag = Number.isFinite(meta?.captureTime) ? cbAt - meta.captureTime : null;
            onTick(cbAt);
            video.requestVideoFrameCallback(cb);
            onFrame(video); // zincir önce yeniden kurulur: onFrame fırlatsa da kamera kareleri akmaya devam eder
          };
          video.requestVideoFrameCallback(cb);
        }
      }
      return useRvfc;
    },
    /** İzlemeyi bırakır: bekleyen rVFC geri çağrısı zinciri yeniden kurmaz (dispose). */
    detach() {
      watched = null;
    },
    /** Yoklama yedeği (rVFC yok): yeni kamera karesi var mı? @returns {boolean} */
    hasNew(video) {
      if (!video || useRvfc) return false;
      if (video !== watched) this.attach(video);
      if (useRvfc) return false;
      if (!(video.readyState >= 2) || !(video.videoWidth > 0)) return false;
      if (video.currentTime === lastTime) return false;
      lastTime = video.currentTime;
      cbAt = now();
      camLag = null;
      onTick(cbAt);
      return true;
    },
  };
}

/** config → { v: config.inputs.vision, models }. `createVision` ayrıca `config.mask` ister (emaAlpha, invert, out, adaptive, bboxThreshold). */
export function resolveVisionConfig(config) {
  const v = config.inputs?.vision ?? config.vision ?? config;
  const models = config.models ?? v.models;
  if (!models) throw new Error('vision: config.models yok');
  return { v, models };
}

const freezeLandmarks = (lm) => Object.freeze(lm.map((p) => Object.freeze({ ...p })));

const defaultWorkerFactory = () => new Worker(new URL('./vision.worker.js', import.meta.url), { type: 'module' });
const defaultBitmap = (video) => globalThis.createImageBitmap(video);

// --- Sağlayıcı -----------------------------------------------------------------------------------------------------------

export function createVision({
  camera,
  config,
  notify = noop,
  now = () => performance.now(),
  workerFactory = defaultWorkerFactory,
  createBitmap = defaultBitmap,
  baseUrl,
  maskSink: initialSink = null,
  logModelSize = false,
}) {
  const { v, models } = resolveVisionConfig(config);
  const scheduler = createScheduler(v);
  const camRate = createRateMeter(v.rateWindowMs);
  const visionRate = createRateMeter(v.rateWindowMs);
  const watcher = createFrameWatcher(now, (t) => camRate.tick(t), (video) => onCameraFrame(video));
  const handsFilter = createHandsFilter(v.filter);
  const poseFilter = createLandmarkFilter(v.filter);
  const st = {
    seg: createWindowStats(v.statsWindow),
    copy: createWindowStats(v.statsWindow),
    pose: createWindowStats(v.statsWindow),
    hand: createWindowStats(v.statsWindow),
    worker: createWindowStats(v.statsWindow),
    rtt: createWindowStats(v.statsWindow),
    // F21 ölçümü
    glassToApply: createWindowStats(v.statsWindow), // kamera geri çağrısı → maske depoya yazıldı
    glassToMask: createWindowStats(v.statsWindow), // kamera geri çağrısı → body yeni sürümü yüklemek üzere gördü (markUploaded)
    maskApply: createWindowStats(v.statsWindow), // sink çağrısı süresi (ana iş parçacığı)
    camLag: createWindowStats(v.statsWindow), // rVFC geri çağrı − metadata.captureTime (varsa)
  };

  let status = 'idle';
  let worker = null;
  let ready = false;
  let dead = false; // kurulum/worker hatası: yeniden denenmez
  let busy = false;
  let disposed = false;
  let inflight = null; // { n, ts, width, height, sentAt }
  let n = 0;
  let id = 0;
  let lastTs = -Infinity;
  let sent = 0;
  let processed = 0;
  let dropped = 0;
  let watchdogResets = 0;
  let lastError = null;
  let lastUploadStamp = null;
  let delegates = {};
  let demand = { seg: true, hand: true };
  let sink = initialSink;
  const maskParams = { alphaMin: config.mask.emaAlpha, invert: config.mask.invert }; // worker'ın yumuşatma/ters çevirme ayarı (setMaskParams)
  const warned = new Set();
  // Çıktılar
  let frameInfo = null;
  let faceLm = null;
  let poseOut = null;
  let cropOut = null;
  let handsOut = null;

  const warnOnce = (key, msg) => {
    if (warned.has(key)) return;
    warned.add(key);
    notify('warn', msg);
  };

  const fail = (key, msg, detail) => {
    lastError = detail ?? msg;
    status = 'error';
    busy = false;
    inflight = null;
    warnOnce(key, msg);
  };

  const killWorker = () => {
    try {
      worker?.postMessage({ type: 'close' });
      worker?.terminate();
    } catch {
      // zaten kapalı
    }
    worker = null;
    ready = false;
  };

  const deliverMask = (data, w, h, isBackground, stamp = null) => {
    if (!sink) return;
    if (typeof sink === 'function') sink(data, w, h, isBackground, stamp);
    else sink.update(data, w, h, isBackground, stamp);
  };
  // F21c: worker'ın yumuşattığı, kişi olasılığı + bayt + bbox taşıyan maske. `adopt`ı olan alıcı (Mask) bellekten belleğe alır;
  // yoksa (işlev sink'i / eski alıcı) kişi olasılığı `update`/işleve ham maske olarak gider (isBackground = false).
  const deliverSmoothed = (m, stamp) => {
    if (!sink) return;
    if (typeof sink === 'object' && typeof sink.adopt === 'function') {
      sink.adopt({ cpu: m.mask, bytes: m.bytes, bbox: m.bbox, width: m.width, height: m.height }, stamp);
    } else deliverMask(m.mask, m.width, m.height, false, stamp);
  };

  function startWorker() {
    status = 'starting';
    const base = baseUrl ?? globalThis.document?.baseURI ?? globalThis.location?.href ?? 'http://localhost/';
    const abs = (p) => new URL(p, base).href;
    const seg = models.selfie;
    try {
      worker = workerFactory();
    } catch (e) {
      dead = true;
      fail('init', `Vision başlatılamadı: ${e?.message ?? e}`, String(e?.message ?? e));
      return;
    }
    worker.onmessage = (ev) => onMessage(ev.data);
    worker.onerror = (e) => {
      dead = true;
      killWorker();
      fail('worker', `Vision çalışmayı durdurdu: ${e?.message ?? 'worker hatası'}`, e?.message ?? 'worker hatası');
    };
    worker.onmessageerror = () => fail('msg', 'Vision: worker mesajı okunamadı', 'messageerror');
    worker.postMessage({
      type: 'init',
      wasmBase: abs(models.wasmPath),
      delegate: v.delegate,
      fallbackDelegate: v.fallbackDelegate,
      seg: {
        url: abs(seg.path),
        maskIndex: seg.maskIndex,
        background: !!seg.background,
        brightness: v.segmentation.brightness,
        contrast: v.segmentation.contrast,
        crop: { ...v.segmentation.crop },
        ...(logModelSize ? { logModelSize: true } : {}),
      },
      mask: {
        outWidth: config.mask.out.width,
        alphaMin: maskParams.alphaMin,
        d0: config.mask.adaptive.d0,
        d1: config.mask.adaptive.d1,
        invert: maskParams.invert,
        bboxThreshold: config.mask.bboxThreshold,
      },
      pose: { url: abs(models.poseLite.path), ...v.pose },
      hand: { url: abs(models.hand.path), ...v.hand },
    });
  }

  function onMessage(m) {
    if (disposed) return;
    switch (m.type) {
      case 'ready': {
        ready = true;
        status = 'running';
        delegates = m.delegates ?? {};
        const cpu = Object.entries(delegates).filter(([, d]) => d !== v.delegate).map(([k]) => k);
        if (cpu.length) warnOnce('delegate', `Vision: ${v.delegate} kullanılamadı, ${cpu.join('/')} için ${v.fallbackDelegate} (yavaş olabilir)`);
        if (!m.hand) warnOnce('hand', 'Vision: el modeli kurulamadı; el sinyali yok');
        break;
      }
      case 'initError':
        dead = true;
        killWorker();
        fail('init', 'Vision başlatılamadı: model ya da wasm yüklenemedi', m.error);
        break;
      case 'frameError':
        fail('frame', 'Vision: kare işlenemedi', m.error);
        break;
      case 'maskResult':
        applyMask(m);
        break;
      case 'result':
        applyResult(m);
        break;
      default:
    }
  }

  /**
   * Gelen `maskResult`/`result` işlenecek mi? Kamera çalışmıyorsa (eski maske kameradan sonra yazılmasın) ya da mesaj bekçinin
   * bıraktığı eski kareden geliyorsa (`inflight.n` uyuşmuyor: yeni karenin hattını bozmasın) yutulur. Aynı kural iki mesaja da uygulanır.
   */
  const accepts = (m) => camera?.status === 'running' && !!camera.video && !(inflight && inflight.n !== m.n);

  /** `maskResult` (seg bitti): maske sink'e (hemen), cropRect; hat serbest KALMAZ (poz/el sürüyor). */
  function applyMask(m) {
    if (!accepts(m)) return;
    const f = inflight && inflight.n === m.n ? inflight : null;
    if (m.seg) {
      const c = m.seg.crop;
      const fw = f?.width ?? 0, fh = f?.height ?? 0;
      cropOut = c && fw > 0 && fh > 0 ? Object.freeze({ x: c.x / fw, y: c.y / fh, w: c.w / fw, h: c.h / fh }) : null;
      if (m.mask) {
        const stamp = f?.capT ?? null;
        const a0 = now();
        if (m.smoothed) deliverSmoothed(m, stamp);
        else deliverMask(m.mask, m.seg.width, m.seg.height, m.seg.isBackground, stamp);
        const a1 = now();
        st.maskApply.add(a1 - a0);
        if (stamp !== null) st.glassToApply.add(a1 - stamp);
      } else deliverMask(null, 0, 0, false);
    }
    st.seg.add(m.ms?.seg);
    st.copy.add(m.ms?.copy);
  }

  /** `result` (kare bitti): landmark'lar 1€ filtreden, çıktılar donmuş; hat serbest, kare kimliği artar (yüz koruma: ADR-0022). */
  function applyResult(m) {
    if (!accepts(m)) return;
    const f = inflight && inflight.n === m.n ? inflight : null;
    busy = false;
    inflight = null;
    const t = m.ts / 1000;
    if (status === 'error') status = 'running'; // geçici kare hatası geçti
    const at = now();

    if (m.pose) {
      if (m.pose.found) {
        faceLm = freezeLandmarks(m.pose.landmarks);
        poseOut = Object.freeze({ score: m.pose.score, landmarks: poseFilter.apply(m.pose.landmarks, t) });
      } else {
        faceLm = null;
        poseOut = null;
        poseFilter.reset();
      }
    }
    if (m.hand) {
      if (m.hand.hands.length) handsOut = Object.freeze({ hands: handsFilter.apply(m.hand.hands, t) });
      else {
        handsOut = null;
        handsFilter.reset();
      }
    }
    frameInfo = Object.freeze({ id: ++id, t, width: f?.width ?? 0, height: f?.height ?? 0 });
    processed++;
    visionRate.tick(now());
    st.camLag.add(f?.camLag);
    st.pose.add(m.ms?.pose);
    st.hand.add(m.ms?.hand);
    st.worker.add(m.ms?.worker);
    st.rtt.add(at - m.sentAt);
  }

  function resetOutputs() {
    frameInfo = null;
    faceLm = null;
    poseOut = null;
    handsOut = null;
    cropOut = null;
    poseFilter.reset();
    handsFilter.reset();
  }

  /** Bir kareyi worker'a gönder (asenkron bitmap). */
  function send(video) {
    const plan = scheduler.next(demand);
    if (!plan.seg && !plan.pose && !plan.hand) return;
    let ts = now();
    if (ts <= lastTs) ts = lastTs + 1; // monoton
    lastTs = ts;
    // capT: bu kareyi tetikleyen kamera geri çağrısı zamanı (rVFC yoksa yoklamanın yeni kare gördüğü an; hiçbiri yoksa gönderim anı)
    const meta = { n: ++n, ts, width: video.videoWidth, height: video.videoHeight, sentAt: ts, capT: watcher.cbAt() ?? ts, camLag: watcher.camLag() };
    busy = true;
    inflight = meta;
    sent++;
    let pendingBitmap;
    try {
      pendingBitmap = Promise.resolve(createBitmap(video));
    } catch (e) {
      fail('bitmap', 'Vision: kamera karesi alınamadı', String(e?.message ?? e));
      return;
    }
    pendingBitmap.then(
      (bitmap) => {
        if (disposed || !worker || inflight !== meta) {
          bitmap?.close?.();
          return;
        }
        try {
          meta.width = bitmap.width || meta.width;
          meta.height = bitmap.height || meta.height;
          worker.postMessage({ type: 'frame', n: meta.n, ts, plan, bitmap, sentAt: ts }, [bitmap]);
        } catch (e) {
          // postMessage fırlattı (worker kapandı, bitmap aktarılamadı): hat kilitlenmesin; bitmap bırakılır
          try {
            bitmap?.close?.();
          } catch {
            /* zaten bırakılmış */
          }
          if (inflight === meta) fail('post', 'Vision: kare worker\'a gönderilemedi', String(e?.message ?? e));
        }
      },
      (e) => {
        if (inflight === meta) fail('bitmap', 'Vision: kamera karesi alınamadı', String(e?.message ?? e));
      },
    );
  }

  /** Bekçi: gönderilen kare `watchdogMs` içinde dönmediyse hat serbest bırakılır (kare atlanır, tek uyarı). */
  function watchdog() {
    if (!busy || !inflight || !(v.watchdogMs > 0)) return;
    if (now() - inflight.sentAt <= v.watchdogMs) return;
    busy = false;
    inflight = null;
    watchdogResets++;
    warnOnce('watchdog', `Vision: worker ${Math.round(v.watchdogMs)} ms içinde yanıt vermedi; kare atlandı`);
  }

  const live = () => camera?.status === 'running' && status !== 'error';
  let wasRunning = false;

  /**
   * Yeni kamera karesi (rVFC geri çağrısı ya da yoklama yedeği): hat boşsa gönder, doluysa atla (`dropped`). Render tikinden bağımsız;
   * `update()` en az bir kez çalışıp kamerayı 'running' görmeden (wasRunning) gönderilmez.
   */
  function onCameraFrame(video) {
    if (disposed || !wasRunning || dead || !worker || !ready) return;
    if (camera?.status !== 'running' || camera.video !== video) return;
    if (!(video.readyState >= 2) || !(video.videoWidth > 0)) return;
    if (busy) {
      dropped++;
      return;
    }
    send(video);
  }

  return {
    update(_frame) {
      if (disposed) return;
      const running = camera?.status === 'running' && !!camera.video;
      if (!running) {
        // Kamera durdu/izin yok/koptu: işte olan kare sonucu GEÇ gelse de yutulur (eski maske kameradan sonra yazılmasın);
        // hat serbest bırakılır, çıktılar boşalır. Maskeyi boşaltmak çağıranın işi (releaseMask).
        busy = false;
        inflight = null;
        if (wasRunning) resetOutputs();
        wasRunning = false;
        return;
      }
      watchdog();
      if (!wasRunning) {
        wasRunning = true;
        scheduler.reset();
        // Kamera yeniden başladı: worker'daki kırpma ve zaman yumuşatma durumu eski görüntüyle harmanlanmasın
        if (worker && ready) {
          try {
            worker.postMessage({ type: 'reset' });
          } catch {
            /* worker kapanmış: yeni worker zaten temiz başlar */
          }
        }
      }
      if (dead) return;
      if (!worker) {
        startWorker();
        return;
      }
      if (!ready) return;
      if (watcher.attach(camera.video)) return; // rVFC: gönderim kamera geri çağrısında (onCameraFrame)
      if (watcher.hasNew(camera.video)) onCameraFrame(camera.video); // rVFC yok: yoklama yedeği
    },
    frame() {
      return live() ? frameInfo : null;
    },
    face() {
      return live() ? faceLm : null;
    },
    hands() {
      return live() ? handsOut : null;
    },
    pose() {
      return live() ? poseOut : null;
    },
    cropRect() {
      return live() ? cropOut : null;
    },
    setMaskParams(p) {
      if (p.alphaMin !== undefined) maskParams.alphaMin = p.alphaMin;
      if (p.invert !== undefined) maskParams.invert = !!p.invert;
      if (worker) worker.postMessage({ type: 'maskConfig', alphaMin: maskParams.alphaMin, invert: maskParams.invert });
    },
    get maskSink() {
      return sink;
    },
    set maskSink(s) {
      sink = s ?? null;
    },
    get status() {
      return status;
    },
    stats() {
      return {
        segMs: st.seg.summary(),
        copyMs: st.copy.summary(),
        poseMs: st.pose.summary(),
        handMs: st.hand.summary(),
        workerMs: st.worker.summary(),
        rttMs: st.rtt.summary(),
        glassToApplyMs: st.glassToApply.summary(),
        glassToMaskMs: st.glassToMask.summary(),
        maskApplyMs: st.maskApply.summary(),
        camLagMs: st.camLag.summary(),
        camHz: camRate.hz(now()),
        visionHz: visionRate.hz(now()),
        sent,
        processed,
        dropped,
        watchdogResets,
        delegates: { ...delegates },
        error: lastError,
      };
    },
    markUploaded(stamp) {
      if (!Number.isFinite(stamp) || stamp === lastUploadStamp) return;
      lastUploadStamp = stamp;
      st.glassToMask.add(now() - stamp);
    },
    setDemand(d) {
      demand = { ...demand, ...d };
    },
    dispose() {
      disposed = true;
      watcher.detach();
      killWorker();
      resetOutputs();
    },
  };
}
