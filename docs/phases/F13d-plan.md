# F13d · Simülasyon (sıvı, reaksiyon-difüzyon, sürü, parçacık alanı; el/beden etkileşimli) · plan

Dal `faz/13d-simulasyon`. Dayanak: ADR-0033 (kaynak/lisans), ADR-0031 (test bütçesi), ADR-0016 §2 (operatör sınırı), ADR-0012 (lab), ADR-0006 (siyah zemin, yüz koruma). F10-plan §7–8 (K229–K254) uyarlandı.
Kapsam: F11-13-plan.md §F13d. ADR-0026: Simülasyon F11–F13'te Emre'nin açık kararıyla kapsamda. Faz ~3 saat, iki dalga. **Yeni ADR yok, bloklu görev yok** (gerekçe en altta). Yeni ekran yok: kategori `Simülasyon` `validate.js CATEGORIES`'te ve `config.js libraryOrder`'da hazır.

## 1. Koddan doğrulananlar ve kararlar
- **Operatör `core/render` içe aktaramaz** (`structure.test.js` "yasak katman"). Maske/el girdisi için ortak modül **açılmaz**; saf `inject.js` (~60 satır) her operatör klasörüne **bayt-eş kopyalanır** (ADR-0016 §2 "paylaşılan kod kopyalanır"); tek birim dosyası dört kopyanın eşitliğini sınar.
- **Beden girdisi GPU'da ham değil, CPU'da:** `ctx.body.maskUV/maskTex` yalnız gövde quad'ının `uv()`'sine bağlı (compute'ta kullanılamaz). Yol: `ctx.body.store.cpu` (R8 maske, kamera uzayı) örneklenir, `ctx.body.maskToWorld(u,v,out)` ile proje dünyasına taşınır, ızgara büyüklüğünde `occ` (0..1) dizisine yazılır, tampon `needsUpdate` ile yüklenir (sesBulutu `specBuf` emsali). El: `ctx.inputs.hand.frame()` landmark uç noktaları (`needs: ['body','hand']`) → aynı `maskToWorld`; hız = konum farkı/dt. **Platform değişikliği yok.**
- **Doğrulanacak (G0b/G0a içinde, ilk çağrılar):** (a) `store.cpu` biçimi/çözünürlüğü ve landmark uv = maske uv + aynalama; (b) kamera hiç başlamamışken `needs:['body']` nesnesi görünür mü (`isStale` null → bayat değil, koddan evet; bayatta `bridge.js:528` gizler = istenen); (c) `needs:['body']`'nin gövde quad'ına maliyeti/yan etkisi; (d) fragment'ta `instancedArray(...).element(i)` okuması mı, `StorageTexture`+`textureStore` mı (r181 `.d.ts`: `storageTexture`/`textureStore` var); (e) ızgara compute'unda çok dispatch/kare (`renderer.compute` ×~30) maliyeti; (f) `ctx.face.world` uniform düzeni (spawn yasağı).
- **three örnekleri node_modules'ta yok** (`examples/` yalnız `jsm/fonts`): `webgpu_compute_*` kopyalanamaz, tarif olarak kendi TSL yazılır (sesBulutu zaten bu kalıpta).
- Kare hızı: `update({dt})`, `dt` üst kırpma `config.maxDt` (sesBulutu 1/20 emsali); sönüm `pow(k, dt·refFps)`, RD adım sayısı süreden (birikimli, ≤ `maxSteps`), boids/parçacık hız×dt. Sayılar operatör `config.js`'te.

## 2. Göz güvenliği ve siyah zemin
- Işık birikmez: sıvı boya `min(boya, tavan)` + enjeksiyon hızı sınırlı (`maxInjectPerSec`) + sönüm; RD `v∈[0,1]` kıskaçlı, renk haritası 0 → siyah, `parlaklik` üst sınırı config'te; suru/parçacık toplamsal sprite, tek sprite alfası düşük, zincir [0,1] kıskacı platformda.
- Flaş yok: ardışık iki karede ortalama parlaklık sıçraması ≤ `config.maxFlashDelta` (kabul kriteri K6). Kamera/enjeksiyon kesilince siyaha iniş: sıvı ≤ 8 s, RD ≤ 12 s (`unutma` terimi `v`'yi eritir; Gray-Scott tek başına sönmez, bu yüzden zorunlu), suru/parçacık `enabled:false` → çizim ve compute yok.
- Yüz koruma platformdadır; operatör kapatamaz. Enjeksiyon yüz bölgesini besleyebilir, çıktı platform kısmasından geçer. Suru/parçacık **yeniden doğuşu yüz elipsi dışında** (`faceContains`/`ctx.face`). Çıktı kendi dikdörtgeni dışında siyah.
- Kamera yok/bayat: etkileşim kapalı, otonom kaynak (`otonom` bool: sıvıda Lissajous itici, RD'de sabit tohum noktaları, suru/parçacık serbest akış) çalışır; çökme yok.

## 3. Görevler (her biri ≤ ~40 araç çağrısı; agent yalnız kendi klasörünü yazar)
Her operatör `src/operators/<id>/{index.js,config.js,thumb.svg}`, `kind:'object'`, `category:'Simülasyon'`, `needs:['body','hand']`, order 41–44 (image 40, sesBulutu 38 sonrası; çakışma yok), tüm sayısal param `bindable` (yeniden kurulum gerektirenler hariç), `edit:{pos:['x','y'],size}`, `material.opacityNode = ctx.opacity`, `dispose` tampon/materyal bırakır.
| # | Agent | Kapsam | Sıra |
|---|---|---|---|
| L0 | lib-scout (≤15) | Pavel Dobryakov WebGL-Fluid-Simulation: LICENSE (MIT beklenen) ve çekirdek adımlar (splat, advect, divergence, curl/vorticity, pressure Jacobi, gradient-subtract); three r181 etiketinde `webgpu_compute_{birds,particles,texture_pingpong}` varlığı/lisansı. Rapora KAYIT BLOĞU (CATALOG + THIRD_PARTY önerisi) | dalga 1 |
| G0a | operator-author (≤30) | `sivi/inject.js` saf: `createInjector({gridW,gridH,maxHands})` → `update(body, handFrame, dt)` → `{occ, force(x,y), hands[]}` (kuvvet = −∇occ × \|occ−önceki occ\|, el = uç noktaları + hız; bayat/null → sıfır). `test/unit/sim.test.js` (yeni, saf yardımcı): 3 elle vaka ±1e-6 + 4 kopyanın bayt eşitliği + `decayFor/stepsFor` dt bağımsızlığı | dalga 1 |
| G0b | operator-author (≤35) | `lab/sim/` spike (lab/fx run.mjs kalıbı): §1 (d)(e) kararı, 256×144 ızgarada 1 adım (advect+20 Jacobi) ms, O(N²) boids 2048/4096 ms, 200k curl parçacık fps. Çıktı `lab/sim/OLCUM.md` (ızgara/sayı–FPS tablosu → config üst sınırları) | dalga 1 |
| S1a | operator-author (≤40) | `sivi/solver.js` + `config.js`: TSL compute çekirdekleri (Pavel uyarlaması: advect hız/boya, diverjans, basınç Jacobi, gradyan çıkarma, girdap), ping-pong tamponlar, `splat` (el/beden kuvveti + boya) | dalga 2 ← G0a,G0b,L0 |
| S1b | operator-author (≤30) | `sivi/index.js` (param, çizim quad'ı, renk haritası 0=siyah, otonom itici, `thumb.svg`, dispose). Mevcut kalıp: sesBulutu | S1a'dan sonra |
| S2 | operator-author (≤40) | **reaksiyonDifuzyon**: Gray-Scott ping-pong compute (kendi kodu), ön ayar enum (mercan/benek/labirent: f,k), `besleme/oldurme/hiz/tohumGucu/unutma/parlaklik`, tohum = `occ` + el, renk 0=siyah | dalga 2 ← G0a,G0b |
| S3 | operator-author (≤40) | **suru**: boids (ayırma/hizalama/bağlılık, algı yarıçapı, 2B, ekran sınırında sarma), `occ`/el kaçınması, sprite çizim, `sayi` (varsayılan/üst sınır OLCUM.md'den) | dalga 2 ← G0a (G0b ölçümü varsa) |
| S4 | operator-author (≤40) | **parcacikAlani**: curl noise akım alanı, `occ`/el itmesi, ömür/yeniden doğuş (yüz dışı), renk/boyut, sesBulutu kalıbı | dalga 2 ← G0a |
**Çakışma kuralı:** `THIRD_PARTY.md`, `CATALOG.md`, `e2e.config.js`, `ROADMAP.md`, `package.json` agent dışı; rapora "KAYIT BLOĞU". Kapanış (ana oturum): kayıt bloğu → birim + e2e → ROADMAP → sürüm 0.16.0. `npm run paketle` yok (kullanıcı ertelendi).
**e2e dilimleri (ana oturum / e2e-verifier, yeni test yok; Chromium 45/45 kalır, mevcut bloklara ek adım):** E86/E91 (`body-effects.spec.js`): siyah zemin + yüz + `B`; el etkileşimi `vision-hand.spec.js` (sahte kamera `hand`) akışına adım; fps `ses-bulutu.spec.js` kalıbı mevcut nesne turuna. Doğrulanacak: E86 `needs:'body'` nesneleri manifestten otomatik alıyor mu.

## 4. Kabul kriterleri ve testler
| K | Kriter (ölçülebilir) | Test |
|---|---|---|
| K1 | 4 manifest geçerli: `kind:'object'`, `category:'Simülasyon'`, `needs ⊇ ['body','hand']`, id=klasör, param `min/max/default`, sayılar `config.js`'ten | `operators-contract` (parametrik) |
| K2 | `create→build→setParams(uç)→dispose` atmaz; `update` body/hand/`raw` null iken atmaz, çıktı sonlu; yalnız `sayi`/`grid` yeniden kurar, diğer `setParams` derleme tetiklemez | `operators-contract` |
| K3 | `inject.js`: `occ ∈ [0,1]`, `hands.length ≤ maxHands×uç`, bayat/null → sıfır etki; 3 elle örnek ±1e-6; dört kopya bayt-eş | `test/unit/sim.test.js` |
| K4 | Siyah zemin: girdisiz/`enabled:false`/`opacity 0` → her piksel (0,0,0); enjeksiyon kesilince sıvı ≤ 8 s, RD ≤ 12 s sonra (0,0,0); çıktı kendi dikdörtgeni dışında 0 | e2e E86 dilimi |
| K5 | Kare hızı bağımsızlığı: `decayFor(k,dt)`, `stepsFor(dt)`: dt=1/30 ve 1/60 aynı süre-sönümü/adım toplamı (±%5), `dt > maxDt` kırpılır | `sim.test.js` |
| K6 | Işık sınırı: en parlak piksel ≤ `lumaCap`×255+1; 120 karelik sürekli enjeksiyonda ardışık kare ortalama parlaklık farkı ≤ `maxFlashDelta` | e2e E86 dilimi |
| K7 | Sıvı: enjeksiyonsuz 60 kare toplam parlaklık artmaz (sönüm); boya çıktı dikdörtgeni dışına taşmaz (köşe yaması 0) | e2e dilimi |
| K8 | RD: tohumsuz (v=0) çıktı siyah, desen oluşmaz; tohumla 600 adım sonra lit oran > `config.minPattern` ve yerel varyans > eşik; değerler `[0,1]` | e2e dilimi |
| K9 | Etkileşim (sahte `hand` kamerası): sıvı/RD'de el çevresi parlaklığı > eşik, uzak bölge ≈ 0; suru ve parçacık kümesi ağırlık merkezi el yokken kaymaz, el yanında ≥ `minPush` (kare yüksekliği) kayar; kamera kapalı → etkileşim kapalı, çökme yok | `vision-hand.spec.js` ek adım |
| K10 | Sınır/yaşam: suru ve parçacıkta `[-aspect,aspect]×[-1,1]` dışında ışık yok; yeniden doğuş yüz elipsi dışında (CPU kuralı `faceContains` ile birim: 100 örnek 0 ihlal); suru ayırma ihlal oranı ≤ %2 (G0b/S3 lab ölçümü, rapora sayı) | e2e + `OLCUM.md` |
| K11 | Yüz koruma: 4 operatör açıkken elips çekirdeği ±2/255 (fx kapalı kıyas), `B` çıktıyı tam siyah yapar | e2e E91 dilimi |
| K12 | Performans (headless Chromium, medyan): her operatör varsayılan ayarda ≥ 55 fps; dördü birlikte ≥ 40 fps; `sayi/grid` üst sınırları `OLCUM.md`'den config'e | e2e fps ek adımı |
| K13 | `dispose`: tampon/materyal bırakılır (sahte sayaç), silinen düğümde compute çalışmaz; `x/y/boyut` değişimi simülasyonu sıfırlamaz (tampon yeniden ayrılmaz) | `operators-contract` |
| K14 | Yapı: operatör yalnız three + kendi klasörü; `core/render` içe aktarmaz; yeni bağımlılık yok; THIRD_PARTY'de Pavel satırı | `structure.test.js`, `deps.test.js` |
Elle (kullanıcı): sıvı/RD/sürü görünümü ve el-beden etkileşimi hissi (gerçek kamera), sürünün doğallığı, projektör ve Windows/RTX 5070 ms. Otomatik edilemeyenler: gerçek kamera maskesi, Windows.

## 5. Kütüphane adayları (ADR-0012)
- **Pavel Dobryakov WebGL-Fluid-Simulation (MIT, GLSL/WebGL, çerçeve tamponu ping-pong):** doğrudan kopya olmaz (operatör `setRenderTarget` yapamaz, WebGPU compute). **Uyarlama:** algoritma ve çekirdek sırası TSL compute'a yeniden yazılır; MIT başlık notu kaynakta + THIRD_PARTY satırı (L0 lisansı doğrular). `lab/sim` ölçümü geçerse `/add-library`.
- **three `webgpu_compute_{birds,particles}` (MIT):** node_modules'ta yok; r181 etiketinden L0 doğrular, kopyalanmaz, sesBulutu kalıbı + kendi boids/curl TSL; "Based on three.js example" notu yalnız kod parçası alınırsa.
- **Gray-Scott:** kendi kodu (basit denklem, tarif kaynağı Pearson 1993 / Karl Sims kayıtta). `matter-js` vb. bu fazda yok.

## 6. Riskler ve yeni ADR gerekçesi
- **Yeni ADR yok:** sözleşme (README), `needs`, `ctx.body`/`ctx.inputs.hand` zaten kabul (ADR-0018/0021); bayt-eş kopya ADR-0016 §2; test bütçesi ADR-0031; kaynak/lisans ADR-0033. Çıkarsa (ör. `core/render` ortak yardımcı gerekirse) yeni ADR `Önerildi`.
- R1 fragment'ta storage okuması/`StorageTexture` çalışmazsa G0b alternatifi seçer, S1b/S2 bekler. R2 çok-dispatch maliyeti (ızgara küçülür, `OLCUM.md`). R3 headless fps dalgalı (medyan). R4 `store.cpu` çözünürlüğü düşükse `occ` kaba kalır. R5 O(N²) boids 4096 üstü yok (üst sınır ölçümden).
