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
  },

  history: { limit: 1000 },

  autosave: {
    delayMs: 500,
    storageKey: 'studyo.otomatikKayit',
    fileName: 'otomatik-kayit.studyo',
  },

  project: {
    format: 'playground',
    version: 1,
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
  },

  // Her nesne düğümünün ortak parametreleri (ADR-0018)
  objectParams: {
    opacity: { type: 'number', min: 0, max: 1, default: 1, label: 'Opaklık' },
  },

  // Sinyal bağlantısı eşlemesi (ADR-0017 §1): eğri adları ve smooth aralığı (core/graph şeması)
  connection: {
    curves: ['linear', 'ease-in', 'ease-out', 'ease-in-out'],
    smooth: { min: 0, max: 1, default: 0 },
  },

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
      levelScale: 1, // level = RMS × bu (tam ölçekli sinüs RMS'i 0,707)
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
    },
  },

  // Kimlik üretimi (core/graph/ids.js): önek + `length` rastgele karakter; çakışmada en çok `maxAttempts` deneme
  ids: { nodePrefix: 'n_', connectionPrefix: 'c_', length: 8, maxAttempts: 32 },

  // Yerel varlıklar (core/render/assets.js; ADR-0006: çalışma anında CDN yok)
  assets: {
    fontDir: 'fonts/msdf', // BASE_URL'e göreli: <fontDir>/<id>.json + <id>.png
    fontIdPattern: '^[a-z0-9][a-z0-9-]*$', // font kimliği biçimi (yol kaçışına karşı)
    // Açılışta arka planda önceden yüklenen atlaslar: ilk Metin eklemesi ≤ 2 karede görünsün (K1, E56)
    preloadFonts: ['manrope-700', 'dmmono-400'],
  },

  // Kontrol penceresi: Sahne görünümü A · Üç panel + Önizleme 1 (F6; docs/design/README.md, src/ui/)
  ui: {
    appTitle: 'Playground', // pencere başlığı: `<proje adı> · <appTitle>`
    titleSeparator: ' · ',
    statusMs: 4000, // üst çubuk durum iletisinin görünme süresi
    liveHz: 30, // tek UI saati (ui.tick): canlı panel güncellemeleri en çok bu sıklıkta (Hz)
    statsWindow: 240, // UI saati süre ölçümü penceresi (tur; test.ui.stats p95, K16)
    // Dock düzeni (ui/layout.js, dockview-core). Kullanıcı ayarı (platform.settings), proje dosyası değil.
    layout: {
      storageKey: 'playground.layout',
      version: 1, // kayıt biçimi sürümü; farklıysa varsayılan düzen
      leftWidth: 280, // px; sol `sahne`
      rightWidth: 360, // px; sağ `projektor` + `inspector`
      minLeft: 240,
      minRight: 320,
      signalsHeight: 96, // px; orta alt `sinyaller` şeridi
      projectorHeight: 260, // px; sağ üst projektör kartı
      saveDelayMs: 300, // düzen değişince kayıt gecikmesi
      gap: 12, // px; gruplar arası boşluk (tasarım: 12 px)
      pinMaxTries: 3, // sabit boyut uygulama döngüsü: en çok deneme (sınırda grup hedefe ulaşamayabilir)
      pinTolerancePx: 0.5, // sabit boyut uygulama döngüsü: hedefe yakınlık toleransı (px)
    },
    viewport: { statsMs: 500 }, // Önizleme başlığı meta (W×H · fps · ms) güncelleme aralığı
    outliner: { maxDots: 3, dropTiePx: 1 }, // satır başı en çok sinyal noktası; sürükle-bırak eşitlik payı (px)
    // Sinyal düğümü türü → renk token'ı (tokens.css `--<ad>`): şerit çubuğu, bağlı satır dolgusu, nokta
    signalColors: { audio: 'sig-audio', lfo: 'sig-lfo' },
    library: { returnToScene: true }, // Kütüphane'den ekleyince Sahne sekmesine dön
    // Sinyal şeridi: tür → birincil çıkış; beat çıkışı yanında BPM ve vuruş noktası (en düşük opaklık)
    strip: {
      primary: { audio: 'level', lfo: 'value' },
      beat: { type: 'audio', output: 'beat', bpm: 'bpm', dotMin: 0.2 },
    },
    // Kaydırıcı: Shift adım çarpanı; `step` yoksa aralık bölüm sayısı; gösterilen en çok ondalık; art arda ok tuşu
    // basışlarının tek geri al adımında birleştiği en uzun ara (ms)
    slider: { shiftMultiplier: 10, defaultSteps: 100, maxDecimals: 4, keySessionMs: 1000 },
    inspector: { segmentedMax: 4, textRows: 3 }, // bu sayıya kadar seçenekli enum segment, fazlası açılır liste
    bind: { msStep: 10 }, // bağlama menüsü yumuşatma kutusunun adımı (ms)
  },

  // Test kancaları yalnız `?test=1` ve paketsiz sürümde açılır
  test: { query: 'test' },
});
