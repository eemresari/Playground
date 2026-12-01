// vision.js: vision sağlayıcısı, ANA iş parçacığı yüzü (ADR-0021 §2–4, ADR-0024). Segmentasyon + poz-lite + el tek module worker'da
// (vision.worker.js) çalışır; burada: kare aktarımı (ImageBitmap), zamanlayıcı, sonuçların 1€ filtreden geçirilip donmuş
// olarak sunulması, istatistik, hata durumları. Worker meşgulse yeni kamera karesi ATLANIR (kuyruk yok, en yeni kare kazanır).
// Sonuçlar `update()` içinde işlenir (kare başına bir kez, render döngüsüyle hizalı). Kendiliğinden başlamaz: worker, kamera
// ilk kez 'running' olunca kurulur.
//
// Katman: three/platform/ui içe aktarmaz; config içe aktarmaz (parametre alır). Worker, saat, bitmap üretimi enjekte edilir.
// Worker kurulamazsa/GPU+CPU delegate başarısızsa: status 'error' + tek uyarı; ana iş parçacığına geri düşülmez (bütçeyi bozar).
// Mesaj protokolü: workerCore.js başlığı.
//
// createVision({ camera, config, notify, now, workerFactory?, createBitmap?, baseUrl?, maskSink? }) →
//   update(frame)           render karesinde çağrılır (frame yalnız kamera/yaşam döngüsü için; zaman `now()` saatinden)
//   frame()                 null | { id, t, width, height }   son işlenen kamera karesi (id her işlenen karede artar; t saniye)
//   face()                  null | landmarks[33]  son poz karesi (süzgeçsiz, donmuş; yüz elipsi için, faceSource)
//   hands()                 null | { hands: [{ handedness, score, landmarks: 21×{x,y,z} }] }   1€ süzgeçli, donmuş
//   pose()                  null | { score, landmarks: 33×{x,y,z,visibility} }                  1€ süzgeçli, donmuş
//   cropRect()              null | { x, y, w, h }  son segmentasyonun kişiye kırpma bölgesi, kamera uzayı uv [0,1] (v aşağı); tam kare/kapalı → null (2B overlay, salt okunur)
//   maskSink                atanabilir: (data|null, w, h, isBackground) => void ya da { update(data, w, h, isBackground) } (Mask)
//   status                  'idle' | 'starting' | 'running' | 'error'
//   stats()                 { segMs, copyMs, poseMs, handMs, workerMs, rttMs: {n,p50,p95}, sent, processed, dropped, delegates, error }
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

/** Kare algılayıcı: yeni kamera karesi var mı? requestVideoFrameCallback varsa onunla, yoksa `currentTime` değişimiyle. */
function createFrameWatcher() {
  let watched = null;
  let useRvfc = false;
  let counter = 0;
  let seen = 0;
  let lastTime = -1;
  return {
    /** @returns {boolean} */
    hasNew(video) {
      if (!video) return false;
      if (video !== watched) {
        watched = video;
        counter = 0;
        seen = 0;
        lastTime = -1;
        useRvfc = typeof video.requestVideoFrameCallback === 'function';
        if (useRvfc) {
          const cb = () => {
            if (watched !== video) return; // video değişti: zincir biter
            counter++;
            video.requestVideoFrameCallback(cb);
          };
          video.requestVideoFrameCallback(cb);
        }
      }
      if (!(video.readyState >= 2) || !(video.videoWidth > 0)) return false;
      if (useRvfc) {
        if (counter === seen) return false;
        seen = counter;
        return true;
      }
      if (video.currentTime === lastTime) return false;
      lastTime = video.currentTime;
      return true;
    },
  };
}

