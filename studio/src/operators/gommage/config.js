// config.js — Gommage efektinin TÜM sayısal parametreleri (platform parametreleri src/config.js'te).
// Değerler kullanıcı geri bildirimiyle ayarlandı (PLAN.md §7); gerekçesini bilmeden değiştirme.

export const gommageConfig = {
  // --- Temel ayarlar (makro) -------------------------------------------------
  // Ham parametrelerin üstünde çarpan; Gelişmiş'teki ince ayar korunur.
  density: 1.0, // tüm sistemlerin rate/perBody çarpanı ("Yaprak yoğunluğu")
  fling: 1.0, // kopma hızı çarpanı ("Savrulma")
  // Genel rüzgâr: yapraklar bu yönde hafifçe süzülür. Dünya birimi/s, + sağa. Her sistem windResponse ile
  // ölçekler; sadece yeni doğanları etkiler (uçanlar sıçramaz).
  wind: 0.05,
  // Projektörde gövdeye düşen efekt ışığı (0 = sadece parçacıklar; gövde siyah). Kişiye düşen ışık RGB kamerada
  // maskeyi de bozar (geri besleme), bu yüzden varsayılan 0.
  bodyLight: 0.0,
  palette: 'kizil', // palettes anahtarı (yaprak renkleri)

  // Kontur: beden sınırını belirginleştiren ışık (içte keskin çizgi + dışta yumuşak hâle) → beden zeminden
  // ayrışır, "ekrandan çıkıyormuş" hissi. Uzunluklar kare yüksekliği biriminde. İç çizgi kişiye düştüğü için
  // RGB kamerada maskeyi biraz etkileyebilir; varsayılan kapalı.
  outline: {
    enabled: false,
    strength: 0.8, // genel parlaklık
    width: 0.01, // içte çizgi kalınlığı (kenardan içeri)
    halo: 0.7, // dış hâle gücü (0 = sadece çizgi)
    haloWidth: 0.035, // hâlenin kenardan dışa yayılması
    color: '#ececf2',
  },

  // Gövde efekti (bodyMaterial.js). Gürültü uzayı: maske UV'si * (en-boy, 1). Maske eşiği platformda (config.mask).
  fx: {
    noiseMin: 0.5, // perlin.webp değer aralığı ~0.40–0.87 → [0,1]'e yayılır
    noiseMax: 0.85,
    intensity: 1.0,
    idleColor: '#f2dcc8', // ılık nötr ışık
    coldColor: '#9aa8c8', // soğuk mavi-gri
    flakeColor: '#e8eaf6', // kenar pulları (mat açık)
    breathAmp: 0.12, // IDLE nefes gürültüsü genliği
    breathScale: 1.2,
    breathSpeed: 0.04,
    pitScale: 16.0, // benek frekansı
    pitAmount: 0.25, // tam pitting eşiği; noise2 ~üçgen dağılımlı → kaplanan alan ≈ 2·a² (0.25 → ~%12)
    disScale: 2.4, // çözünme gürültüsü frekansı (yüksek = kenar her yerden küçük parçalarla kopar)
    edgeWeight: 0.65, // çözünme kenardan içe: 0 = sadece gürültü, 1 = sadece kenara uzaklık
    dirWeight: 0.0, // isteğe bağlı yön gradyanı karışımı (0 = kapalı)
    dirAngle: 90, // derece; maske uzayında (y aşağı): 0 = soldan, 90 = yukarıdan
    edgeWidth: 0.05, // cephe bandı genişliği (gürültü biriminde)
    flakeScale: 18.0,
    flakeThresh: 0.55,
    octAngle: 37, // ikinci oktav dönüşü (derece) — tekrar desenini kırar
    octScale: 1.618, // ikinci oktav ölçek oranı
  },

  // Sürekli mod (varsayılan): gövde kalır, kenar sürekli ufalanır, yapraklar sınırdan sabit hızla kopar.
  // Tetikle ile tam gommage dizisi oynar; dizi bu değerlerin altına inmez.
  cont: {
    enabled: true,
    grade: 0.5, // ılık (0) ↔ soğuk (1) ışık
    pitting: 0.2, // koyu benek yoğunluğu
    erosion: 0.18, // kenardan ne kadar içeri ufalansın (dN birimi; edgeWeight ile birlikte)
    driftX: 0.04, // ufalanma deseninin kayma hızı (gürültü birimi/s) → kenar hep başka yerden kopar
    driftY: 0.06,
  },

  // Aşama zaman çizelgesi, saniye (EFFECT_REFERENCE tahminleri).
  tl: {
    timeScale: 1.0,
    gradeStart: 0.0,
    gradeEnd: 1.0,
    pitStart: 0.5,
    pitEnd: 2.5,
    dissolveStart: 1.5,
    dissolveEnd: 11.0,
    dissolveEase: 1.0, // ilerleme üssü (>1 yavaş başlar)
    cloudStart: 9.0,
    goneStart: 13.0,
    autoResetAfter: 0, // GONE'dan sonra otomatik reset (s); 0 = kapalı
    speedBoost: 3.0, // gommage dizisinde yaprak hız çarpanı (sürekli moda göre daha savrulur)
  },

  // Çözünme cephesinden spawn (edgeSampler.js). Birimler: gürültü birimi (dN), dünya birimi (ekran yüksekliği = 2).
  edge: {
    tries: 3000, // kare başına rastgele deneme (gövde bbox'ı içinde)
    spawnBand: 0.04, // cephenin arkasındaki (yeni çözülen) bant genişliği
    // Sürekli mod: yapraklar silüet sınırından doğar (edgeSampler.js sampleBand + platform snapToEdge)
    edgeBand: 0.025, // sınıra en fazla bu kadar uzak adaylar (kare yüksekliği birimi)
    snapMaxPx: 40, // aday noktadan dışa doğru sınırı arama mesafesi (maske pikseli)
    outsetPx: 4, // yaprak silüet çizgisinin bu kadar dışında doğar (maske pikseli; 0 = tam çizgide)
    patchiness: 0.6, // 0 = tüm sınırdan eşit, 1 = sadece kayan ufalanma yamalarından (topaklı)
  },

  // Parçacık sistemleri (particles.js). perBody = tam bir çözünmede toplam doğan parçacık.
  particles: {
    petals: {
      kind: 'mesh', // petal.glb
      capacity: 3500,
      perBody: 1800,
      rate: 45, // sürekli modda saniyede doğan
      size: 0.055, // geometri ölçeği (petal.glb ~1 birim uzunluk)
      scaleMin: 0.45,
      scaleMax: 1.5,
      lifeMin: 8.0,
      lifeMax: 12.0,
      // 3 renk ailesi (EFFECT_REFERENCE): koyu kırmızı / pembe / soluk beyaz-gri
      colors: [
        { color: '#8b1a1a', weight: 0.4, opacity: 1.0 },
        { color: '#c97a86', weight: 0.3, opacity: 0.85 },
        { color: '#d6d6e4', weight: 0.3, opacity: 0.75 },
      ],
      speedMin: 0.04, // kenar normali boyunca dışa kopma hızı (birim/s)
      speedMax: 0.16,
      randomness: 0.22, // yön sapması (0 = tam kenar normali)
      peel: 0.7, // kopma ivmesi (1/s): küçük = kenara daha uzun yapışık kalır
      drag: 0.2, // sönüm (1/s)
      windX: 0.012,
      windY: 0.0,
      windResponse: 1.0, // genel rüzgâra tepki
      windJitter: 0.3, // parçacık başına rüzgâr sapması (±oran)
      rise: 0.018,
      turbScale: 30.0,
      turbSpeed: 0.015,
      turbAmp: 0.1,
      spinSpeed: 1.2,
      spinAmp: 0.45,
      bendAmount: 2.5,
      bendSpeed: 1.0,
      facingMin: 0.35, // yüzey eğimine göre en düşük parlaklık
      popIn: 0.15, // ömür oranı: kenardan büyüyerek belirme
      fadeStart: 0.8, // ömür oranı: sönmeye başlama
    },
    dust: {
      kind: 'sprite', // dustParticle.png
      capacity: 1500,
      perBody: 1000,
      rate: 30,
      size: 0.018,
      scaleMin: 0.4,
      scaleMax: 1.2,
      lifeMin: 1.2,
      lifeMax: 2.2,
      colors: [
        { color: '#24242c', weight: 0.5, opacity: 1.0 },
        { color: '#eeeef6', weight: 0.5, opacity: 0.9 },
      ],
      speedMin: 0.05,
      speedMax: 0.2,
      randomness: 0.35,
      peel: 3.0,
      drag: 0.7,
      windX: 0.02,
      windY: 0.0,
      windResponse: 1.3,
      windJitter: 0.4,
      rise: 0.04,
      turbScale: 30.0,
      turbSpeed: 0.02,
      turbAmp: 0.1,
      spinSpeed: 0.0,
      spinAmp: 0.0,
      bendAmount: 0.0,
      bendSpeed: 0.0,
      facingMin: 1.0,
      popIn: 0.05,
      fadeStart: 0.6,
    },
    flakes: {
      kind: 'quad', // kenar pulları: düz, açık renk, kısa ömür
      capacity: 1000,
      perBody: 700,
      rate: 25,
      size: 0.022,
      scaleMin: 0.4,
      scaleMax: 1.2,
      lifeMin: 0.5,
      lifeMax: 1.3,
      colors: [
        { color: '#e8eaf6', weight: 0.7, opacity: 1.0 },
        { color: '#b4b3c2', weight: 0.3, opacity: 1.0 },
      ],
      speedMin: 0.02,
      speedMax: 0.06,
      randomness: 0.3,
      peel: 2.0,
      drag: 0.8,
      windX: 0.0,
      windY: 0.0,
      windResponse: 0.4,
      windJitter: 0.3,
      rise: -0.04,
      turbScale: 30.0,
      turbSpeed: 0.02,
      turbAmp: 0.05,
      spinSpeed: 3.0,
      spinAmp: 0.6,
      bendAmount: 0.0,
      bendSpeed: 0.0,
      facingMin: 0.3,
      popIn: 0.02,
      fadeStart: 0.4,
    },
  },
};

