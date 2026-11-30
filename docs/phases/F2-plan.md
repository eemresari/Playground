# F2 planı: Test altyapısı + mevcut uygulamanın güvenlik ağı

- **Dal:** `faz/02-test-altyapisi` (main'den)
- **Dayandığı kararlar:** ADR-0004 (F2'de `app/` için regresyon testleri, F8 taşımasının referansı), ADR-0005 (three
  0.181.x), ADR-0006 (siyah zemin, yüz koruma, çevrimdışı, sayılar config'te), ADR-0009 (macOS + Windows, Node
  script'leri), ADR-0010 (faz kapısı), ADR-0012 (kütüphane adayları), **ADR-0013 (Önerildi, bu planla açıldı)**.
- **Hedef (ROADMAP):** Vitest ile saf modül testleri; Playwright ile headless Chromium'da WebGPU, sahte kamera,
  `?testmask=1`; baseline: konsol hatasız açılış, projektör çıktısı saf siyah zemin, gommage ve Silüet Işığı piksel
  imzaları, yüz elipsinde ışık kısık. **Kabul:** `npm test` ve `npm run test:e2e` yeşil.
- **UI işi yok.** Yeni ekran yok, ADR-0011 tasarım referansı gerekmiyor.

---

## 0. Mevcut durum (okunarak tespit edildi)

| Konu | Bulgu | Kaynak |
|---|---|---|
| `?testmask=1` | `Engine.init` içinde `new URLSearchParams(location.search).has('testmask')`. Varsa `store.fillTestMask(cam.width, cam.height)` bir kez çağrılır: `config.mask.testShape`'ten baş dairesi (`headR 0.1`, `headY 0.22`) + gövde elipsi (`torsoRx 0.2`, `torsoRy 0.42`, `torsoY 0.72`), ikili (0/1) maske, kamera çözünürlüğünde. Sonra `#segmentFrame` erken döner: segmentasyon ve **yüz takibi hiç çalışmaz**. Kamera yine açılır (`cam.start()`), modeller yine yüklenir. | `app/src/engine/engine.js` (init, `#segmentFrame`), `app/src/input/maskStore.js` `fillTestMask`, `app/src/config.js` `mask.testShape` |
| Yüz koruma + testmask | `testmask` modunda `face.face.valid` hiç `true` olmaz → `U.faceDim = 0`. Yani bugün yüz koruma testmask ile **test edilemez**. Test kancası gerekiyor (T2). | `engine.js` `#updateFace` |
| Diğer URL parametreleri | `?model=`, `?delegate=GPU|CPU`, `?video=<url>` (webcam yerine dosya, `config.camera.videoParam`). | `engine.js`, `segmenter.js`, `camera.js` |
| Test API'si | `window.gommage = { engine, scene, ui, layer, verifyNoise }` yalnız `import.meta.env.DEV` iken (Vite dev server). | `app/src/main.js` |
| Projektör çıktısı | Kontrol arayüzündeki "Çıktı penceresi" düğmesi `window.open('./output.html', 'gommage-output', 'popup,width=1280,height=720')` açar; motor bu popup'taki `#out` canvas'ına çizer. Bağlanınca `body.connected` ile durum yazısı gizlenir. | `outputWindow.js`, `public/output.html`, `ui/app.js:91` |
| Kalibrasyon yokken | `H = IDENTITY` → `maskUV = projUV`. Sentetik silüet, projektör çıktısında normalize koordinatlarda aynı yerde görünür. | `calibration.js`, `engine.js` `#projParts` |
| Sahne kaydı | `localStorage['gommage.scene']` (v3: `platform`, `face`, `postfx`, `layers[{id, enabled, opacity, params}]`). Varsayılan katman `['gommage']`. Test, sayfa açılmadan bu anahtarı yazarak sahneyi kurabilir; **uygulama kodu değişmez**. | `engine/scene.js`, `config.scene` |
| Rastgelelik | `Math.random`: gommage (`bodyMaterial` seed'leri, `particles`, `edgeSampler`), `_cyber/glitch`, `outputWindow` token. Test, `addInitScript` ile `Math.random`'u tohumlu PRNG ile değiştirebilir; **uygulama kodu değişmez**. | grep |
| WebGL'e sessiz düşüş | three 0.181.2 `WebGPURenderer`, WebGPU başlatılamazsa `WebGLBackend`'e düşer (`node_modules/three/src/renderers/webgpu/WebGPURenderer.js:58-68`). `navigator.gpu` varsa uygulama hata vermez → headless'ta WebGL ile koşup "geçti" sanma riski. Kontrol: `renderer.backend.isWebGPUBackend === true` (`WebGPUBackend.js:63`, doğrulandı). | three kaynak |
| Modeller | `public/models/*.tflite|*.task` gitignore'da, şu an **yok** (yalnız `petal.glb`). `seg.load` modeli bulamazsa `main()` → `console.error`. e2e öncesi `npm run fetch-models` (bir kez internet) gerekir. | `app/.gitignore`, `scripts/fetch-models.mjs` |
| Dev server | `vite.config.js`: `server.open: true`; `dev` script'i `vite --host` (LAN'a açar). e2e kendi komutunu kullanmalı. | `app/vite.config.js`, `app/package.json` |
| Ortam | Node 26.13.1, npm 11.20, three 0.181.2, vite 7.3.8, Google Chrome kurulu, `ms-playwright` önbelleği yok, ffmpeg var (kullanılmayacak, ADR-0009). | yerel komutlar |
| Saf modüller | `calib/homography.js` (bağımlılıksız), `engine/params.js` (bağımlılıksız), `effects/gommage/sequencer.js` (bağımlılıksız), `input/maskStore.js` + `engine/distanceField.js` (`three/webgpu` `DataTexture` import eder), `input/faceTracker.js` (`@mediapipe/tasks-vision` import eder, `update/contains` saf matematik), `engine/scene.js` (config + params; motor taklidiyle), `calib/calibration.js` (localStorage). | kaynak |

**Bulgu (kullanıcıya sorulacak, F2'de düzeltilmez):** `scene.js` `FACE_KEYS` içinde `dim` var ve panel aralığı
`faceDim: [0, 1]`. Kaydedilmiş bir sahne `face.dim = 0` taşıyabilir; bu, `enabled` kaydedilmese de yüz korumayı
fiilen kapatır. ADR-0006 madde 1'in ruhuna aykırı olabilir. Öneri: F8'de platform katmanına alt sınır (ör. `dim ≥ x`)
ya da ayrı ADR. F2'de yalnız `enabled`'ın kaydedilmediği test edilir; `dim` davranışı rapora "açık soru" olarak girer.

---

## 1. Görevler

Paralellik: **T1 ∥ T2** → **T3 ∥ T4** → **T5** → **T6** → T7. (T3 yalnız T1'e, T4 yalnız T1'e bağlı.)

### T1 · Test iskeleti ve bağımlılıklar · `studio-dev` · paralel (T2 ile)
- **Amaç:** `npm test` ve `npm run test:e2e` komutlarını kurmak, iki platformda çalışan Node tabanlı hazırlık.
- **Dosyalar:**
  - `app/package.json`: devDependencies tam sürümle sabit (`--save-exact`): `vitest`, `@playwright/test`, `pngjs`
    (sürümler §4'te, kurulumda doğrulanacak). Script'ler:
    `"test": "vitest run"`, `"test:watch": "vitest"`, `"test:e2e": "playwright test"`,
    `"test:e2e:update": "playwright test --update-snapshots"` (bayrağın bizim JSON baseline'ımıza nasıl
    aktarılacağı T5'te `testInfo.config.updateSnapshots` ile; değerleri **doğrulanacak**).
  - `app/vite.config.js`: `test: { include: ['test/unit/**/*.test.js'], environment: 'node' }` (Vitest aynı Vite
    çözümlemesini kullanır: `import.meta.glob`, `?raw`). `server.open` dokunulmaz (bkz. T1 not).
  - `app/playwright.config.js`: `testDir: 'test/e2e'`, `workers: 1` (tek GPU, ölçüm tutarlılığı), `retries: 0`,
    `webServer: { command: 'npx vite --port <e2e.config.port> --strictPort', env: { BROWSER: 'none' }, reuseExistingServer: false }`,
    `use.viewport 1280×720`, `use.permissions ['camera']`, Chromium launch argümanları `e2e.config.js`'ten,
    `globalSetup: 'test/e2e/global-setup.js'`, çıktı `test-results/`.
  - `app/test/e2e/e2e.config.js`: **tüm test sayıları** (port, zaman aşımları, bekleme süreleri, eşikler, toleranslar,
    bölge tanımları, seed). ADR-0006 madde 5 (sayılar config'te) testlere de uygulanır.
  - `app/test/e2e/global-setup.js`: (1) `public/models/selfie_segmenter.tflite` ve `pose_landmarker_lite.task` var mı;
    yoksa "önce `npm run fetch-models`" mesajıyla düş (test sırasında indirme yok). (2) Sahte video yoksa üret
    (`scripts/make-fake-video.mjs`'i içe aktararak). (3) Playwright Chromium kurulu değilse "`npx playwright install
    chromium`" mesajıyla düş.
  - `app/scripts/make-fake-video.mjs`: bağımlılıksız Node script'i, deterministik `.y4m` (I420) üretir:
    640×360, 30 kare, 30 fps, gri zemin + açık gri silüet (aynı `config.mask.testShape` biçimi), sabit desen.
    Çıktı `app/test/fixtures/generated/fake-camera.y4m` (gitignore). Boyut ≈ 10 MB, repoya girmez.
  - `app/.gitignore`: `test-results/`, `playwright-report/`, `test/fixtures/generated/`.
- **Not:** `BROWSER=none` ile Vite'ın tarayıcı açmaması **doğrulanacak**. Çalışmazsa tek değişiklik:
  `vite.config.js` → `open: !process.env.STUDIO_E2E` ve webServer `env: { STUDIO_E2E: '1' }`.
- **Kabul:** `npm test` boş test kümesinde bile 0 ile çıkar (ya da T3 sonrası). `npx playwright test --list` hata
  vermez. `package.json` script'lerinde `rm`, `cp`, `export`, `set X=`, `.sh`, `.bat` yok (U-SCR testi).

### T2 · Test kancası: testmask modunda sentetik yüz elipsi · `studio-dev` · paralel (T1 ile)
- **Amaç:** Yüz koruma piksel testini mümkün kılmak. Kanca yüz korumayı **kapatmaz**, ona yalnız girdi verir;
  kısma yine platformda (`#projParts` faceK, postfx yeniden kısma) yapılır. Geliştirmede `?testmask=1` ile yüz
  korumayı görmek de mümkün olur.
- **Dosyalar ve değişiklik (≈15 satır):**
  - `app/src/config.js`: `mask.testShape.face: true` (testmask yüz elipsi de üretsin mi).
  - `app/src/input/faceTracker.js`: `setTest(shape)` → `face = { valid: true, cx: 0.5, cy: shape.headY,
    rx: shape.headR * config.face.scaleX, ry: rx * config.face.aspectY, strength: 1 }`. Birimler mevcut sözleşmeyle
    aynı (rx/ry kare yüksekliği biriminde, en-boy düzeltilmiş; `testShape` de bu birimde).
  - `app/src/engine/engine.js` (init): `if (this.#testMask) { store.fillTestMask(...); if (config.mask.testShape.face) this.face.setTest(config.mask.testShape); }`.
    `#segmentFrame` testmask'te erken döndüğü için elips sabit kalır (hold/fade çalışmaz).
- **Kabul:** `?testmask=1` ile `window.gommage.engine.face.face.valid === true` ve `engine.U.faceDim.value ===
  config.face.dim` (e2e E7 öncesi ön koşul). U-FACE-SYN birim testi. Başka davranış değişmez (E1–E6 yeşil).

### T3 · Birim testleri (Vitest) · `test-engineer` · T1'den sonra, T4 ile paralel
- **Amaç:** Taşınacak saf modüllerin (ADR-0004 tablosu) davranışını sabitlemek. Ayrıntı §3.1.
- **Dosyalar:** `app/test/unit/*.test.js`. Uygulama koduna dokunmaz.
- **Kurallar:** Rastgelelik için testte tohumlu PRNG; zaman için `vi.useFakeTimers()` ya da `performance.now`
  taklidi (Vitest fake timer'ının `performance`'ı kapsayıp kapsamadığı **doğrulanacak**); `localStorage` için
  `vi.stubGlobal` (jsdom/happy-dom eklenmez). `three/webgpu` Node'da içe aktarılamazsa `vi.mock('three/webgpu')`
  ile `DataTexture` taklidi (**doğrulanacak**). `@mediapipe/tasks-vision` her durumda `vi.mock`.

### T4 · Headless WebGPU denemesi (spike) · `e2e-verifier` · T1'den sonra, T3 ile paralel
- **Amaç:** macOS'ta headless Chromium'da gerçek WebGPU (Metal) adaptörü alınabiliyor mu; hangi başlatma biçimi.
  Bu, ADR-0012'deki "uygulama içinde dene" adımının test araçları için karşılığıdır.
- **Denenecekler (sırayla, ilk geçende dur):**
  1. Playwright Chromium, yeni headless (`channel: 'chromium'`; Playwright'ın varsayılan headless shell'i GPU'suz
     olabilir, **doğrulanacak**), bayraklar: `--enable-unsafe-webgpu`, `--ignore-gpu-blocklist`.
  2. Aynısı + `--use-angle=metal` / `--enable-gpu`.
  3. Sistem Chrome'u (`channel: 'chrome'`) headless.
  4. **B planı:** headed Chromium (`headless: false`, pencere ekran dışına `--window-position`), yalnız macOS
     geliştirme makinesinde.
  5. **C planı:** yazılımsal WebGPU (SwiftShader; bayrak adı `--use-webgpu-adapter=swiftshader` /
     `--enable-unsafe-swiftshader`, **doğrulanacak**). Piksel değerleri Metal'den farklı olabilir; baseline ayrı.
- **Ölçüt:** Sayfada `navigator.gpu.requestAdapter()` null değil, adapter bilgisi (vendor/architecture) loglanır,
  uygulamada `engine.renderer.backend.isWebGPUBackend === true`, popup ekran görüntüsünde canvas içeriği görünür
  (siyah olmayan en az bir piksel, testmask + Silüet Işığı ile).
- **Çıktı:** Seçilen yapılandırma `e2e.config.js`'e ve ADR-0013 "Doğrulananlar"a; denenen her seçeneğin sonucu faz
  raporuna. Ekran görüntüsü okuma yolu da burada seçilir: birincil popup `screenshot` (PNG → `pngjs`); WebGPU canvas
  headless ekran görüntüsünde boş gelirse yedek: `renderer.readRenderTargetPixelsAsync` ile son çıktı dokusu
  (`postfx.texture` ya da `rt`; HalfFloat dönüş tipi ve lineer→sRGB dönüşümü **doğrulanacak**).

### T5 · e2e yardımcıları · `e2e-verifier` · T4'ten sonra
- **Dosyalar:** `app/test/e2e/helpers/`
  - `launch.js`: sayfa + popup açma (sayfa fabrikası soyut: F3'te Electron'a takılacak), sahte kamera argümanları:
    `--use-fake-ui-for-media-stream`, `--use-fake-device-for-media-stream`,
    `--use-file-for-fake-video-capture=<mutlak yol, path.resolve>`, `--autoplay-policy=no-user-gesture-required`.
  - `console.js`: `console.error` + `pageerror` + popup'taki hatalar toplanır. İzin listesi `e2e.config.js`'te,
    varsayılan **boş**; her girdi gerekçe yorumuyla.
  - `seed.js`: `addInitScript` → `Math.random` yerine mulberry32(`e2e.config.seed`); sahne JSON'unu
    `localStorage['gommage.scene']`'e yazan yardımcı (`sceneWith({ layers, postfx, platform })`).
  - `ready.js`: `waitForFunction(() => window.gommage && engine.layers.list.length === n && engine.stats.fps > 0)`;
    popup için "Çıktı penceresi" düğmesine tık → `page.waitForEvent('popup')` → `engine.output.connected`.
  - `pixels.js`: PNG çöz (`pngjs`), normalize bölge (dikdörtgen/elips/yatay çizgi) → ortalama RGB, ortalama luma
    (Rec.709 sRGB değerleri üzerinde), maksimum kanal, eşik üstü piksel sayısı. Bölgeler `config.mask.testShape` ve
    `config.face`'ten hesaplanır (`app/src/config.js` Node'da doğrudan içe aktarılır).
  - `baseline.js`: `app/test/baselines/<ad>.json` okur/yazar. Normal koşuda baseline yoksa **düşer** (sessizce
    yazmaz). `test:e2e:update` ile yazar; dosyaya `commit` (git HEAD), `tarih`, `platform`, `tarayıcı sürümü`,
    `adapter`, `url`, `sahne`, `seed`, `değerler`, `tolerans` girer.
- **Satır yönü:** PNG'de satır 0 = üst; `readRenderTargetPixelsAsync` yedeğinde satır 0 = üst (PLAN-v1 Faz 3 notu)
  bir testle sabitlenir (E2b).

### T6 · e2e senaryoları + baseline üretimi · `e2e-verifier` · T2 ve T5'ten sonra
- **Dosyalar:** `app/test/e2e/smoke.spec.js`, `black.spec.js`, `face.spec.js`, `signatures.spec.js`,
  `app/test/baselines/*.json`. Ayrıntı §3.2.
- Baseline'lar ilk kez `npm run test:e2e:update` ile, **5 tekrar** koşulup varyans ölçülerek üretilir; tolerans
  §2'deki kurala göre yazılır. Sonra `npm run test:e2e` 3 kez art arda yeşil olmalı (kararsızlık testi).

### T7 · Belgeler · ana oturum (küçük iş)
- `.claude/skills/test-studio/SKILL.md`: "(F2)" işaretleri gerçek komut/yol/bayrakla değiştirilir, seçilen headless
  yapılandırması ve baseline güncelleme tarifi.
- `CLAUDE.md` "Komutlar": `npm test`, `npm run test:e2e`, `npm run test:e2e:update`, `npx playwright install chromium`.
- `docs/libraries/CATALOG.md`: vitest, @playwright/test, pngjs → `kullanılıyor` (dev), sürüm ve lisans.
- `app/THIRD_PARTY.md`: yalnız dağıtıma giren kod listelenir; dev bağımlılıkları eklenmez (değişiklik yok).
- `docs/ROADMAP.md` F2 notları: ölçümler (onaydan sonra, ADR-0010 adım 6).

---

## 2. Kabul kriterleri

Her kriter §3'te en az bir teste bağlı. Bölge koordinatları normalize (0..1, v aşağı) projektör çıktısında;
kalibrasyon yok (H = I), popup 1280×720, sahte kamera 640×360 (en-boy 16:9).

| # | Kriter | Ölçü | Test |
|---|---|---|---|
| K1 | `npm test` yeşil | çıkış kodu 0, düşen 0, atlanan 0 | tüm U-* |
| K2 | `npm run test:e2e` yeşil (macOS) | çıkış kodu 0, 3 ardışık koşuda düşen 0 | tüm E-* |
| K3 | Gerçek WebGPU | `engine.renderer.backend.isWebGPUBackend === true`; WebGL'e düşüş = test düşer | E2 |
| K4 | Konsol temiz | Açılıştan `ready` + 3 s'ye kadar kontrol sayfası ve popup'ta `console.error` = 0, `pageerror` = 0 (izin listesi boş) | E1 |
| K5 | Döngü çalışıyor | `engine.stats.fps > 0` ve 2 s içinde `stats.frameMs` güncelleniyor. FPS değeri raporlanır, eşik yok (headless temsil etmez) | E3 |
| K6 | Boş sahne saf siyah | `layers: []`, `?testmask=1`, varsayılan postfx (bloom açık): popup'taki **tüm** piksellerde maks. kanal = 0 | E4 |
| K7 | Efektli sahnede zemin saf siyah | (a) gommage `density 0, bodyLight 1` + varsayılan postfx; (b) Silüet Işığı + varsayılan postfx: 4 köşe yaması (her biri 0.15×0.15) tüm piksellerde maks. kanal = 0. Durum yazısı (sol alt) bağlıyken görünmez (aynı yama kapsar) | E5, E6 |
| K8 | Yüz elipsinde ışık kısık | gommage `bodyLight 1, cont.pitting 0, fx.breathAmp 0, density 0`, postfx kapalı: yüz çekirdeği (elips yarıçaplarının 0.8'i) ortalama luma / gövde yaması (merkez `(0.5, torsoY)`, 0.1×0.1) ortalama luma **≤ 0.20** (kuram: 1 − `face.dim` = 0.15); gövde yaması ortalama luma **≥ 64/255** (test boş geçmesin) | E7 |
| K9 | Son işlem eklenen ışığı yüzde yeniden kısıyor | K8 sahnesi + varsayılan bloom: oran **≤ 0.25** | E8 |
| K10 | gommage gövde imzası | K8 sahnesi, yüz dışı: gövde yaması ortalama RGB baseline'a kanal başı **±3/255** (çapraz kontrol: PLAN-v1'deki eski ölçüm 204,196,200; farklıysa rapora not, düşürme sebebi değil) | E9 |
| K11 | gommage parçacık imzası | Varsayılan gommage, postfx kapalı, seed sabit, sahne açıldıktan 3 s sonra: silüet dışındaki 0.2 kare yüksekliği bandında eşik üstü (maks. kanal > 8/255) piksel sayısı ≥ 100 ve baseline'ın tolerans aralığında (tolerans = 5 tekrarda ölçülen min–maks aralığının 2 katı, en az ±%50) | E10 |
| K12 | Silüet Işığı imzası | `breath 0`, postfx kapalı: `y = torsoY` yatay çizgisinde gövde sağ kenarına göre ofsetlerde (−0.03, −0.006, +0.005, +0.015, +0.03, +0.15 kare yüksekliği) ortalama RGB baseline'a **±2/255**; hâle dışa doğru tekdüze azalır; +0.15'te maks. kanal = 0; kontur pikselinde R > G > B (renk `#e9b88a`) | E11 |
| K13 | Baseline disiplini | Baseline JSON'ları `app/test/baselines/` altında, üst veri alanları dolu; normal koşu baseline yazmaz, eksikse düşer | E12, gözden geçirme |
| K14 | Platform bağımsız script'ler (ADR-0009) | `package.json` script'leri ve `scripts/*.mjs` kabuk komutu içermez; yollar `path` ile | U-SCR |
| K15 | Yüz koruma kaydedilmez (ADR-0006/1) | `scene.snapshot().face` içinde `enabled` yok; `apply({ face: { enabled: false } })` sonrası `config.face.enabled === true` | U-SCN-1, U-SCN-2 |

Toleranslar (`/test-studio`): renk ±2/255 (HalfFloat → 8 bit), konum ±1 px. K10'un ±3/255'i gürültü kaymasından
(`cont.drift`) dolayı; gerekçe `e2e.config.js`'te yorum olarak.

---

## 3. Test planı

### 3.1 Birim (Vitest, `test-engineer`)

| Kimlik | Dosya | Senaryolar (test adında kimlik geçer) |
|---|---|---|
| U-HOM | `homography.test.js` | 1 `IDENTITY` noktayı değiştirmez · 2 4 nokta: tam çözüm, artık < 1e-9 · 3 20 nokta + ±1 px tohumlu gürültü: gerçeğe ortalama hata < 0.5 px (PLAN-v1: 0.24) · 4 3'ü doğrusal → `null` · 5 n < 4 → `null` · 6 `multiply(H, invert(H))` ≈ I (1e-9) · 7 `applyH` w ≤ 0 → `out.w ≤ 0` · 8 `residuals` uzunluk ve değer |
| U-PAR | `params.test.js` | 1 `getPath` iç içe ve eksik yol → `undefined` · 2 `setPath` · 3 `assignDeep` tür uyuşmazlığını atlar · 4 bilinmeyen anahtarı yok sayar · 5 iç içe nesneyi **yerinde** günceller (referans korunur) · 6 diziler: kısa/uzun, nesne elemanları · 7 `src` null → target aynen · 8 `clone` derin kopya |
| U-MSK | `maskStore.test.js` | 1 ilk güncelleme EMA'sız kopyalar · 2 ikinci güncelleme `emaAlpha` ile karışır (1e-6) · 3 `isBackground` ve `invert` XOR · 4 bbox normalize, `(x1+1)/w` · 5 boş maske → `bbox.empty` · 6 `data=null`: `holdMs` boyunca tutar, sonra sıfırlar · 7 `frozen` güncellemeyi yok sayar · 8 `fillTestMask`: baş merkezi 1, köşe 0, alan analitik değere %2 içinde · 9 boyut değişimi `textureVersion++`, `hasMask=false` · 10 `version` her güncellemede artar |
| U-DST | `distanceField.test.js` | 1 testmask maskesinde kenar ≈ 0, en iç nokta = 1 · 2 `sample` texel merkezlerinde `bytes/255` ile aynı · 3 kadraja değmeyen küçük delik (`holeMaxArea` altı) dolar · 4 kadraja değen boşluk dolmaz · 5 `outward` gövdenin sağ kenarında x > 0 |
| U-FACE | `faceTracker.test.js` | 1 landmark'larla `valid`, `cx = burun.x`, `rx` formülü (`scaleX`, `minFromHeight`) · 2 nokta < `minPoints`: `holdMs` boyunca geçerli, sonra `valid=false` · 3 `strength` `fadeStep` ile azalır · 4 `contains` içeri/dışarı/`margin` · **U-FACE-SYN** (T2) `setTest(testShape)` → `valid`, `cx 0.5`, `cy headY`, `rx = headR·scaleX`, `ry = rx·aspectY` |
| U-SEQ | `sequencer.test.js` | 1 başlangıçta sürekli mod değerleri `cont`'tan · 2 `trigger` → `t` `dt·timeScale` ile artar, durum sırası IDLE→…→GONE · 3 dizi değerleri sürekli tabanın altına inmez · 4 `reset` sürekli moda döner, kancalar çağrılır · 5 saf fonksiyon: aynı `t` → aynı değerler |
| U-SCN | `scene.test.js` (motor taklidi) | **1** `snapshot().face` `enabled` içermez · **2** `apply({face:{enabled:false}})` sonrası `config.face.enabled === true` · 3 v1 kaydında `desaturate` atlanır · 4 `postfx` eksik kayıtta varsayılan · 5 `layers` yoksa `config.scene.defaultLayers` |
| U-CAL | `calibration.test.js` | 1 `toJSON` → `fromJSON` eşitliği · 2 4 noktadan `solve` · 3 `nudge` → `Heff = H·N`, `HinvEff` tersi (1e-9) · 4 dejenere noktada önceki H korunur |
| U-SCR | `scripts.test.js` | `package.json` script'lerinde ve `scripts/*.mjs`'te `rm `, `cp `, `export `, `set \w+=`, `^\w+=\S+ ` (satır içi ortam), `.sh`, `.bat` yok |
| U-FX (isteğe bağlı) | `effects.test.js` | `registry` 5 efekti bulur, `id` = klasör adı · `defaults()` her çağrıda yeni nesne · `basic[].key` `defaults()` içinde çözülür · `ranges` min < max. `three/tsl` Node'da içe aktarılamazsa **atlanmaz, kaldırılır** ve rapora yazılır |

### 3.2 E2E (Playwright, `e2e-verifier`)

Ortak: `?testmask=1`, sahte kamera (y4m), seed sabit, popup açık, bekleme `e2e.config.js`'ten. Her senaryo ekran
görüntüsünü `test-results/` altına yazar.

| Kimlik | Dosya | Senaryo | Kriter |
|---|---|---|---|
| E1 | `smoke.spec.js` | Varsayılan sahne açılır, popup açılır, 3 s bekler; konsol/pageerror toplayıcısı boş | K4 |
| E2 | `smoke.spec.js` | `isWebGPUBackend === true`; adapter bilgisi test çıktısına eklenir | K3 |
| E2b | `smoke.spec.js` | Satır yönü: testmask'te baş üstte → popup PNG'de baş bölgesi üst yarıda (Silüet Işığı ile) | T5 notu |
| E3 | `smoke.spec.js` | `stats.fps > 0`; 5 s ortalama FPS ve frameMs rapora (eşiksiz) | K5 |
| E4 | `black.spec.js` | `layers: []` → tüm pikseller 0 | K6 |
| E5 | `black.spec.js` | gommage `density 0, bodyLight 1`, bloom açık → 4 köşe 0 | K7a |
| E6 | `black.spec.js` | Silüet Işığı, bloom açık → 4 köşe 0 | K7b |
| E7 | `face.spec.js` | T2 ön koşulu (`face.valid`, `faceDim`), sonra oran ≤ 0.20, gövde ≥ 64/255 | K8 |
| E8 | `face.spec.js` | Aynısı + bloom → oran ≤ 0.25 | K9 |
| E9 | `signatures.spec.js` | gommage gövde yaması RGB ↔ `baselines/gommage-body.json` | K10 |
| E10 | `signatures.spec.js` | gommage parçacık bandı sayısı ↔ `baselines/gommage-particles.json` | K11 |
| E11 | `signatures.spec.js` | Silüet Işığı profil ↔ `baselines/silhouette-glow.json` | K12 |
| E12 | `signatures.spec.js` | Baseline dosyası yoksa normal koşu düşer (geçici ad ile denenir), üst veri alanları dolu | K13 |

### 3.3 Otomatik test edilemeyenler (kullanıcı kontrolü, faz raporuna)
- **Windows + RTX 5070:** `npm install`, `npm run fetch-models`, `npx playwright install chromium`, `npm test`,
  `npm run test:e2e`. Baseline toleransları Windows'ta tutuyor mu (tutmazsa ADR-0013'e göre platform klasörü).
- Gerçek kamera + kişi ile yüz koruma (sentetik elips yalnız platform kısmasını kanıtlar, yüz bulmayı kanıtlamaz).
- Gerçek projektörde siyah zemin (projektörün kendi siyah seviyesi), ikinci ekranda popup.
- Headless'a özgü sonuçlar: T4'te headed/yazılımsal yola düşüldüyse, değerlerin gerçek GPU'da tekrar üretilmesi.

---

## 4. Kütüphane adayları (ADR-0012)

Sürümler internete bakılmadan bilinenlerdir; kurulumda `npm view <ad> version` ve lisans ile **doğrulanacak**,
sonra tam sürümle sabitlenir (`--save-exact`). Bunlar geliştirme araçlarıdır, ürüne girmez; `lab/` denemesi yerine
T4 spike'ı ve T1 kurulumu deneme sayılır.

| Yetenek | Seçim | Sürüm önerisi | Lisans | Neden / alternatif |
|---|---|---|---|---|
| Birim test | **vitest** | 4.x son kararlı (en az Vite 7 desteği olan; 3.2+ Vite 7'yi destekliyordu) — **doğrulanacak** | MIT | Vite yapılandırmasını paylaşır (`import.meta.glob`, `?raw`). Alternatif `node:test`: bağımlılıksız ama Vite özel içe aktarmalarını çözemez → ret. |
| E2E | **@playwright/test** | 1.5x son kararlı — **doğrulanacak**; tarayıcı sürümü Playwright sürümüne bağlı olduğu için tam sabitleme şart | Apache-2.0 | F3'te aynı testler Electron'da koşacak (`_electron.launch`, deneysel API, **doğrulanacak**). Alternatif Puppeteer: yalnız Chrome, Electron desteği zayıf → ret. |
| PNG çözme | **pngjs** | 7.x — **doğrulanacak** | MIT | Saf JS, native yok (Windows sorunsuz). Alternatif `sharp`: native ikili → ret. `upng-js`: bakım belirsiz → ret. |
| Görüntü farkı | pixelmatch | — | ISC | **F2'de eklenmez.** Baseline JSON imzaları kullanılıyor; tam kare karşılaştırma gerekirse Playwright'ın kendi `toHaveScreenshot`'ı (içinde pixelmatch var) yeterli. |
| Sahte video | yok (kendi script'imiz) | — | — | Y4M başlığı + ham I420 kareler ≈ 40 satır. `ffmpeg`: Windows'ta garanti değil, dış ikili (ADR-0009) → ret. MJPEG: JPEG kodlayıcı gerektirir → ret. |
| Tohumlu rastgele | yok (mulberry32, 5 satır) | — | — | `seedrandom` gereksiz. |
| DOM ortamı | yok | — | — | jsdom/happy-dom gereksiz; `localStorage` stub'ı yeter. |
| Ortam değişkeni | yok | — | — | `cross-env` gereksiz; Playwright `webServer.env` ve Node script'leri. |

---

## 5. Riskler

| Risk | Etki | Önlem / B planı |
|---|---|---|
| **R1 Headless'ta WebGPU yok ya da sessizce WebGL'e düşer** | Testler yanlış backend'de "geçer" | K3/E2 zorunlu. T4 sırası: yeni headless → sistem Chrome → **headed (B)** → SwiftShader (C). Hangisi seçildiyse ADR-0013'e ve faz raporuna; B/C'de "headless'a özgü olabilir" işareti, kullanıcı kontrolü. |
| **R2 WebGPU canvas ekran görüntüsü headless'ta boş** | Piksel testleri okunamaz | Yedek: `readRenderTargetPixelsAsync` ile son doku (blit ve canvas renk uzayı atlanır; siyah testi yine geçerli, imzalar lineer→sRGB dönüşümüyle). Dönüş tipi **doğrulanacak**. |
| **R3 Sahte kamera dosyası** | Chrome dosyayı okumaz → `getUserMedia` hatası, konsol hatası | Y4M I420, `C420jpeg`/`C420` başlık değişkenleri T4'te denenir (**doğrulanacak**). Mutlak yol, Windows'ta boşluklu yol denenir. Son çare: dosyasız `--use-fake-device-for-media-stream` (Chrome'un yeşil deseni; testmask ile maske etkilenmez, yalnız simülasyon görünümü değişir). |
| R4 Modeller yok / MediaPipe headless GL uyarıları | E1 düşer | global-setup açık mesajla durur (indirme yok). GPU delegate'i headless'ta hata basarsa `&delegate=CPU` (testmask'te segmentasyon çalışmadığından imzalar etkilenmez); izin listesine ekleme son çare, gerekçeli. |
| R5 Kararsızlık (zaman, parçacık) | Aralıklı düşen test | Seed, `breath 0`, postfx kapalı imzalar; parçacık için istatistiksel tolerans (5 tekrar); 3 ardışık yeşil koşu şartı. `page.clock` ile rAF/`performance.now` dondurma **doğrulanacak**, F2'de zorunlu değil. |
| R6 Windows'ta baseline farkı (Metal ↔ D3D12) | Windows'ta kırmızı | Toleranslar platformdan bağımsız tasarlanır; tutmazsa `baselines/<platform>/` (ADR-0013'te kurallı). Windows koşusu kullanıcı kontrolünde. |
| R7 Node 26 uyumu | Kurulum/koşu hatası | T1'de doğrulanır; sorun olursa `engines` alanı ve Node LTS önerisi rapora. |
| R8 `three/webgpu` Node'da içe aktarılamaz | U-MSK/U-DST yazılamaz | `vi.mock('three/webgpu')` ile `DataTexture` taklidi; uygulama koduna dokunulmaz. |

---

## 6. Uygulama koduna dokunan değişiklikler (tam liste)

1. `app/src/config.js`: `mask.testShape.face: true` (T2).
2. `app/src/input/faceTracker.js`: `setTest(shape)` (T2).
3. `app/src/engine/engine.js`: testmask dalında `face.setTest(...)` çağrısı (T2).
4. `app/vite.config.js`: `test` bloğu (T1); gerekirse `server.open` ortam koşulu (T1 notu).
5. `app/package.json`, `app/.gitignore` (T1).

Başka uygulama kodu değişmez. Sahne kurulumu (`localStorage`) ve seed (`addInitScript`) test tarafındadır;
`window.gommage` zaten DEV'de var, e2e Vite dev server'a karşı koşar.

---

## 7. ADR kararı

**ADR-0013 (Önerildi):** "Test altyapısı: Vitest + Playwright, baseline'lar repoda JSON imzası". Gerekçe: CLAUDE.md
araç ve çalışma biçimi kararlarının ADR ile kaydedilmesini istiyor; baseline biçimi/güncelleme kuralı F3 (Electron
e2e) ve F8 (taşıma regresyonu) için kalıcı bir sözleşme. Araç adları ROADMAP F2'de zaten onaylı olduğu için T1–T6
**bloklu değil**; ancak baseline'ların F8 referansı sayılması ve faz kapanışı (merge) **ADR-0013 Kabul** şartına
bağlı. Kullanıcı onayı gerekli.
