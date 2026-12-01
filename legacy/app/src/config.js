// config.js — PLATFORM parametreleri (kamera, maske, kalibrasyon, yüz koruma, pencereler, önizleme).
// Efektlere ait sayılar burada değil, her efektin kendi klasöründe: effects/<id>/config.js.

export const config = {
  render: {
    clearColor: 0x000000, // projektör çıktısı: saf siyah
    clearAlpha: 1,
    maxPixelRatio: 2,
  },

  camera: {
    width: 1280, // ideal istek; tarayıcı/cihaz farklı verebilir
    height: 720,
    frameRate: 30,
    videoParam: 'video', // ?video=/test/clip.mp4 → webcam yerine dosya
    storageKey: 'gommage.cameraDeviceId',
  },

  mediapipe: {
    wasmPath: './mediapipe/wasm',
    delegate: 'GPU', // 'GPU' | 'CPU'
    // kind: segmenter → confidenceMasks[maskIndex]; background=true ise o kanal arka plan (kişi = 1 - değer).
    // pose → segmentationMasks[0] (kişi yoksa maske yok).
    models: {
      selfie: { path: './models/selfie_segmenter.tflite', kind: 'segmenter', maskIndex: 0, background: false },
      // 6 sınıf: 0 arka plan, 1 saç, 2 vücut cildi, 3 yüz cildi, 4 kıyafet, 5 diğer
      multiclass: { path: './models/selfie_multiclass_256x256.tflite', kind: 'segmenter', maskIndex: 0, background: true },
      poseLite: { path: './models/pose_landmarker_lite.task', kind: 'pose' },
      poseFull: { path: './models/pose_landmarker_full.task', kind: 'pose' },
      poseHeavy: { path: './models/pose_landmarker_heavy.task', kind: 'pose' },
    },
    defaultModel: 'selfie', // kırpma (input.crop) ile tüm vücutta en temiz sonuç (test: pose.jpg, kollar dahil)
    storageKey: 'gommage.segModel',
    pose: {
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    },
  },

  mask: {
    emaAlpha: 0.6, // 1 = yumuşatma yok, küçüldükçe daha yumuşak/gecikmeli
    invert: false, // model arka planı veriyorsa çevir
    disposeDelayMs: 500, // boyut değişiminde eski texture'ın bırakılma gecikmesi
    bboxThreshold: 0.5, // gövde sınır kutusu için maske eşiği
    holdMs: 600, // model kişiyi bir an kaybederse son maske bu kadar tutulur (titreme önler)
    // Gövde eşiği: smoothstep(lo, hi, güven). Tüm efektler, uzaklık alanı ve spawn bu eşiği kullanır.
    lo: 0.35, // düşürmek maskeyi genişletir
    hi: 0.65,
    // ?testmask=1: sentetik silüet (maske uzayı, v aşağı; x en-boy ile ölçekli)
    testShape: { headR: 0.1, headY: 0.22, torsoRx: 0.2, torsoRy: 0.42, torsoY: 0.72,
      face: true }, // face: testmask'te de yüz elipsi üret (yüz koruma testi; kısma yine platformda)
  },

  // Segmentasyon girdisi iyileştirme (sadece modele giden kare; 1 = kapalı). Karanlık odada artır.
  input: {
    brightness: 1.0,
    contrast: 1.0,
    // Kişiye kırpma (sadece segmenter modelleri): model kareyi 256x256'ya küçültür; uzaktaki kişide kol birkaç
    // piksele düşer. Önceki maskenin sınır kutusu etrafında kare bir bölge kesilip modele verilir → ince uzuvlar korunur.
    crop: {
      enabled: true,
      margin: 0.3, // kutunun her yanına eklenen pay (kutu boyutunun oranı); hızlı hareket için büyüt
      minSize: 0.35, // en küçük kırpma kenarı (kare yüksekliğinin oranı)
      smooth: 0.5, // kırpma kutusu EMA (1 = anında takip)
      edgePx: 3, // maske kırpma kenarına bu kadar yakınsa sonraki kare tam kareden yapılır (kaçan uzvu yakala)
    },
  },

  // Yüz koruma (input/faceTracker.js): yüz elipsinden yaprak doğmaz, üstündeki ışık/parçacık kısılır (göz güvenliği).
  // Elips, pose yüz noktalarından (burun, gözler, kulaklar, ağız); en-boy düzeltilmiş birimde.
  face: {
    enabled: true, // açılışta her zaman açık (sahne kaydına girmez)
    model: 'poseLite', // ana model selfie iken yüz için ayrıca çalışan model
    everyN: 2, // her N segmentasyon karesinde bir (maliyet)
    minVisibility: 0.5,
    minPoints: 3,
    scaleX: 0.85, // kulaktan kulağa yarı genişliğin katı (< 1: elips kafa siluetinin içinde kalsın, saç/kafa hattı serbest)
    aspectY: 1.3, // dikey yarıçap = yatay × bu
    centerShiftY: -0.1, // merkez burundan yukarı kayma (kafa genişliği oranı)
    minFromHeight: 0.9, // profilde: yatay yarıçap ≥ göz-ağız yüksekliği × bu
    smooth: 0.5, // EMA
    holdMs: 500, // kaybedilince bu kadar tut
    fadeStep: 0.05, // sonra kısma her karede bu kadar azalır
    spawnMargin: 0.0, // elipsin bu oran dışına kadar yaprak doğmaz
    dim: 0.85, // yüz üstündeki gövde ışığı ve parçacık kısma oranı
    // ADR-0006: kısmanın alt sınırı. Panel, sahne kaydı ya da kod dim'i bunun altına indiremez (platformda zorlanır).
    dimMin: 0.7,
    soft: 0.35, // kısma kenarı yumuşaklığı (yarıçap oranı)
  },

  // Projektör penceresi (public/output.html). Motor kontrol penceresinde çalışır, bu pencerenin canvas'ına çizer.
  output: {
    url: './output.html',
    windowName: 'gommage-output',
    // Pencere yokken (ve kalibrasyon yokken) efektin çizildiği sanal projektör çözünürlüğü
    virtualWidth: 1920,
    virtualHeight: 1080,
    maxPixelRatio: 1, // projektörde CSS pikseli = cihaz pikseli yeterli
    pollMs: 400, // pencere kapandı / yeniden yüklendi mi kontrolü
    connectTimeoutMs: 10000,
    screenStorageKey: 'gommage.outputScreen',
  },

  // Kontrol penceresindeki önizleme. Görünümler: out (projektöre giden), sim, mask, align (projektöre de gider).
  preview: {
    view: 'sim',
    mirror: false, // önizlemede ayna görüntüsü (projektör çıktısını etkilemez)
    // Simülasyon: görünen = albedo(kamera) * (projektör ışığı * gain + ambient)
    desaturate: 0, // kamera görüntüsü desatürasyonu (1 = siyah-beyaz; oyundaki gri görünüm isteğe bağlı)
    gain: 1.6, // efekt ışığının önizlemedeki kazancı
    ambient: 0.12, // oda ışığı (0 = tam karanlık oda)
    // Maske teşhisi: soluk kamera görüntüsü üstüne maske güveni bu renkte
    maskTint: '#ff4040',
    maskVideo: 0.6,
    maskOpacity: 0.65,
    maxPixelRatio: 1.5,
  },

  // Sahne = aktif katmanlar + ayarları. localStorage'a otomatik kaydedilir, JSON olarak dışa/içe aktarılır.
  scene: {
    storageKey: 'gommage.scene',
    saveDelayMs: 400,
    defaultLayers: ['gommage'],
  },

  // Son işlem (engine/postfx.js): tüm katmanların toplam ışığına, projektör çıktısında. Sahne kaydına girer.
  // Hepsi three.js 0.181 TSL display node'ları. Yüz kısması zincirin sonunda eklenen ışığa yeniden uygulanır.
  postfx: {
    bloom: { enabled: true, strength: 0.4, radius: 0.5, threshold: 0.35 },
    // Blade Runner tarzı yatay ışık çizgileri
    anamorphic: { enabled: false, intensity: 1.0, threshold: 0.4, scale: 3, samples: 32, color: '#3d5afe' },
    // Hareket eden ışığın arkasında solan iz (damp: 0 = iz yok, 1 = hiç sönmez)
    afterImage: { enabled: false, damp: 0.88 },
    // Film greni: çarpımsal (base + base × gürültü) → siyah zemin siyah kalır
    film: { enabled: false, intensity: 0.5 },
    // Siyah zemin: bloom'un en geniş mip'i ekran köşesine kadar ~0.002 (lineer) kuyruk bırakır. Son işlemin EKLEDİĞİ
    // ışıktan bu kadar çıkarılır → gövdeden uzak zemin tam siyah kalır (sahne kaydına girmez).
    blackFloor: 0.006,
    // Hale sınırı: son işlemin EKLEDİĞİ ışık (bloom/anamorfik/iz/gren) silüet kenarından uzaklaştıkça sıfıra iner. Birim: maske
    // kare yüksekliği (v ekseni; efektlerin distTex ölçüsüyle aynı). Kenara (haloRadius - haloFade)'den yakın her yerde ışık tam, haloRadius'ta
    // tam sıfır, arası smoothstep. Maske ya da gövde yoksa sınırlama kapalı (blackFloor yine geçerli). Sahne kaydına girmez.
    // 0.30/0.15: ışık kenardan 0.15 kare yüksekliğine kadar tam, 0.30'da sıfır. Ölçüm (gommage bodyLight 1, varsayılan bloom, torso
    // satırı): sınırsız halede kenardan 0.1'de 66/255, 0.4'te hâlâ 16/255 (köşelere uzanan kuyruk, E5'te 17/255). 0.22/0.12 denendi:
    // 0.18'de halenin yarısından çoğunu (48→20) siliyordu, gövde yakını fazla soluyordu; 0.30'da yakın hale (≤0.15) bire bir kalır.
    // E5'te silüet kenarına en yakın köşe yaması ~0.4 uzakta, yani 0.30 sıfır noktasının ötesinde (pay ~0.1).
    haloRadius: 0.3,
    haloFade: 0.15,
  },

  // Kenara uzaklık alanı (engine/distanceField.js): düşük çözünürlük yeter, yumuşak filtrelenir.
  distanceField: {
    width: 192, // yükseklik maskenin en-boyundan
    holeMaxArea: 0.004, // kadraj kenarına bağlı olmayan bu orandan küçük boşluklar (yüzde göz/ağız) gövde sayılır
    outsideRange: 0.5, // silüet DIŞI uzaklık dokusunun kapsadığı en büyük uzaklık (kare yüksekliği); postfx.haloRadius'tan büyük olmalı
  },

  // Kamera ↔ projektör kalibrasyonu (calib/). Noktalar [0,1] uzayında (u sağa, v aşağı).
  calibration: {
    storageKey: 'gommage.calibration',
    // solveHomography: |det(H)| / ‖H‖³ (normalize uzayda) bunun altındaysa çözüm tekil sayılır → null
    singularRelDet: 1e-9,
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
  },

  // Gecikme ölçümü: tam ekran beyaz flaş → kameranın parlak kareyi teslim etmesine kadar geçen süre.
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

  // Panel slider aralıkları: [min, max, step]
  // Kurulum sekmesi slider aralıkları: [min, max, step]
  ui: {
    panelStorageKey: 'gommage.ui',
    ranges: {
      maskLo: [0, 1, 0.01],
      maskHi: [0, 1, 0.01],
      faceDim: [0, 1, 0.01],
      faceScale: [0.3, 2, 0.01],
      faceMargin: [-0.5, 1, 0.01],
      desaturate: [0, 1, 0.05],
      gain: [0, 4, 0.05],
      ambient: [0, 1, 0.01],
      checkVideo: [0, 1, 0.01],
      nudgeXY: [-0.2, 0.2, 0.001],
      nudgeScale: [0.5, 1.5, 0.001],
      brightness: [0.5, 4, 0.05],
      contrast: [0.5, 3, 0.05],
      emaAlpha: [0.05, 1, 0.05],
    },
  },

  hud: {
    statsIntervalMs: 500, // FPS/ms göstergesinin güncellenme aralığı
  },
};
