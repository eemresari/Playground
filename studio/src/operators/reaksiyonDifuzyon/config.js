// reaksiyonDifuzyon/config.js: Gray-Scott reaksiyon-difüzyon operatörünün sayıları (ADR-0006 madde 5). Koda sayı gömülmez.
// Model (Karl Sims, karlsims.com/rd.html; Pearson 1993): dA = D_A∇²A − AB² + f(1−A), dB = D_B∇²B + AB² − (k+f)B, Δt = 1 adım.
// A = x, B = y kanalı. Izgara operatör dikdörtgenini kaplar (kare hücre): h = cozunurluk.h, w = round(h × outAspect).

export const reaksiyonDifuzyonConfig = {
  order: 42, // kütüphanede sıra (suru 43, parcacikAlani 44)
  maxDt: 1 / 20, // sekme sonrası sıçramayı önler
  workgroupSize: 64,

  // Difüzyon ve 3×3 Laplace ağırlıkları (Karl Sims)
  model: {
    dA: 1.0,
    dB: 0.5,
    wCenter: -1,
    wSide: 0.2,
    wDiag: 0.05,
  },

  // Izgara yüksekliği (hücre) ve genişlik sınırları. 256×144 varsayılan; yuksek 192 → ~341×192 (ölçülen 256² bütçesi içinde)
  resolutions: [
    { value: 'dusuk', label: 'Düşük (96)', h: 96 },
    { value: 'orta', label: 'Orta (144)', h: 144 },
    { value: 'yuksek', label: 'Yüksek (192)', h: 192 },
  ],
  minW: 32,
  maxW: 448, // çok geniş dikdörtgende hücre sayısı bütçeyi aşmasın

  // Adım hızı: adım/sn = adim × refFps (kare hızından bağımsız); kare başı üst sınır (çift) ölü sarmalı keser
  sim: {
    refFps: 60,
    maxStepsPerFrame: 64,
    // Sönüm hesabı (tohum kesilince siyaha iniş). Gray-Scott tek başına sönmez: B=0 kararlıdır ama kendi kendini sürdüren desenler kalır.
    // Doğrusal rejimde B, adım başına (k + f + unutma) ile sönmeye çalışır, AB² büyütür. Homojen çözüm yalnız (k+f) ≤ √f/2 iken var
    // (mercan: 0,1165 ≤ 0,1167 kenarda; mitoz 0,1016 > 0,0958 ötesi; labirent 0,086 ≤ 0,0851 kenarda). Tohumsuzken ek
    // `bosSonum` (adım başına B *= 1 − bos) k+f'e ≈ +bos ekler: bos küçükken desen sönmez, ama ramp ile bos 12 s'de 0,006 × (1 + 0,5 × 11) = 0,039'a çıkar: her ön ayarın k+f toplamı kenarın ötesine geçer. Üstüne
    // süre boşta kaldıkça sönüm büyür: bos × (1 + bosRamp × (boşta − bosGecikme)). Saf üstel bölgede 12 s × 480 adım/sn = 5760
    // adımda (1−0,039)^5760 ≈ 0 < 1/255; (ln 255 = 5,54 → gereken oran ≥ 0,001/adım). Doğrulama: lab/sim/rd.js (rd-run.mjs): 4 ön ayarda tohum kesildikten 2 s sonra maks B < 1e-19, 12 s sonra 0.
    bosGecikme: 1, // sn: tohum kesildikten sonra beklenen süre (hemen sönme olmasın, el kısa süre kaybolsa desen yaşasın)
    bosRamp: 0.5, // boşta kalan her saniye için sönüm çarpanı artışı
    maxBos: 0.2, // adım başına en çok sönüm
    gain: 3, // B → seviye: level = clamp(B × gain, 0, 1) (desenlerde B ≈ 0,15-0,35)
  },

  seed: {
    hz: 30, // beden maskesi/el örnekleme sıklığı
    injectH: 36, // enjektör ızgarası yüksekliği (w = round(h × en/boy)); RD ızgarasına çift doğrusal yükseltilir
    oversample: 2,
    maxHands: 2,
    occMin: 0.1, // bu eşiğin üstünde doluluk yoksa beden yok sayılır (otonom tohum devreye girer)
    handSoft: 0.35, // el diskinin yumuşak kenarı (yarıçap oranı)
    // otonom tohumlar: dikdörtgen içinde normalize konum (0..1) ve yarıçap (yükseklik oranı); yüz bölgesinden bağımsız
    auto: [
      { x: 0.27, y: 0.34, r: 0.09 },
      { x: 0.72, y: 0.63, r: 0.085 },
      { x: 0.5, y: 0.17, r: 0.08 },
      { x: 0.42, y: 0.82, r: 0.09 },
    ],
    autoGain: 1, // otonom tohum gücü (tohumGucu'na oran)
    // Otonom tohum gezer ve nabız atar: desen donup kalmasın (tohum hareket ederken eski iz unutma ile erir, yeni iz büyür).
    // Nokta i: merkez + autoRadius × (cos, sin)(2π t / autoDrift × yön_i + faz_i); yön ± dönüşümlü. Nabız: gain × (1 + autoPulse × sin(2π t / autoPulsePeriod + faz_i)).
    // Denge B = tohumGucu/adım-sn/(k+f) × gain; çekirdek eşiği ~0,2 → en düşük gain (1 − autoPulse) ≈ 0,6 ile ≈ 0,3 > eşik, sönmez, ışık sıçramaz.
    autoDrift: 20, // sn: tam yörünge turu
    autoRadius: 0.12, // yörünge yarıçapı (dikdörtgen yüksekliği oranı değil, normalize 0..1 koordinat)
    autoPulse: 0.4,
    autoPulsePeriod: 7, // sn
  },

  render: {
    lumaCap: 1.5, // parlaklık üst sınırı (toplamsal ışık yığılmasın)
  },

  defaults: {
    x: 0,
    y: 0,
    rotation: 0, // derece; yalnız çizim döner (beden/el ızgarası ekran eksenli kalır)
    boyut: 1, // dikdörtgenin yarı yüksekliği (dünya birimi); yarı genişlik = boyut × outAspect
    desen: 'mercan',
    besleme: 0.0545, // yalnız desen: 'ozel'
    oldurme: 0.062,
    cozunurluk: 'orta',
    adim: 8,
    tohumGucu: 30, // sn başına B ekleme hızı (A ile sınırlı); denge B = tohumGucu/adım-sn/(k+f) ≈ 0,5 > çekirdek eşiği (~0,2)
    elYaricapi: 0.12,
    unutma: 0.0005, // adım başına ek B sönümü (> 0; desen yaşarken küçük)
    bosSonum: 0.006,
    otonom: true,
    renk1: '#1a2cff',
    renk2: '#ff4fd8',
    parlaklik: 1,
  },

  ranges: {
    x: { min: -3, max: 3, step: 0.01 },
    y: { min: -1.5, max: 1.5, step: 0.01 },
    rotation: { min: -180, max: 180, step: 1 },
    boyut: { min: 0.1, max: 2, step: 0.01 },
    besleme: { min: 0.01, max: 0.08, step: 0.0005 },
    oldurme: { min: 0.04, max: 0.075, step: 0.0005 },
    adim: { min: 2, max: 32, step: 2 }, // çift: ping-pong sonucu hep aynı tamponda
    tohumGucu: { min: 0, max: 120, step: 1 },
    elYaricapi: { min: 0.02, max: 0.5, step: 0.01 },
    unutma: { min: 0.0001, max: 0.02, step: 0.0001 }, // min > 0
    bosSonum: { min: 0.005, max: 0.2, step: 0.005 },
    parlaklik: { min: 0, max: 1.5, step: 0.01 }, // max = render.lumaCap
  },

  // Ön ayarlar (f, k). 'benek' doğrulanmamış: lab'da B'li hücre oranı ile ayarlanır
  presets: {
    mercan: { f: 0.0545, k: 0.062 },
    mitoz: { f: 0.0367, k: 0.0649 },
    benek: { f: 0.03, k: 0.062 },
    labirent: { f: 0.029, k: 0.057 },
  },
  patterns: [
    { value: 'mercan', label: 'Mercan' },
    { value: 'mitoz', label: 'Mitoz' },
    { value: 'benek', label: 'Benek' },
    { value: 'labirent', label: 'Labirent' },
    { value: 'ozel', label: 'Özel (besleme / öldürme)' },
  ],
};
