// e2e test sayıları tek yerde (ADR-0006 madde 5): port, zaman aşımı, bekleme, eşik, tolerans, sahne/yüz sabitleri.
// Eşikler docs/phases/F5-plan.md §2 kabul kriterlerinden (K19-K27). Testte sabit sayı yazma, buraya ekle.
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

// F7 (ADR-0019): ses e2e'si. Kullanıcı jesti olmadan AudioContext çalışsın; mikrofon yerine sahte cihaz + izin istemi yok.
// Chromium projesine ve Electron'a (STUDIO_E2E_SWITCHES / CLI) aynı bayraklar gider.
const audioDevice = ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream'];
const audioArgs = [...audioDevice, '--use-fake-ui-for-media-stream']; // Chromium: izin istemi yok
// Electron'da --use-fake-ui-for-media-stream KULLANILMAZ: izin işleyicisini atlar (kamera da verilir; ölçüldü, E54).
// Electron'da izin kararını kabuğun işleyicisi verir (mikrofon evet, kamera hayır) ve E54 bunu sınar.

export const e2e = {
  appRoot,
  // Vite dev server: kullanıcının dev'i 5280, legacy e2e 5199, bu paket 5299. --strictPort. Paralel koşu: STUDIO_E2E_PORT
  port: Number(process.env.STUDIO_E2E_PORT) || 5299,
  // T7 (src/main.js + window.studio) bitene dek uygulama senaryoları test.fixme ile işaretlenir; T7 bitti (T9b).
  pendingApp: false,
  viewport: { width: 1280, height: 720 }, // kontrol sayfası (chromium) ve kontrol penceresi içeriği (electron)
  seed: 12345, // Math.random yerine mulberry32 (helpers/seed.js)
  testQuery: 'test=1', // src/config.js test.query; test kancaları yalnız bununla açılır (ADR-0016 §3)

  // window.studio altındaki yollar (ADR-0016 §3, F5 planı T7). helpers/api.js TEK uyarlayıcıdır: T7 bu adları farklı
  // açarsa yalnız bu tablo değişir. `test.*` yalnız `?test=1` ve paketsiz sürümde vardır (render kancası T4).
  studioApi: {
    store: 'store', // store.dispatch/undo/redo/state/canUndo/canRedo/load
    commands: {
      undo: 'commands.undo',
      redo: 'commands.redo',
      newProject: 'commands.newProject',
      openProject: 'commands.openProject',
      saveProject: 'commands.saveProject',
      saveProjectAs: 'commands.saveProjectAs',
    },
    projector: { open: 'projector.open', close: 'projector.close', connected: 'projector.connected' },
    platform: 'platform', // 'browser' | 'electron'
    test: { setFace: 'test.setFace', faceDim: 'test.faceDim', readOutput: 'test.readOutput' },
  },

  paths: {
    baselines: resolve(appRoot, 'test/baselines'),
    metrics: 'test-results/f5-metrics.json', // K27; appRoot'a göre (Playwright outputDir ile aynı klasör)
  },

  // Chromium başlatma (F2'de doğrulandı): yeni headless gerçek GPU adaptörü verir. `channel: 'chromium'` ZORUNLU:
  // kanalsız Playwright headless shell kullanır → SwiftShader, device lost, boş çıktı.
  // --disable-popup-blocking: projektör popup'ı page.evaluate ile açılır (kullanıcı jesti yok); gerçek tıklamada engel
  // yoktur. Platforma özel bayrak yok (ADR-0009).
  launch: {
    headless: true,
    channel: 'chromium',
    args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-popup-blocking', ...audioArgs],
  },

  // Electron projesi. Kabuk Playwright _electron.launch ile açılır (helpers/electron.js); dev modunda STUDIO_URL=about:blank
  // verilir, fixture init script'lerini kurup kendisi gezinir (Vite 5299 ya da studio://app üretim modu).
  electron: {
    main: resolve(appRoot, 'electron/main.js'),
    // DPR 1 + sRGB çıkış. --force-color-profile=srgb ŞART: Playwright loader'ı bunu Electron'a geçirmiyor
    // (F3 ölçümü: P3 ekranlı Mac'te saf kırmızı 234,51,35 çıkıyordu). Kabuğa STUDIO_E2E_SWITCHES ile gider.
    args: ['--force-device-scale-factor=1', '--force-color-profile=srgb', ...audioDevice],
    contentSize: { width: 1280, height: 720 },
    launchTimeoutMs: 30_000,
    closeTimeoutMs: 10_000,
    // Ana süreç stderr'inde hata imi (konsol toplayıcı sayar). [studio:renderer] sayılmaz: sayfa hataları zaten
    // page.on('console'/'pageerror') ile toplanıyor.
    mainErrorTag: '[studio:error]',
    productionUrl: 'studio://app/index.html', // üretim modu (dist/)
    // K25: sahte ekran listesi (STUDIO_FAKE_DISPLAYS). Ana 1440×900 @0,0; projektör ekranı 1920×1080 @1440,0.
    fakeDisplays: {
      two: [
        { id: 1, primary: true, bounds: { x: 0, y: 0, width: 1440, height: 900 } },
        { id: 2, bounds: { x: 1440, y: 0, width: 1920, height: 1080 } },
      ],
      one: [{ id: 1, primary: true, bounds: { x: 0, y: 0, width: 1440, height: 900 } }],
    },
    projector: {
      connectMs: 2_000, // K25: açılışta projektör ekran 2'de ≤ 2 s bağlı
      backgroundColor: '#000000',
      windowedSize: { width: 1280, height: 720 }, // K25: menüden açınca çerçeveli
    },
    // K25: kontrol penceresinin beklenen webPreferences'ı
    security: { prefs: { contextIsolation: true, nodeIntegration: false, sandbox: true } },
    // K24: kapanıştaki flush + süreç çıkışı beklemesi
    close: { exitTimeoutMs: 10_000 },
    smoke: { timeoutMs: 30_000, pattern: /\[studio\] hazır (\d+) ms/ }, // K26
    // K27 ölçüm
    startup: { runs: 3, waitMs: 30_000, pollMs: 50 },
  },

  timeouts: {
    test: 60_000,
    expect: 10_000,
    ready: 30_000, // dataset.studioReady
    popup: 15_000,
    webServer: 60_000,
    electronTest: 90_000, // Electron'a özel senaryolar (E41-E44)
  },
  waits: {
    settleMs: 1_000, // açılıştan sonra konsol gözlemi (K19)
    frames: 3, // K21: ≤ 3 kare içinde görünür (readOutput bir kare bekler; bu sayıda deneme)
    autosavePad: 300, // K23: config.autosave.delayMs + bu kadar
    fpsSampleMs: 3_000, // K27
  },

  // Konsol izin listesi: varsayılan BOŞ. Her girdi { pattern, reason } ve gerekçeli.
  consoleAllow: [],

  // Dış ağ isteği sayılmayan şemalar/hostlar (K19: yalnız localhost / studio://)
  localHosts: ['localhost', '127.0.0.1', '[::1]'],
  localSchemes: ['studio:', 'data:', 'blob:', 'about:'],

  thresholds: {
    // K20: boş sahne
    black: { maxChannel: 0 },
    cornerPatch: 0.15, // normalize köşe yaması kenarı
    // K21: shape (beyaz, merkez, 0,5×0,5 dünya birimi)
    shape: {
      insideMeanLumaMin: 230, // /255
      insideShrink: 0.8, // kutu içi ölçümü kenar anti-aliasing'inden kaçınmak için kutunun bu oranı
      cornerMax: 0,
      undoTolerance: 2, // /255, geri alınca önceki piksel değeri
    },
    // K22: yüz koruma (kısma oranı lineer ışıkta)
    face: {
      ratioMax: 0.2, // elips çekirdeği luma / elips dışı luma
      outsideLumaMin: 230, // elips dışı ışık gerçekten yanıyor (pozitif kontrol)
      coreScale: 0.8, // çekirdek = elips yarıçaplarının bu oranı
      outsideScale: 1.5, // dışarısı = bu yarıçapın dışı (yumuşak kenar hariç)
    },
    litLevel: 8, // /255: "yanıyor" sayılan maks. kanal (pozitif kontroller)
  },

  // Test sahneleri (dünya birimi, projektör uzayı: dikey [-1,1], yatay [-aspect, aspect], y yukarı; ADR-0018 §3)
  scenes: {
    // K21: shape varsayılanları (src/operators/shape/config.js defaults ile aynı: 0,5 × 0,5 merkez)
    shape: { operator: 'shape', params: { form: 'rect', x: 0, y: 0, width: 0.5, height: 0.5, color: '#ffffff' } },
    // K22: tam ekran beyaz shape
    fullWhite: { operator: 'shape', params: { form: 'rect', x: 0, y: 0, width: 6, height: 6, color: '#ffffff' } },
    // K22: test yüz elipsi (dünya birimi { cx, cy, rx, ry })
    faceEllipse: { cx: 0, cy: 0.3, rx: 0.25, ry: 0.35 },
  },

  tolerances: {
    color: 2, // /255
  },

  // Test ses fikstürü (scripts/make-test-audio.mjs, F7 T3): 60 Hz bas darbesi, 2 Hz = 120 BPM. Çıktı gitignore'lu
  // (test/fixtures/generated/); birim testleri renderSamples ile bellekte üretir. legacy/app/lab/config.js'ten uyarlandı.
  audio: {
    fixture: {
      file: 'test/fixtures/generated/bas-2hz.wav', // studio/ köküne göre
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
  },
  // F7 sinyal çekirdeği e2e'si (docs/phases/F7-plan.md K1-K18). Sayılar buradadır, testte sabit yok.
  signals: {
    warmupMs: 1_000, // ses başladıktan sonra ısınma (K1)
    windowMs: 5_000, // örnekleme penceresi (K1/K2/K3)
    runningMs: 5_000, // useFile → running üst sınırı
    // baskın frekans taraması ve tepe bulma (legacy lab/ses/config.js uyarlaması)
    dominant: { minHz: 0.5, maxHz: 8, stepHz: 0.01 },
    peaks: { thresholdRatio: 0.5, minDistanceMs: 250 },
    // K1: opaklık 2,00 ± 0,10 Hz, 10 ± 1 tepe, tepe-dip ≥ 0,5
    opacity: { hz: 2, hzTol: 0.1, peaks: 10, peaksTol: 1, swingMin: 0.5 },
    // K2: önizleme merkez luma'sı ≥ 8 örnek/s, 2,0 ± 0,15 Hz
    pixel: { hz: 2, hzTol: 0.15, minSamplesPerSec: 8, swingMin: 30 /* /255 */ },
    // K3: bpm ≤ 8 s içinde 120 ± 2; beat 5 s'de 10 ± 1 tepe
    bpm: { target: 120, tol: 2, waitMs: 8_000, pollMs: 100, beatPeaks: 10, beatTol: 1 },
    // K4: shape.x ← lfo (2 Hz) → 2,00 ± 0,10 Hz
    lfo: { rate: 2, hz: 2, hzTol: 0.1 },
    // K8: store dokunulmaz; 120 kare
    frames: 120,
    // K13: yüz örten beyaz şekil, opaklık sese bağlı (tam aralık). Oran yalnız dışarıda ışık olan örneklerde ölçülür
    // (opaklık ~0 iken 0/0); en az minLitSamples örnek gerekir.
    face: { samples: 16, sampleGapMs: 170 /* 500 ms periyotla ortak bölen yok: tepe/dibe takılmaz */, opacityRange: [0, 1], opacitySwingMin: 0.15, minLitSamples: 4, minOutsideLuma: 40 /* /255: altında 8 bit nicemleme oranı bozar */ },
    // K15: sahte cihazla useMic() → ≤ 2 s running, level > 0 (level için toplam üst sınır)
    mic: { runningMs: 2_000, levelWaitMs: 4_000 },
    // K17: kare sayısı oranı ≥ 0,90; güncelleme bütçesi config.signals.budgetMs
    budget: { sampleMs: 3_000, frameRatioMin: 0.9 },
    // E52: reddedilen mikrofon sonrası kare sayacı artmaya devam etmeli
    deniedFramesMs: 1_000,
  },
};
