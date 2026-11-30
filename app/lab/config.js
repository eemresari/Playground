// lab/config.js: tüm deneme sayfaları ve testler için ortak sayılar (ADR-0006 madde 5).
// Denemeye özel sayılar lab/<ad>/config.js içinde durur. Eşik kararı testte verilir; sayfa kendini onaylamaz.

export const lab = {
  // Çözünürlük ve ölçüm (F4-plan T1, K9)
  resolution: { width: 1280, height: 720 }, // DPR 1
  measure: {
    frames: 300, // ölçülen kare sayısı
    warmupFrames: 30, // ölçüme alınmayan ısınma kareleri
    gpuBatch: 30, // timestamp-query: bu kadar karede bir çözülür, son karenin süresi örneklenir (havuz 256 sorgu = ~128 render; kare başına ≤ 4 render varsay)
    gpuMaxMs: 1000, // bunun üstü/negatif GPU örneği geçersiz sayılır (sürücü zaman damgası hatası)
  },
  readyTimeoutMs: 30_000, // window.lab.ready için üst sınır (testler de okur)

  // Zemin: ürünle aynı (ADR-0006)
  render: { clearColor: 0x000000, clearAlpha: 1 },

  // Köşe yamaları: zemin siyah kontrolü. Normalize (0..1, görüntü boyutuna göre); yama kenarı = size.
  corners: { size: 0.05, inset: 0.0 },

  // Sentetik maske: ortada elips (normalize; rx genişliğe, ry yüksekliğe göre). soft = kenar yumuşaklığı (0 = sert).
  // Elips simetriktir: satır sırası (v aşağı/yukarı) sonucu değiştirmez.
  mask: {
    shape: { cx: 0.5, cy: 0.5, rx: 0.22, ry: 0.36 },
    soft: 0.08,
    size: { width: 256, height: 144 }, // maske dokusu çözünürlüğü
    insideScale: 0.5, // "maske içi" kutu = elips yarı eksenlerinin bu oranı (kutu elipsin içinde kalır)
  },

  // Pozitif kontrol: maske içi ortalama luma (8 bit) en az bu kadar olmalı (K8, K13, K14, K16)
  insideMinLuma: 16,

  // Test ses fikstürü (scripts/make-test-audio.mjs): 60 Hz bas darbesi, 2 Hz = 120 BPM
  audio: {
    fixture: {
      file: 'test/fixtures/generated/bas-2hz.wav', // app/ köküne göre; Vite dev'de /test/fixtures/generated/bas-2hz.wav
      url: '/test/fixtures/generated/bas-2hz.wav',
      sampleRate: 48_000,
      seconds: 10,
      carrierHz: 60, // darbe taşıyıcısı
      beatHz: 2, // 2 Hz = 120 BPM
      offsetMs: 100, // ilk darbe
      attackMs: 3, // doğrusal çıkış
      decayTauMs: 40, // üstel sönüm zaman sabiti
      burstMs: 150, // darbe bu süre sonra kesilir
      amplitude: 0.8, // tepe (0..1)
    },
    params: { kaynak: 'kaynak', dosya: 'dosya', mikrofon: 'mikrofon' }, // ?kaynak=dosya|mikrofon
    resumeTimeoutMs: 3_000, // AudioContext.resume() için üst sınır (autoplay askıda kalırsa)
    mic: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, // ham sinyal
  },

  // Lisanslı lab fikstürleri (scripts/fetch-lab-fixtures.mjs; gitignore'lu, çevrimdışı testler indirmez)
  fixtures: { dir: 'test/fixtures/generated/lab' }, // app/ köküne göre; Vite dev'de /test/fixtures/generated/lab/...

  // İzinli lisanslar (F4-plan §2 K21, CLAUDE.md ADR-0012). İstisna = gerekçeli, bilinçli; boş gerekçe geçersiz.
  licenses: {
    allowed: ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'Zlib', 'CC0-1.0', '0BSD', 'Unlicense', 'OFL-1.1'],
    exceptions: [
      // { name: 'gsap', license: '...', reason: '...' },  // T0 (LS3) lisans denetimi sonucuna göre ana oturum ekler
    ],
  },

  // Seçim eşikleri (F4-plan §3 madde 4): deneme sonrası karar için; M-serisi, 1280×720. Birimler alan adında.
  selection: {
    signalMsP95: 1, // sürekli açık sinyal analizi, ana iş parçacığı, ms/kare
    objectDiffMsP50: 1, // nesne türü başına kare farkı (bos'a göre)
    model3dDiffMsP50: 2, // 3D model için
    handPoseTotalMsP50: 25, // seg + el + poz toplam (30 fps kamera bütçesi)
    visualizerTotalMs: 4,
    panelIdleFpsLossPct: 5,
  },
};
