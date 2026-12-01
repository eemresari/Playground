// camera.js: kamera girdi sağlayıcısı (ADR-0021 §1; audio.js mikrofon kalıbının karşılığı). Tek MediaStream, tek <video> öğesi.
// Kendiliğinden başlamaz (kullanıcı eylemi: start); kaynak proje durumunda değildir. Vision (T4) `video` öğesini okur
// (requestVideoFrameCallback ile yeni kare), bu modül kare işlemez. Yüz koruma platformdadır; bu modül ona dokunmaz.
// Seçili aygıt kurulum ayarının `camera.deviceId` alanındadır (ADR-0023 §1: tek anahtar `studyo.kurulum`): okuma `readSetup`,
// yazma `makeSetup` ile; kayıtın diğer bölümleri (kalibrasyon, segmentasyon, gecikme) korunur. Kayıtlı aygıt yoksa/bulunamazsa
// varsayılan kameraya düşülür (kayıt silinmez: aygıt geri takılınca yine seçilir).
// DOM/platforma bağlı değil: mediaDevices, document, settings, notify ENJEKTE edilir (Vitest'te sahteleri; varsayılanlar globalThis).
// Sayılar config.inputs.camera'dan (width, height, frameRate, settingsKey, startTimeoutMs).

import { makeSetup, readSetup } from '../calib/setup.js';
import { statusForMediaError } from './audio.js';

const noop = () => {};

/** Kayıtlı aygıt bulunamadığında varsayılana düşmeyi tetikleyen getUserMedia hata adları. */
const MISSING_DEVICE = new Set(['OverconstrainedError', 'NotFoundError', 'DevicesNotFoundError']);

/**
 * getUserMedia kısıtları (saf). `deviceId` verilirse `exact` (bulunamazsa OverconstrainedError; çağıran varsayılana düşer).
 * Boyut/kare hızı `ideal`: aygıt desteklemezse en yakınını verir (F8 T1 d: `ideal 1280x720` portre kaynağı 640x720'ye kırpar).
 * @param {{ width: number, height: number, frameRate: number }} cfg config.inputs.camera
 * @param {string | null} [deviceId]
 */
export function cameraConstraints(cfg, deviceId = null) {
  const video = { width: { ideal: cfg.width }, height: { ideal: cfg.height }, frameRate: { ideal: cfg.frameRate } };
  if (deviceId) video.deviceId = { exact: deviceId };
  return { video, audio: false };
}

/**
 * Operatörlere/vision'a verilen salt okunur cephe: { status, video, size, ready }. start/stop yoktur (audioView kalıbı).
 * @param {{ status: string, video: any, size: {w:number,h:number}, ready: boolean }} provider
 */
export function cameraView(provider) {
  return Object.freeze({
    get status() {
      return provider.status;
    },
    get video() {
      return provider.video;
    },
    get size() {
      return provider.size;
    },
    get ready() {
      return provider.ready;
    },
  });
}

/**
 * @param {object} o
 * @param {object} o.config  config (config.inputs.camera + setup/inputs.vision/mask/calibration: setup.js için tüm config)
 * @param {MediaDevices} [o.mediaDevices]  varsayılan navigator.mediaDevices
 * @param {Document} [o.document]  <video> öğesi için (varsayılan globalThis.document)
 * @param {(level:'info'|'warn'|'error', message:string)=>void} [o.notify]  platform.notify
 * @param {{ get(key:string):any, set(key:string, value:any):boolean } | null} [o.settings]  platform settings; yoksa aygıt kalıcı değil
 * @param {() => HTMLVideoElement} [o.createVideo]  <video> fabrikası (testte sahte); varsayılan document.createElement('video')
 */