// Renk paletleri: yaprakların 3 renk ailesi (ağırlık/opaklık config'teki gibi kalır). kizil = orijinal.
export const outlineColors = [
  { label: 'Beyaz', value: '#ececf2' },
  { label: 'Kehribar', value: '#e9b88a' },
  { label: 'Mavi', value: '#8fb3d9' },
  { label: 'Kızıl', value: '#d9694e' },
];

export const palettes = {
  kizil: { label: 'Kızıl', colors: ['#8b1a1a', '#c97a86', '#d6d6e4'] },
  altin: { label: 'Altın', colors: ['#9a6b1f', '#d9a441', '#efe3c2'] },
  buz: { label: 'Buz', colors: ['#3b5f8a', '#8fb3d9', '#e3edf7'] },
};

// Gelişmiş panel slider aralıkları: [min, max, step] (anahtarın son parçasına göre)
export const ranges = {
  perBody: [0, 5000, 10],
  rate: [0, 400, 1],
  grade: [0, 1, 0.01],
  pitting: [0, 1, 0.01],
  erosion: [-0.05, 0.4, 0.005],
  driftX: [-0.5, 0.5, 0.005],
  driftY: [-0.5, 0.5, 0.005],
  size: [0.002, 0.2, 0.001],
  scaleMin: [0.1, 3, 0.05],
  scaleMax: [0.1, 3, 0.05],
  lifeMin: [0.1, 30, 0.1],
  lifeMax: [0.1, 30, 0.1],
  speedMin: [0, 2, 0.005],
  speedMax: [0, 2, 0.005],
  peel: [0.05, 30, 0.05],
  edgeWeight: [0, 1, 0.01],
  randomness: [0, 1, 0.01],
  drag: [0, 5, 0.05],
  windX: [-1, 1, 0.01],
  windY: [-1, 1, 0.01],
  rise: [-0.5, 0.5, 0.005],
  turbAmp: [0, 1, 0.01],
  spinSpeed: [0, 8, 0.1],
  spinAmp: [0, 2, 0.01],
  fadeStart: [0, 1, 0.01],
  spawnBand: [0.005, 0.2, 0.005],
  edgeBand: [0.002, 0.1, 0.001],
  patchiness: [0, 1, 0.01],
  outsetPx: [-5, 30, 0.5],
  speedBoost: [0.5, 6, 0.1],
  tries: [100, 20000, 100],
  noiseMin: [0, 1, 0.01],
  noiseMax: [0, 1, 0.01],
  intensity: [0, 3, 0.05],
  breathAmp: [0, 0.5, 0.01],
  breathScale: [0.1, 6, 0.1],
  breathSpeed: [0, 0.3, 0.005],
  pitScale: [1, 30, 0.5],
  pitAmount: [0, 1, 0.01],
  disScale: [0.1, 5, 0.05],
  dirWeight: [0, 1, 0.01],
  dirAngle: [0, 360, 1],
  edgeWidth: [0.005, 0.3, 0.005],
  flakeScale: [1, 40, 0.5],
  flakeThresh: [0, 1, 0.01],
  octAngle: [0, 90, 1],
  octScale: [1, 3, 0.01],
  windResponse: [0, 3, 0.05],
  windJitter: [0, 1, 0.01],
  timeScale: [0.1, 4, 0.05],
  dissolveEase: [0.3, 3, 0.05],
  strength: [0, 2, 0.01],
  width: [0.001, 0.06, 0.001],
  halo: [0, 2, 0.01],
  haloWidth: [0.002, 0.12, 0.001],
  'tl.*': [0, 20, 0.1], // zaman çizelgesi anahtarlarının varsayılanı (grup.*)
};
