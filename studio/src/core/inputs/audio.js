// audio.js: ses girdi sağlayıcısı (ADR-0019 §3). Tek AudioContext, tek AnalyserNode, tek realtime-bpm-analyzer.
// Mikrofon (getUserMedia) ya da dosya (bayt → decodeAudioData → döngüde AudioBufferSourceNode) kaynağı; kaynak seçimi
// proje durumunda değildir ve kendiliğinden başlamaz (kullanıcı eylemi: useMic/useFile). Öznitelikler features.js'ten
// (saf), kare başına bir kez update() ile hesaplanır; operatörler yalnız frame() okur.
// DOM'a/platforma bağlı değil: mediaDevices, AudioContext, notify, BPM yükleyici ENJEKTE edilir (Vitest'te sahteleri).
// Sayılar config.inputs.audio'dan (fftSize, minDb, maxDb, bands, fluxScale, levelScale, autoGain, silentAfterSec, onset, beat, bpmMax, tempoRange,
// mic, monitorFile, resumeTimeoutMs, maxFileBytes, maxFileSec, fileExtensions, statsWindow). Yüz koruma platformdadır;
// bu modül ona dokunmaz.
// Cihaz seçimi (F14a T6/T7): giriş `useMic({ deviceId })` / `setPreferredInput(id)`; çıkış `setOutput(id)` (AudioContext.setSinkId; yalnız
// dosya kaynağı monitörü hoparlöre gider, mikrofon asla). Kayıt (kullanıcı ayarı) ui/audio-devices-model.js'te; burada kalıcılık yok.

import { bandLevels, createAutoGain, createOnset, envelope, peakOf, rmsOf, spectralFlux } from './features.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const noop = () => {};

/**
 * Varsayılan BPM yükleyici (tarayıcı/Vite). Worklet her zaman yerel dosyadan: Vite `?url` (blob: yok; üretim CSP'si
 * script-src 'self'). Dinamik import: Node birim testleri bu modülü ve kütüphaneyi yüklemez.
 * @param {AudioContext} ac
 * @param {object} options createRealtimeBpmAnalyzer seçenekleri (tempoRange, liveInput)
 */
export async function loadRealtimeBpm(ac, options) {
  const [{ createRealtimeBpmAnalyzer }, processor] = await Promise.all([
    import('realtime-bpm-analyzer'),
    import('realtime-bpm-analyzer/processor?url'),
  ]);
  return createRealtimeBpmAnalyzer(ac, { ...options, processorUrl: processor.default });
}

/** getUserMedia hatası → durum: izin reddi 'denied', diğerleri (cihaz yok/meşgul/kısıt) 'error'. */
export function statusForMediaError(err) {
  const name = err?.name;
  return name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'error';
}

/** getUserMedia hatası: istenen cihaz yok/kısıt karşılanamıyor (→ kimliksiz varsayılan denenir). */
export function isDeviceMissingError(err) {
  const name = err?.name;
  return name === 'NotFoundError' || name === 'OverconstrainedError';
}

/**
 * Dosya girdisinin ön denetimi (saf): boyut `maxFileBytes`; tür yalnız File/Blob'da (MIME `audio/*` ya da bilinen
 * uzantı `fileExtensions`). Bayt (ArrayBuffer/TypedArray) için tür bilinmez, yalnız boyut. Bayt olmayan girdi burada
 * geçer; çözümde reddedilir.
 * @param {unknown} input
 * @param {{ maxFileBytes: number, fileExtensions: string[] }} cfg config.inputs.audio
 * @returns {string | null} ret iletisi ya da null (geçti)
 */