/** config → { v: config.inputs.vision, models }. */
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
}) {
  const { v, models } = resolveVisionConfig(config);
  const scheduler = createScheduler(v);
  const watcher = createFrameWatcher();
  const handsFilter = createHandsFilter(v.filter);
  const poseFilter = createLandmarkFilter(v.filter);
  const st = {
    seg: createWindowStats(v.statsWindow),
    copy: createWindowStats(v.statsWindow),
    pose: createWindowStats(v.statsWindow),
    hand: createWindowStats(v.statsWindow),
    worker: createWindowStats(v.statsWindow),
    rtt: createWindowStats(v.statsWindow),
  };

  let status = 'idle';
  let worker = null;
  let ready = false;
  let dead = false; // kurulum/worker hatası: yeniden denenmez
  let busy = false;
  let disposed = false;
  let inflight = null; // { n, ts, width, height, sentAt }
  let pending = null; // { msg, at } işlenmemiş result
  let n = 0;
  let id = 0;
  let lastTs = -Infinity;
  let sent = 0;
  let processed = 0;
  let dropped = 0;
  let watchdogResets = 0;
  let lastError = null;
  let delegates = {};
  let demand = { seg: true, hand: true };
  let sink = initialSink;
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

  const deliverMask = (data, w, h, isBackground) => {
    if (!sink) return;
    if (typeof sink === 'function') sink(data, w, h, isBackground);
    else sink.update(data, w, h, isBackground);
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
        ...(config.mask?.bboxThreshold !== undefined ? { bboxThreshold: config.mask.bboxThreshold } : {}),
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
      case 'result':
        pending = { msg: m, at: now() };
        break;
      default:
    }
  }

  /** Bekleyen sonucu işler: maske sink'e, landmark'lar 1€ filtreden, çıktılar donmuş. */
  function applyResult() {
    const p = pending;
    pending = null;
    if (!p) return;
    const m = p.msg;
    if (inflight && inflight.n !== m.n) return; // bekçinin bıraktığı eski kareden geç gelen sonuç: yeni karenin hattını bozmasın
    const f = inflight && inflight.n === m.n ? inflight : null;
    busy = false;
    inflight = null;
    const t = m.ts / 1000;
    if (status === 'error') status = 'running'; // geçici kare hatası geçti

    if (m.seg) {
      const c = m.seg.crop;
      const fw = f?.width ?? 0, fh = f?.height ?? 0;
      cropOut = c && fw > 0 && fh > 0 ? Object.freeze({ x: c.x / fw, y: c.y / fh, w: c.w / fw, h: c.h / fh }) : null;
      if (m.mask) deliverMask(m.mask, m.seg.width, m.seg.height, m.seg.isBackground);
      else deliverMask(null, 0, 0, false);
    }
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
    st.seg.add(m.ms?.seg);
    st.copy.add(m.ms?.copy);
    st.pose.add(m.ms?.pose);
    st.hand.add(m.ms?.hand);
    st.worker.add(m.ms?.worker);
    st.rtt.add(p.at - m.sentAt);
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
    const meta = { n: ++n, ts, width: video.videoWidth, height: video.videoHeight, sentAt: ts };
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

  return {
    update(_frame) {
      if (disposed) return;
      const running = camera?.status === 'running' && !!camera.video;
      if (!running) {
        // Kamera durdu/izin yok/koptu: işte olan kare sonucu GEÇ gelse de yutulur (eski maske kameradan sonra yazılmasın);
        // hat serbest bırakılır, çıktılar boşalır. Maskeyi boşaltmak çağıranın işi (releaseMask).
        pending = null;
        busy = false;
        inflight = null;
        if (wasRunning) resetOutputs();
        wasRunning = false;
        return;
      }
      applyResult();
      watchdog();
      if (!wasRunning) {
        wasRunning = true;
        scheduler.reset();
      }
      if (dead) return;
      if (!worker) {
        startWorker();
        return;
      }
      if (!ready) return;
      if (!watcher.hasNew(camera.video)) return;
      if (busy) {
        dropped++;
        return;
      }
      send(camera.video);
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
        sent,
        processed,
        dropped,
        watchdogResets,
        delegates: { ...delegates },
        error: lastError,
      };
    },
    setDemand(d) {
      demand = { ...demand, ...d };
    },
    dispose() {
      disposed = true;
      killWorker();
      pending = null;
      resetOutputs();
    },
  };
}
