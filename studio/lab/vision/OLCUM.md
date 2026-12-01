# T1 spike ölçümleri: vision hattı (F8, ADR-0021 "Doğrulanacaklar")

Tarih 2026-12-01 · Apple Silicon Mac (macOS, Metal; RTX 5070 ölçülmedi, kullanıcı kontrolü) · Chromium 159.0.8154.6 (Playwright 1255, headless,
`channel: 'chromium'`) · Electron 45.5.0 / Chromium 156 (ekran 120 Hz) · `@mediapipe/tasks-vision` 1.2.3 · three 0.181.2 WebGPU.
Kod: `studio/lab/vision/**` (uygulamaya girmez). Yeniden üretme: `cd studio && node lab/vision/run.mjs chromium|electron|all` (ham JSON `.tmp/sonuc-*.json`).
Fikstür: `male_full_height_hands.jpg` (638×1000) 1280×720 kompozite oturtuldu (`body.mjpeg`), `victory.jpg` (`hand.mjpeg`); 30 fps `.mjpeg`.
Render yükü: 400 mesh PBR, 1280×720, WebGPU, WebGPU rAF (kare başı render CPU ≈ 1,2–2,9 ms). Her ölçüm 10 s (2,5 s ısınma), delegate GPU.
Segmentasyon her kamera karesinde, poz çift karelerde, el tek karelerde (`poseEvery 2, handEvery 2`), maske `getAsFloat32Array` ile kopyalanır.

