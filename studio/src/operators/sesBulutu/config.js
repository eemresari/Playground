// sesBulutu/config.js: Ses Bulutu (GPU parçacık, ses reaktif) operatörünün sayıları (ADR-0006 madde 5). Koda sayı gömülmez.
// Uzay: projektör uzayı, dikey [-1, 1], yatay [-outAspect, outAspect], y yukarı (ADR-0018 §3).
// Parçacıklar bir halka çevresinde yaşar; halkanın açıya göre yarıçapı spektrumdur (bas altta, tiz üstte, sol/sağ ayna).
// Bas halkayı şişirir, orta akış türbülansını, tiz kıvılcımı sürer; vuruş parçacıkları dışarı fırlatır, yaylar geri toplar.

export const sesBulutuConfig = {
  order: 38, // kütüphanede sıra (audioViz 35, spektrogram 36, lissajous 37)
  maxParticles: 131072, // GPU tamponunda ayrılan parçacık (2^17); `parcacik` çizilen sayıyı seçer, tampon yeniden kurulmaz
  workgroupSize: 64,
  bins: 64, // GPU'ya giden log-frekans bant sayısı (yarım halka; ayna ile tam halka)
  fMinHz: 40,
  fMaxHz: 14000,
  fallbackSampleRate: 48000,
  curve: 0.85, // bant değeri üssü (< 1: sessiz bantlar daha görünür)

  // Otomatik kazanç: bantlar yavaş izlenen tepeye bölünür, sonra `agcExp` üssüyle kontrast açılır (yüksek seste biçim kaybolmasın)
  // Bayt spektrumu zaten dB ölçeğinde: tepenin altındaki `range` penceresi 0..1'e açılır (oranlar sıkışık, yalnız üs yetmez)
  agc: { attackSec: 0.05, releaseSec: 3, floor: 0.15, range: 0.45, exp: 1.4 },

  // Bant ayrımı (bant indeksi oranı): bas [0, bassEnd), orta [bassEnd, midEnd), tiz [midEnd, 1]
  bassEnd: 0.18,
  midEnd: 0.6,

  // Zarf: saldırı hızlı, bırakma yavaş (sn); `yumusatma` bırakmayı ölçekler
  attackSec: 0.025,
  releaseSec: 0.35,

  // Vuruş algısı (bas enerjisi yavaş ortalamasını aşınca); frame().onset yükselen kenarı da tetikler
  kick: {
    avgSec: 0.6, // yavaş ortalama zaman sabiti
    ratio: 1.35, // anlık / ortalama eşiği
    minEnergy: 0.12, // sessizlikte yanlış tetiklemeyi önler
    refractorySec: 0.12, // iki vuruş arası en kısa süre
    onsetThreshold: 0.5, // frame().onset yükselen kenar eşiği
    gain: 2.2, // (anlık - ortalama) → vuruş gücü çarpanı
    max: 1,
  },

  // Kare başı benzetim (GPU); dt üst kırpılır ki sekme sonrası patlama olmasın
  maxDt: 1 / 20,
  sim: {
    stiffness: 24, // halka yayı (1/s²); ω ≈ 4,9 → vuruştan ~0,4 sn'de toparlanır
    dustStiffness: 1.2, // dağınık toz parçacıklarının yayı
    damping: 5, // hız sönümü (1/s)
    dustRatio: 0.16, // tozun oranı (halkadan uzakta, gevşek)
    ringSpread: 0.03, // halka kalınlığı (boyutun oranı, gauss sapma)
    dustSpread: 0.75, // toz yayılımı (boyutun oranı)
    noiseFreq: 2.2, // akış gürültüsü uzay frekansı (1/birim)
    noiseTime: 0.18, // akış gürültüsü zaman hızı
    noiseEps: 0.015, // curl türevi adımı
    midTurbulence: 3, // orta bant türbülans çarpanı
    wallRatio: 1.8, // yumuşak dış duvar: yarıçap = (boyut + genlik) × bu; toz bunun dışına taşmaz (köşeler siyah kalır)
    wallStiffness: 60, // duvar dışı geri itme (1/s²)
    wallHard: 1.15, // sert sınır = duvar × bu: konum kırpılır, dışa hız sıfırlanır (16:9 varsayılanda köşe yamasına ulaşmaz)
    ringTurbulence: 0.3, // halka parçacıklarında türbülans oranı (toz = 1): halka keskin, toz lif lif akar
    kickSpeed: 2.6, // vuruşta dışa hız (birim/s, `patlama` = 1)
    kickTwist: 1.6, // vuruşta teğetsel burgu (dış hızın oranı, parçacığa göre ±)
    breath: 0.25, // bas → yarıçap şişmesi (oran)
    heatDecay: 3.2, // ısı sönümü (1/s)
    sparkle: 0.985, // tiz kıvılcım hash eşiği (yüksek = seyrek)
    idleBreath: 0.04, // ses yokken nefes genliği (oran)
    idleRate: 0.35, // ses yokken nefes hızı (Hz)
  },

  // Görünüm
  sprite: {
    softness: 0.5, // nokta kenar yumuşaklığı (uv yarıçapı)
    baseAlpha: 0.14, // toplamsal karışımda nokta başı alfa
    heatSize: 0.7, // ısı → nokta büyümesi
    glyphAlpha: 0.6, // glif şekli seçiliyken glif alfası
    heatWhite: 1.4, // ısı → beyaza kayma (eşik üstü)
    whiteFrom: 0.75, // bu ısıdan sonra beyaza kayar
    specHeat: 0.45, // spektrum → ısı tabanı
    kickHeat: 0.7, // vuruş → ısı
    speedHot: 0.5, // hız → sıcak renge kayma çarpanı
    energyGain: 1.6, // ısı → parlaklık çarpanı
    hueLo: 0.12, // açı oranında renk1→renk2 geçişinin başı (0 = alt/bas)
    hueHi: 0.75, // geçişin sonu (1 = üst/tiz)
  },

  defaults: {
    x: 0,
    y: 0,
    rotation: 0, // derece (nesne kökü, konum pivotu etrafında)
    boyut: 0.36, // halka taban yarıçapı (dünya birimi)
    genlik: 0.3, // spektrum → yarıçap sapması (dünya birimi)
    tepki: 1, // ses kazancı (otomatik kazançtan sonra)
    turbulans: 0.6,
    patlama: 1,
    donus: 0.08, // tur/sn
    renk1: '#ff2a6d', // bas (alt)
    renk2: '#18c8ff', // tiz (üst)
    parcacik: 98304,
    noktaBoyu: 0.0065,
    sekil: 'nokta', // 'nokta' ya da yerel glif seti (../_shared/glyphShape.js; npm run fonts:local)
    sekilBoyu: 5, // glif seçiliyken sprite boyu = noktaBoyu × bu
    parlaklik: 1,
    yumusatma: 0.5,
    simetri: 4, // spektrum halka çevresinde kaç kez katlanır (1 = bas altta, tiz üstte)
  },

  ranges: {
    x: { min: -3, max: 3, step: 0.01 },
    y: { min: -1.5, max: 1.5, step: 0.01 },
    rotation: { min: -180, max: 180, step: 1 },
    boyut: { min: 0.05, max: 1.6, step: 0.01 },
    genlik: { min: 0, max: 1.5, step: 0.01 },
    tepki: { min: 0, max: 4, step: 0.05 },
    turbulans: { min: 0, max: 2, step: 0.01 },
    patlama: { min: 0, max: 3, step: 0.01 },
    donus: { min: -1, max: 1, step: 0.01 },
    parcacik: { min: 4096, max: 131072, step: 1024 }, // max = maxParticles
    noktaBoyu: { min: 0.001, max: 0.03, step: 0.0005 },
    sekilBoyu: { min: 1, max: 20, step: 0.5 },
    parlaklik: { min: 0, max: 3, step: 0.01 },
    yumusatma: { min: 0, max: 1, step: 0.01 },
    simetri: { min: 1, max: 12, step: 1 },
  },
};
