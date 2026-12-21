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
  // F18a (ADR-0041): sahte lirik fikstürü; K13 Chromium (satır → opaklık), K14 Electron (STUDIO_FAKE_SPOTIFY)
  lyrics: {
    lrc: resolve(appRoot, 'test/fixtures/lyrics/ornek.lrc'),
    json: resolve(appRoot, 'test/fixtures/lyrics/ornek.json'),
    base: 0.1, // bağsız taban opaklık
    peakMin: 0.9, dipMax: 0.2, minTransitions: 3,
    windowMs: 10_000,
    readyTimeoutMs: 5_000,
  },
  // Vite dev server: kullanıcının dev'i 5280, legacy e2e 5199, bu paket 5299. --strictPort. Paralel koşu: STUDIO_E2E_PORT
  port: Number(process.env.STUDIO_E2E_PORT) || 5299,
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
      resetLayout: 'commands.resetLayout', // F6a T6: "Düzeni sıfırla"
    },
    projector: { open: 'projector.open', close: 'projector.close', connected: 'projector.connected' },
    platform: 'platform', // 'browser' | 'electron'
    test: { setFace: 'test.setFace', faceDim: 'test.faceDim', readOutput: 'test.readOutput' },
    // F6a T6 test kancası eki (yalnız ?test=1): seçim, UI saati p95 ms, düzen (E56-E71)
    uiTest: { selection: 'test.ui.selection', stats: 'test.ui.stats', layout: 'test.ui.layout' },
    // F6b (plan §1.2 S5/§0.3-4): genel API `window.studio.assets` (üretim kipinde de var) ve test kancası eki (yalnız ?test=1).
    // assetTest adları plan'da sabitlenmemiş (T16 testHooks'ta açar); farklıysa yalnız bu tablo değişir.
    assets: { import: 'assets.import', status: 'assets.status' },
    assetTest: { videoInfo: 'test.assets.videoInfo', stats: 'test.assets.stats' },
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
  localSchemes: ['studio:', 'varlik:', 'data:', 'blob:', 'about:'], // F6b: varlik:// Electron varlık protokolü (ADR-0020 §4)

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


  // F20a2 yüzey mapping e2e'si (docs/phases/F20-plan.md K4-K14). Piksel eşikleri /255.
  surface: {
    litMin: 250, // K5/K7: yüzey içi
    edgeTolPx: 2, // K5/K6/K7: kenar / u=0,5 konumu
    outsideMarginPx: 3, // K5: kenardan bu kadar dışarısı saf siyah
    affineMinDevPx: 4, // K6: afin yaklaşımın H'den sapması en az bu kadar olmalı (test ayırt eder)
    trapezoid: [0.2, 0.2, 0.8, 0.25, 0.75, 0.8, 0.25, 0.75], // K5/K6 köşeleri (sol-üst, sağ-üst, sağ-alt, sol-alt)
    fxDiffMin: 40, // K10: yüzey fx'i yüzeyi en az bu kadar değiştirir
    perf: { surfaces: 4, nodesEach: 3, width: 1920, height: 1080, p95Ms: 16.7, samples: 120 }, // K12
    opacitySteps: [0, 0.5, 1], // K9: monoton artan
  },

  // F6a sahne görünümü e2e'si (docs/phases/F6-plan.md §2 K1-K19, E56-E71). Seçici sözleşmesi: plan §1 "Seçici sözleşmesi".
  // Metin etiketleri (Türkçe arayüz) ve eşikler buradadır; arayüz metni değişirse yalnız burası değişir.
  // F12b çalışma alanı v2 (docs/phases/F12b-plan.md K1-K9; W1 + E103 araç çubuğu). Piksel ölçüleri 1440×900.
  workspace: {
    column: { min: 260, max: 480, balanced: 340, tol: 3 }, previewBalancedMin: { w: 1048, h: 600 }, // F15b2: 1068 - ray 20 px (Kütüphane rayı kapalıyken de yer tutar, ADR-0038); F14b1: sol rail yok; tek sütun (sahne+inspector), segment .sol-seg
    topbarButtons: ['Kurulum', 'Sahne', 'Canlı', 'Karart', 'Ayarlar'], // F14a T5: Kurulum/Ayarlar üst çubukta (nav.rail dışı; header.app-bar)
    previewClosedMin: 1050, // üç bölüm kapalıyken önizleme en az (K3)
    sceneModeMin: 1430, sceneModeTol: 1, // sahne modunda önizleme en az; geri dönüş ± (K5)
    stripClosed: 34, stripOpen: 96, stripTol: 1, // K4
    chipHeight: 24, chipTol: 1, chipClosedText: /kapalı/i, // K7
    gap: 6, gapTol: 1, // K8
    toolbarHeight: 40, toolbarHeightTol: 2, toolbarCenterTol: 4, // K6 (F14b B4a: üstte sabit çubuk)
    v1Seed: { version: 1, open: ['scene'], stripOpen: true }, // K9: eski sürüm kayıt (workspace v1)
    layoutKey: 'playground.layout', workspaceKey: 'playground.workspace',
  },
  ui: {
    // Panel kimlikleri (dockview) ve DOM seçicileri. Panel kutusu için `panel(id)` seçicisi T2 ile teyit edilir (plan
    // yalnız kimlikleri sabitler): iki alternatif: `[data-panel="<id>"]`, `[data-testid="panel-<id>"]`.
    panels: ['sahne', 'onizleme', 'sinyaller', 'inspector'],
    selectors: {
      panel: (id) => [`[data-panel="${id}"]`, `[data-testid="panel-${id}"]`], // alternatif seçiciler (virgülle birleştirilir)
      canvasPreview: '#preview', // önizleme canvas'ı
      hideOverlayCss: '.vp-badge, .vp-toolbar, .vp-tag { visibility: hidden !important; }', // sunum ekran görüntüsünde rozeti ve (F12b) canvas üstüne yüzen araç çubuğu + başlık etiketini gizle
      sash: '.dv-sash', // dockview ayraç yakalama alanı (8.11.0); T2 farklı sınıf kullanırsa burası
      outliner: { role: 'listbox', name: 'Sahne nesneleri' },
      libraryTab: { role: 'button', name: /^Ekle/ }, // F14c2: segment kalktı; sahne başlığındaki .outliner-add (Ekle ⌘K) katmanı açar
      sceneTab: { role: 'button', name: 'Sahne' },
      librarySearch: { role: 'searchbox', name: 'Kütüphanede ara' },
      addButton: { role: 'button', name: /Sahneye ekle/ },
      inspector: { role: 'region', name: 'Inspector' },
      bindDialog: { role: 'dialog' },
      strip: { role: 'list', name: 'Sinyaller' },
      bindLabel: (label) => `${label} için bağla`, // "+ Bağla" düğmesi aria-label
    },
    // Bağla diyaloğu içi etiketler (ADR-0040: Kazanç, Aralık, Yumuşatma, Eğri, Ters çevir, Kapat, Bağı kaldır; Inspector düğmesi 'Bağla'). T3b ile teyit.
    bindText: {
      rangeMin: 'Aralık en az', rangeMax: 'Aralık en çok', smooth: 'Yumuşatma', curve: 'Eğri', invert: 'Ters çevir',
      open: 'Bağla', close: 'Kapat', gain: 'Kazanç', remove: 'Bağı kaldır',
      noSignal: 'Sahnede sinyal yok', addAudio: 'Ses ekle', addLfo: 'LFO ekle',
    },
    curves: { linear: 'Doğrusal', 'ease-in': 'Yavaş başla', 'ease-out': 'Yavaş bit', 'ease-in-out': 'Yumuşak' }, // anahtar = config.connection.curves
    // Kısayollar: Chromium'da klavye, Electron'da menü (plan R5)
    menuIds: { undo: 'edit-undo', redo: 'edit-redo' },
    // Electron menü tıklaması renderer'a IPC ile eşzamansız ulaşır: geçmiş değişene kadar yokla (K6'da değişmemesi
    // beklenen durumda süre dolunca sessizce döner; doğrulamayı test yapar).
    menuSettle: { timeoutMs: 1_000, pollMs: 20 },
    // K1: ekle → ≤ 2 karede görünür; bbox içi lit piksel (luma > litLuma) oranları
    frames: { visible: 2 },
    lit: { luma: 32, shape: 0.9, line: 0.6, text: 0.02, glyphMinPixels: 1, cornerMax: 0 },
    // K2: Konum X ArrowRight ×50 (step 0,01) → +0,5 dünya birimi → sanal 1920×1080'de +270 ± 3 px
    position: { key: 'ArrowRight', presses: 50, step: 0.01, deltaWorld: 0.5, virtual: { w: 1920, h: 1080 }, expectPx: 270, tolPx: 3 },
    color: { hex: '#ff0000', rMin: 250, gMax: 5, bMax: 5 },
    text: { input: 'İĞŞ' }, // K2: yazınca lit piksel sayısı değişir
    // K3: geri al → önceki kareyle piksel başı fark ≤ 2/255
    undo: { pixelMax: 2 },
    // K4: sürükleme 30 pointermove → tek geçmiş adımı
    drag: { moves: 30 },
    // K7: LFO 2 Hz → çözülmüş x serisi 2,00 ± 0,10 Hz; bağlı satır dolgusu --sig-lfo
    bind: { hz: 2, hzTol: 0.1, lfoColor: 'rgb(45, 71, 80)', smoothMs: 200, smoothExpect: 0.2, unbindFrames: 1, sourceLabel: 'LFO' },
    // K9: şerit çubuğu ±%5; ses dosyasıyla Bas 5 s'de ≥ 8 kez %50'yi geçer
    strip: { barTol: 0.05, bassPeaksMin: 8, bassThreshold: 0.5, windowMs: 5_000, liveHzMax: 30 },
    // K10: düzen
    layout: {
      viewport: { width: 1440, height: 900 },
      leftPx: 280, rightPx: 360, panelTolPx: 2,
      dragPx: 120, persistTolPx: 1, canvasTolPx: 1, resizeFpsRatioMin: 0.9,
      storageKeyFallback: 'playground.layout', // src/config.js ui.layout.storageKey varsa o kullanılır (T6)
      badSamples: ['{', '{"version":999,"panels":[]}', '{"version":1,"panels":["bilinmeyen"]}', '[]'], // bozuk kayıt → varsayılan
      resizeMs: 3_000,
    },
    // K11: tasarım uyumu (hesaplanmış stil)
    design: {
      controlHeightPx: 28, chipHeightPx: 24, knobPx: 20, panelRadiusPx: 16, // Grafit: --field-h 28, çip 24, --knob 20; panelRadiusPx previewShot kırpma payı (panel 10, pay bilerek 16 kaldı)
      panelBg: 'rgb(29, 28, 26)', appBg: 'rgb(23, 22, 21)', // Grafit --panel #1d1c1a, --bg #171615
      labelFont: 'Atkinson Hyperlegible Next Variable', valueFont: 'Atkinson Hyperlegible Mono',
      fontChecks: ['500 13px "Atkinson Hyperlegible Next Variable"', '500 13px "Atkinson Hyperlegible Mono"'],
      uiFontTr: '13px "Atkinson Hyperlegible Next Variable"', trGlyphs: 'ığşİçöü', topbarH: 44, topbarTol: 1,
    },
    // K15: yüz koruma tam arayüzle
    face: { ratioMax: 0.2 },
    // K16: bütçe
    budget: { uiP95Ms: 1.5, frameRatioMin: 0.9, refreshRatioMin: 0.9, nodes: 20, connections: 10, boundRows: 6, sampleMs: 3_000 },
    // K14: onay diyaloğu
    confirm: { save: 'save', discard: 'discard', cancel: 'cancel' },
  },
  // Nesne operatörleri (line, text) beklentileri. Varsayılanlar src/operators/<id>/config.js ile aynı olmak zorunda
  // değildir: testler ekledikten sonra store'daki parametreleri okur, bölgeyi onlardan kurar (ui.js ribbonRegion).
  objects: {
    names: { shape: 'Şekil', line: 'Çizgi', text: 'Metin' }, // Kütüphane/Outliner görünen adları
    turkishGlyphs: 'ĞÜŞİÖÇ ğüşıöç', // K13: 12 glif hücresi
    turkishGlyphCount: 12,
    missingChar: '\u{1F600}', // atlasta olmayan karakter → tek warn, hata yok
  },

  // F13d simülasyon nesneleri (sivi, reaksiyonDifuzyon, suru, parcacikAlani) e2e'si; ses-bulutu.spec.js içinde adım olarak koşar (ADR-0031)
  sim: {
    ids: ['sivi', 'reaksiyonDifuzyon', 'suru', 'parcacikAlani'],
    timeoutMs: 300_000, // 4 nesne × (ısınma + iniş 8-12 s + fps) birleşik test
    warmFrames: 120,
    smallWarmFrames: 420, // küçük boyuta geçince eski konumdaki parçacıkların ömrü (parcacikAlani omur 6 s = 360 kare) dolsun
 // ekledikten sonra ısınma (GPU compute kurulumu, otonom enjeksiyon)
    litMin: 200, // otonom/varsayılan: yanan piksel (litLevel üstü) tabanı
    samples: 8, sampleGap: 7, // kare-kare değişim ve flaş örneği
    changeMin: 20, // örnekler arası en büyük yanan piksel sayısı farkı (değişiyor)
    maxFlashDelta: 12, // /255: ardışık örnekler arası ortalama parlaklık (luma) farkı üst sınırı (flaş yok)
    decayFrames: { sivi: 480, reaksiyonDifuzyon: 720 }, // ADR: sivi ≤ 8 s, RD ≤ 12 s (60 fps rAF); +%25 pay aşağıda decayStep ile
    decayStep: 60,
    // dikdörtgen dışı siyah sınaması: küçük boyut, kutunun yarı yüksekliği (dünya) ve varsayılan boyut (geri yüklemek için)
    small: { sivi: { boyut: 0.8, half: 0.4, def: 1.6 }, reaksiyonDifuzyon: { boyut: 0.3, half: 0.3, def: 1 }, suru: { boyut: 0.3, half: 0.3, def: 1 }, parcacikAlani: { boyut: 0.3, half: 0.15, def: 2 } },
    rectMarginPx: 10,
    faceTol: 2, // /255: yüz elipsi çekirdeği, nesne varken yokken farkı üst sınırı
    faceIds: ['suru', 'parcacikAlani', 'sivi', 'reaksiyonDifuzyon'],
    fpsFrames: 180, fpsMin: 55, fpsAllMin: 40,
  },
  // F9b-2 Ses görselleştirici e2e'si (docs/phases/F9b2-plan.md K106-K117, E129-E136). Sayılar buradadır, testte sabit yok.
  audioViz: {
    name: 'Ses görselleştirici', // Kütüphane/Outliner görünen adı
    litLevel: 32, // /255: bbox/oran ölçümlerinde "yanıyor" (ui.lit.luma ile aynı)
    beat: { levelMin: 0.2, levelMinAfter: 0.1, maxTries: 40, pollTimeoutMs: 4000 }, // vuruş karesi: okumadan önce ≥ levelMin, sonra ≥ levelMinAfter
    bboxMargin: 8, // px: bbox dışı siyahlık denetiminde halka payı
    wave: { heightRatioMin: 3, maxDiffMin: 32 }, // K109
    bars: { leftRightRatioMin: 3, stopDropMin: 0.7, stopPolls: 60 }, // K110
    circle: { centerTolPx: 2, deviationRatioMin: 2 }, // K111 (merkez tol. sanal 1920 pikseli)
    params: { shift: 0.3, rotationDeg: 90, rotationTol: 0.1, thicknessFactor: 2, thicknessLitMin: 1.6, widthFactor: 2, widthTol: 0.1, shiftTolPx: 2, red: { hex: '#ff0000', rMin: 200, gbMax: 40 }, base: { width: 1, thickness: 0.06 }, opacity: 0.5, opacityTol: 0.12 }, // K112, K113
    face: { y: 0.3, width: 2.4, thickness: 0.5, outsideLitMin: 5000 }, // K114: elipsi (scenes.faceEllipse) kesen kalın dalga/bar
    bind: { range: [0.02, 0.1], litFactorMin: 1.3, returnTol: 0.1, thickness: 0.02 }, // K115 (gain 0: yalnız kalınlık değişir)
    perf: { fpsMin: 55, sampleMs: 6_000, minFrames: 250 }, // K117; minFrames yalnız "örnek boş değil" taban, ölçüt fpsMin
  },
  // F9b-4b görsel maske kaynağı e2e'si (E150-E156, ADR-0027). Disk: sayfa içinde canvas'tan (fikstür yok). Halka/uzak oranları disk yarıçapına göredir.
  imageSource: {
    okMs: 10_000, // varlık 'ok' bekleme
    disk: { size: 512, radius: 0.3 }, // varsayılan alfalı disk (görsel boyutunun oranı)
    image: { height: 1 }, // görsel düğüm yüksekliği (dünya birimi; 2 = ekran)
    ring: { inner: 0.85, outer: 1.2, far: 6 }, // kenar bandı = yarıçapın [0.85, 1.2]x (glow çizgisi ~1.0-1.1 yarıçap); uzak = >= 6x (glow halesi ~4 yarıçapa kadar sıfırdan farklı, ölçüldü)
    farDisk: { x: -1.2 }, // E151: disk sol kenarda, uzak bölge sağ taraf
    avgFrames: 12, // E156: kare gürültüsü (±1-2/255) için ortalama
    bandLumaMin: 40, // /255: halkada en az bu parlaklıkta piksel (pozitif kontrol; ölçümden sonra sabitlenir)
    bandPixelsMin: 200, // halkada yanan piksel sayısı tabanı
    face: { tol: 2, ratioMax: 0.2 }, // /255 yüz elipsi içi tolerans + yüz/gövde oranı
    perf: { fpsMin: 55, lastBuildMsMax: 16, sampleMs: 3_000, big: 4096, imagesMany: 3, effectsMany: 3 }, // E155
  },
  // F9b-3a Düzenle görünümü e2e'si (docs/phases/F9b3-plan.md E137-E144). Piksel/yerleşim sayıları buradadır; uygulama sayıları (padPx,
  // minDragPx, grid) src/config.js ui.edit'ten okunur, testte yinelenmez.
  edit: {
    faceTol: 2, // /255: yüz elipsi içi Düzenle önizlemesi = Çıktı önizlemesi
    worldTol: 0.01, // sürükleme sonrası konum ± (dünya birimi)
    drag: { dxPx: 150, dyPx: 60, moves: 12, belowMinPx: 2, second: { dxPx: -90, dyPx: 40 } },
    shapeA: { x: -0.3, y: 0.2 }, // taşınan şekil (varsayılan 0,5 × 0,5)
    far: { x: 0.9, y: -0.6 }, // sahnenin boş köşesi (nesne yok)
    perf: { moves: 200, fpsMin: 55, setParamsPerFrameMax: 1, idleSampleMs: 3_000 }, // K143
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
  },
  // F8 beden efektleri e2e'si (T12; plan §3 K1/K2/K13-K15/K23/K24, E86-E101). F2 baseline'ları legacy/app/test/baselines'tan OKUNUR.
  body: {
    effects: ['gommage', 'silhouetteGlow', 'neonGlitch', 'hologram', 'cyberScan'],
    // K1 sahneleri (legacy signatures.spec.js ile aynı parametreler; düz anahtar)
    scenes: {
      gommageBody: { operator: 'gommage', params: { density: 0, bodyLight: 1, 'cont.pitting': 0, 'fx.breathAmp': 0 } },
      gommageParticles: { operator: 'gommage', params: {} },
      glow: { operator: 'silhouetteGlow', params: { breath: 0 } },
    },
    tol: { bodyRgb: 3, glowRgb: 2 }, // K1 (baseline dosyasındaki tolerans öncelikli; bunlar alt sınır sözleşmesi)
    torsoPatch: 0.1, // gövde yaması kenarı (normalize)
    torsoLumaMin: 32, // /255: gövde yaması en az (test boş geçmesin; efekt başına)
    litPixelsMin: 200, // K2/K24 pozitif kontrol: gövde kutusunda yanan (> litLevel) en az bu kadar piksel
    faceCoreScale: 0.8,
    faceRatioMax: 0.2, // K2 bloom kapalı
    faceRatioBloomMax: 0.25, // K2 bloom açık
    faceRatioFallbackMax: 0.3, // K5: yedek elips, yüz bölgesi / gövde
    // K2 A/B (hologram, cyberScan): kısma ≥ %85 hedef, ≥ 0,80 kabul; N kare ortalaması; B = elips uzak köşede (dünya birimi)
    abEffects: ['hologram', 'cyberScan'], dimMin: 0.8, abFrames: 20, abFar: { cx: 1.5, cy: -0.8 },
    handShapeTol: 0.05, // K7: shape.x ← hand.x eşleme tutarlılığı (çözülmüş değer)
  },

  // F8 vision e2e'si (docs/phases/F8-plan.md T15a, K3/K7/K8/K18). Fikstürler scripts/make-vision-fixtures.mjs ile üretilir
  // (indirilen fotoğraf, gitignore'lu). Sahte kamera: --use-file-for-fake-video-capture=<.mjpeg> (helpers/vision.js).
  vision: {
    dir: 'test/fixtures/generated/vision',
    fixtures: { body: 'body.mjpeg', hand: 'hand.mjpeg' }, // body: K3/K8 (male_full_height_hands), hand: K7 (victory)
    size: { width: 1280, height: 720 }, // letterbox; camera config'i ile aynı
    // true: fikstür üretilemezse global-setup durur (K18). T12 vision senaryoları gelince true yapılır; o zamana dek uyarır.
    strict: true,
    fakeCameraFlags: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], // Chromium: izin istemi yok
    fileFlag: '--use-file-for-fake-video-capture',
    // Sinyal gelene dek bekleme ve kararlılık (K7: present ≤ 5 s, 2 s boyunca σ ≤ 0,02; K3: faceEllipse ≤ 5 s)
    waits: { presentMs: 5_000, stableMs: 2_000, pollMs: 100 },
    thresholds: { handSigmaMax: 0.02, poseSpreadMin: 0.3, faceLitMax: 0.25 }, // faceLitMax ilk ölçümle kesinleşir (K3)
    // body.mjpeg (male_full_height_hands.jpg 638x1000, 1280x720'e ortalı) üzerinde bölgeler (kamera uv, v aşağı; elle ölçüldü)
    bodyFixture: {
      faceRegion: { x0: 0.44, x1: 0.57, y0: 0.06, y1: 0.26 }, // yüz elipsi merkezi buraya düşmeli (K3)
      torsoRef: { cx: 0.5, cy: 0.42, w: 0.04, h: 0.08 }, // gövde referans yaması (siyah kazak: ışık altında; maskeli gövde)
    },
    // K17 ölçümleri: Chromium ve Electron; oran ve ms eşikleri (Apple GPU; RTX 5070 kullanıcı kontrolü)
    budget: { fpsRatioMin: 0.85, segP50MaxMs: 15, poseHandP95MaxMs: 12, sampleMs: 3_000, warmupMs: 1_500 },
  },

  // F21 ölçüm koşucusu (docs/phases/F21-plan.md L2; `npm run olcum:vision`, test:e2e paketine GİRMEZ). Eşik yok, yalnız ölçüm süreleri.
  perf: {
    warmupMs: 2_000, // kamera + ilk maske geldikten sonra ek ısınma
    measureMs: 10_000, // ölçüm penceresi
    readyMs: 20_000, // kameranın ilk vision sonucunu vermesi için üst sınır
    testTimeoutMs: 90_000,
    scenarios: [
      { id: 'S0', label: 'boş sahne, kamera açık', operator: null },
      { id: 'S1', label: 'neonGlitch', operator: 'neonGlitch' },
    ],
    outDir: 'test/perf/results', // gitignore'lu; dosya adı F21_LABEL (varsayılan 'once')
    defaultLabel: 'once',
  },

  // F6b varlıklı nesneler e2e'si (docs/phases/F6b-plan.md §2 K21-K38, E72-E85). Fikstür üretimi:
  // scripts/make-asset-fixtures.mjs (üretilenler gitignore'lu, depodakiler KAYNAK.md'li). Eşikler plan §2'den; testte sabit yok.
  assets: {
    dirs: {
      generated: 'test/fixtures/generated/assets', // global-setup yoksa üretir (deterministik, bağımlılıksız)
      stored: 'test/fixtures/assets', // git'te (ffmpeg + gltf-transform ile `--regen`; normal koşuda üretilmez)
      kaynak: 'test/fixtures/assets/KAYNAK.md',
    },
    // Fikstür adları (script ve global-setup bunu okur). mime: setInputFiles/DataTransfer için.
    generated: {
      'dort-renk.png': 'image/png',
      'beyaz.png': 'image/png',
      'genis.png': 'image/png',
      'kutu.glb': 'model/gltf-binary',
      'dis-uri.glb': 'model/gltf-binary',
      'v1.glb': 'model/gltf-binary',
      'sahte-svg.png': 'image/png',
      'sahte.gif': 'image/gif',
      'avif.mp4': 'video/mp4',
      'kutu.gltf': 'model/gltf+json',
      'bozuk.mp4': 'video/mp4',
      'bozuk.png': 'image/png',
      'bozuk.glb': 'model/gltf-binary',
      'eski-v1.studyo': 'application/json',
      'eksik-varlik.studyo': 'application/json',
    },
    stored: {
      'hareket.webm': 'video/webm',
      'hareket-720p.webm': 'video/webm',
      'hareket.mp4': 'video/mp4',
      'kare.jpg': 'image/jpeg',
      'kare.webp': 'image/webp',
      'kutu-draco.glb': 'model/gltf-binary',
      'kutu-meshopt.glb': 'model/gltf-binary',
    },
    storedMaxBytes: 1_500_000, // depodaki ikili fikstürlerin toplamı (plan §6: ≤ 1,5 MB)
    regen: {
      gltfTransform: '4.5.1', // npx -y @gltf-transform/cli@<sürüm> (yalnız --regen; package.json'a girmez)
      ffmpeg: 'ffmpeg', // PATH'te; FFMPEG ortam değişkeniyle ezilir (macOS: /opt/homebrew/bin/ffmpeg)
      ffprobe: 'ffprobe', // FFPROBE ortam değişkeniyle ezilir
    },

    // Fikstür içerikleri (script üretir, testler ölçüt olarak okur)
    fixtures: {
      // dort-renk.png: 256×128, çeyrekler (xn,yn = görüntü içinde normalize merkez, satır 0 üst)
      dortRenk: {
        width: 256, height: 128,
        quadrants: [
          { name: 'kırmızı', rgb: [255, 0, 0], at: [0.25, 0.25] },
          { name: 'yeşil', rgb: [0, 255, 0], at: [0.75, 0.25] },
          { name: 'mavi', rgb: [0, 0, 255], at: [0.25, 0.75] },
          { name: 'beyaz', rgb: [255, 255, 255], at: [0.75, 0.75] },
        ],
      },
      beyaz: { width: 512, height: 512 },
      genis: { width: 8193, height: 2 }, // config assets.image.maxDimension (8192) + 1
      // kutu.glb: eksenleri farklı kutu (x × y × z, GLB birimi). Küp DEĞİL: Y ekseninde 90° dönüş siluet ve yüz ışığını
      // değiştirsin (K24 "Dönüş Y"); küpte simetri farkı yok eder. materyal: beyaz taban + düşük yayılım.
      kutu: { size: [1, 0.6, 0.4], baseColor: [1, 1, 1, 1], emissive: [0.08, 0.08, 0.08], metallic: 0, roughness: 0.8 },
      // WebM/MP4: kayan beyaz çubuk (saniyede yarım genişlik → tam turda başa döner) + zemin tonu 360° döner (2 s'de
      // tam tur, döngüde süreksiz değil). Her `keyframeEvery` karede anahtar kare (arama testi).
      hareket: { width: 320, height: 180, seconds: 2, fps: 30, keyframeEvery: 15, bgHex: 'c03030', barWidth: 40, kbps: 300 },
      hareket720: { width: 1280, height: 720, seconds: 4, fps: 30, keyframeEvery: 15, bgHex: 'c03030', barWidth: 160, kbps: 150 },
      bozukSeed: 20261201, // bozuk.* dosyalarındaki sözde rastgele baytlar (mulberry32)
      eksikAd: 'kumsal.png', // eksik-varlik.studyo'daki künye adı
      v1Created: '2026-11-01T10:00:00.000Z', // eski-v1/eksik-varlik meta.created (sabit: deterministik bayt)
    },

    // E80/E81: depo düzeni (electron/config.js assets.dir/tempDir ile aynı olmalı; T11b)
    depot: { dir: 'varliklar', tempDir: '.gecici', idPattern: '^[0-9a-f]{64}$' },
    protocol: { scheme: 'varlik', host: 'depo', rangeStart: 100, rangeEnd: 199, badIds: ['A'.repeat(64), 'a'.repeat(63), '..%2f..%2fx', '../x'] },

    // UI/ARIA seçici sözleşmesi (plan §1.2 S6; T13a ↔ T13b ↔ T15b). Metin değişirse yalnız burası.
    ui: {
      chooseLabel: (label) => `${label}: dosya seç`, // Inspector satırı düğmesi aria-label
      chooseText: 'Dosya seç…',
      rowSelector: '.asset-row',
      progress: { role: 'progressbar' },
      statusRole: 'status',
      dropZone: { role: 'region', name: 'Dosya bırakma alanı' },
      dropInput: 'input[type=file][data-asset-drop-input]',
      dropOverClass: 'drop-zone--over',
      dropBusyClass: 'drop-zone--busy',
      dropTitle: 'Dosya bırak ya da seç',
      inputSelector: (key) => `input[type=file][data-asset-input="${key}"]`,
      stateAttr: 'data-asset-state', // satırda: empty|loading|ok|missing|error; Outliner'da: missing|error
      outlinerWarn: '.outliner-warn',
      missingText: (name) => `Eksik: ${name}`,
      notifyMissing: (name, size) => `Eksik varlık: ${name} (${size})`,
      names: { image: 'Görsel', video: 'Video', model: '3D model' }, // Kütüphane/Outliner görünen adları (config.assets.kindLabels)
      operators: { image: 'image', video: 'video', model: 'model' },
      gltfMessage: 'GLB olarak dışa aktarın', // kutu.gltf reddi (K29)
    },

    // Eşikler (plan §2; sayılar testte yazılmaz)
    thresholds: {
      framesAfterImport: 3, // K21: içe aktarma çözüldükten sonra ≤ 3 kare
      placeholderFrames: 2, // K21: ekle → ≤ 2 karede yer tutucu
      placeholderInset: 10, // K21: yer tutucu iç ölçümü, çerçeveden px içeri
      colorTol: 8, // K21: çeyrek merkez renkleri ±/255
      undoPixelMax: 2, // K25: geri al/yinele kare farkı /255
      positionKey: 'ArrowRight', positionPresses: 50, positionExpectPx: 270, positionTolPx: 3, // K24
      heightFrom: 1, heightTo: 0.5, heightTolRatio: 0.03, // K24 (Görsel "Yükseklik")
      modelRotateYDeg: 90, modelRotateDiffMin: 4, // K24 (/255 ortalama fark)
      video: {
        visibleMs: 1500, litRatioMin: 0.2, // K22
        frameGapMs: 200, frameDiffMin: 2, // K22: iki kare ortalama mutlak fark /255
        loopWindowMs: 3000, // K22: currentTime en az bir kez azalır
        speedFast: 2, speedTol: 0.2, speedWindowMs: 1000, // K22: Hız 2 → ilerleme 2,0 ± 0,2
        pausedWindowMs: 500, pausedDiffMax: 1, // K22: Hız 0
        seekTo: 1.0, seekMs: 500, // K35 (E82: T10b: Playwright Chromium 159'da da MP4 canPlayType 'probably' → iki projede koşar)
      },
      model: { okMs: 3000, litRatioMin: 0.3, meanLumaMin: 0.05 }, // K23 (luma 0..1)
      import128Ms: 1_000, // K38: T10b spike: sentetik Blob ile 128 MB ~231 ms; gerçek dosya (setInputFiles) daha yavaş olacağından 1000 ms
      import128Bytes: 128 * 1024 * 1024,
      notifyP95Ms: 100, // K38: içe aktarma sırasında studioHost.notify gidiş-dönüş p95
      drop: { visibleMs: 3000, maxDropFiles: 8 }, // K37 (maxDropFiles = src/config.js ui.assets.maxDropFiles)
      oversizeImageBytes: 65_000_000, // K29: görsel sınırını (64 MB) aşan sentetik PNG başlıklı File
      ok: { timeoutMs: 3000 }, // K23/K37: `ok` durumuna ulaşma üst sınırı
    },
  },
  // F8b2 (T33): Kurulum sihirbazı ve Tetikle/Sıfırla e2e (E105, E108, E109 F8b2 kısmı). Sayılar uygulama sözleşmesi değil, test beklentisi.
  setup: {
    steps: ['kamera', 'projektor', 'kalibrasyon'], // K45: tam 3 adım, bu sırada
    forbiddenText: [/Ses girişi/i, /İnce ayar/i, /Gecikme/i, /içe aktar/i, /dışa aktar/i], // K45: DOM'da yok
    cameraRunningMs: 5_000, // K46
    scale: 0.5, offset: 0.25, // K48 bilinen dönüşüm (E96 ile aynı)
    previewLitMin: 1, // K46: önizleme canvas'ında en az bu kadar yanık piksel
    phaseMs: 3_000, // K53/K54 evre değişimi bekleme
    storageKey: 'studyo.kurulum',
  },
  // F10a1 çıktı efekti e2e'si (docs/phases/F10-plan.md K180-K199, E157-E164). Sayılar test beklentisi, uygulama sözleşmesi değil.
  fx: {
    lowIsStrong: ['threshold'], // uç parametre: bu anahtarlar alt sınırda, diğerleri üst sınırda (ADR-0031: fx listesi manifestten okunur)
    // Uç parametre geçersiz kılma: ascii/piksel 64 px hücre merkezi 0.12 genişlikli smallBright'ı ıskalar; gradyanHarita
    // ranges.position dört parametrenin (position1..4) ortak aralığı, parametre değil (undefined = uç nesneden çıkar);
    // kenarFx 'kenar' modu düz sahnede kenar bulmaz (çıktı 0): 'ust' hem pozitif kontrolü yakar hem yüze ışık ekleme sınamasını sertleştirir.
    extremeOverride: { palet: { count: 5, eslestir: true, mix: 1, c1: '#102040' } /* F15c3 K15/K16 (count 5: beyaz girdi son durağa #f5f5ff eşlenir; 8'de son durak koyu dolgu pozitif kontrolü bozar): eşleme kapıda kapalı varsayılır, halka ancak açıkken zincire girer */, asciiFx: { granularity: 32 }, pikselFx: { cell: 32, cellY: 32 }, gradyanHaritaFx: { position: undefined }, kenarFx: { mode: 'ust' }, kaleydoskopFx: { yakinlik: 1, merkezX: 0.5, merkezY: 0.5 }, kotuTvFx: { yatayKayma: 0, dikKayma: 0 }, aynaFx: { merkezX: 0.5, merkezY: 0.5 }, crtFx: { egrilik: 0.25, maskeSiddet: 0 } /* maske çıktı pikseli uzayında: önizleme ≠ projektör çözünürlüğü (K191) */, lensBozulmaFx: { k1: 0.6, zoom: 1, merkezX: 0.5, merkezY: 0.5 }, dilimFx: { kayma: 0.3 }, dalgaFx: { merkezX: 0.5, merkezY: 0.5 }, sokDalgasiFx: { merkezX: 0.5, merkezY: 0.5, yaricap: 0.1 }, kromatikFx: { x: 0.5, y: 0.5 }, zoomGeriBeslemeFx: { donme: 0, kaydirX: 0, kaydirY: 0 }, kuyrukluYildizFx: { uzaklik: 0 }, rgbIzFx: { kaydirX: 0, kaydirY: 0 }, slitScanFx: { sonum: 0.5 } /* F13c: kayma/dönme izi halo-uzak bölgeye taşır */ },
    smallBright: { form: 'rect', x: 0, y: 0, width: 0.12, height: 0.12, color: '#ffffff' }, // K189/K197: tek küçük parlak nesne
    bloomStrong: { strength: 3, radius: 1, threshold: 0 }, // K197: belirgin eklenen ışık
    addedLightMin: 1.05, // K197: Bloom açıkken toplam çıktı ışığı (sRGB) / kapalı ≥ bu oran
    orderThreshold: 0.5, // K183 sıra testi: Bloom eşiği (öteleme-değişmez işlemler değişmeli olduğundan eşik doğrusalsızlığı gerekir)
    orderDiffMin: 1, // K183: A→B ile B→A farkı > 1/255
    faceTol: 2, // K190: yüz elipsi çekirdeğinde fx açık/kapalı fark ≤ 2/255
    previewTol: 2, // K191: fx açıkken önizleme-projektör hücre farkının fx'siz tabana göre değişimi (/255)
    previewCells: { cols: 8, rows: 4 },
    rgbSeparationPx: 1, // K197
    settleFrames: 6, // fx eklenip çıktı oturana dek
    feedbackBlackFrames: 120, // K4 (F13c): sonum 0,98 → 60 Hz'de ≈ 73, 120 Hz'de ≈ 98 kare (sönüm süreye, blackFloor kareye bağlı)
    iz: { frames: 30 }, // K188/K189: geri beslemeli fx'in birikmesi için bekleme
    lfo: { rate: 2, samples: 24, minDistinct: 4, strength: { min: 0, max: 3 } }, // K182/K185
    perf: { fpsMin: 55, sampleMs: 4_000, fxMsBudget: 4 }, // K199
    names: { fxGroup: 'Çıktı efektleri', objects: 'Sahne nesneleri' },
  },
};