## Yöntem notu: FPS oranı tek başına yanıltır
Headless rAF, ana iş parçacığı bloklandığında geriye dönük yetişir (kare sayısı 60'ta kalır, aralıklar çarpılır: p50 14 ms, p95 36 ms). Bu yüzden iki ölçü:
- **fps oranı** = açık/kapalı kare sayısı oranı. · **düzgünlük** = `frames / (frames + droppedEst)`; `droppedEst` = Σ max(0, round(aralık/nominal) − 1),
  yani vsync'li gerçek ekranda kaybolacak kare tahmini. Karar için ikisi birlikte okunur.

## (a) Ana iş parçacığı (A yolu) ve worker (B yolu): render ve kare maliyeti

| Ortam | Hat | Render fps | fps oranı | Düzgünlük | Uzun kare (>1,5×) | vision kare ms p50 / p95 | seg p50/p95 | maske kopyası p50/p95 | poz p50/p95 | el p50/p95 |
|---|---|---|---|---|---|---|---|---|---|---|
| Chromium 60 Hz | kapalı | 60,0 | 1,00 | 1,00 | 0 | | | | | |
| Chromium 60 Hz | **ana** | 60,0 | 1,00 | **0,69** | 267/10 s | 18,2 / 20,9 | 9,6 / 11,0 | 8,8 / 10,2 | 9,9 / 11,0 | 7,6 / 8,7 |
| Chromium 60 Hz | **worker** | 60,0 | 1,00 | **1,00** | 0 | (işçi içi 21,6 / 30,5) | 10,5 / 12,0 | 10,1 / 11,6 | 10,6 / 22,8 | 7,6 / 20,0 |
| Chromium 60 Hz | kapalı (tekrar) | 60,0 | 1,00 | 1,00 | 0 | | | | | |
| Chromium 60 Hz | ana, poz+el aynı karede | 35,9 | 0,60 | 0,50 | 136 | 30,0 / 70,1 | 13,3 / 21,1 | | 26,3 / 41,4 | 14,2 / 26,6 |
| Chromium 60 Hz | ana, hepsi her karede | 11,2 | 0,19 | 0,19 | 103 | 95,7 / 111,9 | 20,2 / 28,8 | | 52,2 / 69,2 | 23,0 / 36,9 |
| Chromium 60 Hz | ana, CPU delegate | 19,7 | 0,33 | 0,33 | 192 | 50,2 / 63,3 | 20,3 / 30,5 | 0,1 | 26,9 / 37,5 | 30,5 / 41,1 |
| Chromium 60 Hz | ana, seg girdisi 320×180 canvas | 60,1 | 1,00 | 0,75 | 199 | 17,0 / 22,3 | 8,2 | 7,4 (maske 320×180) | 9,7 | 7,5 |
| Chromium 60 Hz | ana, seg girdisi 480×270 canvas | 57,4 | 0,96 | 0,70 | 236 | 17,4 / 25,3 | 6,1 | 5,5 | 17,7 | 11,0 |
| Chromium 60 Hz | kapalı, 3000 mesh | 54,8 | | 0,88 | 76 | | | | | |
| Chromium 60 Hz | ana, 3000 mesh | | | | | 90 s içinde bitmedi (zaman aşımı) | | | | |
| Electron 120 Hz | kapalı | 120,0 | 1,00 | 1,00 | 0 | | | | | |
| Electron 120 Hz | **ana** | 73,0 | **0,61** | **0,50** | 237 | 18,3 / 20,5 (bir kez 2,08 s takılma) | 10,0 / 10,8 | 9,4 / 10,1 | 8,9 / 9,9 | 7,5 / 8,5 |
| Electron 120 Hz | **worker** | 120,1 | **1,00** | **1,00** | 0 | (işçi içi 18,9 / 20,9) | 9,4 / 9,9 | 8,6 / 9,2 | 10,4 / 10,9 | 8,1 / 9,3 |
| Electron 120 Hz | kapalı (tekrar) | 120,0 | 1,00 | 1,00 | 1 | | | | | |
| Electron 120 Hz | ana, hepsi her karede | 75,7 | 0,63 | 0,54 | 229 | 25,6 / 28,2 | 9,7 / 10,9 | 9,1 / 10,1 | 8,9 / 10,2 | 7,0 / 7,8 |
| Electron 120 Hz | ana, el fikstürü (victory) | 85,0 | 0,71 | 0,58 | 129 | 20,9 / 27,7 | 9,5 / 10,7 | 8,9 / 10,0 | 8,6 / 17,5 | 14,4 / 17,3 |
| Chromium 60 Hz | ana, el fikstürü (victory) | | | | | 25,1 / 33,1 | 10,8 / 12,8 | 10,2 / 12,1 | 10,2 / 13,1 | 16,7 / 24,5 |

Bulgular:
- Seg süresinin **neredeyse hepsi `getAsFloat32Array()`**: 7–10 ms. Maske boyutundan bağımsız (1280×720: 8,8 ms; 480×270: 5,5; 320×180: 7,4), yani veri kopyası değil **GPU çıktısı için senkron bekleme**. Girdiyi küçültmek ana iş parçacığı bloğunu kısaltmıyor.
  Selfie modeli maskeyi **girdi boyutunda** üretiyor (video 1280×720 → maske 1280×720, 3,7 MB Float32); kırpma (legacy) maskeyi küçültür ama bloğu kaldırmaz.
- A yolunda iş parçacığı her kamera karesinde 17–25 ms bloklanır: 60 Hz'de kare başına bir kayıp kare (düzgünlük 0,69), 120 Hz'de fps 73/120 = **0,61**. Poz/eli aynı karede çalıştırmak (35 ms) ve hepsi her karede (96 ms) kullanılamaz; CPU delegate (50 ms) da.
- Worker'da render **hiç etkilenmiyor** (fps 60/120, uzun kare 0). Maliyet gecikme: işçi içi 19–22 ms p50, `createImageBitmap(video)` 0,1 ms, maske transfer kopyası (`slice`) 0,3–0,4 ms; sonuç ~1 kamera karesi (≈ 33 ms) + işçi süresi sonra gelir. Chromium'da işçi meşgulken gelen kare atlanıyor (77/300, ≈ %26, vision ≈ 22 Hz); Electron'da 0 atlanan (30 Hz).
- Poz yüz fikstüründe 142/142 karede bulundu; **el** `male_full_height_hands` (kollar açık, eller küçük) karesinde **0/142**, `victory` karesinde 65/65 (el ≈ 17 ms/kare). K7 el fikstürü victory'dir; beden fikstürü elde işe yaramaz.
- Maske kapsama (>0,5 piksel oranı): body 0,07, victory 0,11.

## (b) Module worker + GPU delegate + CSP

| Ortam | Koşul | Sonuç |
|---|---|---|
| Chromium | CSP yok, GPU | seg + poz + el GPU delegate ile kuruldu (102–132 ms/görev) |
| Chromium | üretim CSP başlığı (`script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:`), GPU | **çalışıyor**, CSP ihlali 0 |
| Chromium | üretim CSP, CPU | çalışıyor |
| Electron `studio://app` | üretim CSP (başlık, worker betiği dahil), GPU | **çalışıyor** (seg 91, poz 65, el 68 ms), ana iş parçacığında GPU de çalışıyor, hata 0 |
| Electron `studio://app` | üretim CSP, CPU | çalışıyor |
| Chromium | module worker, `useModule` false (klasik yükleyici) | **çalışmaz**: tüm görevler `ModuleFactory not set.` (klasik yükleyici worker'da `import()` ile alınır) |
| Chromium | module worker, `useModule` true, **her görev aynı yükleyici URL'siyle** | yalnız **ilk görev** kurulur, 2. ve 3. görev `ModuleFactory not set.` |

**Engel ve çözüm:** tasks-vision, module worker'da yükleyiciyi dinamik `import()` ile alır; ES modül önbelleği aynı URL'yi tekrar çalıştırmadığı için ikinci görev (poz, el) kurulamaz.
Çözüm: her görev için benzersiz sorguyla `FilesetResolver.forVisionTasks(path, true)` sonucunun `wasmLoaderPath`'i (`...vision_wasm_module_internal.js?k=<n>`) verilir (`tasks.js` `filesetFor`). Wasm ikilisi `wasmBinaryPath` aynı kalır.
Ana iş parçacığında (klasik betik etiketi, `useModule` false) aynı sorun yok. `Worker` Vite'ta `new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })` ile derlenir (`worker.format: 'es'`), ek `worker-src` kuralı gerekmez (`'self'` yeter).

## (c) Electron `getUserMedia({ video })` izni

| Durum | Sonuç |
|---|---|
| İstek işleyicisi `media` + `mediaTypes ['video']` evet | **kamera açılır** (1280×720, 30 fps). İşleyici `mediaTypes: ['video']` görüyor (yalnız video istenince `['audio','video']` değil) |
| İstek işleyicisi hayır | `NotAllowedError: Permission denied` (işleyici çağrıldı) |
| Kontrol (check) işleyicisi yalnız `mediaType === 'audio'` evet, istek işleyicisi video evet | **kamera yine açılır**; check işleyicisi `mediaType: null` ile çağrılıyor (video ya da audio değil). Yani mevcut `mediaCheckOk` (`'audio'`) kamerayı engellemiyor, ama check işleyicisi `null` görüyor |
| `--use-fake-ui-for-media-stream` | kullanılmadı (Electron'da işleyiciyi atlar, E54 notu), işleyici kararı yeterli; `--use-fake-device-for-media-stream` + dosya bayrağı yeterli |
macOS `NSCameraUsageDescription` (paketli Info.plist) **doğrulanmadı** (dev Electron'da sahte aygıt TCC'ye girmez); gerçek webcam kullanıcı kontrolünde.

## (d) `--use-file-for-fake-video-capture` `.mjpeg`

| Fikstür | Chromium 159 | Electron 45 |
|---|---|---|
| `body.mjpeg` 1280×720 (638×1000 foto, 1280×720 siyah çerçeveye ortalı, 5 s döngü) | **açılır**, 1280×720, rVFC 30,1/s, içerik var (ort. luma 43; siyah olmayan %31) | aynı |
| `hand.mjpeg` 1280×720 (victory) | açılır, 30/s | açılır |
| `portrait.mjpeg` 640×1000 ham, kısıt `ideal 1280×720` | açılır ama **640×720** (`resizeMode crop-and-scale`; baş/ayak kırpılır) | aynı |
| `portrait.mjpeg` 640×1000 ham, kısıt `video: true` | **640×1000**, kırpmasız | (ölçülmedi) |
Tek JPEG × N kare `.mjpeg` (ffmpeg `-loop 1 -c:v mjpeg -f mjpeg`) kabul edildi, y4m'e gerek yok (y4m 124 MB, mjpeg 4–14 MB). **Öneri:** fikstür 1280×720 kompozit (siyah çerçeveli) üretilsin; portre ham kullanılırsa sayfa `video: true` ile istemeli. Üretim kodu `ideal 1280×720` isterse portre kırpılır.

## (e) wasm/model `public/` + Vite build + `studio://`

- Vite 7.3.8 build (`root=lab/vision`, `publicDir=public`): `public/mediapipe/wasm/*` (4 dosya, 29 MB) ve `public/models/*` (selfie 0,25 MB, pose-lite 5,8 MB, hand 7,8 MB) bayt bayt `dist/`'e kopyalanır; ana paket 2,5 MB (tasks-vision + three), işçi 151 KB `assets/worker-*.js` (ayrı parça, tasks-vision çıplak, işçi `import()` ile wasm yükleyiciyi çağırır).
- Electron `studio://app` (üretimle aynı ayrıcalıklar) üzerinden her şey yüklendi: `.wasm` MIME `application/wasm`, `.task`/`.tflite` `application/octet-stream`; ek MIME ya da Range gerekmedi. Dış ağ isteği yok (yalnız yerel şema).
- Yükleme süresi (`createFromOptions`): seg 80–130 ms, poz 55–110 ms, el 55–110 ms (GPU), model/wasm yerelden.
- tasks-vision 1.2.3 çalıştı; `FilesetResolver.forVisionTasks(basePath, useModule)` imzası `vision.d.ts`'te doğrulandı.

## Karar girdisi (ADR-0021)

- **A yolu ölçütü (`render fps oranı ≥ 0,85`) karşılanmıyor:** Electron 120 Hz'de 0,61; Chromium 60 Hz'de kare sayısı 1,00 ama düzgünlük 0,69 (gerçek ekranda kare atlar). Neden: seg `getAsFloat32Array` GPU beklemesi ≈ 9 ms kare başına ana iş parçacığında.
- **B yolu (hepsi worker'da) çalışıyor:** GPU delegate + CSP + `studio://` doğrulandı, render etkilenmedi (oran 1,00). Seg de dahil hepsi worker'da; "C" (seg ana, poz/el worker) A'nın sorununu çözmez (seg bloğu ana kalır).
  Bedeli: +1 kamera karesi gecikme ve ≈ 20 ms işçi süresi (gerçek e2e gecikme ölçülmedi), `ModuleFactory` çözümü (benzersiz yükleyici URL'si), maske kopyası transfer ile.
- Beden fikstürü eli göstermiyor (K7 için victory), kare başı el maliyeti büyük kareda 14–17 ms.
