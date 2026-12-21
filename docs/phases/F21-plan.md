# F21 · Kamera hattı: gecikme ve kasma (maske render'dan bağımsız, sabit boyut, uyarlamalı yumuşatma)

**Dal:** `faz/21-kamera-hatti` (main 28532ad / v0.42.0'dan) · **Dayanak:** **ADR-0047 (Kabul, Emre 2026-12-21)**, ADR-0021 (vision hattı), ADR-0022 (yüz koruma, bayatlık: değişmez), ADR-0024 (worker),
ADR-0045 §2A (yalnız bu kısım ADR-0047 ile kabul; §1 ve §3 kapsam dışı), ADR-0025/0031 (token, test bütçesi), ADR-0012 (kütüphane), ADR-0026 (Emre'nin açık isteği: canlı gecikme/kasma).
**Emre'nin sorunu:** "Kamera maskesi gecikmeli ve kasıyor, ağır efektte daha çok." **ADR-0026 sınıfı:** canlı gösteriyi güvenle yapmayı doğrudan etkileyen kusur; Emre'nin açık isteğiyle çekirdeğe alındı.
**Üç alt kapı** (≈ 6 saat; her biri ≤ 2,5 saat, arada `/clear`, her kapı sonunda `npm run paketle` + sürüm etiketi): **F21a** ölçüm altyapısı + baseline (v0.43.0) · **F21b** vision'ı render'dan ayır + seg önceliği (v0.44.0) ·
**F21c** sabit maske boyutu + uyarlamalı EMA worker'da (v0.45.0). Sıra a → b → c (c, b'nin protokolüne dayanır). **Electron'a dokunulmaz** (`electron/**`, preload yok) → Electron e2e yok; paketli uygulama Emre'nin elle denemesi içindir.
Görev numaraları bu fazda `L1…` (K = kabul kriteri, bu fazın içinde K1…). **Yeni ADR gerekmez** (ADR-0047 yeterli); **seçilmiş tasarım gerekmez** (yeni ekran/UI yok; Inspector aynen kalır, ADR-0011 etkilenmez).

## Doğrulanan kod gerçekleri (v0.42.0)
- Sıra: `main.js:749-752` `r.start(frame => { audio.update; lyrics.tick; vision.update(frame); synthetic?.tick; releaseMask; r.body.update; bridge.update })`. `vision.update` (`vision.js` ~395-440) sırayla `applyResult()` (bekleyen sonucu işler), `watchdog()`,
  `watcher.hasNew(video)` (rVFC sayacı), `busy ? dropped++ : send(video)`. `onMessage('result')` yalnız `pending`e yazar; maske `deliverMask` ile **`update()` içinde** `Mask`e gider. rVFC geri çağrısı yalnız `counter++` yapar (`createFrameWatcher`).
- Worker (`workerCore.js` 74-100): `plan.seg` → `segmenter.segment` → `plan.pose` → `plan.hand` → **tek** `result` postası (seg maskesi `Float32Array` aktarılır). Zamanlayıcı (`config.js:247-249`): seg her kare, poz her 2, el her 2 (el kaydırmalı).
- `segmenter.js:59-71`: kırpmalıysa `new Float32Array(W*H)` + `embedCropped` (`crop.js:74`: `full.fill` + satır satır kopya + kenar denetimi), `maskBBox` aynı tam boyutta (2 px adım); kırpmasızsa `a.slice()` ve boyut `mask.width/height` (model çıktısı).
  Çıktı boyutu **yola göre değişiyor**. (`getAsFloat32Array` boyutu gerçekte ne: **doğrulanacak**, L1 günlüğü.)
- `mask.js`: `update` EMA + bayt + bbox tek döngüde (921k piksel, ana iş parçacığı); `#resize` boyut değişince `hasMask=false` (EMA sıfırlanır) + `sizeVersion++`. `emaAlpha` Inspector'dan `main.js:814-816` `mask[key] = value` ile yazılır (`vision-model.js` `onMask`).
- `body.js` `syncTextures` (434-460): `dist.update` ve doku yükleme `mask.version` değişince; `bodyFields.js` `createField.sync`: boyut ya da dizi değişince **yeni doku** (eski `disposeDelayMs` sonra). Yani render zaten sürüm denetli; sorun gönderme/uygulamanın render tikine bağlı olması ve maske büyüklüğü.
- Yüz koruma: `faceSource.js` `readFrame` (150-160) `vision.frame().id` değişimini render zamanında görür (`lastFrameAt`), `staleMs` (config 500) aşılırsa bayat; `main.js:655-672` `bodyInputs.lastFrameAt`. Bu sözleşme **değişmeyecek**.
- Sentetik maske (`testHooks.js` `fillTestMask`, `config.mask.testSize` 640×360) `Mask.update` yolunu kullanır; F2 baseline'ları bu yolla alındı (`config.js:304`). `bodyImage.js` görsel kaynağı da `Mask.update` (emaAlpha 1) kullanır: **dokunulmaz**.
- Test altyapısı: sahte kamera = Chromium `--use-file-for-fake-video-capture=test/fixtures/generated/vision/body.mjpeg` (1280×720, hareketsiz fotoğraf; `helpers/vision.js` `fakeCameraArgs`, fikstür `studio/scripts/make-vision-fixtures.mjs`), fixture seçeneği `test.use({ fakeCamera: 'body' })`
  (`helpers/studio.js`). Mevcut gerçek hat spec'leri: `vision.spec.js` (E92 yüz koruma, E97 fail-safe), `vision-hand.spec.js` (E94). `window.studio.test.frames` render kare sayacı; `window.studio.inputs.vision.stats()` (`main.js:1150-1154`, üretimde de var) `vision.stats()` döndürür (`main.js:919` `visionStats` yalnız arayüze verilir, test yolu değildir).
  e2e bütçesi Chromium 45/45 (F20b2): **yeni spec eklenmez**; ölçüm ayrı config + script (aşağıda).
- **Hareketsiz fotoğraf kamera:** kişi hareket etmediği için ilk kare tam kare, sonra kırpma açılır (`fullNext`): bugünkü kodda boyut ilk 2-3 karede değişir (K8 baseline'ı bunu gösterir). Hareket/gecikme gerçek duyumu yalnız gerçek kamerada (kullanıcı kontrolü).

## Kararlar (mimar; ADR-0047'de olmayan ayrıntı)
1. **Ölçüm önce.** F21a'da baseline alınır; F21b/F21c sonunda aynı script aynı iki senaryoyla tekrar koşar. Mutlak sayılar (K4) baseline'dan sonra bu dosyada kesinleştirilir (ana oturum günceller); göreli kriterler (K5, K6) baseline'a göredir.
2. **Ölçülenler** (`vision.stats()` genişler, hepsi `createWindowStats` penceresi, p50/p95): `camHz` (rVFC geri çağrısı/s), `visionHz` (işlenen `result`/s), `glassToApply` (rVFC geri çağrı zamanı → maske `Mask`e yazıldı), `glassToMask` (rVFC → body'nin yeni `mask.version`ı yükleme için ilk gördüğü render tiki),
   `maskApply` (ana iş parçacığında sonuç uygulama süresi: bugün `deliverMask`+`Mask.update`, sonra `Mask.adopt`), mevcut `rtt/seg/copy/pose/hand/worker`. Render FPS: `test.frames` farkı. `glassToMask`, "maske GPU'ya yüklendi" nin tik düzeyinde üst sınırıdır (GPU kopyası sonraki submit'te yapılır); gerçek ışık gecikmesi Emre'nin `latency.js` ölçümüdür.
   Zaman damgası `meta.capT` = o kareyi tetikleyen rVFC geri çağrısının `performance.now()`'u (F21a'da watcher saklar; bugünkü kodda karenin render tikine kadar beklemesi böylece baseline'a girer). `metadata.captureTime` varsa (**doğrulanacak**) ek `camLagMs` (callback − capture) kaydedilir.
3. **Senaryolar:** S0 = kamera açık, boş sahne (yalnız vision); S1 = kamera açık + `neonGlitch` beden efekti (`needs body`, en ağır; Mac ölçümü neonGlitch'te vision 30 → 9 Hz). Her biri 2 s ısınma + 10 s ölçüm, sahte kamera `body`. Çıktı: `test-results/f21-<etiket>.json` (`F21_LABEL=once|b|c`).
4. **Ölçüm komutu:** `npm run olcum:vision` = `playwright test -c playwright.perf.config.js`. Yeni `studio/playwright.perf.config.js` (e2e.config'i ve `webServer`/`launch` ayarlarını yeniden kullanır; `testDir: test/perf`, `testMatch: **/*.perf.js`, `--project` yok, tek worker). Normal `test:e2e` bu dosyaları görmez (`*.spec.js` eşleşmesi) → e2e bütçesi etkilenmez.
5. **Worker'da yeniden örnekleme + EMA yeri:** `segmenter.js` yalnız model çağrısını ve kırpma kararını yapar; saf iş `maskResample.js` (bilineer, kırpma → sabit boyut, tam kare → sabit boyut, dışı arka plan) ve `maskSmooth.js` (uyarlamalı EMA, bayt üretimi, bbox) içinde (Node'da test edilir, DOM yok). Kenar denetimi (`touch`) model/kırpma boyutundaki veride kalır (`crop.js` bölünür; mevcut `crop.test.js` davranışı korunur).
6. **`maskResult` ve `result` ilişkisi:** `busy` yalnız `result`/`frameError` ile düşer; `maskResult` yutulursa (kamera durdu, `inflight.n` uyuşmuyor) `result` da yutulur (aynı `n` kuralı). Kare kimliği (`id++`) ve `frameInfo` yalnız `result`ta (ADR-0047 §2). `cropOut` ve maske `maskResult`ta.
7. **Varsayılan sayılar** `config.js`: `mask.out.width = 640`, `mask.adaptive = { d0: 0.04, d1: 0.30 }` (alphaMin = `mask.emaAlpha` 0,6 korunur). Değerler birim testte sentetik hareketle seçilir, **canlı ayar Emre'dedir** (aşağıda).

## Kütüphane adayları (ADR-0012)
| Yetenek | Karar |
|---|---|
| Kamera karesi geri çağrısı | Tarayıcı API'si (rVFC); kütüphane yok. `metadata.captureTime` desteği **doğrulanacak** (L1 günlük). |
| Bilineer yeniden örnekleme + uyarlamalı EMA | Sıfırdan (~100 satır, saf, Node'da test); OpenCV.js/WASM çalışma anı yükü ve boyutu ölçüye değmez. `lab/` denemesi yok. |
| Ölçüm koşucusu | Mevcut `@playwright/test` (yeni bağımlılık yok). |

## Görevler (her biri ≤ 40 araç çağrısı)
### F21a: ölçüm altyapısı + baseline (v0.43.0 · ≈ 1,5 saat · davranış DEĞİŞMEZ)
| # | Görev | Agent | Dosyalar | Sıra |
|---|---|---|---|---|
| L1 | Ölçüm kancaları, davranışsız: `createFrameWatcher` rVFC geri çağrı zamanını saklar (`lastCbAt`, ve varsa `metadata.captureTime`); `send` meta'sına `capT`; `applyResult`ta `glassToApply`, `maskApply` (sink çağrısı süresi) pencereleri; `camHz`/`visionHz` sayaçları; `stats()` genişler. `Mask`e `stamp` (son uygulanan kare `capT`'si; `update` dördüncü isteğe bağlı parametre ya da `vision` sink sarmalayıcısı). `body.js` `syncTextures`: yeni `mask.version` ilk görüldüğünde `inputs.maskUploaded?.(mask.stamp)`; `main.js` `bodyInputs.maskUploaded` → `vision.markUploaded` (`glassToMask`). `testHooks.js` `maskStats`'e `sizeVersion`. Model maskesi gerçek boyutu için tek satır `console.info` (yalnız test kancası açıkken). | studio-dev | `core/inputs/vision.js`, `core/inputs/mask.js`, `core/render/body.js`, `main.js`, `testHooks.js` | ilk |
| L2 | Ölçüm koşucusu: `playwright.perf.config.js`, `test/perf/vision-latency.perf.js` (S0, S1; `test` fixture'ı `test/e2e/helpers/studio.js`'ten, `test.use({ fakeCamera: 'body' })`; `api.addNode('neonGlitch')`; 10 s sonra `studio.inputs.vision.stats()` + `studio.test.frames` farkı + `studio.test.vision.maskStats()` (yol `helpers/api.js` uyarlayıcısından doğrulanır); boyut değişimleri için `sizeVersion` farkı; çıktı JSON + tek satır tablo), `package.json` `olcum:vision`, `test/e2e/e2e.config.js` altına `perf` bölümü (süreler, eşikler; testte sabit sayı yok). | e2e-verifier | `studio/playwright.perf.config.js`, `studio/test/perf/vision-latency.perf.js`, `studio/package.json`, `studio/test/e2e/e2e.config.js` | L1'den sonra |
| L3 | Birim: `createFrameWatcher` geri çağrı zamanı/rVFC yok yedeği, `capT` meta, pencere istatistikleri (`glassToApply`, `maskApply`, `camHz`, `visionHz`), `markUploaded` (aynı `stamp` iki kez sayılmaz), `body.js` kancası (sahte `inputs.maskUploaded` bir kez/sürüm), `maskStats.sizeVersion`. Mevcut U-VIS/U-MASK/body testleri değişmeden geçer. | test-engineer | `test/unit/inputs/vision.test.js`, `test/unit/inputs/mask.test.js`, `test/unit/render/body.test.js`, `test/unit/testHooks.test.js` | L1'den sonra, L2 ile paralel |
| L4 | **Baseline koşusu** (`F21_LABEL=once npm run olcum:vision`, bir kez) + sonuçları bu planın "Ölçümler" bölümüne yaz; K4/K5/K6 mutlak sayıları kesinleştir; sürüm 0.43.0, `npm run paketle`. | e2e-verifier (koş), ana oturum (plan notu) | `docs/phases/F21-plan.md` | L2+L3'ten sonra |

### F21b: vision'ı render'dan ayır + seg önceliği (v0.44.0 · ≈ 2 saat · ADR-0047 §1-3, kararlar 6)
| # | Görev | Agent | Dosyalar | Sıra |
|---|---|---|---|---|
| L5 | Worker: seg biter bitmez `maskResult` (maske + `seg` özeti + `ms.seg/copy`, `Float32Array` aktarılır), sonra poz/el, sonra `result` (maske alanları yok). `frameError` `maskResult` sonrasında da çalışır. Başlık yorumundaki protokol güncellenir. Sahte görevli döngü testi için `post` sırası sabit. | studio-dev | `core/inputs/workerCore.js`, `core/inputs/vision.worker.js` (yalnız gerekirse) | ilk |
| L6 | Ana taraf: rVFC geri çağrısında gönderim (`watcher.onFrame`: `live && ready && !busy` → `send`, değilse `dropped++`; rVFC yoksa eski `update()` yoklaması yedek); `onMessage` içinde `maskResult` → `deliverMask` + `cropOut`, `result` → landmark/filtre + `frameInfo.id++` + `busy=false`; `pending` ve `applyResult` `update()`'ten çıkar; `update()` yalnız yaşam döngüsü + bekçi + worker kurma; kamera `running` değilken ve `inflight.n` uyuşmazsa her iki mesaj yutulur. `main.js`'te kare sırası aynı kalır; `vision.update` yorumu güncellenir. | studio-dev | `core/inputs/vision.js`, `main.js` (yorum) | L5'ten sonra |
| L7 | Birim: `maskResult` `result`'tan önce gelir, `busy` yalnız `result`ta düşer, `processed` bir kez artar, `frame().id` yalnız `result`ta artar; rVFC tetiklemeli gönderim `update()` çağrılmadan çalışır (sahte `video.requestVideoFrameCallback`); kamera durunca gelen `maskResult`/`result` yutulur (U-VIS-F1 genişler); `inflight.n` uyuşmazlığı; `frameError` `maskResult` sonrası; rVFC yok yedeği; bekçi; `faceSource` birimleri değişmeden geçer. | test-engineer | `test/unit/inputs/vision.test.js` (+ `test/unit/support/vision-helpers.js` sahte rVFC) | L6'dan sonra |
| L8 | Ölçüm + regresyon: `F21_LABEL=b npm run olcum:vision`; e2e: E92, E97, E94 (`vision.spec`, `vision-hand.spec`), `body-effects`, `face`, `blackout`, `preview`; sonuçları plana yaz; sürüm 0.44.0, `npm run paketle`. | e2e-verifier | `docs/phases/F21-plan.md` (ölçüm notu) | L7'den sonra |

### F21c: sabit maske boyutu + uyarlamalı EMA worker'da (v0.45.0 · ≈ 2,5 saat · ADR-0047 §3-4, kararlar 5, 7)
| # | Görev | Agent | Dosyalar | Sıra |
|---|---|---|---|---|
| L9 | Saf modüller: `maskResample.js` (`outSize(W,H,outW)`, `resampleFull(src,sw,sh,out,ow,oh,isBackground)`, `embedCropResampled(src,mw,mh,rect,W,H,out,ow,oh,isBackground)`: bilineer, kırpma dışı "kişi yok", kırpma bölgesi hedefe oransal) + `maskSmooth.js` (`smoothstep`, `adaptiveAlpha(d,alphaMin,d0,d1)`, `smoothInto(state,input,cfg)` → durum Float32, bayt Uint8, bbox; ilk karede/`reset`'te α=1). `crop.js`: `embedCropped` bölünür → `cropTouchesEdge(...)` (davranış aynı) + gömme `maskResample`a. | studio-dev | `core/inputs/maskResample.js` (yeni), `core/inputs/maskSmooth.js` (yeni), `core/inputs/crop.js` | ilk |
| L10 | Segmenter + worker: çıktı her zaman `outSize` boyutunda (kırpmalı ve kırpmasız), ters çevirme worker'da (kişi olasılığı), yumuşatma worker'da, `bbox` çıktı boyutunda (kırpma girdisi), `maskResult` = `{ mask(cpu Float32), bytes(Uint8), bbox, width, height, smoothed:true }`; `empty` karede durum sıfırlanır; `init`'e `mask: { outWidth, alphaMin, d0, d1, invert }`, yeni `{ type:'maskConfig', alphaMin, invert }` mesajı. | studio-dev | `core/inputs/segmenter.js`, `core/inputs/workerCore.js` | L9'dan sonra |
| L11 | Ana taraf: `Mask.adopt({ cpu, bytes, bbox, width, height })` (bellekten belleğe `set`, boyut aynıysa diziler **aynı kalır** → GPU dokusu yeniden kurulmaz; boyut değişirse `#resize`; `frozen` yok sayar; `holdMs` ve `data=null` yolu aynen); `vision.js` `deliverMask`: `smoothed` ise `sink.adopt`, değilse `update`; `vision.setMaskParams({ alphaMin, invert })` → worker `maskConfig`; `main.js` `onMask` hem `mask[key]` hem `vision.setMaskParams`; `config.js` `mask.out`, `mask.adaptive`, `inputs.vision` ve render notlarının güncellenmesi; `testHooks.js` `maskStats` boyut alanları. | studio-dev | `core/inputs/mask.js`, `core/inputs/vision.js`, `main.js`, `config.js`, `testHooks.js` | L10'dan sonra |
| L12 | Birim: `maskResample` (sabit boyut her iki yolda, kırpma yerleşimi, dışı arka plan, ters çevirme, 4:3 kamera), `maskSmooth` (K10), `crop` (`cropTouchesEdge` eski `embedCropped` dönüşüyle aynı), `segmenter` (sahte görev, hem kırpmalı hem kırpmasız çıktı 640×360, bbox normalize eşdeğeri), `Mask.adopt` (aynı boyutta dizi kimliği korunur, `sizeVersion` artmaz, `frozen`, `holdMs`), `maskConfig` mesajı, setup `emaAlpha` aralığı değişmeden. | test-engineer | `test/unit/inputs/maskResample.test.js` (yeni), `maskSmooth.test.js` (yeni), `crop.test.js`, `mask.test.js`, `vision.test.js` | L11'den sonra |
| L13 | Ölçüm + tam regresyon: `F21_LABEL=c npm run olcum:vision`; `npm run test:q` ve **bir kez** `npm run test:e2e:q` (Chromium; baseline'lar `--update-snapshots` ile **güncellenmez**, düşen varsa sebebi raporla); sonuçları plana yaz; sürüm 0.45.0, `npm run paketle`. | e2e-verifier | `docs/phases/F21-plan.md` | L12'den sonra |
| L14 | Belgeler (küçük): `docs/ARCHITECTURE.md` vision satırı (sonuç `onmessage`'da, maske sabit boyut), ADR-0021 §2 pointer, `core/inputs` başlık yorumları (`vision.js` "sonuçlar update içinde" cümlesi), ROADMAP işaretleri. | ana oturum | `docs/ARCHITECTURE.md`, `docs/ROADMAP.md` | L13'ten sonra |

Paralellik: F21a içinde L2 ∥ L3; F21b ve F21c görevleri sıralıdır (aynı dosyalar: `vision.js`, `workerCore.js`). Faz kapısı: her alt kapı sonunda reviewer (diff) → rapor → DUR (ADR-0010).

## Kabul kriterleri
Ölçümler Apple Silicon Mac, headless Chromium (`channel: 'chromium'`, e2e bayrakları), sahte kamera `body.mjpeg`, 10 s pencere. "Bütçe": `K4` ve `K5` mutlak sayıları L4 baseline'ından sonra bu dosyada kesinleşir (belirtilen değer başlangıç hedefidir).

| # | Kriter | Bağlı test |
|---|---|---|
| K1 | `npm run olcum:vision` S0 ve S1 için JSON üretir; alanlar: `camHz`, `visionHz`, `glassToApply{p50,p95}`, `glassToMask{p50,p95}`, `maskApply{p50,p95}`, `renderFps`, `rtt`, `segMs`, `maskSizeVersionDelta`, `maskW×H`. Baseline plana yazılmış. | L3 birim U-F21-1..4, L4 koşu |
| K2 | **Ağır efekt (S1):** `visionHz ≥ 25` (kamera 30 Hz ise; aksi halde `≥ 0,85 × camHz`). Baseline ≈ 9 Hz (2026-12-17 ölçümü; L4 doğrular). | L8/L13 ölçüm |
| K3 | **Boş sahne (S0):** `visionHz ≥ 0,9 × camHz`. | L8/L13 ölçüm |
| K4 | `glassToApply` (render yükünden bağımsız): S1 `p50 ≤ 35 ms`, `p95 ≤ 60 ms`; S0 `p50 ≤ 30 ms`. (Kesinleşecek: L4 sonrası.) | L8/L13 ölçüm |
| K5 | `glassToMask` S1 `p95`, baseline'dan **≥ %40 düşük** (F21b sonunda) ve `glassToApply p95 + 1 render karesi (S1 renderFps'ten) + 5 ms`ten büyük değil (render tiki beklemesi dışında ek gecikme yok). | L8/L13 ölçüm |
| K6 | Render FPS gerilemez: S1 `renderFps ≥ 0,95 × baseline`; S0 vision açık/kapalı oranı `≥ 0,85` (`e2e.config.js vision.budget.fpsRatioMin`, mevcut kural). | L8/L13 ölçüm |
| K7 | **Seg önceliği:** aynı kare için `maskResult` her zaman `result`'tan önce postalanır ve işlenir; `busy` yalnız `result`'ta düşer; `processed` kare başına 1; `frame().id` yalnız `result`'ta artar. | L7 birim U-F21-5..9 |
| K8 | **Sabit boyut:** maske her iki yolda (kırpmalı, kırpmasız) `640×360` (1280×720 kamerada; 4:3 kamerada `640×480`); `sizeVersion` 10 s'lik S0/S1 koşusunda ilk maskeden sonra **0** artar (baseline'da ≥ 1: tam kare → kırpma geçişi). Kırpma ↔ tam kare geçişinde EMA sıfırlanmaz (`hasMask` true kalır). | L12 birim U-F21-12..14, L13 ölçüm |
| K9 | **Ana iş parçacığı maske işi:** `maskApply` p95 `< 0,5 ms` (S0 ve S1; baseline ≈ 921k pikselli döngü, L4 doğrular); üretim yolunda ana iş parçacığında piksel başına aritmetik yok (`Mask.adopt` yalnız `set`, birim: 640×360'ta `adopt` `< 1 ms` gevşek Node eşiği). `dist.update` (192 genişlik) süresi L4'te ayrı ölçülüp raporlanır; hedef: baseline'ı aşmaz (aşarsa ayrı iş, bu fazın dışı). | L12 birim U-F21-18, L13 ölçüm |
| K10 | **Uyarlamalı EMA:** `d=0 → α=alphaMin`; `d ≥ d1 → α=1`; α, `d` ile monoton ve `[alphaMin,1]` içinde; durağan gürültüde (σ=0,02, 300 kare) çıktı σ'sı sabit α=1'in **≤ %50'si**; 0→1 basamak tepkisi **1 karede ≥ 0,95**; ilk kare/`empty` sonrası α=1; `alphaMin=1` verilirse çıktı girdiye eşit (geriye uyum). | L12 birim U-F21-10..11 |
| K11 | **Yüz koruma/bayatlık değişmez:** E92 (yüz bölgesinde ışık oranı, elips ≤ 5 s) ve E97 (kamera durunca ışık 0, yedek elips) geçer; `faceSource`/`body` birimleri değişmeden geçer; kamera durduktan sonra gelen `maskResult`/`result` maskeye yazılmaz (U-VIS-F1 genişletilmiş); `staleMs` 500 değişmez (`config.js` farkı bu alanda boş). | L7 birim U-F21-7, L8/L13 e2e E92 E97 |
| K12 | **Regresyon:** `npm run test:q` yeşil (mevcut 1427 + yeni); Chromium e2e F21b'de ilgili alt küme, F21c'de **tam** `test:e2e:q` 45/45 (bilinen E161 durumu varsa raporda ayrı yaz); F2 baseline piksel imzaları değişmez (`--update-snapshots` kullanılmaz). | L8, L13 |
| K13 | **Yeniden örnekleme doğruluğu:** kırpma bölgesinin merkezi/köşeleri hedef boyutta oransal yerinde (≤ 1 hedef piksel); kırpma dışı "kişi yok" (arka plan modelinde 1, kişi modelinde 0); bbox normalize değeri eski tam boyutlu hesaptan ≤ 1/640 sapar. | L12 birim U-F21-12..13, 15 |
| K14 | **Hata yolları:** `frameError` `maskResult` sonrası hatta serbest bırakır; `empty` seg → maske `null` + EMA durumu sıfır; `maskConfig` mesajı `alphaMin` ve `invert`'i bir sonraki kareden itibaren uygular; worker kurulum hatası eski uyarıyla (tek uyarı) çalışır. | L7, L12 birim U-F21-16..17 |

## Test planı
**Birim (test-engineer, `test:q`; yeni dosya yalnız saf modüller için: `maskResample.test.js`, `maskSmooth.test.js`; geri kalan mevcut dosyalara eklenir, ADR-0031):** U-F21-1..4 (L3: ölçüm penceresi, watcher, markUploaded, maskStats), U-F21-5..9 (L7: protokol sırası, `busy`,
`id`, rVFC tetikleme, durma/yutma), U-F21-10..11 (EMA), U-F21-12..15 (resample/kırpma/bbox), U-F21-16..17 (hata yolları), U-F21-18 (`Mask.adopt`). Mevcut U-VIS, U-MASK, `crop`, `faceSource`, `body` testleri değişmeden geçmeli (değişen yalnız U-VIS-F1 genişlemesi).

**Chromium e2e (e2e-verifier; yeni spec yok):** F21b: `vision.spec` (E92, E97), `vision-hand.spec` (E94), `body-effects`, `face`, `blackout`, `preview`. F21c: tam `test:e2e:q` bir kez. **Ölçüm:** `npm run olcum:vision` (üç koşu: `once`, `b`, `c`; her biri ≈ 1 dk; ağır doğrulama: koşmadan önce Emre'ye söylenir, `~/agent-config/memory/agir-dogrulama-sor.md`).
Electron e2e **yok** (Electron'a dokunulmadı). Paket duman testi (`test:paket`) gerekmez; her kapıda `npm run paketle` Emre'nin elle denemesi içindir (kural: kapı raporundan önce).

**Otomatik test edilemeyen / kullanıcı kontrolü (Emre, gerçek kamera + projektör):**
1. **Gerçek ışık gecikmesi:** `core/calib/latency.js` ile kamera → projektör gecikmesi önce (v0.42.0 paketi) / sonra (v0.45.0); kabul göstergesi: ölçülen gecikmede düşüş (hedef sayı yok, referans alınır).
2. Hızlı el/kol hareketinde maske kenarı gecikme duyumu ve titreme (sabit EMA ↔ uyarlamalı): d0/d1 (`config.mask.adaptive`) ve Inspector "Yumuşatma" (alphaMin) birlikte ayarlanır; gerekirse `emaAlpha` varsayılanı düşürülür (öneri yazılır, otomatik yapılmaz).
3. neonGlitch açıkken kasma var mı (gözle), maske kenar kalitesi 640×360'ta kabul mü (ince parmaklar, kol-gövde arası).
4. Gerçek kamerada kırpma ↔ tam kare geçişinde maske sıçraması kalktı mı (kişi kameraya yaklaşıp uzaklaşırken).
5. Windows + RTX 5070 ölçümü (Mac öncelik, memory `mac-oncelik`: Sonra).

## Riskler
- **F2/piksel imzaları:** sentetik maske yolu (`Mask.update`, 640×360) değişmediği için etkilenmez; gerçek kamera yolunu kullanan E92/E97 ve beden efekti imzaları maske kenarındaki küçük farktan (640 örnekleme) etkilenebilir. Düşerse baseline güncellenmez, farkın sebebi raporlanır ve Emre'ye sorulur.
- **Model çıktı boyutu belirsiz:** `getAsFloat32Array()` boyutu yola göre farklı olabilir (ADR-0047 doğrulanacak b). L1 günlüğü baseline'da gösterir; `maskResample` hem büyütme hem küçültme için bilineerdir, boyut varsayımı yoktur. 2×'ten fazla küçültmede kutu ortalaması gerekirse L9'a eklenir.
- **GC/tahsis:** worker her kare yeni `Float32Array`+`Uint8Array` aktarır (~1,2 MB/kare × 30 = 36 MB/s); ölçümde GC kesintisi görülürse tamponlar worker'a geri aktarılıp tekrar kullanılır (`ArrayBuffer` ping-pong) — gerekmedikçe yapılmaz.
- **`update()`'ten sonuç işlemenin çıkması:** test ve `faceSource` "kare başına bir kez" varsayımı. Önlem: `frame().id` yalnız `result`ta artar, `faceSource` render tikinde okur; ek test K11.
- **Worker iki mesaj:** `n` uyuşmazlığı/yarış (bekçi sonrası geç gelen sonuç): `inflight.n` kuralı her iki mesajda.
- **Hareketsiz sahte kamera** hareketli gecikmeyi göstermez: gecikme ölçümü `capT`'den uygulamaya kadar hat gecikmesidir, hareket gecikmesi (EMA) birim testte ve Emre kontrolünde.
- Ağır efekt (S1) ölçümü GPU'yu paylaşır: Mac ölçümü dalgalanabilir; kriterler p50/p95 ve baseline'a göredir, bir koşu kaçarsa bir kez tekrarlanır.

## Dokunulmayacaklar
`faceSource.js`, `safety.js`, `output.js`, `blackout`; `calib/*` (latency, kurulum şeması: `setup.js` `emaAlpha` aralığı ve sürüm aynı); `ui/*` (Inspector, `vision-model`, panel, overlay); `operators/*`; `bodyImage.js`/`bodySources.js` (görsel kaynak `Mask.update` yolu);
`electron/**`; ADR-0045 §1 (guided filter) ve §3 (canlı maske ayarları); `operators/palet/config.js` (kullanıcının commit edilmemiş değişikliği); `legacy/`, `WebGPU-clair-obscur-gommage-codrops/`; yeni bağımlılık.

## Açık sorular (Emre)
1. d0/d1 ve alphaMin: varsayılan 0,04 / 0,30 / 0,6 ile başlıyoruz; canlı denemeden sonra siz mi ayarlarsınız, yoksa gerçek kamera kaydıyla (hareket fikstürü) otomatik seçim mi isteriz (yeni fikstür gerekir)?
2. Kabul edilebilir kenar kalitesi: 640×360 (ince uzuvlarda ~2 px kayıp) yeterli mi, yoksa 960 genişlik mi denensin (maliyet ≈ 2,25×)?
3. K4-K5 sayıları L4 baseline'ından sonra kesinleşir; baseline beklenenden iyiyse hedefler sıkılaştırılsın mı?
4. Ölçüm sonrası seg gecikmesi hâlâ yüksekse ikinci worker (ADR-0047 §2B) için yeni karar açılsın mı (şu an kapsam dışı)?

## Ölçümler
### Baseline `once` (2026-12-21, v0.42.0 + L1 kancaları, headless Chromium, Apple Silicon, `F21_LABEL=once npm run olcum:vision`, ~32 s)
Her hücre p50 / p95 ms (aksi belirtilmedikçe). 10 s pencere, 2 s ısınma, n=240 örnek. İki ardışık koşu arası oynama: S0 `glassToApply` p50 37,8 (1. koşu) / 47,0 (2.); aşağıdaki 2. koşudur. Ham: `studio/test/perf/results/once.json` (git dışı).

| Metrik | S0 (boş sahne) | S1 (neonGlitch) |
|---|---|---|
| camHz | 30,0 | 30,0 |
| visionHz | 28,2 | 28,8 |
| camLag | 11,8 / 16,6 | 12,0 / 16,7 |
| glassToApply | 47,0 / 48,3 | 37,7 / 39,7 |
| glassToMask | yok (beden tüketicisi yok, doku yüklenmez) | 37,9 / 39,8 |
| maskApply | 1,5 / 1,8 | 1,3 / 1,7 |
| rtt | 17,0 / 26,9 | 17,4 / 22,5 |
| segMs | 10,8 / 12,8 | 9,9 / 12,0 |
| dropped / sent | %6 | %7 |
| renderFps | 60 | 59,9 |
| maskSizeVersionDelta | 0 | 0 |
| model maskesi | 1280x720, tam kare | 1280x720, tam kare |

Notlar: (1) Bu headless koşuda S1 `visionHz` ~29, planın "Mac'te 9 Hz" ölçümünden çok yüksek: headless/sahte kamera/GPU farkı olabilir ya da neonGlitch gerçek sürücüde daha ağır; K2 gerçek pencerede (Electron/gerçek GPU) kullanıcı kontrolü gerektirir. (2) `glassToApply` ≈ camLag (~12) + rtt (~17-22) + sıra beklemesi; bu koşuda render yükü gecikmeyi büyütmüyor. (3) Boyut değişimi yok (`sizeVersion` sabit 1), model maskesi şu an 1280x720 tam kare.

**K4/K5/K6 öneri (kesinleştirme ana oturumda):** headless baseline S1 `glassToApply` p50 ≈ 38 ms, p95 ≈ 40 ms zaten K4 başlangıç hedefine (p50 ≤ 35, p95 ≤ 60) yakın; p50 hedefi ≤ 32 (≈ %15 iyileşme) ya da baseline'ın 1,0x'inde "gerilemez" olarak bağlanabilir. K5: S1 `glassToMask` p95 baseline 39,8 → %40 düşüş ≈ 24 ms, bu `glassToApply` p95 + 1 kare + 5 ms ile çelişebilir (render tiki 16,7 ms); göreli %40 yerine "glassToMask p95 ≤ glassToApply p95 + 1 kare + 5 ms" daha gerçekçi görünüyor. K6: S1 renderFps baseline 59,9 → `≥ 0,95 × baseline` ≈ 56,9; S0 oran kuralı korunur.

### F21b `b` (2026-12-21, L5+L6 sonrası, aynı ortam, `F21_LABEL=b npm run olcum:vision`, 32 s)

| Metrik | S0 (boş sahne) | S1 (neonGlitch) |
|---|---|---|
| camHz | 30,0 | 29,8 |
| visionHz | 30,2 | 27,1 |
| camLag | 8,2 / 15,1 | 13,8 / 17,4 |
| glassToApply | **13,5 / 15,2** (47,0 / 48,3) | **10,6 / 12,4** (37,7 / 39,7) |
| glassToMask | yok | **21,7 / 23,3** (37,9 / 39,8) |
| maskApply | 1,4 / 1,8 | 1,5 / 1,8 |
| rtt | 19,2 / 25,1 | 16,2 / 21,1 |
| segMs | 11,0 / 12,9 | 8,5 / 10,1 |
| dropped / sent | %0 | %11,9 |
| renderFps | 60 | 60 |
| maskSizeVersionDelta | 0 | 0 |

Not: maske artık render tikini beklemeden uygulanıyor (glassToApply −%72). S1'de kare atlama arttı: rVFC'de gelen kare worker poz/el işlerken atılıyor (eski akışta render tikinde gönderildiği için sayılmıyordu). visionHz 27 ≥ 25 (K2 headless'ta sağlanır).

**K10 kararı (ana oturum, 2026-12-21; Emre teyit edildi 2026-12-21):** varsayılan `emaAlpha` (= alphaMin) 0,6 ile durağan gürültüde σ oranı 0,66 (K10 ≤ 0,50 tutmuyor); 0,4 → 0,50. Uyarlamalı EMA hareketi 1 karede izlediği için gecikme bedeli yok: varsayılan 0,4'e iner (F21c L11).

### F21c `c` (2026-12-21, L10+L11 sonrası, aynı ortam, `F21_LABEL=c npm run olcum:vision`, 33 s)

| Metrik | S0 (boş sahne) | S1 (neonGlitch) | S1 baseline → c |
|---|---|---|---|
| camHz | 30,2 | 30,0 | 30,0 → 30,0 |
| visionHz | 28,0 | 28,5 | 28,8 → 28,5 |
| glassToApply | 13,3 / 15,0 | 12,7 / 14,0 | 37,7 / 39,7 → 12,7 / 14,0 (−%66) |
| glassToMask | yok | 25,0 / 26,0 | 37,9 / 39,8 → 25,0 / 26,0 (−%34 p50, −%35 p95) |
| maskApply (ana iş parçacığı) | 0,0 / 0,1 | 0,0 / 0,1 | 1,3 / 1,7 → 0,0 / 0,1 |
| rtt | 18,5 / 28,7 | 19,2 / 25,9 | 17,4 / 22,5 → 19,2 / 25,9 |
| segMs (worker; yeniden örnekleme + EMA dahil) | 12,8 / 14,4 | 12,2 / 13,4 | 9,9 / 12,0 → 12,2 / 13,4 |
| dropped / sent | %7,5 | %2,7 | %7 → %2,7 |
| renderFps | 60 | 60 | 59,9 → 60 |
| maskSizeVersionDelta | 0 | 0 | 0 → 0 |

Not: F21b'ye göre worker işi ~3 ms arttı (model 1280×720 maskeyi yine okuyor, sonra 640×360'a örnekleyip yumuşatıyor), glassToMask 21,7 → 25,0. Karşılığında ana iş parçacığı maske işi sıfırlandı ve kare atlama azaldı; gerçek ağır sahnede (ana iş parçacığı dolu) kazanç headless'tan büyük olmalı (doğrulanmadı). K5 (%40) headless'ta %34-35 ile tam tutmadı; ölçüm ajanının önerdiği "glassToApply p95 + 1 kare + 5 ms" ≈ 35,7 ms kuralına göre 26,0 tutar.
