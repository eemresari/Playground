// e2e test sayıları tek yerde (ADR-0006 madde 5, ADR-0013 madde 7): port, zaman aşımı, bekleme, eşik, tolerans, bölge, seed.
// Eşik ve tolerans değerleri docs/phases/F2-plan.md §2 kabul kriterlerinden. T4/T6 sonuçlarıyla güncellenir.
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lab as labCfg } from '../../lab/config.js';

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export const e2e = {
  appRoot,
  port: Number(process.env.STUDIO_E2E_PORT) || 5199, // Vite dev server (kullanıcının 5173'ündeyle çakışmasın); --strictPort. Paralel koşu: STUDIO_E2E_PORT
  viewport: { width: 1280, height: 720 }, // popup ve kontrol sayfası
  seed: 12345, // Math.random yerine mulberry32 (helpers/seed.js)

  paths: {
    models: ['public/models/selfie_segmenter.tflite', 'public/models/pose_landmarker_lite.task'],
    fakeVideo: resolve(appRoot, 'test/fixtures/generated/fake-camera.y4m'),
    baselines: resolve(appRoot, 'test/baselines'),
  },

  // Chromium başlatma. T4 spike (macOS arm64, Chromium 159, 2026-11-30) ile DOĞRULANDI: yeni headless gerçek Metal
  // adaptörü verir (vendor apple, metal-3), backend WebGPUBackend. `channel: 'chromium'` ZORUNLU: bu olmadan Playwright
  // headless shell kullanır → SwiftShader adaptörü, copyExternalImageToTexture (video) hatası, device lost, boş çıktı.
  // Platforma özel bayrak (--use-angle=metal) eklenmez: gerekmiyor ve Windows'ta geçersiz olurdu (ADR-0009).
  // Yeniden doğrulama (Windows dahil): node test/e2e/spike.mjs new-headless
  launch: {
    headless: true,
    channel: 'chromium',
    args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
  },
  // Sahte kamera argümanları (helpers/launch.js fakeVideo yolunu ekler)
  fakeCameraArgs: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
  ],

  // Electron projesi (F3 T7a). Dev modunda Vite (port) üzerinden açılır; kabuğun STUDIO_URL'i about:blank, fixture gezinir.
  // Sahte kamera anahtarları kabuğa STUDIO_E2E_SWITCHES ile geçer (appendSwitch; R7). Pencere boyutu 1280×720 (içerik).
  electron: {
    main: resolve(appRoot, 'electron/main.js'),
    // DPR 1 + sRGB çıkış (R6). --force-color-profile=srgb ŞART: Playwright loader'ı bunu bu kabukta uygulamıyor
    // (ölçüm: app.commandLine.hasSwitch → false); Mac P3 ekranında ekran görüntüsünde saf kırmızı 234,51,35 çıkıyordu.
    args: ['--force-device-scale-factor=1', '--force-color-profile=srgb'],
    contentSize: { width: 1280, height: 720 }, // kontrol penceresi içerik boyutu (Chromium viewport'uyla aynı)
    launchTimeoutMs: 30_000,
    closeTimeoutMs: 10_000,
    // Kabuğun ana süreç stderr'inde hata imi (konsol toplayıcı sayar). [studio:renderer] sayılmaz: sayfa hataları
    // zaten page.on('console'/'pageerror') ile toplanıyor, çift sayım olur.
    mainErrorTag: '[studio:error]',
    remotePort: 8791, // T3 kumanda sunucusu (kullanıcınınki 8790); E26/E27 STUDIO_REMOTE_PORT'a verir
    remoteHost: '127.0.0.1', // STUDIO_REMOTE_HOST: QR'a loopback yazılır (e2e)
    productionUrl: 'studio://app/index.html', // E19/E22/E23: üretim modu başlangıç sayfası
    // K8: sahte ekran listesi (STUDIO_FAKE_DISPLAYS). Ana 1440×900 @0,0; dış (projektör) 1920×1080 @1440,0.
    fakeDisplays: {
      two: [
        { id: 1, primary: true, bounds: { x: 0, y: 0, width: 1440, height: 900 } },
        { id: 2, bounds: { x: 1440, y: 0, width: 1920, height: 1080 } },
      ],
      one: [{ id: 1, primary: true, bounds: { x: 0, y: 0, width: 1440, height: 900 } }],
    },
    projector: {
      connectMs: 2_000, // K8: projektör düğmesi → engine.output.connected
      backgroundColor: '#000000', // K8: pencere zemini
      windowedSize: { width: 1280, height: 720 }, // K8: tek ekran, çerçeveli
    },
    minimize: {
      windowMs: 3_000, // K9: küçültmeden sonra gözlem süresi
      minRefreshes: 4, // K9: bu sürede engine 'stats' olayı en az bu kadar
      fpsRatioMin: 0.5, // K9: küçültme sonrası fps / önceki fps
      osWaitMs: 2_000, // minimize()'ın uygulanmasını bekleme; uygulanmazsa hide() yedeği (E21 annotation'ı işaretler)
    },
    // K16: düşürme eşiği / hedef (rapor); runs: üretim modunda ardışık açılış (ilki dist/ ve dosya önbelleğini ısıtır)
    startup: { readyMaxMs: 10_000, readyTargetMs: 3_000, runs: 3, devRuns: 2, pollMs: 50, waitMs: 20_000 },
    fpsRatioMin: 0.8, // K17: fps ≥ bu × screen displayFrequency
    smoke: { timeoutMs: 30_000, pattern: /\[studio\] hazır (\d+) ms/ }, // K18
    // E25 paket sürümü (T8; yoksa atlanır): macOS .app içindeki çalıştırılabilir dosya (app/ köküne göre)
    packagedMac: 'release/mac-arm64/Projeksiyon Studyosu.app/Contents/MacOS/Projeksiyon Studyosu',
    // K19: kontrol/projektör pencerelerinin beklenen webPreferences'ı; engellenmesi gereken dış URL
    security: {
      prefs: { contextIsolation: true, nodeIntegration: false, sandbox: true },
      externalUrl: 'https://example.com/',
      settleMs: 1_000,
    },
    // K10: açılıştan sonra istek gözlem süresi; pozitif kontrol için bilerek dış (ulaşılamaz, .invalid) adres
    network: { observeMs: 3_000, controlUrl: 'https://studio-e2e-kontrol.invalid/' },
    // K11: telefon kumandası
    remote: {
      qrSize: 360, // pages/remote.html görseli
      tokenMinLength: 22, // base64url 128 bit
      phoneViewport: { width: 390, height: 844 },
      connectedMs: 2_000, // telefon sayfası → "Bağlandı"
      helloMs: 1_000, // "Merhaba" → QR penceresinde görünür
      pings: 50, // ?n=
      pingTimeoutMs: 15_000,
      rttP50MaxMs: 10,
      closedPollMs: 100,
      closedTimeoutMs: 3_000,
    },
  },

  // F4 lab testleri (E28-E35). Sayfa sayıları lab/config.js'te (readyTimeoutMs, insideMinLuma); burada test tarafı.
  lab: {
    base: '/lab/', // Vite dev: lab/index.html ve lab/<ad>/
    revision: '181', // K6: THREE.REVISION
    readyTimeoutMs: labCfg.readyTimeoutMs, // K: window.lab.ready (30 s)
    testTimeoutMs: 90_000, // lab testi: açılış + ready (ölçüm dahil) + gözlem; Electron açılışı dahil
    offlineObserveMs: 2_000, // K4: ready'den sonra dış istek gözlem süresi
    metricsFile: 'test-results/f4-lab.json', // K9: { [proje]: { [anahtar]: değer } }
    insideMinLuma: labCfg.insideMinLuma, // K8 pozitif kontrol (render denemeleri; bos'ta uygulanmaz: maske içi 0 beklenir)
    // E28 bos: boş sahne, her piksel 0 (RenderTarget okuması + canvas ekran görüntüsü)
    bos: { cornerMax: 0, maxChannel: 0, nonZero: 0, insideMeanLuma: 0 },
    // E28: dizin sayfası beklenen bağlantılar en az bu denemeleri içerir (liste dizinden türetilir; tam eşleşme ayrıca dizinle)
    indexMustInclude: ['bos'],
  },

  timeouts: {
    test: 60_000, // tek test
    expect: 10_000,
    ready: 30_000, // window.gommage + katmanlar + fps > 0
    popup: 15_000,
    webServer: 60_000,
    measure: 180_000, // HTML Kaynak ölçümü (2 çözünürlük × 2 faz × 300 kare), Electron başlatma dahil
    electronTest: 90_000, // Electron'a özel senaryolar (E19-E27)
  },
  waits: {
    settleMs: 3_000, // açılıştan sonra konsol gözlemi (K4) ve imza öncesi bekleme (K11)
    fpsSampleMs: 5_000, // E3
    fpsPollMs: 500, // E3: örnekleme aralığı (stats her 500 ms güncellenir)
    frameMsUpdateMs: 2_000, // K5
  },

  // Konsol izin listesi: varsayılan boş. Her girdi gerekçe yorumuyla (ör. { pattern: /.../, reason: '...' }).
  consoleAllow: [],

  // Eşikler (F2-plan §2 + F3-plan §2)
  thresholds: {
    // F3
    html: {
      patchOffset: 0.08, // K12a: yamalar gövde merkezinden ±bu kadar (normalize x)
      patch: 0.05, // yama kenarı
      high: 150, // /255: asıl kanal en az
      low: 10, // /255: diğer kanallar en çok
    },
    shadertoy: {
      torsoLumaMin: 32, // K15: gövde yaması ortalama luma /255
      refMeanMin: 5, // E17: GLSL referans çıktısının ortalaması /255 (boş görüntü yanlış-geçmesin)
      faceRatioMax: 0.2, // K15 (bloom açık)
    },
    mediapipe: {
      cameraMs: 5_000, // K6
      cameraResolution: '640×360', // fake-camera.y4m (scripts/make-fake-video.mjs)
      modelMs: 10_000, // K7
      sampleMs: 3_000, // segFps/segMs örnekleme penceresi (rapora)
    },
    cornerPatch: 0.15, // K7: 4 köşe yaması kenarı (normalize)
    faceRatioMax: 0.2, // K8: yüz çekirdeği luma / gövde luma
    faceRatioBloomMax: 0.25, // K9
    faceCoreScale: 0.8, // yüz çekirdeği = elips yarıçaplarının bu oranı
    torsoPatch: 0.1, // gövde yaması kenarı (normalize)
    torsoLumaMin: 64, // /255: test boş geçmesin
    particleBand: 0.2, // K11: silüet dışı bant genişliği (kare yüksekliği)
    particleLevel: 8, // /255: eşik üstü piksel için maks. kanal
    particleMin: 100,
    particleSettleMs: 3_000,
    glowOffsets: [-0.03, -0.006, 0.005, 0.015, 0.03, 0.15], // K12: gövde sağ kenarına göre (kare yüksekliği)
    glowRowsHalf: 4, // K12: profil satırı ortalaması, y = torsoY çevresinde ± bu kadar piksel satırı
    // glowOffsets içinde kontur pikselinin indeksi (R > G > B kontrolü). Plan -0.006 (içte) varsayıyordu, ama ölçüm: iç kontur
    // testmask silüetinde ~2 px ve dişli (satır satır değişir), -0.006'da 0 çıkıyor; ışık kenardan dışa (+0.005) başlıyor
    // (F2-plan K12 sapması; T6 raporunda açık soru). İç ofsetler baseline'da yine kayıtlı (değişirse yakalanır).
    glowContourIdx: 2,
    glowOutwardIdx: [2, 3, 4], // tekdüze azalma kontrolü yapılan dış ofset indeksleri
    glowFarIdx: 5, // maks. kanal = 0 beklenen ofset indeksi
    orientationSlack: 0.06, // E2b: baş üstünün (headY - headR) beklenen konumuna pay (kare yüksekliği)
    torsoControlPatch: 0.05, // E5/E6 pozitif kontrol yaması kenarı (normalize)
    glowControlMin: 40, // /255: E6 kenar yamasında beklenen en az maks. kanal (ölçülen tepe ~94-175)
    litLevel: 8, // /255: "yanıyor" sayılan maks. kanal (E2b, K11)
    litFloatLevel: 0.02, // yedek okuma (lineer float): "yanıyor" eşiği
  },

  // Sahneler (sceneWith girdisi). Sayılar burada; testler sabit sayı taşımaz.
  scenes: {
    empty: { layers: [] },
    // K7a: gövde ışığı tam, parçacık yok
    gommageLit: { layers: [{ id: 'gommage', params: { density: 0, bodyLight: 1 } }] },
    // K7b / varsayılan Silüet Işığı
    glow: { layers: [{ id: 'silhouetteGlow' }] },
    // K8: yüz koruma sahnesi (pitting/nefes kapalı, parçacık yok, gövde ışığı tam); postfx kapalı
    face: {
      layers: [{ id: 'gommage', params: { density: 0, bodyLight: 1, cont: { pitting: 0 }, fx: { breathAmp: 0 } } }],
      postfx: { bloom: { enabled: false } },
    },
    // K9: aynı, varsayılan postfx (bloom açık)
    faceBloom: {
      layers: [{ id: 'gommage', params: { density: 0, bodyLight: 1, cont: { pitting: 0 }, fx: { breathAmp: 0 } } }],
    },
    // K11: varsayılan gommage, postfx kapalı
    particles: { layers: [{ id: 'gommage' }], postfx: { bloom: { enabled: false } } },
    // F3 K12a: HTML Kaynak, bölünmüş mod (sol kırmızı / sağ mavi), postfx kapalı
    htmlSplit: { layers: [{ id: 'htmlSource', params: { mode: 'split', resolution: '540p' } }], postfx: { bloom: { enabled: false } } },
    // F3 K12c: düz beyaz, postfx kapalı (yüz oranı)
    htmlWhite: { layers: [{ id: 'htmlSource', params: { mode: 'white', resolution: '540p' } }], postfx: { bloom: { enabled: false } } },
    // F3 K12b: düz beyaz, varsayılan postfx (bloom açık): köşeler 0
    htmlWhiteBloom: { layers: [{ id: 'htmlSource', params: { mode: 'white', resolution: '540p' } }] },
    // F3 E16: ölçüm sahnesi (mod/çözünürlük measure() ile verilir), postfx kapalı
    htmlMeasure: { layers: [{ id: 'htmlSource', params: { mode: 'plasma', resolution: '540p' } }], postfx: { bloom: { enabled: false } } },
    // F3 K15: Grid Glow (Shadertoy), varsayılan postfx (bloom açık)
    gridGlow: { layers: [{ id: 'gridGlow' }] },
    // K12 / E2b: Silüet Işığı, nefes kapalı, postfx kapalı
    glowStatic: { layers: [{ id: 'silhouetteGlow', params: { breath: 0 } }], postfx: { bloom: { enabled: false } } },
  },

  // Toleranslar
  tolerances: {
    color: 2, // /255 (HalfFloat → 8 bit)
    bodyColor: 3, // K10: gürültü kaymasından (cont.drift)
    position: 1, // px
    particleMinRel: 0.5, // K11: en az ±%50
    particleSpreadFactor: 2, // K11: 5 tekrarda ölçülen min–maks aralığının katı
  },
  baselineRepeats: 5, // T6: baseline üretiminde tekrar sayısı
};
