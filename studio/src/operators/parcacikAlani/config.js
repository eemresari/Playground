// parcacikAlani/config.js: Parçacık Alanı (curl noise akım alanı, GPU) operatörünün sayıları (ADR-0006 madde 5). Koda sayı gömülmez.
// Uzay: projektör uzayı, dikey [-1, 1], yatay [-outAspect, outAspect], y yukarı (ADR-0018 §3).
// Dikdörtgen: merkez (x, y), yükseklik `boyut`, genişlik boyut × outAspect (boyut 2 = tüm çıktı). Parçacıklar dikdörtgen merkezine göre tutulur:
// x/y/boyut değişimi tamponu yeniden ayırmaz.

export const parcacikAlaniConfig = {
  order: 44, // kütüphanede sıra (sesBulutu 38)
  maxParticles: 200000, // GPU tamponunda ayrılan parçacık; `sayi` çizilen sayıyı seçer
  workgroupSize: 64,
  maxDt: 1 / 20, // dt üst kırpılır (sekme sonrası sıçrama olmasın)

  // Beden / el girdisi (inject.js ızgarası; ADR-0016 §2 kopyası)
  grid: { w: 64, h: 36, maxHands: 2, oversample: 2 },
  inputHz: 30, // beden maskesi ve el örnekleme sıklığı (CPU işini sınırlar)
  blurPasses: 2, // doluluk ızgarası 3x3 kutu bulanıklığı (itme gradyanı genişler)

  sim: {
    curlEps: 0.02, // curl türev adımı (gürültü uzayı birimi)
    flowNorm: 0.7, // curl hızı normalleştirme (≈ birim akış hızı)
    relax: 2.2, // hızın akışa yaklaşma hızı (1/s)
    maxSpeed: 1.6, // üst hız (birim/s)
    lifeMin: 0.6, // ömür çarpanı aralığı (parçacık başına): omur × [lifeMin, lifeMax]
    lifeMax: 1.4,
    spawnTries: 4, // doğuşta yüz/beden dışı konum arama sayısı (hepsi başarısızsa parçacık bu kare ölü kalır)
    faceKillScale: 1, // yüz elipsi içine giren parçacık ölür (platform orada zaten karartır; ölüm görünmez)
    faceMargin: 1.3, // doğuş yasağı elipsi çarpanı (yüz elipsi yarıçapı × bu)
    killOcc: 0.6, // bu doluluktan sonra beden içidir: hızlı yaşlanır
    bodyKillRate: 6, // beden içinde yaşlanma hızı (sn/sn)
    bodyForce: 90, // −∇doluluk itme ivmesi (birim/s², beden = 1)
    spawnLo: 0.08, // `bedenKaynak`: doluluk bu aralıktaki hücreler (beden dış kenar bandı) doğuş noktasıdır
    spawnHi: 0.45,
    handRadius: 0.22, // el sürükleme yarıçapı (birim)
    handDrag: 14, // el hızı → parçacık hızı ivmesi (1/s, `el` = 1)
    handMaxSpeed: 3, // el hızı kırpma (birim/s; takip sıçramasında patlama olmasın)
    fadeIn: 0.12, // ömrün bu kesrinde 0'dan yükselir
    fadeOut: 0.3, // ömrün son bu kesrinde 0'a iner
    borderFade: 0.04, // iç sınırdan bu kesir (kısa kenar) kadar içeride 0'a iner (kenarda ani kesilme yok)
    edgeMarginK: 1.5, // iç sınır payı = nokta boyu × bu (sprite yarı boyu 0.5 + pay): sprite ışığı dikdörtgen dışına taşmaz
  },

  sprite: {
    softness: 0.5, // nokta kenar yumuşaklığı (uv yarıçapı)
    baseAlpha: 0.2, // toplamsal karışımda tek nokta alfası
    speedColor: 0.6, // hız → ikinci renge kayma çarpanı
    colorRnd: 0.25, // parçacığa göre renk karışımı sapması (0..1)
    glyphAlpha: 0.7, // glif şekli seçiliyken tek glif alfası (kenarı keskin; noktadan opak)
  },

  defaults: {
    x: 0,
    y: 0,
    rotation: 0, // derece; yalnız çizim döner (beden/el ızgarası ekran eksenli kalır)
    boyut: 2, // dikdörtgen yüksekliği (dünya birimi)
    sayi: 100000,
    hiz: 0.35, // akış hızı (birim/s)
    olcek: 1.6, // gürültü uzay frekansı (1/birim)
    evrim: 0.12, // alanın zaman içinde evrim hızı
    omur: 6, // sn
    beden: 1, // beden çevresi itme
    el: 1, // el sürükleme
    bedenKaynak: false, // true: parçacıklar beden kenarından doğar
    nokta: 0.004, // nokta boyutu (dünya birimi)
    sekil: 'nokta', // 'nokta' ya da yerel glif seti anahtarı (../_shared/glyphShape.js; npm run fonts:local)
    sekilBoyu: 6, // glif şekli seçiliyken sprite boyu = nokta × bu
    parlaklik: 1,
    renk1: '#18c8ff',
    renk2: '#ff2a6d',
  },

  ranges: {
    x: { min: -3, max: 3, step: 0.01 },
    y: { min: -1.5, max: 1.5, step: 0.01 },
    rotation: { min: -180, max: 180, step: 1 },
    boyut: { min: 0.2, max: 4, step: 0.01 },
    sayi: { min: 1000, max: 200000, step: 1000 }, // max = maxParticles
    hiz: { min: 0, max: 1.5, step: 0.01 },
    olcek: { min: 0.3, max: 6, step: 0.05 },
    evrim: { min: 0, max: 1, step: 0.01 },
    omur: { min: 0.5, max: 20, step: 0.1 },
    beden: { min: 0, max: 3, step: 0.01 },
    el: { min: 0, max: 3, step: 0.01 },
    nokta: { min: 0.001, max: 0.02, step: 0.0005 },
    sekilBoyu: { min: 1, max: 20, step: 0.5 },
    parlaklik: { min: 0, max: 3, step: 0.01 },
  },
};