export function checkAudioFile(input, cfg) {
  if (input == null || typeof input !== 'object') return null;
  const isBlob = typeof input.arrayBuffer === 'function';
  const size = isBlob ? input.size : input.byteLength;
  const mb = (n) => `${Math.round(n / 1e6)} MB`;
  if (Number.isFinite(size) && size > cfg.maxFileBytes) {
    return `Ses dosyası çok büyük (${mb(size)}; sınır ${mb(cfg.maxFileBytes)}).`;
  }
  if (!isBlob) return null;
  const type = typeof input.type === 'string' ? input.type.toLowerCase() : '';
  if (type.startsWith('audio/')) return null;
  const name = typeof input.name === 'string' ? input.name : '';
  const dot = name.lastIndexOf('.');
  const ext = dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
  if (ext && cfg.fileExtensions.includes(ext)) return null;
  return `Ses dosyası değil (${type || 'tür yok'}${name ? `, ${name}` : ''}).`;
}

/**
 * Operatörlere verilen salt okunur cephe (ADR-0019 §3, ADR-0028): { status, source, frame(), raw() }. useMic/useFile/stop/
 * dispose/subscribe yoktur; operatör kaynağı değiştiremez.
 * @param {{ status: string, source: string, frame(): object | null, raw(): object | null }} provider
 */
export function audioView(provider) {
  return Object.freeze({
    get status() {
      return provider.status;
    },
    get source() {
      return provider.source;
    },
    frame: () => provider.frame(),
    raw: () => provider.raw(),
  });
}

/** Değerlerin p95'i (sıralı kopya; boşsa 0). */
function p95(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)];
}

/**
 * @param {object} o
 * @param {object} o.config  config (yalnız config.inputs.audio okunur)
 * @param {MediaDevices} [o.mediaDevices]  varsayılan navigator.mediaDevices
 * @param {typeof AudioContext} [o.AudioContextCtor]  varsayılan globalThis.AudioContext
 * @param {(level:'info'|'warn'|'error', message:string)=>void} [o.notify]  platform.notify
 * @param {(ac:AudioContext, options:object)=>Promise<object>} [o.loadBpm]  BPM analizörü fabrikası (varsayılan: kütüphane)
 * @param {boolean} [o.measure]  update() süresini ölç (stats(); yalnız test kancası açıkken)
 * @param {() => number} [o.clock]  ms saati (measure; testte sahte)
 */
