# 0021: Vision hattı: kamera, segmentasyon, maske/kenar alanı, `ctx.body` ve el/poz girdileri

- **Durum:** Kabul (2026-12-01, kullanıcı önerilen seçenekleri onayladı); §1 yerini aldı: 0024
- **Tarih:** 2026-12-01
- **İlgili:** ADR-0004, ADR-0005, ADR-0006, ADR-0012, ADR-0016, ADR-0018 (§2–3, §7), ADR-0019 (§2–5), ROADMAP F7b + F8,
  `docs/phases/F8-plan.md`, `docs/libraries/CATALOG.md` (MediaPipe, 1€), ADR-0022, ADR-0023

## Bağlam

F8 + F7b ortak bir kamera hattı ister: kamera → segmentasyon (beden maskesi) → maske/kenar alanı (GPU dokusu) → beden
efektleri; aynı karelerden poz (yüz elipsi + poz sinyali) ve el (el sinyali). Eski uygulamada (`legacy/app/src/input/`)
bunların hepsi **ana iş parçacığında** çalışıyordu: `Segmenter` (selfie, kişiye kırpma, `segmentForVideo`), `MaskStore`
(EMA + CPU `Float32Array` + R8 `DataTexture`), `DistanceField` (CPU, 192 genişlik), `FaceTracker` (poz-lite). Ölçümler:
seg 9,1 ms (F3), seg+el+poz p50 24,6 ms ve "sınırda" (F4); maskenin CPU kopyası gommage'ın kenar örnekleyicisi ve
`snapToEdge`'i için gerekli, F4 notu ise "CPU kopyası kaldırılmalı" diyor (çelişki: aşağıda B.2).

