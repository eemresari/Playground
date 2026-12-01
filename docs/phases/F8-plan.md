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

## 2.1 F8b1 ayrıntılı plan (2026-12-01, dal `faz/08b1-onizleme-vision`; T25–T27 = F8b2, burada yok)

**Dayanak:** ADR-0011/0021/0022/0023/0025 (yeni ADR gerekmez). Tasarım **seçili**, yeni /tasarim yok: önizleme `docs/design/README.md` satır
"Önizleme / çıktı düzeni" (1 · Tek monitör) ve "Vision paneli" (A · Katman listesi; ayar `VisionAyar`); yerel kaynaklar
`docs/design/kaynak/ekranlar/Main.dc.html` (görünüm düğmeleri 1–4, meta `60 fps · 16.4 ms · seg 5.8 ms`), `VisionKatman.dc.html` (sol panelde
**Sahne · Vision · Kütüphane** sekmeleri, katman satırı: göz düğmesi 32 px + renk kutusu + ad + alt metin + opaklık %; "Önizlemede: Hepsi / Seçili /
Çıktı üstünde"; Inspector katman ayarı; altta durum satırı), `VisionAyar.dc.html` (4 düzen kartı). Tasarımda olmayan, mevcut bileşenlerle kurulan
öğeler ("Ayarlar" düğmesi + diyalog çerçevesi, "veri yok" satırı, görünüm çubuğundaki ayna anahtarı) "kullanıcı kontrolü"ne yazılır (F6b emsali).

**Sabit F8a API'si (tarandı):** `main.js` (vision/mask/dist/faceSource/calibration/`settings` burada kurulu, `createRenderer`, `panels:{sahne,sinyaller,
inspector}` fabrikaları, `bindShortcuts`, `installTestHooks`), `core/render/index.js` (`composite()` 4. adım önizleme: `safety.render(previewTarget)`;
`readOutput('preview'|'projector')`), `core/render/{body,safety,faceSource}.js` (`faceSource.cameraEllipse` kamera uv), `core/inputs/{mask,distance}.js`
(`mask.cpu/bytes/version/bbox`, `emaAlpha`, `invert` değiştirilebilir alanlar; `dist.bytes/outBytes`), `core/inputs/vision.js`
(`frame() {width,height}`, `pose() {score,landmarks}`, `hands() {hands:[{handedness,landmarks}]}`, `stats()`), `camera.video`, `ui/app.js` (`deps`,
`factories`, üst çubuk `header.app-bar`), `ui/panels/{viewport,scene,inspector}.js`, `ui/shortcuts.js` (saf `shortcutFor`, `bindShortcuts`),
`platform/settings.js` (`get/set`, JSON; anahtarlar `playground.layout`, `studyo.kurulum`), `config.ui.*` (`layout`, `viewport`, `strip`...).

### Kararlar (plan; ADR gerektirmez)
1. **Varsayılan görünüm `output` (Çıktı)**, oturum durumu (kalıcı değil): mevcut K15/E68/E86 "önizleme tüm pikseller 0" testleri değişmez. Simülasyon varsayılanı
   istenirse tek config satırı (`ui.preview.defaultView`); kullanıcı kontrolüne yazılır.
2. **Önizleme görünümleri yalnız önizleme canvas'ını etkiler.** Projektör yolu (`outTarget`, `safety.render` → projektör) bayt bayt aynı kalır; görünümler
   güvenlik bileşimi çıktısını (`program` + yüz kısması) kaynak alır. Yüz koruma platformda, görünüm/katman anahtarı yüz kısmasına erişemez (ADR-0006/0022).
3. **GPU görünümleri** `core/render/preview.js` (three/webgpu; kendi küçük `DataTexture`'ları `mask.bytes` sürüm bazlı, kamera için `VideoTexture(camera.video)`;
   yalnız görünüm ≠ output ve katman açıkken yüklenir → varsayılanda sıfır maliyet): **Çıktı** = bugünkü bileşim · **Maske** = kamera (opaklık `kamera`) + maske tonu
   (`maskTint`, opaklık `maske`), program ışığı YOK · **Simülasyon** = kamera × `simCameraDim` taban + bileşim çıktısı toplamsal (kalibrasyon varsa H ile oturtma
   **doğrulanacak** (T20 önce `lab/`'da TSL örneklemesi dener); olmazsa "contain" ve kalibrasyon yok rozeti — F8b1 kabulü warp'sız yeterli) · **Hizalama** = kamera taban
   (GPU) + kalibrasyon noktaları/çıktı çerçevesi **2B overlay'da** (T24). **Ayna** yalnız 1–3 (kamera tabanlı), Çıktı hiç aynalanmaz; yalnız önizleme (ctx.body/projektör etkilenmez).
4. **Overlay 2B canvas** (DOM, önizleme canvas'ının üstü, `pointer-events:none`; WebGPU'ya dokunmaz): kenar alanı (`dist.bytes` → ImageData tonu), iskelet, el, kırpma
   dikdörtgeni, yüz elipsi. Yüz elipsi **her görünümde ve her katman kapalıyken çizilir** (kapatılamaz; elips `null` ise yok). Kırpma çizimi `vision.cropRect()` ister
   (F8a'da yok): T24 salt okunur erişimci ekler; yoksa satır "veri yok" soluk kalır (kabul bunu bekler, yalnız `cropRect` varsa çizilir). Landmark alan adları
   (`x,y` 0..1 kamera uzayı, `visibility`) `workerCore.js`'ten **doğrulanacak** (T24 ilk adım).
5. **Katman modeli tek kaynak** `ui/vision-model.js` (saf, DOM'suz): katmanlar `kamera, kirpma, maske, kenar, iskelet, el, yuzKoruma(kilitli)`; durum `{visible, opacity}`;
   `scope` (`hepsi|secili|cikti`), `selected`, `view`, `mirror`, `layout`; `layerVisibility(view, scope, selected, state)` saf. Kalıcı: settings `playground.vision`
   `{version:1, layout, mirror, scope, layers:{id:{visible,opacity}}, mask:{emaAlpha, invert}}` (proje dosyası ve geri al geçmişi **dışı**). `yuzKoruma` ne serileştirilir ne
   yazılır. Katman seçimi node seçimini boşaltır ve tersi. Inspector katman ayarı F8b1'de **yalnız canlı uygulanabilenler**: opaklık (hepsi), Maske: yumuşatma
   (`mask.emaAlpha`), ters çevir (`mask.invert`). Eşik/kayıpta tutma/kırpma/model/işlemci `config` donuk ve worker'a taşınır: salt-okunur gösterim "yeniden başlatma
   gerektirir", yazılabilir hâli F8c (çağıran kullanıcıya bildirir).
6. **Kısayollar** (`shortcuts.js`, saf eşleme; odak düzenlenebilirken ve diyalog açıkken çalışmaz): `1`–`4` görünüm, `Shift+1`–`Shift+6` katman aç/kapa (Kamera…El;
   `code: Digit1..6`, Türkçe/Latin düzenden bağımsız), `M` ayna. `V` (Vision düzeni) **bağlanmaz** (açık soru, düzen A tek).
7. **Ayarlar** (yeni ekran yok, tek kart): üst çubukta "Ayarlar" düğmesi → `role=dialog`, "Görünüm › Vision paneli düzeni": 4 kart (A seçili/etkin; B, C, D `disabled` + "sonra").

### Dosya sahipliği (aynı dosyaya yalnız tek görev dokunur; T19a önce biter)
| Görev | Dokunduğu dosyalar |
|---|---|
| T19a (hazırlık) | `src/config.js` (yalnız `ui.preview`, `ui.vision` bölümleri), `src/ui/vision-model.js` (yeni), `src/core/render/previewGeometry.js` (yeni, saf: `fitRect`, `mirrorU`), `src/ui/overlay/overlay.js` (yeni **iskelet**: `createOverlay({model, data, config}) → {element, setView, tick, stats, dispose}`, boş canvas), `src/main.js`, `src/testHooks.js`, `src/ui/app.js` (yalnız `deps` geçişi: `visionModel`, `overlay`, `visionStats`), `src/ui/styles/{preview,vision}.css` (boş) + `index.css` import satırları |
| T20 | `src/core/render/preview.js` (yeni), `src/core/render/index.js` (`previewState` parametresi, `composite()` 4. adımda görünüm dalı), `src/ui/panels/viewport.js` (görünüm düğmeleri, ayna, meta `seg ms`, `deps.overlay.element` bağlama), `src/ui/shortcuts.js` |
| T21 (designer) | `src/ui/styles/preview.css` (`.vp-views`, `.vp-view[aria-pressed]`, `.vp-view-key`, `.vp-mirror`, `.vp-hud`, `.vp-legend`, `.vp-chip`) |
| T22 | `src/ui/panels/vision.js` (yeni), `src/ui/panels/vision-inspector.js` (yeni), `src/ui/panels/scene.js` (3. sekme), `src/ui/panels/inspector.js` (katman görünümüne yönlendirme), `src/ui/settings-dialog.js` (yeni), `src/ui/app.js` (yalnız "Ayarlar" düğmesi) |
| T23 (designer) | `src/ui/styles/vision.css` (`.vz-list`, `.vz-row`, `.vz-eye`, `.vz-swatch`, `.vz-name`, `.vz-sub`, `.vz-op`, `.vz-lock`, `.vz-scope`, `.vz-dialog`, `.vz-layout-card`), `inspector.css` (yalnız `.vz-` katman bölümü) |
| T24 | `src/ui/overlay/**` (iskelet dolar), `src/core/inputs/vision.js` (yalnız `cropRect()` salt okunur erişimci) |
| T30 (test-engineer) | `test/unit/ui/{vision-model,preview-model,shortcuts-f8b1,overlay-model}.test.js`, `test/unit/render/preview.test.js`, `structure-f8.test.js` ekleri |
| T31 (e2e-verifier) | `test/e2e/{preview,vision-panel}.spec.js`, `test/e2e/helpers/{preview,vision-panel}.js`, `e2e.config.js` (yalnız `preview` bölümü) |

### Görevler ve sıra (tahmini süre; ADR-0025: her biri ≤ ~40 araç çağrısı, aşarsa bölünür)
```
T19a hazırlık: config + vision-model + geometri + overlay iskeleti + main/testHooks/app.deps (studio-dev, 30 dk)   [önce, tek başına]
  ├─ T20  preview.js + index.js + viewport.js + shortcuts.js (studio-dev, 70 dk; GPU kısmı için önce lab spike: VideoTexture + toplamsal bileşim, 15 dk)
  ├─ T22  Vision paneli A + Inspector katman ayarı + Ayarlar diyaloğu (studio-dev, 70 dk)
  ├─ T24  overlay'lar (studio-dev, 40 dk; yalnız ui/overlay/** + vision.cropRect)
  ├─ T21  önizleme stili (designer, 20 dk)       ← sınıf adları yukarıda sabit; T20/T22 ile paralel
  └─ T23  Vision/Ayarlar stili (designer, 25 dk)
(T20, T22, T24 paralel: dosya kesişimi yok; hepsi T19a'nın `vision-model` API'sine dayanır) → T30 birim ∥ T31 e2e (yalnız Chromium) → kapı → reviewer → T14-benzeri belgeler
```
Toplam ≈ 2,5–3 saat; ADR-0025 gereği F8b1 sonunda `/clear`, F8b2 ayrı kapı.

**T19a API sözleşmesi:** `createVisionModel({ settings, config, onMask })` → `{ layers(), layer(id), setVisible(id, on), toggleIndex(i), setOpacity(id, v), view(), setView(v),
mirror(), setMirror(b), scope(), setScope(s), selected(), select(id|null), layout(), setLayout(id), maskParam(k), setMaskParam(k, v), subscribe(fn), snapshot() }`;
`config.ui.preview = { defaultView:'output', views:['simulation','mask','align','output'], keys, simCameraDim:0.35, maskTint:{ rgb:[180,140,255], alpha:0.5 },
mirrorDefault:true, hudMs:500 }`, `config.ui.vision = { settingsKey:'playground.vision', version:1, defaultLayout:'katman', layouts:[{id:'katman',available:true},
{id:'hat'|'mozaik'|'karisik', available:false}], scopes, layers:[{id,label,token,opacity(Kamera 0.4, Maske 0.5, Kenar 0.55, diğer 1), locked?}], overlay:{ellipseAlpha,
lineWidthPx, pointRadiusPx, edgeAlpha, edgeRgb:[107,140,255]}, mask:{emaMin:0.05, emaMax:1, emaStep:0.01} }`. Renkler token'dan (`tokens.css`), sayılar config'te.

### Kabul kriterleri (F8b1; K30–K44)
| # | Kriter (ölçülebilir) | Test |
|---|---|---|
| K30 | Görünümler: `1`–`4` ve viewport düğmeleri `test.preview.view()` değerini `simulation/mask/align/output` yapar; odak metin/sayı alanındayken ve diyalog açıkken tuş etkisiz; açılış = `output`; 4 düğme `role=group` "Önizleme görünümü", `aria-pressed` tam biri true | U-PREV-1..4, U-KEY-1..4, E103 |
| K31 | **Projektör ve güvenlik değişmez:** 4 görünümde de aynı sabit sahnede `readOutput('projector')` pikseller eşit (±0), yüz elipsi uygulanan kısma `faceDim()` aynı; boş sahne + Çıktı görünümü önizleme tüm pikseller 0 (K15 korunur); `preview.js` projektör hedefini/`outTarget`'ı içe aktarmaz | E103, U-STR-F8B1-1, U-SAFE-6 |
| K32 | Maske görünümü (sentetik gövde, kamera kapalı): gövde merkezi önizleme pikseli = `maskTint.rgb × maskTint.alpha` ±6/kanal (sRGB kodlu), gövde dışı köşe ≤ 2; maske yokken tümü 0; `maske` opaklığı 0 → tümü 0 | E103, U-PREV-5 |
| K33 | Kamera tabanı: sahte kamera açıkken Maske ve Simülasyon'da kamera katmanı piksel sayısı > 0, Çıktı'da 0; kamera kapalıyken Simülasyon önizlemesi = Çıktı önizlemesi (±1); `kamera` opaklığı 0 → kamera katkısı 0 | E103, U-PREV-6 |
| K34 | Ayna: `M`/düğme `mirror()` değiştirir, ayar kalıcı; `mirrorU(u)=1−u` ve overlay x'i aynı kuralı kullanır; Çıktı görünümü ve projektör aynalanmaz (K31 piksel eşitliği ayna açıkken de) | U-GEO-1..3, U-PREV-7, E103 |
| K35 | Vision A listesi: sekme sırası Sahne · Vision · Kütüphane; satırlar Kamera, Kırpma, Maske, Kenar alanı, İskelet, El, Yüz koruma (7); göz düğmesi `aria-pressed`; alt metin vision durumundan (`selfie · N ms`); kapa/aç `test.vision.layers()` ve overlay'ı değiştirir (E104) | U-VZ-1..4, E104 |
| K36 | **Yüz koruma satırı kilitli:** `data-locked`, anahtar/`role=switch`/göz düğmesi yok (`aria-pressed` yok), kilit simgesi `title`="Kapatılamaz"; `Shift+7`/tıklama/`setVisible('yuzKoruma')` hiçbir şey değiştirmez; ayar kaydında anahtar yok; tüm katmanlar kapalıyken yüz elipsi overlay'ı yine çizilir | U-VZ-5..7, U-SAFE-6, E104 |
| K37 | Katman durumu `playground.vision`'a kalıcı (yenilemede aynı); proje kanonik baytı ve geri al geçmişi değişmez (katman aç/kapa `history` artırmaz); sürüm/biçim bozuksa varsayılan + tek uyarı | U-VZ-8..9, E104 |
| K38 | Inspector katman ayarı: katman seçilince Inspector katman görünümü (opaklık; Maske: yumuşatma `mask.emaAlpha` aralığı [0,05; 1], ters çevir `mask.invert` canlı uygulanır); düğüm seçilince katman seçimi kalkar ve tersi; salt-okunur satırlar yazılamaz | U-VZ-10..12, E104 |
| K39 | Vision düzeni ayarı: Ayarlar diyaloğunda 4 kart, A seçili, B/C/D `disabled`; değer `playground.vision.layout='katman'`, geçersiz → `katman`; yenilemede korunur; proje dosyasında yok; Esc diyaloğu kapatır, odak geri döner | U-VZ-13, E107 |
| K40 | Overlay: sentetik gövde + yüz → yüz elipsi merkezi `faceEllipse()` ±3 px (overlay kutusunda); kenar alanı tonlu piksel gövde sınırında > 0; gerçek hat (body.mjpeg) iskelet ≥ 11 nokta, (hand.mjpeg) 21 nokta ≤ 5 s; katman kapalı → o katman çizimi 0 (`test.overlay.stats()` katman başına çizilen öğe/piksel sayacı) | U-OV-1..6, E104 |
| K41 | UI maliyeti (E109 F8b1): Vision sekmesi açık + 4 katman + Maske görünümü + sentetik gövde: `test.ui.stats().p95Ms` ≤ `e2e.ui.budget.uiP95Ms` (1,5), kare sayısı oranı (Maske/Çıktı) ≥ `frameRatioMin` (0,9), overlay çizim p95 ≤ 2 ms (config `ui.overlay.drawBudgetMs`; ilk ölçümle kesinleşir ve rapora yazılır) | E109 |
| K42 | Çevrimdışı/siyah: yeni varlık ve ağ isteği 0; konsol hatası 0; saf siyah zemin (Çıktı) K15 aynen | E103, E104 |
| K43 | Katman sınırları: `core/render/preview.js` ui/platform içe aktarmaz; `ui/overlay/**` three/WebGPU içe aktarmaz; `ui/vision-model.js` DOM/three yok; `window.studio.test` ataması yalnız main.js; `config` dışında sihirli sayı yok (renkler token'dan) | U-STR-F8B1-1..4 |
| K44 | Regresyon: mevcut birim ve e2e yeşil (K22 çizgisi); **kasıtlı değişenler adlarıyla:** `shortcuts` eşleme tabloları, `scene` sekme sayısı (2→3) ve ilgili E60/E64 seçicileri, `testHooks` anahtar listesi (`preview`, `overlay`, `vision.layers`) | tüm koşu |

### Test planı
**Birim (`test-engineer`, T30):** U-VZ-1..13 `vision-model` (katman listesi/sırası, kilit, kalıcılık, bozuk kayıt, seçim karşılıklı dışlama, mask param aralığı/uygulama, scope) ·
U-PREV-1..7 `layerVisibility` + görünüm durumu + `preview.js` saf yardımcıları (tint hesabı, kamera kapalı→taban 0, uniform değerleri; sahte renderer'la, `frame.test.js` kalıbı) ·
U-GEO-1..3 `fitRect` (letterbox/pillarbox), `mirrorU` · U-KEY-1..4 `shortcutFor` (1–4, Shift+Digit `code`, düzenlenebilir/diyalog bastırma, mevcut kısayollar bozulmadı) ·
U-OV-1..6 overlay saf dönüşümleri (uv→px, ayna, landmark bağları, elips) · U-SAFE-6 (yüz koruma yazılamaz, `config.safety` donuk) · U-STR-F8B1-1..4 (K43).
**E2E (`e2e-verifier`, yalnız Chromium, `window.studio.test` + DOM; Electron'a dokunulmaz):** `preview.spec.js`: **E103** (1–4 tuşları + düğmeler, Maske tint pikseli K32, kamera tabanı K33 sahte kamera, ayna, projektör eşitliği K31, K15 aynen) ·
`vision-panel.spec.js`: **E104** (Vision A: katman aç/kapa, yüz koruma kilitli, Inspector katman ayarı, overlay sayaçları; iskelet/el için body/hand fikstürü), **E107** (Vision düzeni ayarı kalıcı, yenileme, Esc) ·
**E109 F8b1 kısmı** (K41, `preview.spec.js` içinde, ölçüm `recordMetric`). E105/E106/E108 F8b2.
**Otomatik test edilemeyenler → kullanıcı kontrolü:** gerçek kamerada Simülasyon/Maske/Hizalama görünümlerinin okunaklılığı ve ayna yönü, Simülasyon'da kalibrasyonlu oturtma (yapıldıysa), overlay renk/çizgi beğenisi, görünüm çubuğu + Ayarlar düğmesi/diyaloğu, RTX 5070 + gerçek projektörde önizleme maliyeti.

### Kütüphane adayları (ADR-0012)
Yeni bağımlılık **yok**. Önizleme kompoziti three `three/webgpu` (`VideoTexture`, `DataTexture`, `MeshBasicNodeMaterial`; sürüm 0.181 `.d.ts`'den **doğrulanacak**), overlay Canvas 2D API (MediaPipe `DrawingUtils` gerekmez: iskelet/el bağlantı listeleri küçük sabit; `lib-scout` gerekmez). Deneme: `lab/` T20 spike (VideoTexture WebGPU + toplamsal Simülasyon + isteğe bağlı homografi örneklemesi).

### Riskler (F8b1)
- **R11 VideoTexture/gizli video:** kamera `<video>` 2×2 px `opacity:0` (config); VideoTexture karelerinin güncellenmesi ve WebGPU'da `copyExternalImageToTexture` maliyeti **doğrulanacak** (spike). Önlem: yalnız ilgili görünümde/katmanda yüklenir; olmazsa ImageBitmap yolu.
- **R12 Varsayılan görünüm:** tasarımda Simülasyon 1. sırada; `output` varsayılanı mevcut testleri korumak içindir, kullanıcı kontrolünde teyit edilir.
- **R13 Overlay ile GPU görünümü hizası:** letterbox (contain) hesabı iki tarafta aynı `fitRect`; dockview yeniden boyutlanmasında bir kare kayma olabilir. Önlem: overlay boyutu canvas CSS kutusundan her karede.
- **R14 `1`–`4` kısayolu çakışması:** Inspector sayı alanları/kaydırıcılar odakta; `isEditable` ve diyalog korumaları ayrıca sınanır. `V` bağlanmaz.
- **R15 Inspector ayar kapsamı:** Eşik/kırpma/model/işlemci yazılabilir değil (donuk config + worker); tasarımdaki bu kaydırıcılar salt-okunur. Kullanıcıya bildirilir; F8c.
- **R16 Kırpma verisi:** `vision.cropRect()` yoksa Kırpma satırı "veri yok"; eklenirse worker/vision.js sözleşmesine dokunmaz (yalnız son kırpma kutusu).
- **R17 Ayarlar diyaloğu:** ayrı Ayarlar ekranı tasarımı yok; tek kart + mevcut diyalog bileşenleri (kullanıcı kontrolü).

## 2.2 F8b2 ayrıntılı plan (2026-12-01, dal `faz/08b2-kurulum`; kapsam ADR-0026 çekirdek kesimi)

**Dayanak:** ADR-0011/0016/0023/0025/0026 (hepsi Kabul; **yeni ADR gerekmez, BLOKLU görev yok**). Tasarım **seçili** (`docs/design/README.md` "Kurulum /
kalibrasyon" › **1 · Sihirbaz**; yerel kaynak `docs/design/kaynak/ekranlar/KurulumSihirbaz.dc.html`), yeni /tasarim gerekmez. Tasarım 6 adım + içe/dışa aktar
gösterir; F8b2 yalnız **3 adımı** kurar (Kamera, Projektör, Kalibrasyon). Ses girişi, İnce ayar, Gecikme adımları, içe/dışa aktarma (E106), Inspector grup
başlıkları ve Karart **kapsam dışı** ("Sonra"); tasarımdan bu sapma "kullanıcı kontrolü"ne yazılır.

**Koddan doğrulanan mevcut durum (tarandı):** (1) Teknik kabuk = `ui/shell.js` `mountTechShell` (Kamera: aç/kapat, Kalibrasyon: otomatik, Tetikle, Sıfırla; sabit
konumlu `.tech-shell` şeridi); tek bağlayıcı `main.js` (~satır 479-485, `import` satır 56). F5 "teknik kabuk" başka dosya yok, testlerde `tech-shell` başvurusu yok.
İşler `window.studio.{inputs.camera, calibration, commands}` yüzünde kalır. (2) `calibrationService` (`core/calib/service.js`): `runAuto/cancel/setPoints/nudge/save/reset/
status/subscribe` var; **projektöre tek nokta gösterme (`pattern.dot`) servis yüzünde yok** (yalnız runner kullanır). (3) Kamera aygıt seçimi var: `camera.devices()`,
`camera.start(deviceId)`, kayıt `studyo.kurulum.camera.deviceId` (`core/inputs/camera.js`). (4) **Projektör ekran seçimi yalnız Electron yerel menüsünde**
(`electron/main.js` `projector-display` alt menüsü, `setProjectorDisplay`, `projectorPref` yalnız çalışma süresince); renderer'a ekran listesi/seçimi açan IPC kanalı yok
(preload `studioHost` anahtar listesi E42'de mühürlü). Kalıcı ekran kimliği `setup.js` şemasında yok (ADR-0023 "kalıcı projektör ekranı seçimi" der). (5) `commands.trigger/reset`
`bridge.trigger/reset`'e gider (operatörde `trigger?()/reset?()` isteğe bağlı); **düğümün tetiklenebilir olduğunu soran saf erişimci yok** (Inspector düğmeyi koşullu göstermek
için gerekir). (6) `shortcuts.js`: `shortcutFor` saf, `EDIT_SHORTCUTS`/`SELECTION_SHORTCUTS` tabloları, `Delete` kapsamı `DELETE_SCOPE_TAGS`; Space/R yok.

### Kararlar (plan)
1. **Sihirbaz = üst çubuktaki "Kurulum" düğmesiyle açılan modal `<dialog>`** (Ayarlar diyaloğu emsali, `ui/settings-dialog.js`: Esc kapatır, odak açana döner, açıkken
   `hasOpenDialog` kısayolları susturur). Kendiliğinden açılmaz (kamera da kendiliğinden açılmaz, K19). Düzen: solda 3 adım (Kamera · Projektör · Kalibrasyon, `aria-current=step`),
   ortada etkin adım kartı, altta Geri/Atla/İleri. Durum modeli saf `ui/setup-model.js` (DOM'suz); DOM `ui/setup/**`. Sihirbaz proje dosyasına/`history`'ye yazmaz.
2. **Kamera adımı:** aygıt listesi (`camera.devices()`), seçim → `camera.start(id)` (kayıt zaten camera.js'te), durum rozeti (off/starting/running/denied/error + Türkçe ileti),
   canlı önizleme = gizli `camera.video` karesi sihirbaz içindeki bir `<canvas>`'a `ui.tick` ile (en çok `config.ui.setup.previewHz`) çizilir; sihirbaz kapanınca abone kalkar.
3. **Projektör adımı:** `projectorView` durumu (bağlı/kapalı, çözünürlük), Aç/Kapat (`window.studio.projector`). **Electron'da** ekran listesi ve seçimi için dar köprüye
   **iki yeni kanal** eklenir (ADR-0016 §3 sabit-liste kuralı içinde, ADR gerekmez; F6a/F6b emsali): `displaysList` (invoke → `[{ id, label, width, height, primary, active }]`),
   `projectorDisplaySet` (invoke(id: sayı) → `{ ok }`; ana süreçte mevcut `setProjectorDisplay`). Renderer yalnız sayı kimlik gönderir; ana süreç kimliği liste ile doğrular. Tarayıcıda
   (`platform.displays === null`) liste yok, "Ekran seçimi yalnız masaüstü uygulamada" notu. **Kalıcılık:** `studyo.kurulum.projector = { displayId }` isteğe bağlı alan
   (sürüm 1 kalır; bozuk/yok → yok sayılır; `makeSetup/readSetup` diğer bölümleri korur); açılışta kayıtlı kimlik listede varsa `select`, yoksa mevcut varsayılan seçim. Kalıcılık
   **düşme sırasında en sondadır**: kapıya yetişmezse seçim yalnız oturum süresince (rapora yazılır).
4. **Kalibrasyon adımı:** üstte Otomatik/Manuel seçimi. **Manuel (4 nokta, legacy emsali `legacy/app/src/calib/calibrationUI.js`):** solda kamera görüntüsü (canvas) + 4 kamera
   tutamacı, sağda projektör çerçevesi (sade 16:9 siyah çerçeve; canlı projektör görüntüsü yok) + 4 projektör tutamacı; tutamaçlar DOM düğmesi (`role=slider`-benzeri değil,
   `button` + `data-handle`), sürükleme + ok tuşu (Shift büyük adım), başlangıç `config.calibration.defaultPoints`; "Uygula" → `calibration.setPoints(proj, cam, camSize)`;
   sonuç `errorPx` rozeti: **kabul ≤ `config.calibration.acceptPx` (3)**; "Kaydet" → `calibration.save()`; "Sıfırla" → `calibration.reset()`. **Otomatik:** `runAuto()`, ilerleme
   "Nokta i/N" (`status.progress`), İptal (`cancel`, Esc de), kamera kapalıysa düğme devre dışı + "önce kamerayı açın"; sonuç satırı found/total + `errorPx`, başarısız/reddedilen
   çözüm önceki H'yi korur (runner kalite kapısı F8a'da). Servis yüzüne **eklenir** (T25a): `showDot(u, v, radiusPx?)`/`clearDot()` (yalnız `!busy`; sihirbaz kapanınca/dispose'da `clearDot`);
   manuel akışta nokta gösterimi isteğe bağlı yardım ("Projektörde noktayı göster"), zorunlu değil. 5×4 ızgara ilerleme görseli otomatik kartında **sade ilerleme çubuğu** olarak kurulur.
5. **Teknik kabuk kalkar:** `ui/shell.js` silinir, `main.js`'ten `mountTechShell` import/çağrısı/`pagehide` satırı çıkarır (T27). Kamera aç/kapat → sihirbaz Kamera adımı;
   Kalibrasyon otomatik → sihirbaz Kalibrasyon adımı; Tetikle/Sıfırla → Inspector + Space/R. `window.studio` API'si **aynı kalır** (e2e akışları bozulmaz).
6. **Tetikle/Sıfırla (T27):** `bridge.canTrigger(id)`/`canReset(id)` (saf erişimci, hazır + açık + operatörde `trigger`/`reset` var) → `commands.canTrigger/canReset`.
   Inspector, seçili düğüm destekliyorsa parametre listesinin üstünde **"Tetikle"** ve **"Sıfırla"** düğmeleri (mevcut `.st-btn`, yeni stil yok), desteklemiyorsa hiç. Kısayol (`shortcuts.js`):
   `Space` → `triggerSelection`, `R` → `resetSelection` (seçili düğüm). Kurallar: **hiçbir değiştirici tuşla çalışmaz** (Cmd/Ctrl/Alt/Shift; `Cmd+R` yeniden yükleme geçsin),
   `e.repeat` yok sayılır, odak düzenlenebilirken ve diyalog açıkken etkisiz (`EDIT_SHORTCUTS` + `SELECTION_SHORTCUTS`'a eklenir), **odak yalnız gövde/canvas iken** (Space, odaktaki
   düğmeyi tıklatır: `DELETE_SCOPE_TAGS` kuralı aynen). Seçim yoksa komut çağrılmaz, durum çubuğunda "Önce bir düğüm seçin".
7. **E96 (T28): önce tanı, sonra düzeltme; sınır gevşetilmez** (`calibPx` 2 kalır). Kök neden tahmini aşağıda ("E96 kök neden").
8. Sayılar config'te: `config.ui.setup = { steps:[{id:'kamera'|'projektor'|'kalibrasyon', label}], previewHz, handleStep, handleBigStep, defaultMode:'manuel'|'otomatik' }`,
   `config.calibration.acceptPx = 3` (yeni; mevcut `maxErrorPx` ile ilişkisi T25a'da doğrulanır: `acceptPx ≤ maxErrorPx`). Renkler `tokens.css`'ten.

### E96 kök neden (tahmin; T28 ilk adımı doğrular)
Belirti: `x0` ölçülen 567, beklenen 564,5, sınır 2 px; **main'de de aynı sayılar** (deterministik, flaky değil). Test, tüm görüntüdeki parlak piksellerin sınırlayıcı kutusunu
(`bboxOf`, eşik 120) kalibrasyonsuz ve kalibreli ölçüp "önce"yi H ile eşliyor (`vision-flows.js` `calibration`); kodun H'si (`calibration.setPoints` → `body.js` Heff) doğrusal olduğu
için doğru uygulanıyorsa fark sıfıra yakın olmalı. Sonuç: **test ölçümü şüpheli (H1, ~%70)**: (a) sınırlayıcı kutu yalnız gövdeye değil **gövde dışı en uç parlak piksele** (parçacık, toz, hale
kalıntısı; beklenen x0≈169/1920 ≈ 0,088, torso+kafa şeklinin kendi kenarından (≈0,39) çok solda) bağlı, bu piksel ölçekle/yerle H ile aynı eşlenmiyor (parçacıklar yalnız maske uzayında konumlanır
ve piksel boyutu sabittir); ya da (b) kenar yumuşaklığı/hale **piksel cinsinden sabit** olduğundan eşik geçişi `k·d` yerine `k·C + d` kayar (k=0,5 ölçekte d(1−k) ≈ 2,5 px fark; test yorumundaki
"yumuşak kenar etkisi iptal olur" varsayımı bozulur). Gerçek **kod** hatası (H2, ~%30): `body.js`'te kamera/proje en-boy ya da aynalama dönüşümünün H ile çift uygulanması (x'te sabit sapma, y'de
yok); tek eksende (yalnız x0) ve yarım piksel sapma bunu da dışlamaz. T28 sırası: (1) `Maske bbox (px)` log satırı + önce/sonra görüntü kırpımı (artifact) ile x0 pikselinin gövdeye mi parçacığa mı
ait olduğunu, (2) ölçümü **torso satır bandında** (`torsoY` ±`config.mask.testShape.torsoRy/2`) ve satır profilinde tek eşik geçişi (ya da bbox yerine parlak-piksel ağırlık merkezi + genişlik) yapmaya
çevirme, sınır 2 px aynen, (3) hâlâ >2 px ise kod hatası: dur, `studio-dev` görevi (T28b) açılır ve rapora yazılır.

### Dosya sahipliği (aynı dosyaya yalnız tek görev dokunur)
| Görev | Dokunduğu dosyalar |
|---|---|
| T25a (hazırlık, önce) | `src/config.js` (yalnız `ui.setup`, `calibration.acceptPx`), `src/ui/setup-model.js` (yeni, saf), `src/ui/setup/{wizard,step-camera,step-projector,step-calibration}.js` (yeni; wizard çerçevesi **tam**, adım dosyaları sözleşmeli **boş iskelet**), `src/core/calib/service.js` (yalnız `showDot/clearDot`), `src/core/calib/setup.js` (yalnız isteğe bağlı `projector.displayId`), `src/main.js` (sihirbaz kurulumu + `deps`; teknik kabuğa **dokunmaz**), `src/testHooks.js` (`test.setup`), `src/ui/app.js` ("Kurulum" düğmesi + `deps.setupWizard`), `src/ui/styles/setup.css` (boş) + `index.css` import satırı |
| T25b | `electron/{preload.cjs,config.js,main.js}`, `electron/lib/{ipc.js,ipcRules.js}`, `src/platform/{electron.js,browser.js,index.js}` (`platform.displays`) |
| T25c | `src/ui/setup/step-camera.js`, `src/ui/setup/step-projector.js` |
| T25d | `src/ui/setup/step-calibration.js` (manuel + otomatik; tek dosya, ~250 satır sınırı aşılırsa `step-calibration-manual.js` yeni dosya) |
| T26 (designer) | `src/ui/styles/setup.css` (`.su-dialog`, `.su-steps`, `.su-step[aria-current]`, `.su-card`, `.su-nav`, `.su-device`, `.su-badge`, `.su-view`, `.su-handle`, `.su-progress`; adlar T25a'da sabit) |
| T27 | `src/core/render/bridge.js` (`canTrigger/canReset`), `src/ui/panels/inspector.js` (düğme bölümü), `src/ui/shortcuts.js`, `src/main.js` (**T25a bittikten sonra**: komutlar + `bindShortcuts` + teknik kabuk kaldırma), `src/ui/shell.js` (**silinir**) |
| T28 (E96) | `test/e2e/helpers/vision-flows.js` (yalnız `calibration` akışı), `test/e2e/e2e.config.js` (yalnız `vision`/`calibBand` ek sabitleri); kod hatası çıkarsa T28b |
| T32 (test-engineer) | `test/unit/ui/{setup-model,shortcuts-f8b2,setup-structure}.test.js`, `test/unit/calib/{service-dot,setup-projector}.test.js`, `test/unit/electron/displays.test.js`, `test/unit/render/bridge-trigger.test.js`, `test/unit/structure-f8b2.test.js` |
| T33 (e2e-verifier, Chromium) | `test/e2e/{setup-wizard,trigger}.spec.js`, `test/e2e/helpers/{setup-wizard,trigger}.js`, `e2e.config.js` (yalnız `setup` bölümü) |
| T34 (e2e-verifier, Electron) | `test/e2e/electron/setup.spec.js`, `test/e2e/electron/projector.spec.js` (yalnız `STUDIO_HOST_KEYS`), `test/e2e/helpers/electron.js` (gerekirse) |

### Görevler ve sıra (her biri ≤ ~40 araç çağrısı; ADR-0025)
```
T25a  hazırlık: config + setup-model + wizard çerçevesi + servis showDot + setup.js projector alanı + main/app/testHooks (studio-dev, 40 dk)   [önce]
T25b  Electron: displaysList/projectorDisplaySet kanalları + platform.displays (studio-dev, 40 dk)                                              [T25a ∥ T25b]
  ├─ T25c  Kamera + Projektör adımları (studio-dev, 40 dk)          ← T25a (+T25b arayüzü sabit: platform.displays)
  ├─ T25d  Kalibrasyon adımı manuel + otomatik (studio-dev, 45 dk)  ← T25a
  ├─ T26   sihirbaz stili (designer, 35 dk)                          ← T25a (sınıf adları sabit)
  ├─ T27   Tetikle/Sıfırla + Space/R + teknik kabuk kaldırma (studio-dev, 30 dk)   ← T25a (main.js)
  └─ T28   E96 tanı + düzeltme (e2e-verifier, 30 dk; kod hatasıysa T28b studio-dev)
(T25c, T25d, T26, T27, T28 paralel: dosya kesişimi yok) → T32 birim (test-engineer, 45 dk) ∥ T33 e2e Chromium (50 dk) → T34 e2e Electron (30 dk) → kapı → reviewer → belgeler
```
Toplam ≈ 2,8–3 saat duvar saati (≈ 6 saat ajan emeği); tek kapı, kapıda **Electron projesi bir kez** (T34 + E96 + E42 + smoke), Chromium tam koşu bir kez, sonra yalnız düşen test (ADR-0025).

**T25a API sözleşmesi:** `createSetupModel({ config, camera, calibration, projector, displays, settings }) → { steps(), step(), setStep(i|id), next(), back(), skip(), complete(id) (durumdan türetilir: kamera=`camera.status==='running'`,
projektör=`projector.connected`, kalibrasyon=`calibration.status.state!=='none'`), mode(), setMode('manuel'|'otomatik'), manual: { points(), setPoint(kind:'cam'|'proj', i, [u,v]), nudge(kind,i,dx,dy,big), canApply(), accept(errorPx) → errorPx<=config.calibration.acceptPx }, subscribe(fn) }`;
`createSetupWizard({ model, deps:{ camera, calibration, projector, displays, ui, config } }) → { element: HTMLDialogElement, open(opener), close(), isOpen(), dispose() }`; adım modülü `createStep({ model, deps, config }) → { element, onShow(), onHide(), dispose() }`
(T25c/T25d yalnız kendi dosyalarını doldurur). `platform.displays = { list(): Promise<[...]>, select(id): Promise<{ok}>, onChange(fn)?: () => void } | null`. Servis: `calibration.showDot(u, v, radiusPx?) → { ok } | { ok:false, code:'busy' }`, `clearDot()`.

### Kabul kriterleri (F8b2; K45–K59)
| # | Kriter (ölçülebilir) | Test |
|---|---|---|
| K45 | Sihirbaz çerçevesi: üst çubukta "Kurulum" düğmesi `role=dialog` açar; **tam 3 adım** sırası Kamera, Projektör, Kalibrasyon (`aria-current=step` tek); Geri/Atla/İleri çalışır (ilk adımda Geri, son adımda İleri `disabled`); Esc kapatır ve odak düğmeye döner; açıkken `1`–`4`/Space/R etkisiz; **Ses girişi/İnce ayar/Gecikme adımı ve içe/dışa aktar düğmesi DOM'da yok**; açılış kamera/projektör/desen durumunu değiştirmez | U-SETUP-1..4, E105 |
| K46 | Kamera adımı: aygıt listesi `camera.devices()` kadar satır; seçim `camera.start(id)` çağırır ve `status` `running` olur ≤ 5 s (sahte kamera); önizleme canvas'ı piksel > 0 (kamera karesi); durum rozeti off/running/denied/error metni; izin reddi → Türkçe ileti, konsol hatası 0; seçilen kimlik `studyo.kurulum.camera.deviceId`'de kalıcı (yenileme sonrası liste seçili); sihirbaz açıldığında kamera `off` kalır (K19) | U-SETUP-5..7, E105, E110 |
| K47 | Projektör adımı: durum `projectorView` ile aynı (bağlı/kapalı, çözünürlük); Aç/Kapat `window.studio.projector.connected`'ı değiştirir; **Electron:** `displaysList` iki sahte ekran döner, seçim ≤ 2 s içinde `studioShell.projector.displayId`'i değiştirir ve çıktı pikselleri siyah kalır (K15); **tarayıcı:** liste yok + "yalnız masaüstü" notu; kayıt `studyo.kurulum.projector.displayId` (bozuk → yok sayılır, diğer bölümler korunur); kayıtlı kimlik listede yoksa varsayılan seçim, uyarı ≤ 1 | U-SETUP-8..9, U-SET-4..5, U-EL-DISP-1..3, E110 |
| K48 | **Manuel 4 nokta (kabul ≤ 3 px):** 4 kamera + 4 projektör tutamacı (8 `data-handle`), ok tuşu `config.ui.setup.handleStep` adım (Shift `handleBigStep`), değer [0,1] sınırlı; "Uygula" yalnız 4 nokta tamamken etkin; bilinen ölçek 0,5 + öteleme (0,25) noktaları uygulanınca `calibration.status.errorPx ≤ 3` ve rozet "kabul"; 3 px üstü → "reddedildi" ve önceki kalibrasyon korunur; uygulanan kalibrasyonla sentetik gövde projektör pikselinde **±3 px** (K11 ölçüm yöntemi, E96 düzeltilmiş ölçümü) | U-SETUP-10..13, E105 |
| K49 | Otomatik kalibrasyon arayüzü: kamera kapalıyken düğme `disabled` + ileti "önce kamerayı açın"; çalışırken ilerleme metni `Nokta i/N` (`status.progress`), İptal/Esc → sonuç `abort`, kalibrasyon ve kayıt değişmez, desen kapanır; sahte kamerada (projektör görüntüsü yok) sonuç `ok:false` + okunur Türkçe ileti, durum `none` kalır; başarılı çözüm iletisinde found/total + `errorPx` (sahte probe birim) | U-SETUP-14..16, E105 |
| K50 | Kalıcılık ve proje dışılığı: sihirbazdan uygulanıp "Kaydet" ile yazılan kalibrasyon yenilemede `status.state ≠ 'none'`; "Sıfırla" → `none` ve kayıt temizlenir; proje kanonik baytı ve `history` değişmez (sihirbaz işlemleri geri al geçmişine yazmaz); kaydet çıktısında `calibration/kalibrasyon/homography` yok | E105, U-STR-F8B2-3 |
| K51 | Desen güvenliği: sihirbaz kapanınca (Tamam, Esc, X, adım değiştirme) `pattern` kapalı ve `clearDot` çağrılmış (`test.setup.state().patternActive===false` — **doğrulanacak**: mevcut `test.render` kancası yoksa T25a ekler); `showDot` busy iken `{ ok:false, code:'busy' }`; yüz koruma yolu değişmez (`config.safety` donuk, K4 testleri aynen) | U-CAL-9, E105, U-SAFE-1..5 (mevcut) |
| K52 | **Teknik kabuk kalktı:** DOM'da `.tech-shell` ve `[data-tech-shell]` yok; `ui/shell.js` yok; `main.js` `mountTechShell` içermez; `window.studio.inputs.camera`, `calibration`, `commands` anahtar listeleri **aynı** (kasıtlı değişiklik yok); `commands.canTrigger/canReset` ekleri listelenir | U-STR-F8B2-1..2, E105 |
| K53 | Tetikle/Sıfırla düğmeleri: gommage seçiliyken Inspector'da "Tetikle" ve "Sıfırla" var, `shape` seçiliyken yok; "Tetikle" tıklaması `phase()` değerini değiştirir, "Sıfırla" başa döndürür (K23 kontratı); hazır olmayan/devre dışı düğümde düğmeler `disabled`; düğme tıklaması `history` artırmaz | U-TRIG-1..3, E108 |
| K54 | Space/R: seçili gommage'da `Space` → trigger, `R` → reset (`phase()` değişir); `Cmd/Ctrl/Alt/Shift+R` ve `Cmd+Space` **etkisiz**; `e.repeat` bir kez sayılır; metin/sayı alanı odakta, düğme odakta, diyalog (sihirbaz dahil) açıkken etkisiz; seçim yokken komut çağrılmaz ve durum çubuğunda uyarı; mevcut kısayol tabloları (Delete, F2, 1–4, M, Shift+1–6, Cmd+Z...) bozulmaz | U-KEY2-1..5, E108 |
| K55 | **E96 yeşil:** `x0/x1/y0/y1` her biri ≤ `calibPx` (2, gevşetilmez); Chromium ve Electron'da art arda **3 koşuda aynı sonuç**; kök neden (test ölçümü mü kod mu) ve yapılan değişiklik raporda; kod hatası çıkarsa T28b + rapor | E96 |
| K56 | UI maliyeti (E109 F8b2 kısmı): sihirbaz Kalibrasyon adımı açık + kamera açık + sentetik gövde: `test.ui.stats().p95Ms ≤ e2e.ui.budget.uiP95Ms` (1,5); sihirbaz kapanınca `test.ui.stats().subscribers` açılıştan öncekine döner (abonelik sızıntısı 0) | E109 |
| K57 | Çevrimdışı/siyah: yeni ağ isteği 0; konsol hatası 0; sihirbaz kapalı + boş sahne → projektör ve önizleme tüm pikseller 0 (K15 aynen) | E105, E108 |
| K58 | Katman sınırları: `ui/setup-model.js` DOM/three yok; `ui/setup/**` three/WebGPU ve `platform/**` içe aktarmaz (yalnız `deps`); `window.studio.test` ataması yalnız `main.js`; `electron/preload.cjs` kanal listesi = `electron/config.js` `ipc.channels` (mevcut eşitlik testi + 2 yeni kanal); renderer ana sürece yalnız sayı kimlik gönderir; config dışında sihirbaz sayısı (3 px, adımlar, Hz, adım boyu) yok | U-STR-F8B2-1..4, U-EL-DISP-3 |
| K59 | Regresyon: mevcut birim ve e2e yeşil (K22/K44 çizgisi); **kasıtlı değişenler adlarıyla:** E42 `STUDIO_HOST_KEYS` (+`displaysList`, `projectorDisplaySet`; gerçek adlar T25b'de), `shortcuts` tabloları (+`triggerSelection`, `resetSelection`), `app` üst çubuk düğme sayısı, `testHooks` anahtar listesi (+`setup`), `core/calib/setup.js` şeması (+`projector` isteğe bağlı) | tüm koşu |

### Test planı
**Birim (`test-engineer`, T32, Vitest/Node, DOM'suz modeller):** U-SETUP-1..4 adım listesi/sırası (yalnız 3, ses/ince ayar/gecikme yok), tamamlanma durumu, sınır adımlar, `skip` ·
U-SETUP-5..7 kamera adımı modeli (cihaz→satır, durum→metin, reddedilen/aygıt yok iletileri) · U-SETUP-8..9 projektör (displays yok → liste yok; seçim `select`'i çağırır; durum `projectorView`) ·
U-SETUP-10..13 manuel nokta modeli (sınır, ok/Shift adımı, `canApply` 4 nokta, `accept` ≤ 3 px kuralı, 4 noktadan az reddedilir) · U-SETUP-14..16 otomatik ilerleme metni, no-camera, iptal ·
U-SET-4..5 `projector.displayId` (bozuk → yok, kamera/kalibrasyon korunur, `makeSetup` gidiş-dönüş) · U-CAL-9 `showDot/clearDot` (busy reddi, dispose'da kapatma, sahte desenle) ·
U-EL-DISP-1..3 `ipcRules` ekran kimliği doğrulaması (yalnız sonlu tam sayı, listede yok → ret), kanal listesi preload = config, `studioHost` anahtarı sayısı ·
U-TRIG-1..3 `bridge.canTrigger/canReset` (hazır/açık/operatörde var; geçersiz kimlik false), Inspector düğme görünürlüğü saf kuralı ·
U-KEY2-1..5 `shortcutFor` Space/R (değiştiriciler, repeat, düzenlenebilir/düğme odağı, diyalog, mevcut tablolar) · U-STR-F8B2-1..4 (K58, shell.js yok, `mountTechShell` yok, `ui/setup/**` içe aktarma kuralları).
**E2E (`e2e-verifier`):** `setup-wizard.spec.js` (Chromium): **E105** (açılış/kapanış/Esc/odak, 3 adım, kamera adımı sahte kamera + önizleme pikseli + kayıt kimliği, manuel 4 nokta → `errorPx ≤ 3` + gövde ±3 px, otomatik sahte kamerada hata yolu + iptal, Kaydet/yenile/Sıfırla, proje dışılığı, desen kapalı, `.tech-shell` yok, ağ 0) ·
**E109 F8b2 kısmı** (K56, aynı dosya, `recordMetric`) · `trigger.spec.js` (Chromium): **E108** (gommage seç → Inspector düğmeleri, Space/R, Cmd+R/Ctrl+R etkisiz, odak/diyalog bastırma, shape'te düğme yok, seçim yok uyarısı) ·
`electron/setup.spec.js`: **E110** (yeni; Electron: sahte iki ekranla projektör adımı liste + seçim + `studioShell.projector.displayId` + kayıt, kamera adımı sahte kamera izin bayrağı **olmadan**, `studioHost` anahtar kümesi) · **E96** (düzeltilmiş; `vision.spec.js` + `electron/vision.spec.js` ortak akış) · **E42** yalnız `STUDIO_HOST_KEYS` güncellenir. E106 (içe/dışa aktarma) **F8b2'de yok**.
**Otomatik test edilemeyenler → kullanıcı kontrolü:** gerçek kamera + gerçek projektörle **otomatik kalibrasyonun** ≤ 3 px hatası ve duvara oturma; gerçek projektörlü manuel kalibrasyonun duvara oturması; iki gerçek monitörde ekran seçimi ve kalıcılığı (Windows: ekran kimliklerinin yeniden başlatmada sabitliği, DPR); macOS TCC / Windows kamera gizlilik istemi; sihirbaz düzeninin tasarıma benzerliği (3 adım, 6 değil; içe/dışa aktar yok), manuel kalibrasyonda tutamaç kullanım rahatlığı, kamera/projektör çerçevesi görsel beğenisi (projektör tarafı canlı görüntü değil sade çerçeve); Inspector Tetikle/Sıfırla düğmelerinin yerleşimi (tasarımda yoksa mevcut bileşenle kuruldu); Space/R'nin canlı sahnede istenmeden tetiklememesi; RTX 5070'te sihirbaz açıkken kare hızı.

### Kütüphane adayları (ADR-0012)
Yeni bağımlılık **yok**, `lab/` denemesi **yok**, `lib-scout` gerekmez. Sihirbaz saf DOM; kalibrasyon çekirdeği/çözücü F8a'da (kopyalanıp test edilmiş legacy kodu). Aygıt/ekran listesi
tarayıcı `enumerateDevices` ve Electron `screen` ile yapılır. Doğrulanacak: `enumerateDevices` etiketlerinin izin verilmeden önce boş gelmesi (camera.js "Kamera N" yedeği zaten var), sahte
kamerada Electron'un `deviceId` döndürmesi (T34 ilk adım).

### Riskler (F8b2)
- **R18 Projektör ekran IPC'si (Electron'a dokunur):** dar köprüye iki kanal eklenir; yanlış kimlik ya da ekran çıkarılırsa `setProjectorDisplay` bozulabilir. Önlem: ana süreç kimliği `readDisplays()` listesiyle doğrular, geçersiz → `{ ok:false }`, preload anahtar listesi testi ve E42 kasıtlı güncellenir; kalıcılık düşme sırasında en son.
- **R19 Manuel kalibrasyonun tasarımı:** tasarımda 5×4 otomatik ilerlemesi ve "Manuel" seçimi var ama tutamaç ayrıntısı yok; legacy emsali (iki yüzeyde 4 tutamaç) uygulanır, projektör tarafı canlı görüntü değil sade çerçeve. Kullanıcı kontrolünde onaylanır; beğenilmezse F8c.
- **R20 Space/R yanlış tetikleme:** canlı sahnede istenmeden efekt tetiklenebilir. Önlem: odak yalnız gövde/canvas iken, değiştirici yok, repeat yok, seçim gerekli; kullanıcı kontrolüne yazıldı. Çakışma: Space odaktaki düğmeyi tıklatır (bilerek bastırılır).
- **R21 E96 kök nedeni belirsiz:** tanı adımı zorunlu; kod hatasıysa faz kapsamı büyüyebilir (T28b ≤ 40 dk); aşarsa K55 açık bırakılmaz: kapsam büyütme kullanıcıya sorulur (ADR-0026).
- **R22 Ekran kimliği kalıcılığı:** Electron `display.id` yeniden başlatmada/yeniden bağlamada değişebilir (Windows). Önlem: kimlik listede yoksa varsayılan seçim + tek uyarı; kalıcılık kapıya yetişmezse oturum süresiyle sınırlı.
- **R23 Modal sihirbaz ve otomatik kalibrasyon:** diyalog kontrol penceresinde açıkken projektör ayrı pencere olduğundan desen görünür; tarayıcıda popup projektör engellenirse otomatik kalibrasyon test edilemez (E105 yalnız hata yolunu sınar; gerçek koşu kullanıcı kontrolü).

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