export function createCameraInput({
  config,
  mediaDevices = globalThis.navigator?.mediaDevices,
  document = globalThis.document,
  notify = noop,
  settings = null,
  createVideo = () => document.createElement('video'),
}) {
  const cfg = config.inputs.camera;

  let status = 'off'; // 'off' | 'starting' | 'running' | 'denied' | 'error'
  let lastError = null;
  let deviceId = null; // açık aygıtın kimliği (track.getSettings)
  let gen = 0; // her start/stop'ta artar; bekleyen başlatmayı iptal eder
  let rig = null; // { stream, offs[] }
  let video = null;
  let warnedSetup = false;
  const listeners = new Set();

  const emit = () => {
    for (const fn of listeners) {
      try {
        fn({ status });
      } catch {
        /* abone hatası sağlayıcıyı durdurmaz */
      }
    }
  };
  const setState = (s) => {
    status = s;
    emit();
  };

  // --- kurulum kaydı (ADR-0023 §1) ---------------------------------------------------------------------------
  function readRecord() {
    if (!settings) return null;
    const { setup, warning } = readSetup(settings.get(cfg.settingsKey), config);
    if (warning && !warnedSetup) {
      warnedSetup = true;
      notify('warn', warning);
    }
    return setup;
  }
  const savedDeviceId = () => readRecord()?.camera.deviceId ?? null;
  /** Yalnız `camera.deviceId` değişir; kayıtın geri kalanı readSetup'tan geldiği gibi yazılır. */
  function saveDeviceId(id) {
    if (!settings) return;
    const setup = readRecord();
    settings.set(cfg.settingsKey, makeSetup({ ...setup, camera: { deviceId: id } }, config));
  }

  // --- akış ----------------------------------------------------------------------------------------------------
  function stopStream(stream) {
    for (const t of stream?.getTracks?.() ?? []) {
      try {
        t.stop();
      } catch {
        /* */
      }
    }
  }

  /** Verilen düzeneği bırakır. Global `rig` yalnız bırakılan düzenekse sıfırlanır: iptal edilen eski başlatma yenisini ezmez. */
  function teardown(r = rig) {
    if (!r) return;
    if (rig === r) {
      rig = null;
      deviceId = null;
    }
    if (video && r.stream && video.srcObject === r.stream) {
      try {
        video.pause?.();
      } catch {
        /* */
      }
      video.srcObject = null;
    }
    for (const off of r.offs) {
      try {
        off();
      } catch {
        /* */
      }
    }
    stopStream(r.stream);
  }

  function fail(kind, message, err) {
    lastError = { name: err?.name ?? kind, message };
    setState(kind);
    notify('warn', message);
    return { ok: false, status: kind, error: lastError };
  }

  const failMessage = (err) =>
    statusForMediaError(err) === 'denied'
      ? 'Kamera izni verilmedi; kamera girdisi kapalı (bağlı parametreler taban değerde). Sistem ayarlarından kamera iznini açın.'
      : `Kamera açılamadı: ${err?.message || err?.name || 'bilinmeyen hata'}.`;

  /** <video>'da ilk karenin boyutu gelene dek bekler (loadedmetadata). */
  function whenMetadata(v) {
    if (v.videoWidth > 0 && v.videoHeight > 0) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const done = () => {
        v.removeEventListener('loadedmetadata', onMeta);
        v.removeEventListener('error', onErr);
      };
      const onMeta = () => {
        done();
        resolve();
      };
      const onErr = () => {
        done();
        reject(new Error('video öğesi hata verdi'));
      };
      v.addEventListener('loadedmetadata', onMeta);
      v.addEventListener('error', onErr);
    });
  }

  /** Akışı açar; kayıtlı aygıt bulunamazsa (örtük seçimde) varsayılana düşer. @returns {{ stream, fellBack }} */
  async function openStream(id, implicit) {
    try {
      return { stream: await mediaDevices.getUserMedia(cameraConstraints(cfg, id)), fellBack: false };
    } catch (err) {
      if (!(id && implicit && MISSING_DEVICE.has(err?.name))) throw err;
      notify('info', 'Kayıtlı kamera bulunamadı; varsayılan kamera kullanılıyor.');
      return { stream: await mediaDevices.getUserMedia(cameraConstraints(cfg, null)), fellBack: true };
    }
  }

  /**
   * Kamerayı açar. `deviceId` verilmezse (undefined) kayıtlı aygıt, yoksa varsayılan; verilirse (ya da null = varsayılan)
   * o aygıt açılır ve BAŞARILI olursa kuruluma yazılır. Yeni start() öncekini iptal eder.
   * @param {string | null} [wanted]
   * @returns {Promise<{ok:boolean, status:string, error?:object, canceled?:boolean}>}
   */
  async function start(wanted) {
    const my = ++gen;
    teardown();
    lastError = null;
    setState('starting');
    if (!mediaDevices?.getUserMedia) return fail('error', 'Bu ortamda kamera erişimi (getUserMedia) yok.');

    const explicit = wanted !== undefined;
    const id = explicit ? wanted : savedDeviceId();
    const local = { stream: null, offs: [] };
    const abandon = () => {
      teardown(local);
      return { ok: false, status, canceled: true };
    };
    // Zaman aşımı izin istemini KAPSAMAZ: kullanıcı izin penceresinde dilediği kadar düşünebilir. Süre getUserMedia çözüldükten
    // sonra (akış var; <video> oynatma ve ilk kare için) başlar. Askıda kalan getUserMedia (izin istemi dahil) bu yüzden sınırsızdır;
    // yeni start()/stop() onu yine iptal eder (gen).
    let timer;
    let rejectTimeout;
    const timeout = new Promise((_, reject) => {
      rejectTimeout = reject;
    });
    const armTimeout = () => {
      timer = setTimeout(
        () => rejectTimeout(Object.assign(new Error(`kamera ${cfg.startTimeoutMs} ms içinde açılmadı`), { name: 'TimeoutError' })),
        cfg.startTimeoutMs,
      );
    };

    const run = async () => {
      const opened = await openStream(id, !explicit);
      local.stream = opened.stream;
      if (my !== gen) return abandon();
      armTimeout();

      const v = video ?? (video = createVideo());
      v.muted = true;
      v.playsInline = true;
      v.autoplay = true;
      v.srcObject = opened.stream;
      await v.play?.();
      await whenMetadata(v);
      if (my !== gen) return abandon();

      const track = opened.stream.getVideoTracks?.()[0];
      if (track?.addEventListener) {
        const onEnded = () => {
          if (my !== gen || rig !== local) return;
          gen++;
          teardown(local);
          fail('error', 'Kamera bağlantısı kesildi; kamera girdisi kapandı (bağlı parametreler taban değerde).');
        };
        track.addEventListener('ended', onEnded);
        local.offs.push(() => track.removeEventListener('ended', onEnded));
      }
      rig = local;
      deviceId = track?.getSettings?.().deviceId ?? id ?? null;
      if (explicit) saveDeviceId(wanted); // yalnız kullanıcı seçimi yazılır; varsayılana düşme kaydı değiştirmez
      setState('running');
      return { ok: true, status: 'running', fellBack: opened.fellBack };
    };

    try {
      return await Promise.race([run(), timeout]);
    } catch (err) {
      if (my !== gen) return abandon();
      gen++; // zaman aşımında/hatada gecikmiş akışı (varsa) run() iptal sayıp bırakır
      teardown(local);
      return fail(err?.name === 'TimeoutError' ? 'error' : statusForMediaError(err), err?.name === 'TimeoutError' ? `Kamera açılamadı: ${err.message}.` : failMessage(err), err);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Kamerayı kapatır (izleri durdurur, <video> boşaltılır). Kayıtlı aygıt korunur. */
  function stop() {
    gen++;
    teardown();
    lastError = null;
    if (status !== 'off') setState('off');
  }

  /** Bağlı kameralar: [{ deviceId, label }]. Etiketler izin verilmeden önce boş olabilir ("Kamera N" yedeği). Hata → []. */
  async function listDevices() {
    try {
      const all = await mediaDevices.enumerateDevices();
      return all
        .filter((d) => d.kind === 'videoinput')
        .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Kamera ${i + 1}` }));
    } catch {
      return [];
    }
  }

  return {
    start,
    stop,
    dispose: stop,
    listDevices,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    get status() {
      return status;
    },
    get error() {
      return lastError;
    },
    /** Açık aygıtın kimliği (çalışırken), yoksa null. */
    get deviceId() {
      return deviceId;
    },
    /** <video> öğesi (ilk start'tan sonra; kapalıyken srcObject null). */
    get video() {
      return video;
    },
    /** Kare boyutu (piksel); kapalıyken { w: 0, h: 0 }. */
    get size() {
      return status === 'running' && video ? { w: video.videoWidth || 0, h: video.videoHeight || 0 } : { w: 0, h: 0 };
    },
    /** Çalışıyor ve kare boyutu biliniyor (vision bu bayrakla kareyi okumaya başlar). */
    get ready() {
      return status === 'running' && !!video && video.videoWidth > 0 && video.videoHeight > 0;
    },
  };
}
