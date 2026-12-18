// suru/config.js: Sürü (2B boids, GPU compute) operatörünün sayıları (ADR-0006 madde 5). Koda sayı gömülmez.
// Uzay: operatör dikdörtgeni (x, y) merkezli, yarı yüksekliği `boyut`, yarı genişliği `boyut * outAspect`; boid konumu bu dikdörtgende
// [-1, 1]² normalize saklanır. Uzaklık, hız ve yarıçaplar "eş yönlü birim"dir: dikdörtgenin yarı yüksekliği = 1 (x, en/boy ile ölçeklenir).

export const suruConfig = {
  order: 43, // kütüphanede sıra (image 40, sesBulutu 38, parcacikAlani 44)
  maxCount: 4096, // GPU tamponunda ayrılan boid; `sayi` etkin olanı seçer, tampon yeniden kurulmaz (O(N²): 4096 → 16,7 M çift/kare)
  workgroupSize: 64,
  maxDt: 1 / 20, // sekme sonrası sıçramayı önler
  seed: 0x50b01d5,

  // Kuralların kare başı ivmesi ve sınırlar (birimler: eş yönlü birim/sn)
  sim: {
    separationGain: 10, // ayırma ivmesi (1/sn²): bağlılıktan güçlü, boidler tek noktaya yığılmasın
    alignmentGain: 2, // hizalama ivmesi
    cohesionGain: 0.8, // bağlılık ivmesi (zayıf: sürü lekeye çökmesin)
    maxSeparation: 4, // ayırma itkisi tavanı (yakın çiftte sonsuza gitmesin)
    minSpeedRatio: 0.35, // en düşük hız = hiz × bu (boid durmaz)
    fieldSense: 4, // alan büyüklüğü → kaçınma sönümü eşiği (|alan| × bu, 0..1)
    fieldGain: 1, // kaçınma alanı çarpanı (alan, bulanık occ gradyanıdır)
    handGain: 14, // el itkisi (ivme, merkezde)
    handPower: 2, // el itkisi düşüş üssü (1 - d/r)^üs
    avoidDamp: 0.6, // kaçınma alanında yön değişimini yumuşatan sönüm (1/sn); boid duvardan sekmesin
  },

  // Kaçınma ızgarası (beden maskesi → occ). Izgara operatör dikdörtgenini kaplar; maske CPU'da `injectHz` ile örneklenir
  grid: {
    w: 64,
    h: 36,
    oversample: 2,
    maxHands: 2,
    injectHz: 30,
    occThreshold: 0.5, // bu eşiğin üstü "beden" sayılır
    blurRadius: 2, // kutu bulanıklığı yarıçapı (hücre)
    blurPasses: 3, // geçiş sayısı: alanın erişimi ≈ blurRadius × blurPasses hücre
  },

  // Görünüm: küçük, yön gösteren üçgen; toplamsal, sabit parlaklık (flaş yok)
  sprite: {
    baseAlpha: 0.7,
    tipLength: 0.5, // üçgenin uv yarım boyu
    baseWidth: 0.34, // taban yarı genişliği (uv)
    edgeSoft: 0.12, // kenar yumuşaklığı (uv)
    edgeFade: 0.04, // dikdörtgen kenarında sönme genişliği (normalize); sönme sprite yarı boyu kadar içeriden başlar: ışık dışarı taşmaz
    extent: 0.75, // sprite merkezinden en uzak ışık (boyutun katı; yarım köşegen 0,71)
    glyphAlpha: 0.8, // glif şekli seçiliyken glif alfası
  },

  defaults: {
    x: 0,
    y: 0,
    rotation: 0, // derece; yalnız çizim döner (beden/el ızgarası ekran eksenli kalır)
    boyut: 1, // dikdörtgenin yarı yüksekliği (dünya birimi); yarı genişlik = boyut × outAspect
    renk: '#7fe3ff',
    sayi: 1024,
    hiz: 0.45, // en yüksek hız (birim/sn)
    ayirma: 0.04, // ayırma bölgesi yarıçapı
    hizalama: 0.09, // hizalama bölgesi kalınlığı
    baglilik: 0.12, // bağlılık bölgesi kalınlığı
    kacinma: 2.5, // beden kaçınma gücü (0 = kapalı)
    elYaricapi: 0.22, // el itme yarıçapı
    noktaBoyu: 0.014, // boid boyu (dünya birimi)
    sekil: 'nokta', // 'nokta' (üçgen) ya da yerel glif seti (../_shared/glyphShape.js; npm run fonts:local)
    sekilBoyu: 2.5, // glif seçiliyken sprite boyu = noktaBoyu × bu
    parlaklik: 1,
  },

  ranges: {
    x: { min: -3, max: 3, step: 0.01 },
    y: { min: -1.5, max: 1.5, step: 0.01 },
    rotation: { min: -180, max: 180, step: 1 },
    boyut: { min: 0.1, max: 2, step: 0.01 },
    sayi: { min: 64, max: 4096, step: 64 }, // max = maxCount
    hiz: { min: 0.05, max: 1.5, step: 0.01 },
    ayirma: { min: 0.005, max: 0.3, step: 0.005 },
    hizalama: { min: 0.01, max: 0.5, step: 0.005 },
    baglilik: { min: 0.01, max: 0.5, step: 0.005 },
    kacinma: { min: 0, max: 8, step: 0.05 },
    elYaricapi: { min: 0.02, max: 0.8, step: 0.01 },
    noktaBoyu: { min: 0.004, max: 0.06, step: 0.001 },
    sekilBoyu: { min: 1, max: 10, step: 0.1 },
    parlaklik: { min: 0, max: 3, step: 0.01 },
  },
};
