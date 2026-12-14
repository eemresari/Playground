// sivi/config.js: Sıvı (GPU akışkan simülasyonu) operatörünün sayıları (ADR-0006 madde 5). Koda sayı gömülmez.
// Çözücü: solver.js (Pavel Dobryakov WebGL-Fluid-Simulation algoritması, TSL compute). Birimler: hız = ızgara hücresi/sn,
// konum 0..1 ızgara uzayı (y yukarı, hücre y = 0 ekranda altta), boya rgb 0..dyeCap.

export const siviConfig = {
  order: 41, // kütüphanede sıra (sesBulutu 38, reaksiyonDifuzyon 42, suru 43, parcacikAlani 44)
  workgroupSize: 64,

  // Izgara: varsayılan 256×144, üst 512×288 (lab/sim/OLCUM.md: 512×288 J20 = 1,6 ms; J40 256×144 = 2,0 ms)
  grid: { w: 256, h: 144, maxW: 512, maxH: 288, refW: 256 }, // refW: kuvvet/hız ölçeği bu genişliğe göre (hücre/sn çözünürlükle büyür)
  gridOptions: { '128x72': [128, 72], '256x144': [256, 144], '384x216': [384, 216], '512x288': [512, 288] },
  jacobi: 20, // basınç yinelemesi (çift sayıya yuvarlanır; sonuç hep p0'da)
  jacobiMax: 40,
  jacobiMin: 2,
  curl: 30, // girdap (vorticity) kuvveti; `girdap` bunu ezer
  pressure: 0.8, // kare başı basınç taşıma çarpanı (Pavel PRESSURE)
  velDiss: 0.2, // hız sönümü (1/s); `viskozite` bunu ezer
  dyeDiss: 1.0, // boya sönümü (1/s); `sonum` bunu ezer
  vortClamp: 1000, // girdap sonrası hız bileşeni kıskacı (hücre/sn, refW'de; çözünürlükle ölçeklenir)
  maxSpeed: 4000, // genel hız tavanı (hücre/sn, refW'de): çözücü patlamasına karşı sigorta
  splatRadius: 0.0025, // gauss yarıçap² (Pavel: 0.25/100); en-boy > 1 ise ×aspect
  splatForce: 6000, // splat dx,dy (kare başı ızgara 0..1 yer değiştirmesi) → hız (hücre/sn, refW'de)
  maxSplats: 8, // kare başı en çok splat (uniform; yeniden derleme yok)
  maxDt: 1 / 20, // dt üst kırpılır: sekme sonrası patlama olmasın; tek adım, alt adım yok

  // Beden kuvveti (inject.force() → W×H vec2): hız += f × bodyForce; boya kaynağı = |f| × bodyDye (rengi bedenRengi)
  bodyForce: 600, // hücre/sn, refW'de (f ≈ −∇occ × |Δocc| ≤ ~1)
  bodyDye: 4, // |f| → boya

  // Göz güvenliği: boya enjeksiyonu kesilince boya 5 s'de < 1/255 olmalı.
  // Sönüm üstel ve GERÇEK kare süresiyle işler (hiz akışı yavaşlatır ama boya sönümünü değil): dye *= exp(−k·dt), k = max(dyeDiss, dyeFloor).
  // En kötü durum: boya tavanda (dyeCap = 1) ve gösterimde parlaklık en üstte (ranges.parlaklik.max = 3):
  //   3 × 1 × exp(−1,4 × 5) = 3 × 9,1e-4 = 2,7e-3 < 1/255 (3,9e-3)  ✓ (8 s'de 4,1e-5).
  // Kare süresi maxDt'de kırpılır; < 20 fps'te sönüm gerçek zamandan yavaşlar (sim süresi sayılır).
  dyeCap: 1.0, // boya bileşeni üst sınırı (taşma/yanma yok)
  dyeFloor: 1.4, // en küçük boya sönüm üssü (1/s): `sonum` bunun altına inemez
  maxInjectPerSec: 8, // hücre başına en çok boya enjeksiyonu (1/s); kare başına × dt (üst üste binen splat'ler toplanır, kırpılır)
  safeSeconds: 8, // doğrulama penceresi (test/lab)
  safeLevel: 1 / 255,

  // Girdi (index.js): beden/el örneklemesi düşük çözünürlüklü ızgarada (inject.js), kuvvet çözücü ızgarasına taşınır
  input: { hz: 30, maxW: 128, maxH: 72, oversample: 2, maxHands: 2, handMaxStep: 0.05, handDye: 1 }, // handMaxStep: kare başı en çok yer değiştirme (ızgara 0..1)
  // Gösterim: hız büyüklüğü (hücre/sn, refW'de) bu değerde renk2'ye tam geçer; gökkuşağı tonu dönüş hızı (tur/sn)
  display: { speedRef: 80, hueRate: 0.08 },

  // Otonom mod (el/beden yokken kendiliğinden akar)
  auto: { count: 3, period: 7, force: 0.014, radiusMul: 1.6, dyeLevel: 0.7, center: 0.5, amp: 0.3, freqStep: 0.37, yRatio: 0.71, phaseX: 2.1, phaseY: 1.3, refFps: 60 }, // Lissajous: konum = center + amp·sin/cos; refFps: force bu fps'te kare başı yer değiştirmedir

  defaults: {
    x: 0,
    y: 0,
    rotation: 0, // derece; yalnız çizim döner (beden/el ızgarası ekran eksenli kalır)
    boyut: 1.6, // operatör dikdörtgeninin dünya yüksekliği (genişlik = yükseklik × en-boy; index.js belirler)
    hiz: 1, // zaman ölçeği (dt çarpanı)
    girdap: 30, // curl
    sonum: 1.4, // dyeDiss (≥ dyeFloor)
    viskozite: 0.2, // velDiss
    elGucu: 1,
    bedenGucu: 1,
    yaricap: 1, // splatRadius çarpanı
    parlaklik: 1,
    renk1: '#ff2a6d',
    renk2: '#18c8ff',
    renkModu: 'hiz', // 'hiz' | 'sabit' | 'gokkusagi'
    otonom: true,
    grid: '256x144', // değişince çözücü yeniden kurulur
  },

  ranges: {
    x: { min: -3, max: 3, step: 0.01 },
    y: { min: -1.5, max: 1.5, step: 0.01 },
    rotation: { min: -180, max: 180, step: 1 },
    boyut: { min: 0.2, max: 3, step: 0.01 },
    hiz: { min: 0.1, max: 3, step: 0.01 },
    girdap: { min: 0, max: 60, step: 0.5 },
    sonum: { min: 1.4, max: 4, step: 0.01 }, // min = dyeFloor
    viskozite: { min: 0, max: 2, step: 0.01 },
    elGucu: { min: 0, max: 3, step: 0.01 },
    bedenGucu: { min: 0, max: 3, step: 0.01 },
    yaricap: { min: 0.2, max: 4, step: 0.01 },
    parlaklik: { min: 0, max: 3, step: 0.01 },
  },

  enums: {
    renkModu: ['hiz', 'sabit', 'gokkusagi'],
    grid: ['128x72', '256x144', '384x216', '512x288'],
  },
};
