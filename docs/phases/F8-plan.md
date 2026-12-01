# F8 planı: Beden efektleri + kalibrasyon taşıma, F7b el/poz sinyalleri (ortak kamera hattı)

- **Dal:** `faz/08-beden-efektleri` (main'den açık). İki kapı (F6a/F6b emsali):
  - **F8a (önce): kamera hattı, beden efektleri, el/poz sinyalleri, kalibrasyon çekirdeği.** Arayüzsüz çekirdek tur
    (F7 emsali; tasarımsız teknik kabuk düğmeleri). ROADMAP F8 + F7b kabulünün tamamı burada otomatik test edilir.
  - **F8b (sonra): Kurulum sihirbazı 1, Vision paneli A, Önizleme görünümleri 1–4, kullanıcı kontrolü (gerçek kamera + projektör).**
  - **Neden F8a önce:** bütün risk (MediaPipe bütçesi, gövde quad'ı, yüz koruma, baseline regresyonu) orada ve tamamen otomatik
    test edilir; F8b yalnız onun üstüne arayüz giydirir ve gerçek donanım kontrolü ister. F8a bitmeden sihirbaz yazılırsa
    kalibrasyon/vision API'si ikinci kez değişir.
- **Dayandığı kararlar:** ADR-0004, 0005, 0006, 0009, 0011, 0012, 0013, 0016, 0017, 0018, 0019, 0020 (Kabul).
  **Yeni, Önerildi (kullanıcı onayı gerekli):** ADR-0021 Vision hattı, ADR-0022 Yüz koruma kaynağı ve fail-safe, ADR-0023
  Kalibrasyon ve kurulum verisi. Kod görevlerinin hepsi bunlara **bloklu** (T1 spike, T2 araştırma hariç; ikisi atılabilir).
  Gece özerk çalışmada ana oturum F5/F7 emsaliyle kabul edip sabah teyide bırakır; önerilen seçenekler plan metninde varsayılmıştır.
- **Tasarım (ADR-0011):** F8a'da yeni ekran yok (teknik kabuk: "Kamera: aç/kapat", "Kalibrasyon: otomatik", "Tetikle/Sıfırla"
  düğmeleri, F5/F7 emsali, F8b ile kalkar). F8b: `docs/design/README.md` seçimleri: **Kurulum 1 · Sihirbaz**
  (`docs/design/kaynak/ekranlar/KurulumSihirbaz.dc.html`), **Vision paneli: dört düzen, varsayılan A · Katman listesi**
  (`VisionKatman.dc.html`; B `VisionHat`, C `VisionMozaik`, D `VisionKarisik`, ayar `VisionAyar`), **Önizleme 1 · Tek monitör +
  projektör kartı** (görünüm 1–4: Simülasyon/Maske/Hizalama/Çıktı; `Main.dc.html`), Sahne görünümü A Inspector dili.
  Tasarımı olmayan ekran yok; **bloklu: önce /tasarim** gereken bir ekran yok.
- **Süre:** F8a ~7,5 saat (dalga 0 ~45 dk, dalga 1 ~90 dk, dalga 2 ~100 dk, entegrasyon ~40 dk, dalga 3 ~60 dk, kapı +
  düzeltme ~60 dk, belgeler ~15 dk). F8b ~4,5 saat (§2).

## 0. Kapsam

### 0.1 F8a kapsamı
- Kamera sağlayıcı (`getUserMedia`, aygıt seçimi, izin, kaynak proje durumunda değil, kendiliğinden açılmaz), Electron video izni.
- Vision: segmentasyon (selfie, kişiye kırpma), poz-lite (yüz elipsi + poz sinyali), el (HandLandmarker), tek zamanlayıcı,
  1€ filtreli landmark'lar, `ctx.inputs.hand` / `ctx.inputs.pose`.
- Maske deposu (EMA, tutma, bbox), kenara uzaklık alanı (iç + dış), GPU dokuları, `ctx.body`, gövde quad'ı + ışık bileşimi,
  `ctx.builtin`, son işlem (postfx: yalnız beden operatörü varken).
- Yüz koruma kaynağı (kameradan), yedek elips, bayat vision kuralı (ADR-0022).
- Kalibrasyon çekirdeği: homografi, durum, nudge, otomatik çözücü + nokta deseni + çalıştırıcı, gecikme ölçümü, kurulum ayarı
  saklama/dışa-içe aktarma (ADR-0023). Arayüz F8b'de; F8a'da `window.studio.calibration` + teknik düğme.
- `fromLegacyEffect` köprüsü + 5 efekt: `gommage`, `silhouetteGlow`, `neonGlitch`, `hologram`, `cyberScan` (`/port-effect`).
- `hand` ve `pose` sinyal operatörleri (F7b). `trigger`/`reset` köprü yolu (`studio.commands.trigger(nodeId)`).
- Test: F2 baseline regresyonu, yüz koruma, CPU/GPU noise, sahte kamerada el → el sinyali, fail-safe, kamera izni, bütçe.

### 0.2 Kapsam dışı (F8a)
Tüm arayüz (sihirbaz, Vision paneli, Önizleme 1–4, Tetikle düğmesi, Space/R kısayolu) → F8b · jest tanıma (GestureRecognizer) ·
postfx arayüzü ve proje kaydı (ADR-0021 §5, sonraki faz) · eski sahne kaydının (`gommage.scene`) yeni projeye içe aktarılması ·
çoklu kişi / çoklu kamera · otomatik blackout (ADR-0022 C; performans fazı) · efektler için hazır ayar (preset) · htmlSource ve
gridGlow (eski deneme efektleri; F8 kapsamında değil, ADR-0004 tablosu 5 efekt).

## 1. F8a görevleri

```
T0  ADR-0021/0022/0023 kabulü (ana oturum)                                              — kod görevlerini bloklar
Dalga 0 (T0'ı beklemez; atılabilir deneme ve araştırma; paralel):
  T1  spike (studio-dev, sonnet, 45 dk): studio/lab/vision/** ölçümleri → ADR-0021 "Doğrulanacaklar"
  T2  lib-scout kısa (sonnet, 15 dk): fikstür fotoğraf kökeni, tasks-vision sürümü, HandLandmarker 2 el, CATALOG
T0, T1 → T3a sözleşme iskeleti: src/config.js bölümleri (studio-dev, sonnet, 15 dk)
T3a → dalga 1 (6 paralel):
  T3  kamera sağlayıcı + Electron video izni + paket/model/wasm betikleri (studio-dev, 60 dk)
  T4  vision işleyici: seg + poz + el, zamanlayıcı, 1€ filtre (studio-dev, 80 dk)
  T5  saf çekirdek: mask, distance, face, calib (homografi, durum, çözücü, kurulum ayarı) (studio-dev, 80 dk)
  T6a gövde katmanı: body quad, ctx.body/builtin, postfx, köprü (needs, light, hand/pose, trigger/reset) (studio-dev, 90 dk)
  T6b yüz koruma kaynağı: faceSource.js (kamera→dünya, yedek elips, bayat vision), safety.js uyarlama (studio-dev, 60 dk)
  T7a fromLegacyEffect + silhouetteGlow (operator-author, 45 dk)
  T15a e2e altyapısı + fikstür betiği (e2e-verifier, 45 dk)   [dalga 1'e paralel, T3a'dan bağımsız başlar]
dalga 1 → dalga 2 (5 paralel):
  T7b gommage (operator-author, 100 dk)  ∥ T7c neonGlitch + hologram + cyberScan (operator-author, 70 dk)
  T8  hand + pose operatörleri (operator-author, 40 dk)
  T10 kalibrasyon çalıştırıcı + nokta deseni + gecikme ölçümü (studio-dev, 70 dk)
  T9a entegrasyon A: main.js (kamera, vision, maske, body, yüz kaynağı), window.studio.inputs.camera, testHooks (studio-dev, T6a sahibi, 40 dk)
T7b, T7c, T8, T10, T9a → T9b entegrasyon B: window.studio.calibration, teknik kabuk düğmeleri, hand/pose bağı (studio-dev, 25 dk)
T9b → dalga 3: T11 birim (test-engineer) ∥ T12 e2e senaryoları (e2e-verifier)
→ faz kapısı koşusu (ana oturum) → T13 inceleme (reviewer, yalnız diff) → ≤ 3 düzeltme turu → T14 belgeler (ana oturum)
```
Opus yok (CLAUDE.md dar listesi: bu fazda sözleşme değişikliği iki proje arası değil, paketleme/kripto/ML mimari kararı kod
görevi değil ADR). İstisna: T6a'nın gövde quad'ı veya T3'ün paketli model/wasm yüklemesi sonnet'te **iki turda** çözülmezse o
görev opus'a verilir.

### 1.1 Dosya sahipliği (paralel agent'lar aynı dosyaya dokunmaz)

| Görev | Yalnız bu görevin dokunduğu dosyalar |
|---|---|
| T1 | `studio/lab/vision/**` (build girdisi değil, uygulamaya içe aktarılmaz) |
| T3a | `src/config.js` (bölümler: `inputs.camera`, `inputs.vision`, `models`, `mask`, `distanceField`, `calibration`, `latency`, `safety.vision`, `postfx`, `setup`) |
| T3 | `src/core/inputs/camera.js`, `electron/lib/appUrl.js` (+ `electron/main.js` izin satırı), `electron-builder.config.mjs`, `scripts/{fetch-models,copy-wasm,postinstall}.mjs`, `package.json` (`@mediapipe/tasks-vision` tam sürüm, `scripts`), `vite.config.js` (wasm/model kopyası), `.gitignore` (`public/models/*.task`, `public/mediapipe/`) |
| T4 | `src/core/inputs/{vision,segmenter,pose,hand,crop,oneeuro,landmarkFilter}.js` |
| T5 | `src/core/inputs/{mask,distance,face}.js`, `src/core/calib/{homography,calibration,solver,setup}.js` |
| T6a | `src/core/render/{body,postfx,bridge,index}.js`, `src/operators/types.js` (ctx.body/inputs/builtin JSDoc) |
| T6b | `src/core/render/{faceSource,safety}.js` |
| T7a | `src/operators/_legacy/bridge.js`, `src/operators/silhouetteGlow/**` |
| T7b | `src/operators/gommage/**`, `public/{models/petal.glb,textures/{dustParticle.png,perlin.webp}}` (kopya) |
| T7c | `src/operators/{neonGlitch,hologram,cyberScan}/**`, `src/operators/_cyber/**` (`_` önekli, kütüphaneye girmez; yalnız efektler içe aktarır) |
| T8 | `src/operators/{hand,pose}/**` |
| T10 | `src/core/calib/{runner,probe,latency}.js`, `src/core/render/pattern.js` |
| T9a/T9b | `src/main.js`, `src/testHooks.js`, `src/ui/shell.js` (teknik düğmeler) |
| T15a | `scripts/make-vision-fixtures.mjs`, `test/fixtures/vision/**`, `test/e2e/{global-setup,e2e.config}.js` (`vision` bölümü), `test/e2e/helpers/vision.js` |
| T11 | `test/unit/**` (yeni dosyalar; `structure.test.js`, `deps.test.js` ekleri) |
| T12 | `test/e2e/{vision,body-effects}.spec.js`, `test/e2e/electron/vision.spec.js`, `test/e2e/helpers/**` ekleri |
| T14 | `THIRD_PARTY.md`, `docs/**`, `src/operators/README.md`, `.claude/skills/{port-effect,new-operator,test-studio}/SKILL.md` |

Kural: mevcut bir testi **kasıtlı sözleşme değişikliği** düşürürse (ör. U-EL-MIC "video hayır" → "video evet", `studioHost`/`window.studio`
anahtar listesi) onu yalnız değişikliği yapan görev düzeltir ve adlarıyla raporlar (K22). `CATALOG.md`/`THIRD_PARTY.md` yalnız T14.

### 1.2 Görev ayrıntıları

**T1 spike (ADR-0021 girdisi, kalıcı kod değil).** (a) selfie + pose-lite + hand ana iş parçacığında: kare başı ms (p50/p95) ve
render FPS oranı (Chromium 60, Electron 120 Hz); `getAsFloat32Array` kopyası. (b) aynısı module worker'da: `FilesetResolver` + GPU
delegate çalışıyor mu, `studio://` CSP altında. (c) Electron `getUserMedia({video})` izin işleyicisi `mediaTypes ['video']`.
(d) Chromium/Electron `--use-file-for-fake-video-capture` `.mjpeg` kabulü (tek JPEG × N kare); portre fotoğraf (640×1000) sahte
kamera olarak açılıyor mu, değilse Chromium canvas ile 1280×720 kompozit. (e) tasks-vision wasm/model `public/` ile Vite build +
`studio://`. Çıktı: ölçüm tablosu → rapor ve ADR-0021'in doğrulananlar listesi. Kod/ADR'ye dokunmaz.

**T2 lib-scout (kısa).** MediaPipe test fotoğraflarının (`male_full_height_hands.jpg`, `victory.jpg`) kaynağı/telifi (CATALOG
"doğrulanmadı"); tasks-vision 1.2.3 ve legacy kilidi; HandLandmarker `numHands: 2`; CATALOG satırları. Fotoğraf kökeni
doğrulanamazsa fikstür **repoya girmez** (`generated/`, gitignore'lu, betikle indirilir) ve kullanıcıdan kendi çekimi istenir.

**T3a** config sayıları (tek yerde, diğer görevler okur): `inputs.camera` (`width 1280, height 720, frameRate 30, settingsKey`),
`inputs.vision` (`segEvery 1, poseEvery 2, handEvery 2, delegate 'GPU', fallbackDelegate 'CPU', filter { minCutoff, beta, dCutoff }`,
`hand { numHands 2, minDetectionConfidence ... }`), `models` (yollar, eski `config.mediapipe.models`), `mask` (`emaAlpha 0.6, holdMs 600,
bboxThreshold 0.5, lo 0.35, hi 0.65, disposeDelayMs, testShape`), `distanceField`, `calibration` (eski, birebir), `latency` (eski),
`safety.vision` (`holdMs 500, fadeStep 0.05, scaleX 0.85, aspectY 1.3, centerShiftY -0.1, minFromHeight 0.9, smooth 0.5, minPoints 3,
minVisibility 0.5, staleMs, fallback { topFrac, widthFrac }`), `postfx` (eski değerler birebir). `safety.face` DEĞİŞMEZ.
Eski değerler `legacy/app/src/config.js`'ten **birebir** taşınır (programla karşılaştırılır, K21).

**T3.** `createCameraInput({ mediaDevices, document, notify, config })` → `status 'off'|'starting'|'running'|'denied'|'error'`,
`start(deviceId?)`, `stop()`, `listDevices()`, `video`, `size`, `ready`, kayıtlı aygıt yoksa varsayılana düşme (settings enjekte).
Electron: `media` izni `['video']` ve `['audio','video']` ve `['audio']` evet (origin app), diğerleri hayır; check handler `audio`+`video`.
`NSCameraUsageDescription` (Türkçe). `fetch-models` (selfie_segmenter, pose_landmarker_lite, hand_landmarker; `public/models/`,
gitignore'lu, ağ yoksa uyarıyla geçer; postinstall çağırır), `copy-wasm` (tasks-vision wasm → `public/mediapipe/wasm`).

**T4.** `createVision({ camera, config, notify, now })` → `update(frame)`, `frame()`/`face()`/`hands()`/`pose()`/`maskSink`, `status`,
`stats()` (segMs, poseMs, handMs p50/p95). Zamanlayıcı: yeni kamera karesinde (RVFC; yoksa render saatinden) seg her karede,
poz/el `everyN`; zaman damgası monoton; GPU delegate kurulamazsa CPU'ya düşer + tek uyarı; model/wasm hatası → `status 'error'`,
tek uyarı, kare döngüsü sürer. Kırpma (legacy `#cropRect`/`#emitCropped`) kopyalanır. 1€ filtre (`oneeuro.js`, saf, sıfırdan; kare
zaman damgasıyla) landmark başına. Çıktılar donmuş (ADR-0021 §4).

**T5.** Saf (three/DOM yok): `mask.js` (EMA, tutma, bbox, `isBackground`, `version`, CPU `Float32Array` + `Uint8Array`), `distance.js`
(iç/dış uzaklık, legacy algoritması), `face.js` (poz-lite yüz noktaları → elips, yumuşatma/tutma/sönme, **yedek elips** ve **bayat**
kuralları: ADR-0022 B; yalnız saf işlevler), `calib/homography.js` (kopya), `calib/calibration.js` (durum, nudge, `toJSON/fromJSON`,
H yeniden hesap), `calib/solver.js` (otomatik: nokta merkezi, aykırı değer, hata), `calib/setup.js` (kurulum ayarı şeması, valibot,
`studyo.kurulum` sürüm 1, dışa/içe aktarma metni). Legacy birim testleri (`maskStore`, `distanceField`, `faceTracker`, `homography`,
`calibration`) aynı durumlarla yeni yapıya taşınır (T11).

**T6a.** `body.js`: `createBody({ renderer, config, program, calibration, mask, dist, inputs })` → R8 `DataTexture` (maske, iç ve dış
uzaklık; boyut değişince yeni doku + gecikmeli bırakma), homografi uniform'ları, gövde quad'ı (program sahnesinde, en alt), ışık
toplamı, `ctx.body` + `ctx.builtin` (ADR-0021 §3), `maskToWorld` ailesi, bayat vision → ışık 0. `postfx.js`: eski `PostFX` portu
(bloom, anamorfik, iz, gren, `blackFloor`, hale sınırı); program hedefi → postfx → güvenlik bileşimi; **yalnız açık `needs: ['body']`
düğümü varken** (yoksa geçiş atlanır, çıktı bayt bayt aynı). `bridge.js`: `needs` `body`/`hand`/`pose`/`camera` → `ctx`, `light`
toplamı, yeniden derleme sayacı, `bridge.trigger(id)`/`reset(id)`/`phase(id)`, `fromLegacyEffect` düğümlerinde hata yalıtımı (mevcut).

**T6b.** `createVisionFaceSource({ vision, calibration, config })` → `safety.setFaceSource` arayüzü (`current()`): kamera uzayı elipsi
→ projektör dünyası (3 nokta, eski `#updateFace`), yedek elips, bayat kuralı, `strength` sönmesi; `dimMin` kıskacı değişmez. Test
kaynağı (`createTestFaceSource`) önceliklidir (yalnız `?test=1`). Kapatma yolu eklenmez (U-SAFE kontrolleri).

**T7a/b/c (`/port-effect`).** Dosyalar `legacy/app/src/effects/<id>/`'den **kopyalanır**, `ctx` eşlemesi köprüde: `layerOpacity` ←
`ctx.opacity`, `faceU` ← `ctx.face`, `nodes.*` ← `ctx.body.*`, `store/dist/perlin*/maskToWorld/snapToEdge/faceContains` ← `ctx.body`,
`loadGLTF/loadTexture(url)` ← `ctx.builtin`. Parametre aralıkları legacy `basic`/`advanced`/`ranges`'ten; bulunamayan `portConfig`'te
(eksik = hata). `group: 'temel'` (basic), `'gelismis'` (advanced). Config birebir (K21). Küçük thumbnail SVG'leri kopya. İlk uygulama
`silhouetteGlow` (T7a) köprüyü doğrular, gommage/neonGlitch/hologram/cyberScan sonra. Eski kısma/yeni kısma çakışması ölçülür
(ADR-0022 §5): oran > 0,20 ya da baseline sapması varsa köprüde `faceU.dim` yerine sıfır uniform verilir (kayda geçer).

**T8 (F7b).** `hand` (`kind: 'signal'`, `needs: ['hand']`): `hand` enum (`any|left|right`), `mirror` bool; çıkışlar `present` (0/1),
`x`, `y` (avuç merkezi, kamera uzayı 0..1), `pinch` (baş–işaret mesafesi / el boyu, 0..1), `open` (parmak ucu–bilek ortalaması,
0..1), `count`. `pose` (`needs: ['pose']`): `joint` enum (burun, omuzlar, dirsekler, bilekler, kalçalar), çıkışlar `present`, `x`, `y`,
`spread` (bilekler arası / omuz genişliği, 0..1), `lean`. Çıkışlar ADR-0019 `read()` kuralı: `frame()` null → `null` (bağlı parametre
taban). Eşikler/ölçekler `config.js`. 1€ filtre sağlayıcıda (operatör filtrelemez).

**T10.** `runner.js`: otomatik kalibrasyon (eski `calibrationUI` akışı, UI'sız; `probe`/`pattern` enjekte): ısınma, 5×4 nokta, fark
görüntüsünden merkez, aykırı eleme, hata ≤ `maxErrorPx` (3) değilse kayıt yok; iptal. `latency.js` (eski ölçüm). `probe.js`
(kamera → küçük canvas luma, `requestVideoFrameCallback`). `pattern.js`: noktaları program sahnesinin **önünde, güvenlik
bileşiminin gerisinde** çizen desen modu (ADR-0023 §6). Hepsi enjekte edilebilir, Node'da sahte probe/desenle test edilir.

**T9a/T9b.** `main.js` kareleri: `camera → vision.update → mask/dist → body → faceSource` + `audio.update → bridge.update`. `window.studio`:
`inputs.camera { start(deviceId?), stop, status, devices(), error }`, `inputs.vision { status, stats }` (salt okunur),
`calibration { status, load/save/reset, setPoints, nudge, runAuto(), measureLatency(), export(), import() }`, `commands.trigger/reset(nodeId)`.
Teknik kabuk (`ui/shell.js`): "Kamera: aç/kapat", "Kalibrasyon: otomatik", "Tetikle", "Sıfırla" (F8b'de kalkar). Test kancaları
(`?test=1`): `test.vision.setSyntheticBody(shape|null)` (eski `?testmask=1`: maske deposunu `config.mask.testShape` ile doldurur, yüz elipsi
üretir, kameraya ihtiyaç duymaz), `test.vision.{maskStats, faceEllipse, frameAge}`, `test.operators.verify(nodeId)` (gommage `verifyNoise`).
Kamera ve kalibrasyon ayarları `settings` anahtarından (ADR-0023); proje dosyasına yazılmaz.

## 2. F8b görevleri (F8a onayından sonra; ADR-0023 ve F8a API'si sabit)

```
T20 Önizleme görünümleri 1–4: render/preview.js (Simülasyon, Maske, Hizalama, Çıktı; ayna), viewport düğmeleri + 1–4 kısayolu (studio-dev, 70 dk)
    ∥ T21 stil (designer, 30 dk)
T22 Vision paneli A (katman listesi: Kamera, Kırpma, Maske, Kenar alanı, İskelet, El, Yüz koruma KİLİTLİ) + Inspector katman ayarları
    + Ayarlar › Görünüm › "Vision paneli düzeni" altyapısı (kullanıcı ayarı); B/C/D seçenekleri ayarda "sonra" (studio-dev, 80 dk) ∥ T23 stil (designer)
T24 Overlay: iskelet, el noktaları, yüz elipsi, kenar alanı 2D katmanı (studio-dev, 40 dk)
T25 Kurulum sihirbazı 1 (6 adım: Kamera, Projektör, Ses girişi, Kalibrasyon, İnce ayar, Gecikme; içe/dışa aktar) (studio-dev, 120 dk) ∥ T26 stil (designer, 40 dk)
T27 Tetikle/Sıfırla düğmesi + Space/R (Inspector), beden efektleri Inspector grup başlıkları (`group`) (studio-dev, 25 dk)
T28 birim (test-engineer) ∥ T29 e2e (e2e-verifier) → kapı → inceleme → belgeler
```
**Kullanıcı kontrolü ve kapı sonrası:** gerçek kamera + projektör (§4). Vision B/C/D düzenleri F8b'ye girmez (ayar altyapısı hazır,
kullanıcı isterse F8c).

## 3. Kabul kriterleri (F8a)

| # | Kriter (ölçülebilir) | Test |
|---|---|---|
| K1 | **ROADMAP: F2 baseline regresyonu.** Sentetik gövde (`config.mask.testShape`) + yüz, postfx kapalı: gommage gövde yaması RGB, `legacy/app/test/baselines/gommage-body.json` `bodyRgb` ±3 (okunur, kopyalanmaz); gommage parçacık sayısı baseline ±tolerans (`count` 16308 ± 8154); silhouetteGlow 6 ofsette RGB ±2. Fark kasıtlıysa gerekçe + baseline yalnız kullanıcı onayıyla | E88, E89, E90 |
| K2 | **ROADMAP: yüz koruma.** Sentetik yüz + beden ışığı (gommage `bodyLight 1`, silhouetteGlow, neonGlitch, hologram, cyberScan; her biri ayrı): yüz çekirdeği / gövde **lineer** luma oranı ≤ 0,20; bloom açık ≤ 0,25 (legacy eşikleri). Gövde yaması ≥ `torsoLumaMin` (boş geçmesin) | E91 |
| K3 | Yüz koruma gerçek hat: `male_full_height_hands` fikstürü (sahte kamera, gerçek selfie + poz-lite): yüz elipsi bulunur (`faceEllipse()` ≠ null ≤ 5 s), elips merkezi fikstürdeki yüz bölgesinde, o bölgede beden ışığı oranı ≤ 0,25 (eşik ilk ölçümle kesinleşir ve rapora yazılır) | E92, U-FACE |
| K4 | Güvenlik değişmezleri: `safety.face.dim/dimMin/soft` değişmedi (config donmuş), yüz elipsi kaynağı (kamera/test) kısmayı `dimMin` altına indiremez, açma/kapama anahtarı yok; operatör `setParams`/`ctx`'ten kısma uniform'u yazamaz (donmuş) | U-SAFE-1..5 |
| K5 | Fail-safe (ADR-0022 B): kamera kareleri `staleMs` boyunca kesilirse gövde ışığı ≤ `staleMs + 2 kare`'de **0** (piksel), son yüz elipsi tutulur, tek `warn`; kare akışı dönünce ≤ 2 karede ışık geri; yüz yok + gövde var → `holdMs` sonra yedek elips ve yüz bölgesinde oran ≤ 0,30 | U-FACE-5..7, E97 |
| K6 | **ROADMAP: CPU/GPU noise.** gommage `verifyNoise` (160×90 float RT geri okuma) max hata ≤ **1e-4** (legacy 9,8e-5), iki parametre setinde | E93 |
| K7 | **ROADMAP/F7: el → el sinyali.** `hand.mjpeg` (victory fikstürü) sahte kamera: `hand` düğümü `present` = 1 ≤ 5 s; `x`, `y` ∈ [0,1], 2 s boyunca sapma σ ≤ 0,02 (sabit görüntü); `shape.x ← hand.x` bağlı çözülmüş değer eşlemeyle tutarlı. Chromium + Electron | E94 |
| K8 | Poz sinyali: beden fikstürü: `pose.present` = 1 ≤ 5 s; `x,y` ∈ [0,1]; `spread` > 0,3 (kollar açık fikstür) | E95 |
| K9 | 1€ filtre: gürültülü sabit girdi (σ 0,01, 30 Hz) çıkış σ ≤ 0,004; 1 birim/s rampada gecikme ≤ 2 kare (beta); kare hızı bağımsız (30 ve 60 Hz aynı) | U-1EURO-1..3 |
| K10 | Kalibrasyon: sentetik perspektif H + 20 nokta + 0,3 px gürültü → çözüm ortalama hata ≤ 0,5 px; 4 noktada tam; dejenere → önceki H korunur; `fromJSON` H'yi noktalardan yeniden hesaplar; otomatik çözücü sahte probe (bilinen H, bulanıklık) ile hata ≤ 3 px, aykırı nokta elenir, hareket (lekesi dağınık) reddedilir | U-CAL-1..8 |
| K11 | Kalibrasyon uygulanışı: bilinen H (ölçek 0,5 + öteleme) kurulum ayarından yüklenince gövde yaması beklenen projektör pikselinde ±2 px; yeniden açılışta kalıcı; proje dosyası kalibrasyon taşımaz (kaydet çıktısında yok) | E96, U-SET-1..3 |
| K12 | Köprü: 5 efektin manifesti `validateManifest`'ten geçer; her birinin düz varsayılanları legacy `defaults()` anlık görüntüsüne **birebir** eşit; aralık eksikse köprü hata verir; `setParams` → `applyParams` çağrılır; `trigger/reset/phase` geçer | U-LEG-1..6 |
| K13 | Gövde katmanı: beden operatörü eklenince/silinince/`enabled` değişince quad yeniden derlenir (sayaç), opaklık değişince derlenmez; `needs:['body']` olmayan operatör `ctx.body` almaz; maske yokken beden efekti çıktısı tüm pikseller 0 | U-BODY-1..5, E86 |
| K14 | Postfx kapsamı: sahnede beden operatörü yok → program çıktısı postfx kodundan etkilenmez (şekil/görsel/video/model e2e ve piksel imzaları F6 ile aynı); beden operatörü + bloom açık: köşe pikselleri 0 (blackFloor), hale sınırı (silüetten ≥ `haloRadius` uzakta ışık 0) | U-POST-1..3, E101 |
| K15 | Siyah zemin (ADR-0006): boş sahne + kamera açık + kimse yok → projektör ve önizleme tüm pikseller 0; beden efektli sahnede maske yoksa 0; maske varken 4 köşe 0 | E86, E91 |
| K16 | Kamera/izin: izin reddi → `status 'denied'`, tek `warn`, konsol hatası 0, kare sayacı artar, beden ışığı 0, taban değerler; Electron izin işleyicisi `['video']` ve `['audio','video']` evet, boş/bilinmeyen hayır; fake-ui bayrağı **olmadan** Electron'da sahte kamera açılır | U-EL-CAM-1..2, U-CAM-1..5, E98 |
| K17 | Bütçe (spike ile kesinleşir, eşik aşağıdadır): vision açıkken render FPS / kapalıyken ≥ **0,85** (Chromium 60 ve Electron); seg p50 ≤ 15 ms, poz+el ek p95 ≤ 12 ms (Apple GPU; RTX 5070 kullanıcı kontrolü); maske CPU kopyası + EMA p95 ≤ 1,5 ms; gövde quad kare maliyeti 1080p ≤ 2 ms; 5 efektin her biri açıkken Chromium FPS ≥ 30 (düşme eşiği, hedef 60). Aşan: ADR-0021 C'ye geçiş (rapor) | E99, U-VIS-5 |
| K18 | Çevrimdışı: kamera + vision koşusunda dış ağ isteği 0; model/wasm yerelde (`public/`), `@mediapipe/tasks-vision` `dependencies`'te tam sürüm; fikstür/model yoksa `global-setup` anlaşılır hatayla durur | E99, U-STR-F8-4 |
| K19 | Proje: beden efekti + `hand` sinyali + bağlantı → kaydet→aç derin eşit, kanonik bayt aynı; kamera kendiliğinden başlamaz (açılışta `status 'off'`, bağlı parametre taban); kamera seçimi/kalibrasyon dosyada yok | E102, U-STR-F8-5 |
| K20 | Katmanlar (yapı testi): `core/calib/**`, `core/inputs/{mask,distance,face,oneeuro}.js` three/DOM/platform/ui içe aktarmaz; operatörler yalnız izinli kaynakları içe aktarır; `studio/**` `legacy/`'yi içe aktarmaz (testler baseline JSON'unu **okur**, import etmez); `frame.now` saniye | U-STR-F8-1..3 |
| K21 | Config birebir: T3a ve efekt `config.js` sayıları `legacy/app/src/{config.js,effects/*/config.js}` ile aynı (tek seferlik betik, rapora çıktı; `test/fixtures/legacy-defaults.json` anlık görüntüsü kalıcı) | U-LEG-4, T3a raporu |
| K22 | Regresyon: mevcut birim (1050 + perf) ve e2e (135, 5 kasıtlı atlanan) yeşil; kasıtlı değişen testler adlarıyla listelenir (U-EL-MIC video, `studioHost`/`studio` anahtar listesi) | tüm koşu |
| K23 | Trigger yolu: `studio.commands.trigger(gommageId)` → `phase()` değişir; `reset` başa döner; geçersiz kimlik güvenli reddedilir | U-BODY-6, E100 |
| K24 | Beden operatörleri duman: 5 efektin her biri sahneye eklenir (sentetik gövde), ≥ 1 kare görünür (piksel > 0 gövde bölgesinde), kaldırılınca dispose (kaynak sayacı 0), konsol hatası 0 | E100 |

**Kullanıcı kontrolü (otomatik test edilemez; F8a sonunda teknik kabukla, F8b sonunda sihirbazla):** gerçek webcam (macOS ve Windows)
ve izin istemleri (macOS TCC `NSCameraUsageDescription`, Windows gizlilik); gerçek projektörle otomatik kalibrasyonun hatası ≤ 3 px
ve sahnenin duvara oturması; yüz korumanın gerçek yüzde gözle kontrolü (dim 0,85, yedek elips boyutu); beş efektin görsel beğenisi ve
kare hızı (RTX 5070); el/poz sinyalinin gerçek elde akıcılığı (1€ ayarı); kamera çıkarılınca ışığın kapanması; modellerin
Windows paketinde yüklenmesi.

## 4. Test planı

**Birim (`test-engineer`, Vitest, Node; legacy testlerinin taşınan durumları işaretli ↺):**
- U-CAM-1..5 `camera.js` sahte `mediaDevices`: durum geçişleri, `NotAllowedError` → `denied` + tek `notify`, kayıtlı aygıt yok → varsayılan,
  `stop` iz bırakır, `listDevices` etiketleri.
- U-VIS-1..6 `vision.js` sahte görevlerle: `everyN` zamanlama, monoton zaman damgası, GPU→CPU yedeği, hata → `status 'error'` + tek uyarı,
  kırpma dikdörtgeni ↺ (kenara değince tam kare), ms istatistikleri.
- U-MASK-1..5 ↺ `maskStore`: EMA, tutma `holdMs`, bbox, `isBackground`, `version`. U-DIST-1..4 ↺ `distanceField`: daire uzaklığı hatası ≤ 0,02,
  delik doldurma, dış uzaklık, ölçek.
- U-FACE-1..7 ↺ `faceTracker`: elips, yumuşatma, tutma/sönme, `faceContains`; yedek elips; bayat; kalibrasyon yokken birim matris.
- U-SAFE-1..5 `faceSource`: kamera→dünya dönüşümü (bilinen H), `dimMin` kıskacı, kapatma yolu yok (donmuş config, yazma reddi), test kaynağı önceliği.
- U-1EURO-1..3 · U-HAND-1..4 / U-POSE-1..3 (sahte `ctx.inputs`, `null` → `null`, aynalama, `validateManifest`).
- U-CAL-1..8 ↺ `homography`/`calibration` + çözücü + `fromJSON` · U-SET-1..3 kurulum ayarı şeması (bozuk → yok sayılır, H yeniden hesap, sürüm).
- U-BODY-1..6 gövde ışık bileşimi (sahte `renderer`/düğümler: yeniden derleme sayacı, `needs` filtresi, bayat → 0, `ctx.body` anahtarları,
  `trigger/reset`), `maskToWorld` saf eşleme · U-POST-1..3 devreye girme koşulu, config.
- U-LEG-1..6 `fromLegacyEffect` + 5 manifest (düz anahtar, aralık, eksik aralık hatası, anlık görüntü eşitliği, `applyParams`).
- U-EL-CAM-1..2 izin işleyicisi · U-STR-F8-1..5 yapı (katman sınırları, `legacy` içe aktarma 0, `deps` tam sürüm, fikstür/model betikleri, ayar anahtarı).

**E2E (`e2e-verifier`, Chromium + Electron; E86'dan; `window.studio` üzerinden, DOM seçicisiz):**
E86 boş sahne + kamera açık, kimse yok: tüm pikseller 0 · E87 sahte kamera hattı: `status running`, kare sayacı, boyut (y4m silüet, maske
kancası ayrı) · E88–E90 baseline imzaları (gommage gövde, parçacık, silhouetteGlow) · E91 yüz koruma, 5 efekt, bloom kapalı/açık ·
E92 yüz koruma gerçek hat (fikstür fotoğrafı, gerçek model) · E93 `verifyNoise` · E94 el sinyali (Chromium + Electron) · E95 poz sinyali ·
E96 kalibrasyon yükle/kalıcılık/gövde konumu · E97 fail-safe (akış durdur, yüz yok + gövde var) · E98 kamera izni (reddet; Electron
izin işleyicisi) · E99 bütçe + ağ 0 + FPS oranı · E100 5 efekt duman + `trigger/reset` · E101 postfx kapsamı (şekil sahnesi aynı, beden + bloom köşe 0) ·
E102 proje kaydet→aç (beden + hand). Fikstürler: `test/fixtures/generated/vision/{hand.mjpeg,body.mjpeg}` (indirilir, gitignore'lu) ve
`fake-camera.y4m` (silüet, betikle). Fikstür yoksa `global-setup` durur (K18).
F8b: E103 Önizleme 1–4 (tuşlar, Maske görünümünde tint rengi pikseli) · E104 Vision A (katman aç/kapa, yüz koruma kilitli: anahtar yok) ·
E105 sihirbaz akışı (sahte kamera, manuel 4 nokta, kabul ≤ 3 px) · E106 kurulum dışa/içe aktarma · E107 Vision düzeni ayarı kalıcı ·
E108 Tetikle/Space/R · E109 UI kare maliyeti.

**Otomatik test edilemeyenler:** gerçek kamera/projektör kalibrasyonu, gerçek yüzde göz güvenliği, macOS TCC / Windows gizlilik,
RTX 5070 bütçesi, ikinci ekran, paketli sürümde model/wasm (E: paketli varsa atlanabilir kontrol).

## 5. Kütüphane kararları (ADR-0012)

| Yetenek | Karar | Gerekçe |
|---|---|---|
| Segmentasyon, poz, el | `@mediapipe/tasks-vision` (seçildi, legacy'de kullanımda) → studio'ya tam sürüm bağımlılık | CATALOG: Apache-2.0, yeni karar yok; sıfırdan imkânsız |
| Modeller | selfie_segmenter, pose_landmarker_lite, hand_landmarker (seçildi; `fetch-models`) | CATALOG model satırları; `latest` etiketi hareketli, sürüm/sağlama toplamı **doğrulanacak** (T2) |
| 1€ filtre | sıfırdan (~40 satır); `1eurofilter` yalnız referans (LICENSE dosyası yok) | CATALOG kararı |
| Homografi, kalibrasyon, uzaklık alanı, maske EMA | sıfırdan = legacy kodunun kopyası (test edilmiş) | opencv.js gibi büyük bağımlılık gereksiz; denenmez |
| Postfx (bloom, anamorfik, iz, gren) | three `three/addons` TSL display node'ları (üçüncü taraf yeni yok) | legacy `postfx.js` aynı yol |
| Jest tanıma | F8'de yok (GestureRecognizer ertelendi) | ADR-0021 |
| Fikstür fotoğrafları | MediaPipe test görselleri (kökeni belgesiz → T2) | repoya girmez; kullanıcı teyidi |
| **`lab/` deneme görevleri** | **T1:** tasks-vision worker + GPU delegate (B/C yolu); `.mjpeg` sahte kamera; ana iş parçacığı FPS etkisi | ADR-0021 doğrulananları |

## 6. ADR'ler ve bloklu görevler

- ADR-0021, 0022, 0023 **Önerildi**: kullanıcı onayı gerekli. T3a ve sonrası (T3…T15a, T9, T11, T12) **bloklu** (T3, T4 ADR-0021; T5 0021+0023;
  T6a 0021; T6b 0022; T10 0023; T7/T8 0021; T15a 0021). T1 ve T2 bloklu değil. F8b ayrıca F8a onayına bağlı.
- **Bloklu: önce /tasarim** gerektiren ekran yok. Tasarımda olmayan küçük öğeler (kamera kapalı durum rozeti, "Kalibrasyon yok" satırı,
  yedek elips göstergesi) tasarım dilinin mevcut bileşenleriyle kurulur ve "kullanıcı kontrolü"ne yazılır (F6b emsali).
- Kasıtlı sözleşme değişikliği: ADR-0019 §4 "video F8'e kadar hayır" notu bu fazda geçerliliğini yitirir (kamera izni açılır).

## 7. Riskler

- **R1 MediaPipe bütçesi:** F4'te seg+el+poz p50 24,6 ms "sınırda". Azaltma: `everyN`, seg kırpma, T1 ölçümü, K17 eşiği, C yolu (worker).
- **R2 Worker doğrulanmadı:** tasks-vision worker + GPU delegate + CSP bilinmiyor; A yolu çalışmazsa ADR-0021 B/C açılır.
- **R3 Baseline geometri farkı:** legacy imzaları 1280×720 popup'ta; studio çıktısı 1920×1080 sanal hedef + güvenlik bileşimi. İmzalar göreli
  (gövde yaması, oran) ama tolerans ±3'ü aşabilir. Önlem: eşleşme yoksa farkın nedeni (sözleşme farkı vs hata) raporlanır; baseline yalnız
  kullanıcı onayıyla güncellenir.
- **R4 Gövde quad'ı yeniden derleme:** beden operatörü ekleme/silmede shader derlemesi (eski motorla aynı); ilk ekleme gecikmesi ölçülür.
- **R5 Fikstür kökeni/geometrisi:** MediaPipe fotoğrafları belgesiz; portre 640×1000 sahte kamera olarak kabul edilmeyebilir (T1/T2).
- **R6 Yüz modeli yanlış eşleme:** gerçek hat E92 eşiği ilk ölçümle kesinleşir; poz-lite uzak/dönük yüzde başarısız olabilir (yedek elips bunun içindir).
- **R7 Eski kısma çakışması:** efektlerin kendi yüz kısması + platform kısması oranı değiştirebilir (K2); kural köprüde kapatma.
- **R8 Model dağıtımı:** ~14 MB model ve wasm paket boyutunu artırır; `postinstall` ağ yokken geçer ama model eksik → `global-setup`/uygulama
  açılışı anlaşılır hata (kamera açılmaz, uygulama sürer).
- **R9 Headless kare hızı:** vision açıkken Chromium headless FPS düşük; FPS oranı (kapalı/açık aynı ortamda) ölçülür, mutlak değil.
- **R10 Efekt parametre sayısı:** gommage ~100 parametre; düz anahtar + `group` ile Inspector uzar; alt grup başlıkları kaybolur (yalnız `temel`/`gelismis`).
  Etki F8b'de (T27) görülür; gerekirse ADR-0018'e `section` alanı önerilir (yeni ADR).