export function createAudioInput({
  config,
  mediaDevices = globalThis.navigator?.mediaDevices,
  AudioContextCtor = globalThis.AudioContext,
  notify = noop,
  loadBpm = loadRealtimeBpm,
  measure = false,
  clock = () => globalThis.performance.now(),
}) {
  const cfg = config.inputs.audio;
  const bandNames = Object.keys(cfg.bands);

  let status = 'off'; // 'off' | 'starting' | 'running' | 'denied' | 'error'
  let source = 'none'; // 'none' | 'mic' | 'file'
  let bpmStatus = 'off'; // 'off' | 'loading' | 'ready' | 'error' (BPM yoksa öznitelikler yine çalışır)
  let lastError = null;
  let bpm = 0;
  let gen = 0; // her start/stop'ta artar; bekleyen başlatmayı iptal eder
  let preferredInput = ''; // useMic deviceId vermezse kullanılan kimlik ('' = sistem varsayılanı)
  let outputId = ''; // AudioContext.setSinkId kimliği ('' = varsayılan); her yeni bağlama uygulanır
  const warnedDevices = new Set(); // 'in:<id>' / 'out:<id>': aynı kayıtlı cihaz için uyarı bir kez (başarıda silinir)
  let rig = null; // { ac, analyser, srcNode, gainNode, meter, stream, bpmAnalyzer, offs[] } (gainNode/meter yalnız mikrofonda)
  let latest = null;
  let lastNow = NaN;
  const listeners = new Set();
  const times = []; // measure: son cfg.statsWindow update süresi (ms), halka
  let timeIdx = 0;
  let lastUpdateMs = 0;

  const beatEnv = envelope(cfg.beat.decaySec);
  const onset = createOnset(cfg.onset);
  const autoGain = createAutoGain(cfg.autoGain);
  let meterTd = new Float32Array(0); // kazançtan ÖNCEKİ örnekler (yalnız mikrofon)
  let quietSec = 0; // mikrofon girişinin kesintisiz gate altında kaldığı süre
  const bandOut = {};
  let bytes = new Uint8Array(0);
  let prev = new Uint8Array(0);
  let td = new Float32Array(0);
  let havePrev = false;
  /** raw() sonucu: tek nesne, alanları kaynak değişiminde (start) yeniden atanır (ADR-0028). */
  let rawOut = Object.freeze({ wave: td, spectrum: bytes, sampleRate: 0 }); // ADR-0028: salt okunur cephe, kaynak değişince yeniden kurulur

  const emit = () => {
    for (const fn of listeners) {
      try {
        fn({ status, source, bpmStatus });
      } catch {
        /* abone hatası sağlayıcıyı durdurmaz */
      }
    }
  };
  const setState = (s, src = source) => {
    status = s;
    source = src;
    emit();
  };

  function resetFeatures() {
    beatEnv.reset();
    onset.reset();
    autoGain.reset();
    quietSec = 0;
    havePrev = false;
    bpm = 0;
    latest = null;
    lastNow = NaN;
  }

  /**
   * Verilen düzeneği bırakır (iz, düğümler, analizör, bağlam). Hata yutulur: kapanış her koşulda tamamlanır.
   * Global `rig` yalnız bırakılan düzenekse sıfırlanır: iptal edilen eski başlatma yenisini ezmez.
   */
  async function teardown(r = rig) {
    if (!r) return;
    if (rig === r) rig = null;
    for (const off of r.offs) {
      try {
        off();
      } catch {
        /* */
      }
    }
    try {
      r.srcNode?.stop?.();
    } catch {
      /* zaten durmuş */
    }
    for (const n of [r.srcNode, r.gainNode, r.meter, r.analyser, r.bpmAnalyzer?.input]) {
      try {
        n?.disconnect();
      } catch {
        /* */
      }
    }
    try {
      r.bpmAnalyzer?.stop();
    } catch {
      /* */
    }
    for (const t of r.stream?.getTracks?.() ?? []) {
      try {
        t.stop();
      } catch {
        /* */
      }
    }
    try {
      await r.ac.close();
    } catch {
      /* zaten kapalı */
    }
  }

  function fail(kind, message, err) {
    lastError = { name: err?.name ?? kind, message };
    resetFeatures();
    bpmStatus = 'off';
    setState(kind, source);
    notify('warn', message);
    return { ok: false, status: kind, error: lastError };
  }

  /** Uyarı bir kez (anahtar başına); başarıda `warnedDevices.delete(key)` ile yeniden silahlanır. */
  function warnOnce(key, message) {
    if (warnedDevices.has(key)) return;
    warnedDevices.add(key);
    notify('warn', message);
  }

  /**
   * Çıkış cihazını bağlama uygular. Yok/hata → varsayılan çıkışa dönülür, bir kez uyarı; seçilen kimlik KORUNUR (sonraki
   * bağlama yeniden dener). Asla fırlatmaz.
   * @returns {Promise<{ ok: boolean, fellBack?: boolean }>}
   */
  async function applySink(ac) {
    const key = `out:${outputId}`;
    if (typeof ac?.setSinkId !== 'function') {
      if (outputId) warnOnce(key, 'Bu ortamda ses çıkışı seçimi desteklenmiyor, varsayılan kullanılıyor');
      return { ok: !outputId, fellBack: !!outputId };
    }
    if (!outputId && !ac.sinkId) return { ok: true }; // taze bağlama zaten varsayılanda
    try {
      await ac.setSinkId(outputId);
      warnedDevices.delete(key);
      return { ok: true };
    } catch {
      try {
        await ac.setSinkId('');
      } catch {
        /* varsayılana da dönülemedi: bağlama kendi çıkışında kalır */
      }
      warnOnce(key, 'Kayıtlı ses çıkışı bulunamadı, varsayılan kullanılıyor');
      return { ok: false, fellBack: true };
    }
  }

  /** AudioContext'i çalıştırır; askıda kalırsa (autoplay politikası) zaman aşımında hata verir. */
  async function resume(ac) {
    if (ac.state === 'running') return;
    let timer;
    try {
      await Promise.race([
        ac.resume(),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(`AudioContext çalışmadı (durum: ${ac.state})`)), cfg.resumeTimeoutMs);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Çalışırken kaynak kaybı: düzenek hâlâ geçerliyse bırakılır, 'error' + bir kez notify. Eski başlatmanın olayı yok sayılır.
   */
  async function lost(local, my, message) {
    if (my !== gen || rig !== local) return;
    gen++; // bekleyen işleri (resume denemesi) geçersiz kıl
    await teardown(local);
    fail('error', message);
  }

  /**
   * Kaynak kaybını izler (ADR-0019 §3 izin reddi kalıbı): mikrofon izi 'ended' (cihaz çıkarıldı/izin geri alındı) →
   * hata; AudioContext 'statechange' suspended/interrupted → resume denenir (resumeTimeoutMs), olmazsa hata;
   * beklenmedik 'closed' → hata. Dinleyiciler teardown'da (offs) bırakılır.
   */
  function watch(local, my, kind) {
    const { ac } = local;
    const track = local.stream?.getAudioTracks?.()[0];
    if (track?.addEventListener) {
      const onEnded = () => void lost(local, my, 'Mikrofon bağlantısı kesildi; ses girdisi kapandı (bağlı parametreler taban değerde).');
      track.addEventListener('ended', onEnded);
      local.offs.push(() => track.removeEventListener('ended', onEnded));
    }
    if (ac?.addEventListener) {
      const onState = () => {
        if (my !== gen || rig !== local) return;
        const st = ac.state;
        if (st === 'running') return;
        const what = kind === 'mic' ? 'Mikrofon' : 'Ses dosyası';
        if (st === 'closed') {
          void lost(local, my, `${what}: ses bağlamı kapandı; ses girdisi kapandı.`);
          return;
        }
        resume(ac).catch(() => lost(local, my, `${what}: ses bağlamı askıda kaldı (${st}); ses girdisi kapandı.`));
      };
      ac.addEventListener('statechange', onState);
      local.offs.push(() => ac.removeEventListener('statechange', onState));
    }
  }

  /**
   * Kaynağı başlatır. `connectSource(ac)` kaynak düğümünü (+ varsa stream) verir; `startSource()` her şey bağlanınca çağrılır.
   * @returns {Promise<{ok:boolean, status:string, error?:object, canceled?:boolean}>}
   */
  async function start(kind, prepare) {
    const my = ++gen;
    await teardown();
    if (my !== gen) return { ok: false, status, canceled: true };
    resetFeatures();
    lastError = null;
    bpmStatus = 'off';
    setState('starting', kind);

    if (typeof AudioContextCtor !== 'function') return fail('error', 'Bu ortamda Web Audio yok.');

    let ac = null;
    const local = { ac: null, analyser: null, srcNode: null, gainNode: null, meter: null, stream: null, bpmAnalyzer: null, offs: [] };
    const abandon = () => teardown(local); // yalnız bu başlatmanın düzeneği; global rig'e dokunmaz
    const cancelled = async () => {
      await abandon();
      return { ok: false, status, canceled: true };
    };
    try {
      ac = new AudioContextCtor();
      local.ac = ac;
      await applySink(ac); // yalnız dosya monitörü çıkışa gider; mikrofon düğümü destination'a bağlanmaz
      await resume(ac);
      if (my !== gen) return cancelled();

      const prep = await prepare(ac, local, my);
      if (my !== gen) return cancelled();
      const { node, startSource, liveInput } = prep;
      local.srcNode = node;

      // Mikrofon/sanal cihaz: kaynak → (ölçüm) + otomatik kazanç → analizör ve BPM. Sistem giriş seviyesi kısıksa telafi (ADR-0044).
      let feed = node;
      if (kind === 'mic') {
        local.meter = ac.createAnalyser();
        local.meter.fftSize = cfg.fftSize;
        meterTd = new Float32Array(cfg.fftSize);
        node.connect(local.meter);
        local.gainNode = ac.createGain();
        node.connect(local.gainNode);
        feed = local.gainNode;
      }

      const analyser = ac.createAnalyser();
      analyser.fftSize = cfg.fftSize;
      analyser.smoothingTimeConstant = 0; // ham kare; yumuşatma bağlamada (ADR-0019)
      analyser.minDecibels = cfg.minDb;
      analyser.maxDecibels = cfg.maxDb;
      feed.connect(analyser);
      local.analyser = analyser;
      bytes = new Uint8Array(analyser.frequencyBinCount);
      prev = new Uint8Array(analyser.frequencyBinCount);
      td = new Float32Array(analyser.fftSize);
      rawOut = Object.freeze({ wave: td, spectrum: bytes, sampleRate: ac.sampleRate });

      // BPM (worklet): başarısızlık ölümcül değil; öznitelikler çalışır, beat/bpm 0 kalır
      bpmStatus = 'loading';
      emit();
      try {
        const analyzer = await loadBpm(ac, { tempoRange: cfg.tempoRange, ...(liveInput ? { liveInput } : {}) });
        if (my !== gen) {
          try {
            analyzer.stop();
          } catch {
            /* */
          }
          return cancelled();
        }
        local.bpmAnalyzer = analyzer;
        local.offs.push(analyzer.on('kick', () => beatEnv.trigger(1)));
        local.offs.push(analyzer.on('reading', (r) => (bpm = Number.isFinite(r?.bpm) ? r.bpm : bpm)));
        local.offs.push(
          analyzer.on('statechange', ({ to }) => {
            if (to?.reading && Number.isFinite(to.reading.bpm)) bpm = to.reading.bpm;
          }),
        );
        local.offs.push(
          analyzer.on('error', (e) => {
            bpmStatus = 'error';
            lastError = { name: e?.name ?? 'BpmError', message: e?.message ?? String(e) };
          }),
        );
        feed.connect(analyzer.input);
        bpmStatus = 'ready';
      } catch (e) {
        bpmStatus = 'error';
        lastError = { name: e?.name ?? 'BpmError', message: `BPM analizörü yüklenemedi: ${e?.message ?? e}` };
        notify('warn', lastError.message);
      }

      watch(local, my, kind);
      rig = local;
      startSource();
      setState('running', kind);
      return { ok: true, status: 'running' };
    } catch (err) {
      if (my !== gen) return cancelled();
      await abandon();
      const msg = err?.message ?? String(err);
      if (kind === 'mic') {
        const st = statusForMediaError(err);
        return fail(
          st,
          st === 'denied'
            ? 'Mikrofon izni verilmedi; ses girdisi kapalı (bağlı parametreler taban değerde kalır).'
            : `Mikrofon açılamadı (${err?.name ?? 'hata'}): ${msg}`,
          err,
        );
      }
      return fail('error', `Ses kaynağı başlatılamadı: ${msg}`, err);
    }
  }

  /** Öznitelik hesabı (update gövdesi). */
  function compute(f) {
    if (status !== 'running' || !rig) {
      latest = null;
      return;
    }
    const dt = f?.dt > 0 ? f.dt : 0;
    if (f?.now !== undefined && f.now === lastNow) return;
    lastNow = f?.now ?? NaN;
    const { analyser, ac, meter, gainNode } = rig;
    if (meter) {
      meter.getFloatTimeDomainData(meterTd);
      const peak = peakOf(meterTd);
      quietSec = peak > cfg.autoGain.gate ? 0 : quietSec + dt;
      gainNode.gain.value = autoGain.update(peak, dt);
    }
    analyser.getByteFrequencyData(bytes);
    analyser.getFloatTimeDomainData(td);
    bandLevels(bytes, ac.sampleRate, cfg.fftSize, cfg.bands, bandOut);
    const flux = spectralFlux(bytes, havePrev ? prev : null, cfg.fluxScale);
    prev.set(bytes);
    havePrev = true;
    const out = {
      level: clamp01(rmsOf(td) * (cfg.levelScale ?? 1)),
      flux,
      onset: onset.update(flux, dt),
      beat: beatEnv.update(dt),
      bpm: Math.min(Math.max(bpm, 0), cfg.bpmMax),
    };
    for (const name of bandNames) out[name] = bandOut[name];
    latest = Object.freeze(out);
  }

  return {
    /** 'off' | 'starting' | 'running' | 'denied' | 'error' */
    get status() {
      return status;
    },
    /** 'none' | 'mic' | 'file' */
    get source() {
      return source;
    },
    /** Son BPM okuması (0 = henüz yok). */
    get bpm() {
      return bpm;
    },
    /** BPM analizörü durumu: 'off' | 'loading' | 'ready' | 'error'. */
    get bpmStatus() {
      return bpmStatus;
    },
    /** Mikrofona uygulanan otomatik kazanç (1 = dokunulmadı; dosyada hep 1). */
    get inputGain() {
      return autoGain.gain;
    },
    /** Mikrofon açık ama `silentAfterSec`'tir sinyal gelmiyor (cihaza ses yönlendirilmemiş/müzik duruyor). */
    get silent() {
      return status === 'running' && source === 'mic' && quietSec >= cfg.silentAfterSec;
    },
    /** Son hata { name, message } ya da null. */
    get error() {
      return lastError;
    },

    /** Durum değişimine abone ol: fn({ status, source, bpmStatus }); aboneliği bırakan işlev döner. */
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    /**
     * Mikrofon (hoparlöre gitmez, geri besleme yok). Kullanıcı eylemiyle çağrılmalı.
     * `deviceId`: verilmezse `setPreferredInput` kimliği; ''/null = sistem varsayılanı. Kimlik varsa `{ exact }` istenir;
     * NotFoundError/OverconstrainedError → kimliksiz varsayılanla yeniden denenir + bir kez uyarı (kayıt silinmez).
     * @param {{ deviceId?: string | null }} [opts]
     */
    useMic({ deviceId } = {}) {
      return start('mic', async (ac, local) => {
        if (!mediaDevices?.getUserMedia) throw Object.assign(new Error('Bu ortamda mikrofon erişimi yok.'), { name: 'NotFoundError' });
        const id = deviceId === undefined ? preferredInput : deviceId || '';
        let stream;
        if (id) {
          try {
            stream = await mediaDevices.getUserMedia({ audio: { ...cfg.mic, deviceId: { exact: id } } });
            warnedDevices.delete(`in:${id}`);
          } catch (err) {
            if (!isDeviceMissingError(err)) throw err;
            warnOnce(`in:${id}`, 'Kayıtlı ses cihazı bulunamadı, varsayılan kullanılıyor');
          }
        }
        stream ??= await mediaDevices.getUserMedia({ audio: cfg.mic });
        local.stream = stream;
        const track = stream.getAudioTracks?.()[0];
        return { node: ac.createMediaStreamSource(stream), startSource: noop, liveInput: track };
      });
    },

    /**
     * Kayıtlı cihaz cihaz listesinde yok (model geri düştü): `getUserMedia`/`setSinkId` yollarıyla AYNI anahtarla bir kez uyarır
     * (aynı kimlik için iki uyarı çıkmaz). Kayıt silinmez.
     * @param {'in'|'out'} kind
     * @param {string} id
     */
    reportMissingDevice(kind, id) {
      if (!id) return;
      warnOnce(`${kind === 'out' ? 'out' : 'in'}:${id}`, kind === 'out' ? 'Kayıtlı ses çıkışı bulunamadı, varsayılan kullanılıyor' : 'Kayıtlı ses cihazı bulunamadı, varsayılan kullanılıyor');
    },

    /** Sonraki `useMic()` (deviceId'siz) için giriş kimliği; çalışan mikrofonu değiştirmez ('' = varsayılan). */
    setPreferredInput(id) {
      preferredInput = typeof id === 'string' ? id : '';
    },

    /** Çıkış cihazı desteği (AudioContext.setSinkId). false ise menü pasif gösterilir. */
    get outputSupported() {
      return typeof AudioContextCtor?.prototype?.setSinkId === 'function';
    },

    /** Seçili çıkış kimliği ('' = varsayılan). */
    get outputId() {
      return outputId;
    },

    /**
     * Çıkış cihazını seçer ve çalışan bağlamda uygular ('' = varsayılan). Yeni bağlamalara da uygulanır. Hata/yok →
     * varsayılan çıkış + bir kez uyarı, seçim korunur. Yalnız dosya kaynağı (monitorFile) çıkışa gider.
     * @returns {Promise<{ ok: boolean, fellBack?: boolean }>}
     */
    async setOutput(id) {
      outputId = typeof id === 'string' ? id : '';
      return rig ? applySink(rig.ac) : { ok: true };
    },

    /**
     * Dosya: ArrayBuffer | TypedArray | Blob/File. Döngüde çalar; cfg.monitorFile ise hoparlöre de gider.
     * Dosya yolu renderer'a gelmez (ADR-0016): bayt verilir.
     */
    async useFile(input) {
      const rejected = checkAudioFile(input, cfg);
      if (rejected) {
        // Başlamadan reddet (AudioContext açılmaz); önceki kaynak bırakılır, durum 'error' (frame() null).
        gen++;
        await teardown();
        source = 'file';
        return fail('error', rejected);
      }
      return start('file', async (ac) => {
        let data = input;
        if (data && typeof data.arrayBuffer === 'function') data = await data.arrayBuffer();
        else if (ArrayBuffer.isView(data)) data = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
        if (!(data instanceof ArrayBuffer)) throw new Error('Ses dosyası baytı yok.');
        if (data.byteLength > cfg.maxFileBytes) throw new Error(checkAudioFile(data, cfg));
        const buffer = await ac.decodeAudioData(data);
        if (Number.isFinite(buffer?.duration) && buffer.duration > cfg.maxFileSec) {
          throw new Error(`ses dosyası çok uzun (${Math.round(buffer.duration)} s; sınır ${cfg.maxFileSec} s)`);
        }
        const node = ac.createBufferSource();
        node.buffer = buffer;
        node.loop = true;
        if (cfg.monitorFile) node.connect(ac.destination);
        return { node, startSource: () => node.start() };
      });
    },

    /** Kaynağı bırakır (iz, düğümler, analizör, bağlam); durum 'off'. */
    async stop() {
      gen++;
      await teardown();
      resetFeatures();
      bpmStatus = 'off';
      lastError = null;
      setState('off', 'none');
      return { ok: true, status };
    },

    /**
     * Kare başına bir kez (köprü kare döngüsünün başında): öznitelikleri hesaplar. running değilse frame() null.
     * Aynı `now` ile tekrar çağrılırsa yeniden hesaplamaz.
     * @param {{ now?: number, dt: number }} f  now ve dt saniye
     */
    update(f) {
      if (!measure) {
        compute(f);
        return;
      }
      const t0 = clock();
      compute(f);
      lastUpdateMs = clock() - t0;
      if (times.length < cfg.statsWindow) times.push(lastUpdateMs);
      else times[timeIdx] = lastUpdateMs;
      timeIdx = (timeIdx + 1) % cfg.statsWindow;
    },

    /** Teşhis (measure açıkken): son update süresi ve son statsWindow karenin p95'i (ms). */
    stats() {
      return { updateMs: lastUpdateMs, p95Ms: p95(times), samples: times.length };
    },

    /** Son kare öznitelikleri: null (running değil) | donmuş { level, bass, mid, treble, flux, onset, beat, bpm }. */
    frame() {
      return status === 'running' ? latest : null;
    },

    /**
     * Ham veri (ADR-0028): null (running değil) | { wave: Float32Array(fftSize, -1..1), spectrum: Uint8Array(fftSize/2,
     * 0..255), sampleRate }. Diziler ve sonuç nesnesi sağlayıcının mevcut tamponlarıdır (kopya yok; aynı kare içinde aynı
     * nesneler); salt okunur, referans saklanmaz (kaynak değişince tamponlar yeniden ayrılır). Son update()'ten sonra geçerli.
     */
    raw() {
      return status === 'running' && rig ? rawOut : null;
    },

    /** Her şeyi bırakır (sayfa kapanışı/test). */
    async dispose() {
      listeners.clear();
      await this.stop();
    },
  };
}
