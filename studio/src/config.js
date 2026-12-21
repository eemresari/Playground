// config.js: platform sayıları, tek kaynak (ADR-0006 madde 5). Efektlerin sayıları kendi config.js'lerindedir.
// electron/config.js pencere ve sayfa adlarını buradan okur (ADR-0016 §2).
// Derin dondurulmuştur: çalışma anında hiçbir değer (ör. safety.face.dim/dimMin) yazılamaz. Farklı değer gereken
// test kopyayla çalışır ({ ...config, project: { ...config.project, x } }).

/** Nesneyi ve tüm alt nesnelerini dondurur (özyinelemeli). */
function deepFreeze(obj) {
  for (const value of Object.values(obj)) {
    if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) deepFreeze(value);
  }
  return Object.freeze(obj);
}

export const config = deepFreeze({
  render: {
    clearColor: 0x000000, // çıktı zemini saf siyah (ADR-0006)
    clearAlpha: 1,
    maxPixelRatio: 2,
    maxDt: 0.1, // s; uzun duraklamadan sonra kare adımı sınırı (legacy değeri)
    // Kare hızı sınırı (kare/s; 0 = ekran tazeleme hızı). 120 Hz ekranda GPU'yu kamera vision'ı ile paylaşmamak için 60
    // (2026-12-17 ölçümü: neonGlitch'te vision 30 → 9 Hz). paceSlackMs: rAF zaman damgası titremesine pay (ms).
    maxFps: 60,
    paceSlackMs: 2,
  },

  // Projektör penceresi (projector.html). Motor kontrol penceresinde çalışır, bu pencerenin canvas'ına çizer.
  output: {
    page: 'projector.html',
    windowName: 'studio-projector',
    pollMs: 400, // pencere kapandı / yeniden yüklendi mi kontrolü
    connectTimeoutMs: 10000,
    windowed: { width: 1280, height: 720 },
    // Projektör yokken program hedefinin çözünürlüğü
    virtualWidth: 1920,
    virtualHeight: 1080,
  },

  // Yüz koruma (göz güvenliği): platformdadır, açma/kapama anahtarı YOKTUR (ADR-0006).
  safety: {
    face: {
      dim: 0.85, // yüz üstündeki kısma oranı
      dimMin: 0.7, // kısmanın alt sınırı; hiçbir kaynak bunun altına indiremez
      soft: 0.35, // kısma kenarı yumuşaklığı (yarıçap oranı)
    },
    // Karartma (F9; F9-plan §1): projektör çıktısını tek tuşla saf siyah yapar. Oturum durumu, proje/ayara yazılmaz. Kısayolu shortcuts.js bağlar.
    blackout: { shortcutKey: 'b' },
    // Yüz elipsinin kameradan (poz-lite) türetilmesi ve fail-safe (ADR-0022). Açma/kapama anahtarı YOKTUR.
    // Yumuşatma/tutma/sönme sayıları eski `config.face` değerleridir (legacy/app/src/config.js).
    vision: {
      minVisibility: 0.5, // yüz noktası en az bu görünürlükte sayılır
      minPoints: 3, // elips için en az nokta
      scaleX: 0.85, // kulaktan kulağa yarı genişliğin katı (< 1: elips kafa siluetinin içinde kalsın)
      aspectY: 1.3, // dikey yarıçap = yatay × bu
      centerShiftY: -0.1, // merkez burundan yukarı kayma (kafa genişliği oranı)
      minFromHeight: 0.9, // profilde: yatay yarıçap ≥ göz-ağız yüksekliği × bu
      smooth: 0.5, // EMA
      holdMs: 500, // yüz kaybedilince bu kadar tut
      fadeStep: 0.05, // sonra kısma her karede bu kadar azalır
      spawnMargin: 0, // elipsin bu oran dışına kadar parçacık doğmaz (ctx.body.faceContains varsayılan payı)
      // YENİ (legacy'de yok): bayat vision. Bu süre boyunca yeni kamera karesi/maske yoksa gövde ışığı 0 (ADR-0022 B2).
      staleMs: 500,
      // YENİ (legacy'de yok): yedek elips. Gövde var, yüz holdMs sonra da yok → gövde sınır kutusundan türetilir (ADR-0022 B1).
      // Merkez: kutu üstünden topFrac × kutu yüksekliği aşağıda; yarıçap: widthFrac × kutu genişliği (en-boy düzeltilmiş).
      // Gerçek kişiyle ayarı kullanıcı kontrolüdür (F8-plan §3).
      fallback: { topFrac: 0.09, widthFrac: 0.4 },
    },
  },

  history: { limit: 1000 },

  // Kopyala / yapıştır / çoğalt (ADR-0043; core/graph/clipboard.js): pano biçimi sürümü ve tek yapıştırmada en çok düğüm (aşarsa tümüyle ret)
  clipboard: { version: 1, maxNodes: 64, roundScale: 1e6 }, // roundScale: ofsetli konumun ondalık gürültüsünü yuvarlama çarpanı (1e6 = 6 hane)

  autosave: {
    delayMs: 500,
    storageKey: 'studyo.otomatikKayit',
    fileName: 'otomatik-kayit.studyo',
    // F15a (ADR-0036): dosyası olan projeyi dosyaya otomatik yazma (kurtarma yuvası delayMs'ten bağımsız, daha seyrek)
    fileDelayMs: 2000,
    toFileKey: 'playground.autosave.toFile', // ayar anahtarı; yok ya da true = açık, false = kapalı
    renameDelayMs: 700, // F16 (ADR-0039): proje adı değişince dosya adını yeniden adlandırmadan önceki debounce
  },

  project: {
    format: 'playground',
    version: 3, // ADR-0020 §8: v2 = varlık tablosu (`assets`); v3 = yüzey listesi (`surfaces`, ADR-0046); eski dosyalar migrations ile açılır
    extension: 'studyo',
    maxBytes: 20_000_000,
    // Graph boyutu sınırları (dosya şeması, store.load ve ekleme komutları): yüklemeyi doğrusal ve sınırlı tutar
    maxNodes: 5000,
    maxConnections: 10000,
    idPattern: '^[A-Za-z][A-Za-z0-9_-]{0,63}$',
    idMaxLength: 64,
    nameMaxLength: 120,
    paramKeyPattern: '^[a-z][A-Za-z0-9_.]*$',
    defaultName: 'Adsız',
    // Proje türleri ve başlangıç öğeleri (ADR-0034; core/project/templates.js). `signal`: arayüzde renk tokenı (--sig-<signal>).
    // `libraryOrder`: kütüphane panelinde kategori sırası (ilgili olanlar önde; tam liste). `defaults`: starterItems kimlikleri.
    templates: {
      blankName: 'Boş proje', // 'bos' türü yeni proje adı tabanı ('Boş proje 1'); tür başlığı 'Boş / karma' dosya adına uygun değil
      types: [
        { id: 'beden', title: 'Beden projeksiyonu', desc: 'Kamera bedeni ayırır, efekt silüete düşer.', key: '1', signal: 'pose', defaults: ['silhouetteGlow'],
          libraryOrder: ['Beden', 'Işık', 'Retro/Glitch', 'Stilize', 'Geri besleme', 'Renk', 'Geometri', 'Visualizer', 'Simülasyon', 'Sinyal'] },
        { id: 'etkilesim', title: 'El ve görüntü', desc: 'El hareketi ya da görüntü işleme.', key: '2', signal: 'hand', defaults: ['hand', 'izFx'],
          libraryOrder: ['Geri besleme', 'Sinyal', 'Simülasyon', 'Işık', 'Retro/Glitch', 'Stilize', 'Renk', 'Geometri', 'Visualizer', 'Beden'] },
        { id: 'ses', title: 'Ses reaktif', desc: 'Müzik ya da mikrofonla görselleştirici.', key: '3', signal: 'audio', defaults: ['audio', 'audioViz'],
          libraryOrder: ['Visualizer', 'Sinyal', 'Işık', 'Geometri', 'Retro/Glitch', 'Stilize', 'Renk', 'Geri besleme', 'Simülasyon', 'Beden'] },
        { id: 'bos', title: 'Boş / karma', desc: 'Hiçbir şey eklenmez, kendin birleştir.', key: '4', signal: null, defaults: [],
          libraryOrder: ['Stilize', 'Retro/Glitch', 'Geometri', 'Geri besleme', 'Renk', 'Işık', 'Visualizer', 'Simülasyon', 'Beden', 'Sinyal'] },
      ],
      starterItems: [
        { id: 'silhouetteGlow', label: 'Silüet parıltısı', operatorId: 'silhouetteGlow', signal: 'pose' },
        { id: 'hand', label: 'El izleme', operatorId: 'hand', signal: 'hand' },
        { id: 'izFx', label: 'İz efekti', operatorId: 'izFx', signal: 'hand' },
        { id: 'audio', label: 'Ses girişi', operatorId: 'audio', signal: 'audio' },
        { id: 'audioViz', label: 'Spektrum', operatorId: 'audioViz', signal: 'audio' },
      ],
      // Operatör `needs` → platform girdileri (UI: "Kamera açılır · Segmentasyon açılır")
      needsToInputs: { body: ['camera', 'segmentation'], pose: ['camera', 'segmentation'], hand: ['camera', 'hand'], audio: ['audio'] },
      inputOrder: ['camera', 'segmentation', 'hand', 'audio'],
    },
  },

  // Her nesne düğümünün ortak parametreleri (ADR-0018)
  objectParams: {
    opacity: { type: 'number', min: 0, max: 1, default: 1, label: 'Opaklık' },
  },

  // Her çıktı efekti (`kind: 'fx'`) düğümünün ortak parametresi (ADR-0030 §1): `mix(girdi, efekt çıktısı, mix)`, siyah sınıfı
  // korumasından SONRA uygulanır. 0 = halka atlanır (derleme dışı), 1 = tam efekt. Operatör aynı adı tanımlayamaz;
  // `opacity` fx'te yoktur. Bağlanabilir (sayı). Arayüzde ilk (temel) grupta görünür.
  fxParams: {
    mix: { type: 'number', min: 0, max: 1, step: 0.01, default: 1, label: 'Karışım', group: 'temel' },
  },

  // Çıktı efekti zinciri (core/render/fx.js; ADR-0030): program (+ beden varsa postfx) çıktısı üstünde sıralı son işlem.
  // Güvenlik bileşiminden ÖNCE çalışır; yüz koruma ve karartma fx çıktısını da kısar (fx bunlara erişemez).
  fx: {
    // Aynı anda uygulanan en çok fx (sıradaki `enabled` ve `mix > 0` halkalar sayılır); fazlası atlanır, `stats().skipped` artar
    // ve Inspector'da tek satır ipucu çıkar. K199 4 fx ister; kare süresi ölçümüne göre T95'te ayarlanır.
    maxActive: 10,
    // Nesneye özel (hedefli) fx katmanları (ADR-0042 §5; core/graph/fxTargets.js planFxLayers): aynı anda uygulanan en çok katman,
    // tüm katmanlardaki toplam halka (tüm-çıktı `maxActive` ayrı sayılır) ve bir fx'in en çok hedef nesnesi. Aşım atlanır, nesneler tabanda kalır.
    // Sayılar E1 lab ölçümüyle (1080p/4K kare süresi + bellek) kesinleşir.
    maxLayers: 3,
    maxLayerRings: 6,
    maxTargets: 16,
    // `halo` sınıfı (ışık yayanlar): efektin EKLEDİĞİ ışıktan çıkarılır, `out = in + max(out - in - blackFloor, 0)`
    // (lineer; postfx.blackFloor emsali, bloom kuyruğu köşede ~0,002). Ölçümle T88/T95'te kesinleşir.
    blackFloor: 0.006,
    // `lifts` sınıfı (siyahı kaldırabilenler): girdi parlaklığı (maks. bileşen) bu değerin altında çıktı 0'a doğru karışır:
    // `smoothstep(0, blackEps, max(r, g, b))`. Lineer birim. Ölçümle kesinleşir.
    blackEps: 0.004,
    // K189 sınaması: tek küçük parlak nesne + uç halo ayarında, nesneden bu uzaklıktan (çıktı kare yüksekliği) uzakta her piksel
    // tam (0,0,0) olmalı (yalnız test/ölçüm; çalışma anı mantığı kullanmaz).
    haloCheckDistance: 0.5,
    // Zincir ara hedefinin ve `feedback: true` fx'in önceki-kare hedefinin doku tipi (ADR-0030 §5): 'half-float' (three
    // `HalfFloatType`; HDR ara değer, saf siyah korunur) ya da 'unsigned-byte'. T90 bu adı three tipine çevirir (config three içe aktarmaz).
    targetType: 'half-float',
    feedbackType: 'half-float',
  },

  // Sinyal bağlantısı eşlemesi (ADR-0017 §1): eğri adları ve smooth aralığı (core/graph şeması)
  connection: {
    curves: ['linear', 'ease-in', 'ease-out', 'ease-in-out'],
    smooth: { min: 0, max: 1, default: 0 },
    // Kazanç (ADR-0040 §3): normalize [0,1] değeri çarpanı, sonra [0,1]'e kırpılır; 1 = etkisiz (defaultMap 1 yazar; alan yoksa 1 sayılır).
    gain: { min: 0.25, max: 8, default: 1, step: 0.25 },
  },

  // Renk bağlama ve palet (ADR-0037 §9). gamutClip: OKLab → sRGB kutu dışı kanalın kırpılması.
  palette: { type: 'palet', slotPattern: '^c([1-9][0-9]*)$', maxColors: 8, minColors: 2, lutSize: 256, defaultBlend: '#ffffff', defaultBlendAlt: '#00c8ff', gamutClip: 'clamp' },

  // Bağlama motoru (ADR-0019 §1; core/signals, core/render/bridge.js)
  signals: {
    smoothMaxSec: 1, // s; yumuşatma zaman sabiti τ = map.smooth × smoothMaxSec (smooth 1 → τ 1 s)
    budgetMs: 0.5, // ms; kare başı bağlama değerlendirmesi bütçesi (100 bağlantı, p95; K17). Ölçüm: bridge.stats()
  },

  // Girdi sağlayıcıları (ADR-0019 §3; core/inputs). Ses: tek AudioContext + AnalyserNode + realtime-bpm-analyzer.
  inputs: {
    audio: {
      fftSize: 2048, // AnalyserNode; 48 kHz'de bin ≈ 23,4 Hz
      minDb: -90, // AnalyserNode.minDecibels/maxDecibels: getByteFrequencyData 0..255 eşlemesi
      maxDb: -10,
      bands: { bass: [20, 150], mid: [150, 2000], treble: [2000, 8000] }, // Hz [alt, üst)
      levelScale: 2.5, // level = RMS × bu, 1'e kırpılır. Tepesi 0,9 olan müziğin RMS'i ~0,15–0,35 → level ~0,4–0,9 (ADR-0044)
      // Mikrofon/sanal cihaz otomatik kazancı (ADR-0044): tepe seviyesi `target`'a getirilir; dosya kaynağına uygulanmaz.
      autoGain: { target: 0.9, minGain: 0.5, maxGain: 24, gate: 0.003, attackSec: 0.05, releaseSec: 6 }, // gate ≈ −50 dBFS; maxGain ≈ +28 dB
      silentAfterSec: 3, // giriş bu kadar `autoGain.gate` altında kalırsa üst çubukta "sinyal yok"
      fluxScale: 8, // spektral flux çarpanı (0..1'e kırpılır)
      onset: { k: 1.5, windowFrames: 43, decaySec: 0.25, minFlux: 0.02, refractorySec: 0.15 },
      beat: { decaySec: 0.15 }, // kick olayı → 1'den üstel sönen zarf
      bpmMax: 240, // bpm çıkışı üst sınırı; operators/audio/config.js bpmMax ile EŞİT olmalı (birim testi zorlar)
      tempoRange: { min: 90, max: 180 }, // realtime-bpm-analyzer varsayılanı
      mic: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, // ham sinyal
      monitorFile: true, // dosya kaynağı hoparlöre de gider (mikrofon asla: geri besleme)
      resumeTimeoutMs: 3000, // AudioContext.resume() üst sınırı (askıda kalırsa 'error')
      maxFileBytes: 100_000_000, // dosya kaynağı üst sınırı (bayt); aşan dosya çözülmeden reddedilir
      maxFileSec: 1200, // çözülmüş dosya süresi üst sınırı (s); 20 dk stereo 48 kHz ≈ 460 MB bellek
      // File/Blob türü: MIME audio/* ya da bu uzantılar (bazı sistemler türü boş/video/* verir). Bayt girdisinde yok.
      fileExtensions: ['wav', 'mp3', 'ogg', 'oga', 'opus', 'flac', 'm4a', 'aac', 'webm', 'weba', 'aif', 'aiff'],
      statsWindow: 240, // update süresi ölçüm penceresi (kare; yalnız test kancası açıkken, studio.test.audioUpdateMs)
      // Cihaz seçimi (F14a T6/T7): kullanıcı ayarı, proje değil (cihaz makineye özgü). Değer { version, inputId, outputId, micOn? }.
      devicesKey: 'playground.audio.devices', // platform.settings anahtarı
      devices: {
        version: 1, // farklı sürüm → kayıt yok sayılır (sessiz), üzerine yazılmaz
        fallbackLabels: { input: 'Mikrofon', output: 'Çıkış' }, // etiketi boş cihaz için "<ad> N" (N 1'den)
        defaultName: 'Varsayılan', // üst çubuk: "Ses: Varsayılan"
        labelPrefix: 'Ses', // üst çubuk metni "<ön ek>: <ad>"
        retryMs: 2000, // çalışan mikrofon koparsa (cihaz değişimi) bu süre sonra bir kez yeniden denenir (ADR-0044)
        menu: { inputTitle: 'Giriş', outputTitle: 'Çıkış', unsupported: 'Bu ortamda desteklenmiyor' }, // üst çubuk cihaz menüsü
      },
    },
    // Lirik (ADR-0041; core/lyrics saf çekirdek, core/inputs/lyrics.js sağlayıcı, electron/lib/lyrics.js ana süreç).
    lyrics: {
      pollMs: 1000, // Spotify durum yoklaması aralığı (önceki dönmeden yeni çağrı yok)
      dropAfterPolls: 2, // ardışık bu kadar başarısız yoklamadan (error/stopped/notRunning/denied) önce son konum modeli korunur
      memoryEntries: 8, // renderer'da bellekte tutulan söz sayısı (şarkı başına; en eski atılır)
      resyncMs: 400, // |tahmin − gerçek konum| bunu aşarsa sıçra
      blend: 0.2, // aşmazsa tahmini gerçeğe bu oranda yaklaştır (0..1)
      pad: 0.05, // satır sonu = sonraki satır başı − pad (sn)
      maxLineSec: 8, // bir satırın kelime zamanlaması için üst süre (sn)
      minWordSec: 0.03, // end ≤ start ise kelime başına asgari süre (sn)
      syllableWeight: 1, // kelime ağırlığı = ünlü grubu × bu
      charWeight: 0.15, //  + karakter × bu
      execTimeoutMs: 1500, // ana süreç: pgrep/osascript zaman aşımı (aşılırsa durum 'error')
      maxFieldChars: 300, // ana süreç: lyricsGet şarkı alanı (ad/sanatçı/albüm) en çok karakter; aşan istek reddedilir
      offsetMs: { min: -2000, max: 2000, step: 50, default: 0 }, // Ayarlar "Zaman kaydırma" (+ = sözler daha erken)
      settingsKeys: { enabled: 'lyrics.enabled', offsetMs: 'lyrics.offsetMs' }, // platform.settings (kurulum ayarı; proje dosyasına girmez)
      cache: { maxFiles: 500, ttlNoneDays: 7, ttlOfflineSec: 60 }, // userData/lirik; ready süresiz
      lrclib: { base: 'https://lrclib.net/api/get', timeoutMs: 8000, maxPerMinute: 20, maxPerHour: 120, maxBytes: 262144, defaultRetryAfterSec: 60 }, // yalnız ana süreç; maxBytes: yanıt gövdesi, her söz alanı ve önbellek dosyası üst sınırı
    },
    // Kamera (ADR-0021; core/inputs/camera.js). Kendiliğinden açılmaz, kaynak proje durumunda değildir.
    camera: {
      width: 1280, // ideal istek; tarayıcı/cihaz farklı verebilir
      height: 720,
      frameRate: 30,
      // Seçili aygıt kurulum ayarının `camera.deviceId` alanındadır (ADR-0023 §1: tek anahtar); kayıtlı aygıt yoksa varsayılana düşülür
      settingsKey: 'studyo.kurulum',
      startTimeoutMs: 10000, // YENİ: getUserMedia/ilk kare bu sürede gelmezse 'error' (askıda kalmaya karşı)
      // <video> öğesi gizli ama DOM'dadır (kopuk <video>'da requestVideoFrameCallback güvenilmez): 2 px, saydam, tıklanmaz (main.js)
      videoStyle: 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none',
    },
    // Vision (ADR-0021; core/inputs/{vision,segmenter,pose,hand,crop,oneeuro,landmarkFilter}.js)
    vision: {
      segEvery: 1, // segmentasyon: her kamera karesinde (YENİ ad; legacy her kare)
      poseEvery: 2, // poz-lite: her N karede (legacy face.everyN = 2)
      handEvery: 2, // el: her N karede (YENİ; ADR-0021 "2–3 karede")
      delegate: 'GPU', // 'GPU' | 'CPU' (legacy mediapipe.delegate)
      fallbackDelegate: 'CPU', // GPU kurulamazsa
      statsWindow: 240, // stats() ms penceresi (kare)
      rateWindowMs: 2000, // F21: camHz/visionHz kayan pencere süresi (ms); kare sayısı bu pencerede sayılır
      // YENİ: worker bekçisi. Gönderilen kare bu süre (ms) içinde sonuç vermezse busy sıfırlanır (kare atlanır, sayaç artar, tek uyarı):
      // askıda kalan bitmap/worker hattı yeni kareleri sonsuza dek engellemesin. Tipik gidiş-dönüş ≈ 50 ms; sınır bunun çok üstünde.
      watchdogMs: 2000,
      // YENİ: 1€ filtresi (landmark başına; [0,1] birimi, kare zaman damgasıyla). Değerler Node benzetimiyle seçildi:
      // σ 0,01 gürültü 30 Hz çıkış σ ≈ 0,0024; 1 birim/s rampada gecikme ≈ 1,45 kare, 30 ve 60 Hz'de aynı süre (K9)
      filter: { minCutoff: 0.3, beta: 3, dCutoff: 1 },
      // El (HandLandmarker). numHands/eşikler YENİ (MediaPipe varsayılanları; ADR-0021 §4)
      hand: { numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 },
      // Poz-lite (yüz elipsi + poz sinyali). Legacy mediapipe.pose
      pose: { numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 },
      // Segmentasyon girdisi (legacy config.input; yalnız modele giden kare; 1 = kapalı)
      segmentation: {
        model: 'selfie',
        brightness: 1.0,
        contrast: 1.0,
        // Kişiye kırpma: önceki maskenin sınır kutusu etrafında kare bölge kesilip modele verilir → ince uzuvlar korunur
        crop: {
          enabled: true,
          margin: 0.3, // kutunun her yanına eklenen pay (kutu boyutunun oranı)
          minSize: 0.35, // en küçük kırpma kenarı (kare yüksekliğinin oranı)
          smooth: 0.5, // kırpma kutusu EMA (1 = anında takip)
          edgePx: 3, // maske kırpma kenarına bu kadar yakınsa sonraki kare tam kareden yapılır
        },
      },
    },
  },

  // MediaPipe modelleri ve wasm (ADR-0021 §5; çevrimdışı, yerel). Yollar BASE_URL'e göredir (legacy: './models/...').
  // Dosyalar `public/` altında, git'te yok (scripts/fetch-models, copy-wasm). Legacy multiclass/poseFull/poseHeavy taşınmadı.
  models: {
    wasmPath: 'mediapipe/wasm',
    fetchTimeoutMs: 120000, // scripts/fetch-models.mjs: tek istek (başlık + gövde) en çok bu kadar sürer; sonra yedek URL'ye geçilir
    // kind: segmenter → confidenceMasks[maskIndex]; background=true ise o kanal arka plan (kişi = 1 - değer)
    selfie: { path: 'models/selfie_segmenter.tflite', kind: 'segmenter', maskIndex: 0, background: false },
    poseLite: { path: 'models/pose_landmarker_lite.task', kind: 'pose' },
    hand: { path: 'models/hand_landmarker.task', kind: 'hand' }, // YENİ (legacy'de yok)
  },

  // Maske deposu (core/inputs/mask.js; legacy config.mask birebir)
  mask: {
    // Uyarlamalı EMA'nın en düşük α'sı (alphaMin; durağan kenar titremesi bu kadar yumuşar). 1 = yumuşatma yok, küçüldükçe daha yumuşak.
    // 0,6 → 0,4 (F21 K10 kararı): durağan gürültüde σ oranı 0,66 → 0,50; hareket α → 1 ile 1 karede izlendiği için gecikme bedeli yok.
    emaAlpha: 0.4,
    // F21c (ADR-0047 §3-4): worker çıktısı HER ZAMAN sabit boyutta (kırpmalı/kırpmasız), genişlik buradan, yükseklik kamera en-boyundan
    // (1280×720 → 640×360); ters çevirme ve uyarlamalı EMA worker'da, ana taraf `Mask.adopt` ile bellekten belleğe alır.
    out: { width: 640 },
    // Uyarlamalı EMA: α = emaAlpha + (1 - emaAlpha)·smoothstep(d0, d1, |yeni - eski|); d0 altı güçlü yumuşatma, d1 üstü α = 1 (gecikmesiz). Canlı ayar Emre'de.
    adaptive: { d0: 0.04, d1: 0.30 },
    invert: false, // model arka planı veriyorsa çevir
    disposeDelayMs: 500, // boyut değişiminde eski texture'ın bırakılma gecikmesi
    bboxThreshold: 0.5, // gövde sınır kutusu için maske eşiği
    holdMs: 600, // model kişiyi bir an kaybederse son maske bu kadar tutulur (titreme önler)
    // Gövde eşiği: smoothstep(lo, hi, güven). Tüm efektler, uzaklık alanı ve spawn bu eşiği kullanır.
    lo: 0.35, // düşürmek maskeyi genişletir
    hi: 0.65,
    // Sentetik silüet (test.vision.setSyntheticBody; legacy ?testmask=1): maske uzayı, v aşağı; x en-boy ile ölçekli
    testShape: { headR: 0.1, headY: 0.22, torsoRx: 0.2, torsoRy: 0.42, torsoY: 0.72,
      face: true }, // face: sentetik gövdede de yüz elipsi üret (yüz koruma testi; kısma yine platformda)
    testSize: { width: 640, height: 360 }, // sentetik silüetin çözünürlüğü: legacy ?testmask=1 sahte kamera boyutu (640×360; F2 baseline'ı bu maskeyle alındı, 256×144'te kenar ~0,004 yayılır)
  },

  // Kenara uzaklık alanı (core/inputs/distance.js; legacy birebir): düşük çözünürlük yeter, yumuşak filtrelenir
  distanceField: {
    width: 192, // yükseklik maskenin en-boyundan
    holeMaxArea: 0.004, // kadraj kenarına bağlı olmayan bu orandan küçük boşluklar (yüzde göz/ağız) gövde sayılır
    outsideRange: 0.5, // silüet DIŞI uzaklık dokusunun kapsadığı en büyük uzaklık (kare yüksekliği); postfx.haloRadius'tan büyük olmalı
  },

  // Görsel → beden maskesi (core/render/bodyImage.js; F9b-4, ADR-0027): görsel bir kez küçültülüp maske + uzaklık alanına çevrilir
  bodySource: {
    maxSide: 512, // küçültülmüş tuvalin en uzun kenarı (px); 4K görselde bile üretim süresini sınırlar
    alphaMinFraction: 0.005, // piksellerin en az bu oranı saydam (alfa < alphaOpaque) ise maske = alfa; değilse parlaklık
    alphaOpaque: 250, // 0..255: bunun altı "saydam" sayılır
    luma: [0.2126, 0.7152, 0.0722], // Rec.709 parlaklık ağırlıkları (R, G, B)
  },

  // Kamera ↔ projektör kalibrasyonu (core/calib/; legacy birebir, storageKey hariç). Noktalar [0,1] uzayında (u sağa, v aşağı).
  // Kayıt yeri `setup.settingsKey` (ADR-0023): legacy storageKey ('gommage.calibration') taşınmadı.
  calibration: {
    // solveHomography: |det(H)| / ‖H‖³ (normalize uzayda) bunun altındaysa çözüm tekil sayılır → null
    singularRelDet: 1e-9,
    minPairs: 4, // YENİ (legacy'de sabit 4): kurulum ayarı doğrulaması en az nokta çifti (ADR-0023 §3)
    defaultPoints: [
      [0.2, 0.2],
      [0.8, 0.2],
      [0.8, 0.8],
      [0.2, 0.8],
    ],
    handleRadius: 18, // px, sürükleme yakalama yarıçapı
    crossSize: 28, // px, projektör artısının kol uzunluğu
    pipWidth: 0.34, // kamera penceresi genişliği (ekran oranı)
    pipMargin: 16, // px
    pipBorder: '#555',
    colors: ['#ff4d4d', '#4dff6a', '#4d8cff', '#ffd23d'],
    textColor: '#888',
    font: '14px ui-monospace, Consolas, monospace',
    // Hizalama görünümü (projektöre gider): warp edilmiş maske rengi + isteğe bağlı warp edilmiş kamera görüntüsü
    checkColor: '#3a6a9a',
    checkVideo: 0.0, // 0..1; >0 kamera görüntüsü duvara yansır (geri besleme olur, dikkat)
    // İnce ayar (ok tuşları, +/-): kişi duvarın önünde durduğu için kalan paralaks kayması
    nudge: { step: 0.002, bigStep: 5, scaleStep: 0.005, scaleMin: 0.5 },
    // Otomatik: projektör ızgarasındaki noktaları tek tek yansıt, kamerada fark görüntüsünden bul.
    auto: {
      cols: 5,
      rows: 4,
      margin: 0.1, // ekran kenarından pay
      dotRadius: 12, // px
      warmupMs: 800, // siyah ekranda pozlama otursun
      settleMs: 250, // nokta yansıdıktan sonra bekleme (gecikme + pozlama)
      gapMs: 120,
      framesAvg: 2, // ortalaması alınan kare sayısı
      probeWidth: 640, // kamera okuma çözünürlüğü (genişlik)
      minDiff: 0.08, // luma farkı; altındaysa nokta bulunamadı
      centroidFrac: 0.4, // tepe değerin bu oranının üstündeki pikseller merkeze katılır
      searchRadius: 14, // probe px
      outlierPx: 4, // kamera px; aykırı değer eşiği tabanı
      outlierK: 3, // medyan kalıntının katı
      maxStray: 0.5, // leke dışındaki parlaklaşan piksel / leke içi oranı üst sınırı (hareket reddi)
      maxErrorPx: 3, // ortalama hata bunu aşarsa kalibrasyon kabul edilmez (kamera px)
    },
    acceptPx: 3, // F8b2: kurulum sihirbazı manuel kalibrasyonda "kabul" üst sınırı (px); acceptPx ≤ auto.maxErrorPx
  },

  // Gecikme ölçümü (core/calib/latency.js; legacy birebir): tam ekran beyaz flaş → kameranın parlak kareyi teslim etmesine kadar
  latency: {
    trials: 10,
    probeWidth: 160,
    warmupMs: 800,
    settleMs: 800, // beyaz seviyesini ölçmeden önce
    levelFrames: 4,
    gapMs: 500, // denemeler arası siyah
    timeoutMs: 1500,
    minContrast: 0.05, // siyah/beyaz ortalama luma farkı en az
  },

  // Son işlem (core/render/postfx.js; legacy birebir, ADR-0021 §5): yalnız `needs: ['body']` düğümü varken devrede.
  // Tüm beden efektlerinin toplam ışığına uygulanır. Hepsi three.js 0.181 TSL display node'ları. F8a'da arayüz ve proje kaydı yok.
  postfx: {
    bloom: { enabled: true, strength: 0.4, radius: 0.5, threshold: 0.35 },
    // Blade Runner tarzı yatay ışık çizgileri
    anamorphic: { enabled: false, intensity: 1.0, threshold: 0.4, scale: 3, samples: 32, color: '#3d5afe' },
    // Hareket eden ışığın arkasında solan iz (damp: 0 = iz yok, 1 = hiç sönmez)
    afterImage: { enabled: false, damp: 0.88 },
    // Film greni: çarpımsal (base + base × gürültü) → siyah zemin siyah kalır
    film: { enabled: false, intensity: 0.5 },
    // Siyah zemin: bloom'un en geniş mip'i ekran köşesine kadar ~0.002 (lineer) kuyruk bırakır. Son işlemin EKLEDİĞİ
    // ışıktan bu kadar çıkarılır → gövdeden uzak zemin tam siyah kalır.
    blackFloor: 0.006,
    // Hale sınırı: son işlemin EKLEDİĞİ ışık (bloom/anamorfik/iz/gren) silüet kenarından uzaklaştıkça sıfıra iner. Birim: maske
    // kare yüksekliği (v ekseni; efektlerin distTex ölçüsüyle aynı). Kenara (haloRadius - haloFade)'den yakın her yerde ışık tam,
    // haloRadius'ta tam sıfır, arası smoothstep. Maske ya da gövde yoksa sınırlama kapalı (blackFloor yine geçerli).
    // 0.30/0.15 (legacy ölçümü, gommage bodyLight 1, varsayılan bloom): ışık kenardan 0.15 kare yüksekliğine kadar tam, 0.30'da sıfır.
    haloRadius: 0.3,
    haloFade: 0.15,
  },

  // Yüzey projection mapping (ADR-0046; core/graph/surfaces.js + core/render/surfaceMath.js). maxContentHeight/maxFxPerSurface F20 lab (Y1,
  // lab/surface/SONUC-F20.md) önerisi: 4K'da 4 yüzey içerik ≤1080 ile ~190 MB, 2160 ile ~475 MB; yüzey başı fx halkası ~1,5 ms (F19 çıkarımı).
  // Köşeler çıktı uv'sinde (0..1, y aşağı), çıktı dışına biraz taşabilir [cornerMin, cornerMax]; minAreaUv: dörtgen alanı (uv², çıktı = 1) bunun
  // altındaysa yüzey geçersiz. Maske içerik uv'sinde [0,1] çokgen, minMaskPoints..maxMaskPoints nokta. aspect: 0 (= çıktı en-boyu) ya da
  // aspectMin..aspectMax; quality: qualityMin..1 (içerik yüksekliği = program yüksekliği × quality, üst sınır maxContentHeight).
  // defaultSize/defaultStep/defaultStepCycle: yeni yüzeyin varsayılan dörtgeni (ortada defaultSize × defaultSize, her yeni yüzey
  // defaultStep kadar kayar, defaultStepCycle yüzeyden sonra başa döner). geomEpsilon: kesişim/dışbükeylik testlerinde sıfır eşiği.
  surface: {
    maxSurfaces: 8,
    minMaskPoints: 3,
    maxMaskPoints: 16,
    minAreaUv: 0.0025,
    cornerMin: -0.5,
    cornerMax: 1.5,
    maskMin: 0,
    maskMax: 1,
    minMaskAreaUv: 0.0025, // maske çokgeni alanı (içerik uv², tam tuval = 1) bunun altındaysa yüzey görünmez kalır → reddedilir
    aspectMin: 0.25,
    aspectMax: 4,
    qualityMin: 0.25,
    maxContentHeight: 1080,
    maxFxPerSurface: 2,
    defaultSize: 0.5,
    defaultStep: 0.04,
    defaultStepCycle: 6,
    geomEpsilon: 1e-9,
    // Arayüz (ui/surface-model.js; F20b1): colors = tokens.css --surface-1..N (yüzey sırası döngüsel), cornerDecimals = köşe alanı hassasiyeti,
    // aspectTolerance = en-boyun hazır orana denk sayılma payı, aspectPresets = en-boy segmentindeki hazır oranlar (genişlik / yükseklik).
    ui: {
      colors: 8,
      cornerDecimals: 3,
      aspectTolerance: 1e-3,
      aspectPresets: [
        { id: '1:1', w: 1, h: 1 },
        { id: '4:3', w: 4, h: 3 },
        { id: '16:9', w: 16, h: 9 },
      ],
    },
  },

  // Kurulum ayarı (core/calib/setup.js; ADR-0023): kullanıcı ayarı, proje dosyasına girmez. YENİ (legacy: gommage.calibration)
  setup: {
    settingsKey: 'studyo.kurulum', // platform/settings anahtarı
    format: 'studyo.kurulum', // dışa aktarma metni biçim adı
    version: 1,
    maxBytes: 1_000_000, // içe aktarma metni üst sınırı
    fileName: 'kurulum.json', // dışa aktarma dosya adı
  },

  // Kimlik üretimi (core/graph/ids.js): önek + `length` rastgele karakter; çakışmada en çok `maxAttempts` deneme
  ids: { nodePrefix: 'n_', connectionPrefix: 'c_', surfacePrefix: 's_', length: 8, maxAttempts: 32 },

  // Yerel varlıklar (core/render/assets.js; ADR-0006: çalışma anında CDN yok)
  assets: {
    fontDir: 'fonts/msdf', // BASE_URL'e göreli: <fontDir>/<id>.json + <id>.png
    fontIdPattern: '^[a-z0-9][a-z0-9-]*$', // font kimliği biçimi (yol kaçışına karşı)
    // Açılışta arka planda önceden yüklenen atlaslar: ilk Metin eklemesi ≤ 2 karede görünsün (K1, E56)
    preloadFonts: ['manrope-700', 'dmmono-400'],

    // Kullanıcı varlıkları (ADR-0020): içerik adresli depo, projede yalnız başvuru
    idPattern: '^[0-9a-f]{64}$', // sha256, 64 küçük onaltılık hane
    kinds: ['image', 'video', 'model'],
    kindLabels: { image: 'Görsel', video: 'Video', model: '3D model' },
    sniffBytes: 32, // imza için okunan ilk bayt sayısı
    // İçerik imzaları (veri): core/assets/sniff.js ve electron/lib/assets.js ikisi de bunu okur (ADR-0020 §1)
    signatures: [
      { kind: 'image', mime: 'image/png', ext: 'png', match: [{ offset: 0, hex: '89504e470d0a1a0a' }] },
      { kind: 'image', mime: 'image/jpeg', ext: 'jpg', match: [{ offset: 0, hex: 'ffd8ff' }] },
      { kind: 'image', mime: 'image/webp', ext: 'webp', match: [{ offset: 0, hex: '52494646' }, { offset: 8, hex: '57454250' }] },
      {
        kind: 'video', mime: 'video/mp4', ext: 'mp4', match: [{ offset: 4, hex: '66747970' }],
        // ftyp taşıyan görsel biçimleri (AVIF/HEIC) video sanılmasın
        excludeBrands: { offset: 8, list: ['avif', 'avis', 'heic', 'heix', 'hevc', 'mif1', 'msf1'] },
      },
      { kind: 'video', mime: 'video/webm', ext: 'webm', match: [{ offset: 0, hex: '1a45dfa3' }] },
      { kind: 'model', mime: 'model/gltf-binary', ext: 'glb', match: [{ offset: 0, hex: '676c5446' }, { offset: 4, u32le: 2 }] },
    ],
    maxBytes: { image: 64_000_000, video: 2_000_000_000, model: 256_000_000 }, // bayt, tür başına
    maxBytesBrowser: { video: 256_000_000 }, // tarayıcı adaptörü tüm tamponu karıştırır
    chunkBytes: 8_388_608, // Electron IPC parça boyu (8 MB)
    maxSessions: 2, // eşzamanlı içe aktarma oturumu
    image: { maxDimension: 8192 }, // px; WebGPU maxTextureDimension2D varsayılanı
    nameMaxLength: 120,
    // Yalnız <input accept> ipucu; kabul kararı içerik imzasıyla verilir
    accept: { image: '.png,.jpg,.jpeg,.webp', video: '.mp4,.m4v,.mov,.webm', model: '.glb' },
    idb: { name: 'playground-varliklar', store: 'varliklar', version: 1 }, // tarayıcı deposu
    protocol: { scheme: 'varlik', host: 'depo' }, // Electron: varlik://depo/<sha256>
    decoders: { dracoDir: 'decoders/draco' }, // BASE_URL'e göreli (public/ kopyası, git'te yok)
    gltfUriSchemes: ['data:', 'blob:'], // GLB içinden izinli URI; gerisi yükleme hatası
    placeholder: { color: '#5b6474', lineWidth: 0.01, aspect: 16 / 9 }, // dünya birimi; opaklık × ctx.opacity
    // Oynatma başlamazsa 'decode'; muted/loop/playsInline sabit. requestVideoFrameCallback bu süre gelmezse kare
    // başı yedek doku güncellemesi (ms)
    video: { startTimeoutMs: 8000, frameFallbackMs: 250 },
    decodeTimeoutMs: 20000, // GLB çözme üst sınırı: DRACOLoader CSP/wasm hatasında söz döndürmeden asılabilir (T10b)
    // Türkçe iletiler; yer tutucular: {limit} {name} {size} {kind}
    messages: {
      'too-large': '{kind} çok büyük (en çok {limit})',
      unsupported: 'Desteklenmeyen dosya: {name} (PNG, JPEG, WebP, MP4, MOV, WebM ya da GLB olmalı)',
      'unsupported.image': 'Bu dosya PNG/JPEG/WebP değil',
      'unsupported.video': 'Bu dosya MP4/MOV/WebM değil',
      'unsupported.model': 'Bu dosya GLB (glTF 2.0 ikili) değil',
      'gltf-separate': 'Ayrı dosyalı .gltf desteklenmiyor: GLB olarak dışa aktarın',
      dimension: 'Görsel çok büyük (en çok {limit} piksel)',
      busy: 'Aynı anda en çok iki dosya içe aktarılabilir',
      io: 'Dosya okunamadı ya da yazılamadı',
      missing: 'Eksik: {name}',
      decode: '{kind} açılamadı: {name}',
      'missing-load': 'Eksik varlık: {name} ({size})',
      quota: 'Tarayıcı deposu dolu: {name} saklanamadı (site verilerini temizleyin ya da daha küçük dosya seçin)',
    },
  },

  // Kontrol penceresi: Sahne görünümü A · Üç panel + Önizleme 1 (F6; docs/design/README.md, src/ui/)
  ui: {
    appTitle: 'Playground', // pencere başlığı: `<proje adı> · <appTitle>`
    titleSeparator: ' · ',
    statusMs: 4000, // üst çubuk durum iletisinin görünme süresi
    liveHz: 30, // tek UI saati (ui.tick): canlı panel güncellemeleri en çok bu sıklıkta (Hz)
    // Kütüphane yan paneli (F15b2, ADR-0038): açıkken sütun genişliği, kapalıyken ray düğmesi genişliği (px).
    // electron/config.js pencere genişliğini bunlardan türetir (tek kaynak).
    // previewSelector: Esc sonrası odağın döneceği önizleme öğesi (odaklanabilirse)
    libraryDock: { width: 280, railWidth: 20, previewSelector: '[data-panel="onizleme"] .vp-stage' },
    statsWindow: 240, // UI saati süre ölçümü penceresi (tur; test.ui.stats p95, K16)
    // Dock düzeni (ui/layout.js, dockview-core). Kullanıcı ayarı (platform.settings), proje dosyası değil.
    layout: {
      storageKey: 'playground.layout',
      version: 3, // kayıt biçimi sürümü (ADR-0032, v3: ADR-0035 tek sütun); eski sürüm sessizce varsayılan düzene döner
      stripClosed: 34, // px; `sinyaller` şeridi kapalı yükseklik (tokens.css --signal-strip-h ile aynı)
      stripOpen: 96, // px; `sinyaller` şeridi açık yükseklik
      workspaceKey: 'playground.workspace', // çalışma alanı durumu (açık bölümler, şerit); kullanıcı ayarı, dockview JSON'una girmez
      sceneHintMs: 3000, // ms; sahne modunda "Tab: çık" ipucu bu süre sonra soluklaşır (`data-fade`)
      saveDelayMs: 300, // düzen değişince kayıt gecikmesi
      gap: 6, // px; gruplar arası boşluk (ADR-0032 maketi)
      pinMaxTries: 3, // sabit boyut uygulama döngüsü: en çok deneme (sınırda grup hedefe ulaşamayabilir)
      pinTolerancePx: 0.5, // sabit boyut uygulama döngüsü: hedefe yakınlık toleransı (px)
      sceneExitHideMs: 2500, // ms; sahne modunda `Sahne` çıkış düğmesi (.scene-exit) son fare hareketinden bu kadar sonra söner (F14b2 B6)
      // Esnek panel düzeni (F14b; ui/panel-layout-model.js). Sayılar docs/design/kaynak/v3/tokens.json `hazirDuzen` ile aynı.
      panel: {
        minWidth: 260, // px; sütun genişliği alt sınırı
        maxWidth: 480, // px; üst sınır
        defaultWidth: 340, // px
        defaultSide: 'right', // 'right' | 'left'
        sceneHeight: 300, // px; sütunda Sahne grubunun varsayılan yüksekliği (Sahne/Inspector sınırı; B1 spike 300/550)
        sectionGrowRatio: 0.6, // Kütüphane/Vision açıkken Sahne grubu sütun yüksekliğinin bu oranına büyür (geçici; kullanıcının Sahne/Inspector sınırı değişmez)
        constraintPad: 3, // px; dockview kısıtı kutuya gap/2 payıyla verilir (260/480 kutu için 263/483; B1 sonucu)
        presets: {
          dengeli: { width: 340, strip: true },
          genis: { width: 280, strip: false },
          ayar: { width: 460, strip: true },
          odak: { width: 0, strip: false }, // width 0 = sütun gizli (uygulanırken kayıtlı genişlik korunur)
        },
      },
    },
    // Kurulum sihirbazı (F8b2; ui/setup-model.js + ui/setup/**). Kullanıcı ayarı değil: yalnız adım sırası ve etkileşim sabitleri.
    setup: {
      steps: [
        { id: 'kamera', label: 'Kamera' },
        { id: 'projektor', label: 'Projektör' },
        { id: 'kalibrasyon', label: 'Kalibrasyon' },
      ],
      previewHz: 15, // kamera önizleme canvas'ı en çok bu sıklıkta çizilir (Hz; ui.tick içinde)
      handleStep: 0.005, // manuel kalibrasyon tutamacı ok tuşu adımı (uv)
      handleBigStep: 0.025, // Shift + ok tuşu adımı (uv)
      defaultMode: 'manuel', // 'manuel' | 'otomatik'
    },
    viewport: { statsMs: 500, toolbarHeightPx: 40 }, // meta (W×H · fps · ms) güncelleme aralığı; önizleme panelinin üstündeki sabit araç çubuğunun yüksekliği (F14b B4a; token --toolbar-h ile aynı)
    // Önizleme görünümleri (F8b1; core/render/preview.js + ui/panels/viewport.js). Yalnız önizleme canvas'ını etkiler (projektör aynı kalır).
    preview: {
      defaultView: 'edit', // açılış görünümü (oturum durumu; F9b-3: Düzenle); Çıktı istenirse yalnız bu satır
      views: ['simulation', 'mask', 'align', 'output', 'edit', 'surfaces'], // kısayol `1`–`6` ve viewport düğme sırası (surfaces: F20b2 Yüzeyler hizalama görünümü, çıktı tabanlı)
      keys: { simulation: '1', mask: '2', align: '3', output: '4', edit: '5', surfaces: '6', mirror: 'M' }, // tek tuş (Shift'siz); katman anahtarı Shift+Digit1..6
      simCameraDim: 0.35, // Simülasyon: kamera taban parlaklığı (çıktı üstüne toplamsal biner)
      maskTint: { rgb: [180, 140, 255], alpha: 0.5 }, // Maske görünümü tonu (sRGB 0..255) ve en yüksek opaklığı
      mirrorDefault: true, // kamera tabanlı görünümler varsayılan aynalı (Çıktı hiç aynalanmaz)
      hudMs: 500, // önizleme HUD/meta (seg ms vb.) güncelleme aralığı
    },
    // Yüzeyler görünümü (F20b2; ui/surface-handles.js + ui/surface-layer.js). Çıktı tabanlı önizleme + SVG katmanı; yalnız arayüz, çıktı baytlarına girmez.
    // padPx: canvas her kenarda bu kadar içeri (köşeler çıktı dışına taşabilir); handlePx/handleHitPx: tutamaç çizim/isabet boyu; edgeHitPx: maske kenarı isabet yarıçapı;
    // nudgePx/nudgeBigPx: ok / Shift+ok adımı (çıktı pikseli); nudgeSessionMs: bu kadar duraksamadan sonraki ok basışı yeni geri al adımı açar.
    surface: { padPx: 32, handlePx: 10, handleHitPx: 18, edgeHitPx: 8, nudgePx: 1, nudgeBigPx: 10, nudgeSessionMs: 600, coalesceMaskKey: 'mask', coalesceCornersKey: 'corners',
      // Y18b: loupePx/loupeZoom = büyüteç kutusu (px) ve büyütme; loupeGapPx = noktayla kutu arası; padCollapseBelowPx = sahne bu genişlikten darsa itme pad'i kapalı başlar.
      loupePx: 148, loupeZoom: 4, loupeGapPx: 24, padCollapseBelowPx: 640,
      // loupeArmPx/loupeHolePx = büyüteç artı işaretinin kol uzunluğu ve ortadaki boşluk (px); handleNumGapPx/handleNumDropPx = köşe numarasının tutamaçtan uzaklığı ve metin aşağı payı; maskDotInsetPx = maske noktası çizim yarıçapı kırpması.
      loupeArmPx: 18, loupeHolePx: 8, handleNumGapPx: 2, handleNumDropPx: 4, maskDotInsetPx: 1 },
    contextMenu: { margin: 4 }, // sağ tık menüsünün pencere kenarına en yakın payı, px (F19c C4; ui/context-menu.js)
    // Düzenle görünümü (F9b-3, ADR-0029; ui/edit/**). Yalnız önizleme çerçevesi/ızgara/seçim; çıktı baytlarına girmez.
    edit: {
      padPx: 24, // canvas, stage'den her kenarda bu kadar küçük (çerçeve/tutamaç nefes payı)
      cameraDefault: false, // Düzenle'de kamera katmanı varsayılanı (görünüm-yerel; diğer görünümlerin kamera ayarından bağımsız)
      thicknessFallback: 0.05, // {w}-boyutlu nesnede bounds() yoksa sınır kutusu kalınlığı (dünya birimi)
      grid: { step: 0.25, majorEvery: 4 }, // dünya birimi (yükseklik = 2); her 4. çizgi majör
      hitSlopPx: 6, // nesne kutusu isabet payı
      handlePx: 10, // köşe tutamacı çizim boyu
      handleHitPx: 18, // köşe tutamacı isabet boyu
      rotateHandlePx: 10, // döndürme tutamacı çizim çapı (F19a)
      rotateHandleOffsetPx: 24, // tutamaç, kutunun üst kenar ortasından (döndürülmüş yukarı eksende) bu kadar dışarıda
      pasteOffset: { dx: 0.06, dy: -0.06 }, // yapıştırma/çoğaltma konum ofseti (dünya birimi; y yukarı, yani sağ-aşağı); aynı panodan n. yapıştırmada n katı (ADR-0043)
      rotateSnapDeg: 15, // Shift ile döndürmede adım (derece)
      minDragPx: 3, // sürükleme eşiği (altı tıklama)
      coalescePrefix: 'edit', // geri al birleştirme anahtarı öneki
      content: { miniWidthPx: 160, dropCoalescePrefix: 'content-drop' }, // yüzey içeriği görünümü (F20b2): "çıktıdaki yeri" mini kutusu genişliği; dosya bırakmada yüzey ataması tek geri al adımı
    },
    // Vision katmanları ve paneli (F8b1; ui/vision-model.js). Kullanıcı ayarı `settingsKey` (proje dosyası ve geri al geçmişi dışı).
    vision: {
      settingsKey: 'playground.vision',
      version: 1, // kayıt biçimi sürümü; farklıysa varsayılan + tek uyarı
      defaultLayout: 'katman', // Vision paneli düzeni (A)
      layouts: [
        { id: 'katman', available: true },
        { id: 'hat', available: false },
        { id: 'mozaik', available: false },
        { id: 'karisik', available: false },
      ],
      scopes: ['hepsi', 'secili', 'cikti'], // hangi katmanlar çizilsin; ilki varsayılan
      // Sıra = liste sırası = Shift+1..6 (yuzKoruma kilitli: anahtar yok, kayıtta yok). token: CSS değişkeni adı (tokens.css), renk sabiti yok.
      layers: [
        { id: 'kamera', label: 'Kamera', token: 'muted', opacity: 0.4 },
        { id: 'kirpma', label: 'Kırpma', token: 'warn', opacity: 1 },
        { id: 'maske', label: 'Maske', token: 'sig-pose', opacity: 0.5 },
        { id: 'kenar', label: 'Kenar alanı', token: 'accent', opacity: 0.55 },
        { id: 'iskelet', label: 'İskelet', token: 'sig-phone', opacity: 1 },
        { id: 'el', label: 'El', token: 'sig-hand', opacity: 1 },
        { id: 'yuzKoruma', label: 'Yüz koruma', token: 'ok', opacity: 1, locked: true },
        // F9b-1: önizlemede program çıktısı (sahne) katmanı; Shift+7. Kayıtta yoksa varsayılan açık (sürüm değişmez)
        { id: 'sahne', label: 'Sahne', token: 'accent', opacity: 1 },
      ],
      // 2B overlay (ui/overlay/**): yüz elipsi her görünümde ve her katman kapalıyken de çizilir
      overlay: { ellipseAlpha: 0.9, lineWidthPx: 2, pointRadiusPx: 3, edgeAlpha: 0.55, edgeRgb: [107, 140, 255], drawBudgetMs: 2 },
      mask: { emaMin: 0.05, emaMax: 1, emaStep: 0.01 }, // Inspector: yumuşatma (`mask.emaAlpha`) aralığı ve adımı
    },
    // Sürükle-bırak (F9b-1; ui/dnd*.js): Kütüphane öğesi MIME'ı (fxMime: fx kartında ek tür, dragover'da hedef nesne vurgusu için; F19b2), Sahne sekmesi bekleme süresi (spring-load, ms), vurgu sınıfı, operatör id üst sınırı (karakter)
    dnd: { operatorMime: 'application/x-studio-operator', fxMime: 'application/x-studio-fx', overClass: 'is-drop-over', maxIdLength: 128 },
    outliner: { maxDots: 3, dropTiePx: 1 }, // satır başı en çok sinyal noktası; sürükle-bırak eşitlik payı (px)
    // Sinyal düğümü türü → renk token'ı (tokens.css `--<ad>`): şerit çubuğu, bağlı satır dolgusu, nokta
    signalColors: { audio: 'sig-audio', lfo: 'sig-lfo' },
    // Sinyal şeridi: tür → birincil çıkış; beat çıkışı yanında BPM ve vuruş noktası (en düşük opaklık)
    strip: {
      primary: { audio: 'level', lfo: 'value' },
      beat: { type: 'audio', output: 'beat', bpm: 'bpm', dotMin: 0.2 },
    },
    // Kaydırıcı: Shift adım çarpanı; `step` yoksa aralık bölüm sayısı; gösterilen en çok ondalık; art arda ok tuşu
    // basışlarının tek geri al adımında birleştiği en uzun ara (ms); dragThresholdPx: bu kadar yatay kayma olmadan
    // sürükleme başlamaz (tek tık = yalnız odak, çift tık = değer yazma kazara değer değiştirmez)
    slider: { shiftMultiplier: 10, defaultSteps: 100, maxDecimals: 4, keySessionMs: 1000, dragThresholdPx: 3 },
    inspector: { segmentedMax: 4, textRows: 3 }, // bu sayıya kadar seçenekli enum segment, fazlası açılır liste
    bind: { msStep: 10, stripStops: 10 }, // bağlama menüsü yumuşatma adımı (ms); renk önizleme şeridi durak sayısı
    // Varlık içe aktarma: bırakma alanında en çok dosya; ilerleme çubuğu bu boyutun üstünde görünür (bayt)
    assets: { maxDropFiles: 8, progressMinBytes: 16_000_000 },
  },

  // Test kancaları yalnız `?test=1` ve paketsiz sürümde açılır
  test: { query: 'test', girisQuery: 'giris' }, // girisQuery: test kancası açıkken giriş ekranını `?giris=1` ile aç (ADR-0034)
});