ADR-0018 `needs: ['body' | 'camera' | 'hand' | 'pose']` ve `ctx.body` alan adlarını ("maskTex, distTex, maskUV, store, dist,
faceContains, maskToWorld…") bıraktı ama doku/ışık bileşimi sözleşmesini bırakmadı. ADR-0019 `ctx.inputs.<ad>.frame()`
kalıbını (null | donmuş veri) koydu; `hand`/`pose` aynı kalıba oturur. Kısıtlar: render 60/120 Hz, kamera ~30 Hz;
MediaPipe çıktısı **sayı/CPU dizisi** (WebGPU hattına girmez, CATALOG); Electron kamera izni F7'de kapalıydı (ADR-0019 §4);
çevrimdışı; macOS + Windows.

## Seçenekler

### 1. MediaPipe nerede koşar?

**A. Ana iş parçacığı (eski uygulamadaki gibi), kare başı `requestVideoFrameCallback`, el/poz sıralı (her N karede biri)**
- Artı: Kanıtlı kod yolu (F3/F4 ölçümleri, GPU delegate sorunsuz); `HTMLVideoElement` doğrudan modele verilir
  (kopya yok); en az kod.
- Eksi: Kamera karesi başına 10–25 ms render iş parçacığını tutar → 60/120 Hz'de kare atlama riski; el+poz+seg birlikte
  bütçeyi aşabilir (F4: 24,6 ms).

**B. Ayrı Worker (kare `ImageBitmap` olarak aktarılır, sonuç transfer edilir)**
- Artı: Render akıcı kalır; modeller ana iş parçacığını hiç tutmaz.
- Eksi: **Doğrulanmadı:** `@mediapipe/tasks-vision`'ın module worker'da, GPU delegate ile ve Electron `studio://` CSP'siyle
  çalıştığı (wasm yükleyicisi worker'da `importScripts`/dinamik içe aktarma kullanabilir). `ImageBitmap` üretimi ve aktarımı
  kare başına maliyet ve gecikme ekler; hata ayıklama zor; maske geri aktarımı (1 MB Float32) kopya olur.

**C. Karma: segmentasyon ana iş parçacığında (kare başı), poz ve el Worker'da (düşük hız)**
- Artı: En pahalı olmayan, gecikmeye duyarlı iş (beden maskesi) kısa yolda; el/poz bütçeyi yemez.
- Eksi: İki kod yolu; B'nin doğrulanmamış riskleri yalnız el/poza kalır.

**Öneri: A.** Zamanlayıcı (kare başına seg; poz yüz koruma için ≥ her 2 karede; el her 2–3 karede, sayılar config) tek
arayüz (`vision.update(frame)` + `vision.frame()`) arkasında; ilk görev spike'ı A'nın render FPS'ine etkisini (60 ve 120 Hz)
ve B'nin worker'da çalışıp çalışmadığını ölçer. Render FPS oranı (vision açık / kapalı) < 0,85 ise **C'ye geçilir**
(arayüz değişmez, ADR güncellemesi gerekmez, faz raporuna yazılır).

### 2. Maske ve kenar alanı sözleşmesi

**A. Eski sözleşme: CPU-öncelikli. Maske `Float32Array` → EMA → R8 `DataTexture` (paylaşılan); kenara uzaklık alanı CPU'da
(192 genişlik, iç + dış), ikinci R8 doku. Operatöre hem doku düğümleri hem CPU kopyası (`store`, `dist`) verilir.**
- Artı: Gommage'ın CPU kenar örnekleyicisi ve `snapToEdge` aynen çalışır (davranış eşitliği, F2 baseline'ı); GPU/CPU aynı
  bilinear filtreyle eşleşir (`verifyNoise` 1e-4); yeniden yazma yok.
- Eksi: Kare başı CPU işi (maske kopyası + EMA, ~ 0,5–1 ms/256×256 beklenir; **ölçülecek**); uzaklık alanı en fazla ~30 Hz.

**B. GPU-öncelikli: maske ve uzaklık alanı (jump flooding / compute) tamamen GPU'da, CPU kopyası yok.**
- Artı: CPU işi sıfır; yüksek çözünürlüklü maske mümkün.
- Eksi: Gommage'ın kenar örneklemesi CPU'ya dayalı → yeniden yazım (ADR-0004 "davranış aynı kalır" ile çelişir); three 0.181
  WebGPU compute + JFA **doğrulanmadı**; F8'in kapsamını ve riskini büyütür.

**Öneri: A.** CPU kopyası yalnız `needs: ['body']` operatörü varken tutulur (operatör yokken yalnız yüz koruma için bbox ve
doku güncellenmez); B ayrı faz konusu olabilir.

### 3. Beden ışığı bileşimi (ADR-0018'in boşluğunu doldurur; seçenek yok, eski motorun kanıtlı yolu)
Platform program sahnesine bir **gövde quad'ı** koyar (tam çıktı kaplar, `renderOrder` en alt): her projektör pikseli için
`maskUV = H_eff · projUV` (homografi uniform'ları), kamera kapsamı dışı 0. Rengi = `Σ (operatör.light × ctx.opacity)` (yalnız
`needs: ['body']` ve açık düğümler; düğüm eklenince/silinince/`enabled` değişince quad yeniden derlenir, opaklık uniform'dur).
Yüz kısması gövde quad'ında **ayrıca uygulanmaz**: ADR-0018 §4 güvenlik bileşimi son geçiştir ve tüm program görüntüsünü
kısar. `ctx.body`:
```
{ maskUV, maskTex, distTex, mask, maskLo, maskHi, camAspect, time,           // TSL düğümleri (eski nodes)
  store, dist,                                                                // CPU: maske ve uzaklık alanı
  maskToWorld(u,v,out), maskDirToWorld(...), snapToEdge(...), faceContains(u,v,margin?),
  maskThreshold(), camAspect(), outAspect(),
  perlin: { texture, cpu } }                                                  // eski ctx.perlinTexture/perlinCPU
ctx.builtin = { texture(name), gltf(name) }   // uygulama içi varlık (public/textures, public/models): gommage petal.glb, dust
```
Kullanıcı varlıkları (`ctx.assets`, ADR-0020) ile karışmaz. `maskToWorld`, kalibrasyon H'sini (ADR-0023) kullanır.

### 4. `ctx.inputs` genişlemesi
`needs: ['camera']` → `ctx.inputs.camera = { status, size, video? }` yok (video öğesi operatöre verilmez; yalnız durum).
`needs: ['hand']` → `ctx.inputs.hand.frame()` → `null | { hands: [{ handedness, score, landmarks: [21 × {x,y,z}] }] }`;
`needs: ['pose']` → `ctx.inputs.pose.frame()` → `null | { score, landmarks: [33 × {x,y,z,visibility}] }`. Koordinatlar kamera uzayı
[0,1] (u sağa, v aşağı), **1€ filtreli** (kütüphanesiz, sıfırdan ~40 satır; CATALOG kararı), kare başına bir kez hesaplanır,
donmuştur. Kamera yok/izin yok/el görünmüyor → `null` (bağlı parametreler taban değerde, ADR-0019 §1). Kamera kaynağı proje
durumunda değildir; kendiliğinden açılmaz (ses kuralı); `window.studio.inputs.camera.{start, stop, status, error}`.

### 5. Son işlem (bloom, anamorfik, iz, gren, `blackFloor`, hale sınırı)
**A. Platform katmanı; yalnız `needs: ['body']` operatörü açıkken devrede; sayılar `config.postfx` (eski değerler), F8a'da
kullanıcı arayüzü ve proje kaydı yok.** Program hedefi → postfx → güvenlik bileşimi.
- Artı: F2 baseline'ları (postfx kapalı sahne imzaları) ve F6 piksel testleri (şekil/görsel/video/model) etkilenmez; eski
  görünüm (bloom varsayılan açık) beden efektlerinde korunur; hale sınırı için `distOutTex` zaten bu hatta var.
- Eksi: Aynı sahnede beden operatörü + şekil varsa şekil de bloom'lanır (eski motorla aynı); kapatma düğmesi sonraki faza.

**B. Postfx'i F8'de hiç taşımamak.**
- Artı: Daha küçük faz.
- Eksi: Eski görünüm (gommage + bloom) kaybolur; "davranış aynı kalır" (ADR-0004) bozulur.

**C. Postfx proje ayarı (`state.settings.postfx`) olarak taşınmak (dosya şeması v3).**
- Artı: Sahne başına ayarlanır.
- Eksi: Proje dosyası sürümü + şema + komutlar + UI (Inspector) → F8'e sığmaz.

**Öneri: A**, C sonraki faz.

## Karar

1. Vision ana iş parçacığında (A), ölçüm eşiğiyle C'ye geçiş hakkı saklı. 2. CPU-öncelikli maske/uzaklık sözleşmesi (A).
3. Gövde quad'ı + `ctx.body` + `ctx.builtin` (yukarıdaki biçim). 4. `hand`/`pose` sağlayıcıları ADR-0019 kalıbında, 1€ filtreli.
5. Postfx platform katmanı, yalnız beden operatörü varken (A). Modeller: selfie_segmenter (maske), pose_landmarker_lite
(yüz elipsi + poz), hand_landmarker (el); GestureRecognizer (jest) F8'de yok. Modeller ve wasm yerelde (`public/`, çevrimdışı).

## Sonuçlar

- Kolaylaşan: Eski efektler `needs: ['body']` + `fromLegacyEffect` ile (ADR-0018 §7) küçük köprüyle taşınır; el/poz sinyali
  ses sinyalleriyle aynı bağlama hattından geçer; vision tek yerde (yüz koruma ve poz aynı poz modelini paylaşır).
- Zorlaşan: Ana iş parçacığında kare bütçesi (ölçülecek); gövde quad'ı beden operatörü ekleme/silmede shader yeniden derler
  (eski motorla aynı).
- Etkilenen: `core/inputs/` (camera, vision, mask, distance, face, oneeuro), `core/render/` (body, postfx, bridge, index),
  `core/calib/` (ADR-0023), `operators/` (5 efekt, `hand`, `pose`, `_legacy`), `electron/lib/appUrl.js` (video izni,
  ADR-0019 §4'ün "F8'e kadar" notu burada açılır), `electron-builder.config.mjs` (`NSCameraUsageDescription`), `package.json`
  (`@mediapipe/tasks-vision` tam sürüm), `scripts/` (`fetch-models`, `copy-wasm`), `config.js`.
- **Doğrulanacaklar:** (1) A'nın 60/120 Hz render FPS'ine etkisi; (2) tasks-vision'ın module worker + GPU delegate +
  `studio://` CSP altında çalışması; (3) `getAsFloat32Array` maske kopyası maliyeti; (4) Electron `getUserMedia({video})` izninde
  `mediaTypes: ['video']` ve macOS `NSCameraUsageDescription` (electron-builder `extendInfo` CATALOG'da "doğrulanmadı");
  (5) Chromium `--use-file-for-fake-video-capture` ile `.mjpeg` kabulü (e2e el fikstürü için; yoksa y4m üretimi);
  (6) eski efektlerin kendi yüz kısması ile platform kısmasının üst üste binmesi (ADR-0018 "doğrulanacaklar", ADR-0022);
  (7) tasks-vision sürümü (legacy `^1.2.2`, kurulu 1.2.3 olduğu `package-lock.json`'dan doğrulanıp tam sürüme sabitlenecek).
