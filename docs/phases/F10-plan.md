# F10 planı: Kütüphane genişletme (çıktı efektleri, üretken dokular, parçacık/simülasyon, fizik, varlık paketi)

- **Dal:** `faz/10-kutuphane-genisletme`. Yalnız macOS (Windows Sonra). **Kapsam:** kullanıcı kararı 2026-12-03, beş madde de kapsamda. ADR-0026 ölçütüyle bunlar "Sonra" listesindeydi
  (ROADMAP F9b "Sonra: F10"); kullanıcı açıkça öne aldı, bu planda yeniden sınıflanmadı. Kapsam dışına yeni madde eklenmedi.
- **Dayandığı ADR'ler:** **0030 (Önerildi, kullanıcı onayı gerekli; F10a ona bloklu)**, 0005 (three 0.181 sabit), 0006 (yüz koruma, siyah zemin, çevrimdışı), 0009, 0011 (yeni ekran yok; kart/grup eklemek tasarım dışı değil),
  0012 (açık kaynak önce, `lab/`), 0016, 0017, 0018 (operatör sözleşmesi), 0019 (sinyaller), 0020 (varlık deposu; SVG çalışma anında ret), 0021 (`ctx.body`, el/poz), 0025, 0026.
- **Araştırma notları:** `docs/libraries/notes/F10-A-efektler.md`, `F10-B-simulasyon.md`, `F10-C-varliklar.md` (lisans kanıtları buradan; "doğrulanmadı" olanlar lab/lib-scout görevi).
- **Süre:** ≈ 22 saat ajan emeği → **8 alt kapı**, her biri ≤ ~3 saat, sonunda DUR + kullanıcı onayı + `/clear` (ADR-0025). Sıra bağımlılığa göre:
  **F10a1** → **F10a2** → **F10b** (fx türünü kullanır) → **F10c1** → **F10c2** → **F10d** → **F10e1** → **F10e2**. F10c/F10d/F10e birbirinden bağımsızdır, kullanıcı sırayı değiştirebilir (F10a1 ve F10b'nin nesne yarısı ADR-0030'a bağlı değil).
- **Electron:** `electron/**` ve preload'a dokunulmaz; e2e yalnız Chromium. Tek istisna F10e1'de `npm run test:paket` (paket boyutu) ve kullanıcı kontrolü maddeleri.
- **Her yeni operatör için zorunlu kapı (F10 genel kuralı):** (1) **yüz koruma** (`safety.js`/`output.js` diff boş; yüz elipsi içi parlaklık Çıktı ile ±2/255; `B` karartma çalışır), (2) **siyah zemin** (nesne ya da efekt yokken/devre dışıyken ve nesne dışındaki bölgede `(0,0,0)`; fx için tümüyle siyah girdi → `(0,0,0)`),
  (3) konsol hatası/uyarısı yok, (4) kamera kapalıyken de çalışır, bayat vision'da çökmez, (5) sayılar `operators/<id>/config.js`'te, (6) `thumb.svg` var, (7) `dispose` sızıntısız. Bunlar `test/unit/structure-f10*.test.js` ve `test/e2e/f10-guvenlik.spec.js` (parametrik yardımcı) ile her operatör için otomatik koşar.

## 1. Bugünkü durum (kod incelemesi)

- `core/render/postfx.js`: platform, yalnız `body.active` iken `runPostfx()` (render/index.js `drawProgram`), sabit zincir afterImage → bloom → anamorphic → film, `config.postfx`; ışık yalnız gövde çevresine (hale sınırı) ve `blackFloor` ile kısıtlı; arayüzsüz. **Değişmez.**
- `core/render/index.js` sırası: program → (postfx) → kalibrasyon deseni → `composite()` = `safety.update/render` (yüz koruma + karartma) → projektör + önizleme. fx zinciri postfx'ten sonra, desenden önce girer (ADR-0030 §3).
- `KINDS = ['object','signal','operator']` (`core/graph/spec.js`, `operators/validate.js`, `schema.js` picklist); `bridge.js` `operator` türünü çizmez; `ui/outliner-model.js` `displayIds` yalnız `object`, `LIBRARY_GROUPS` iki grup (Nesneler, Sinyaller). `node.move` var (graph sırası `state.order`).
- three 0.181.2 `three/addons/tsl/display/` (dizin listelendi): `BloomNode`, `AfterImageNode`, `RGBShiftNode`, `ChromaticAberrationNode`, `FilmNode`, `SobelOperatorNode`, `DotScreenNode`, `Lut3DNode`, `GaussianBlurNode`, `AnamorphicNode`, `LensflareNode`, `Sepia.js`, `BleachBypass.js`, `hashBlur.js`, `boxBlur.js`. **Dikkat:** `pixelationPass(scene,camera,…)` ve `motionBlur(…, velocity)` doku-girdili son işlem değil (sahne/hız tamponu ister) → Pixelation kendi TSL (uv nicemleme), "MotionBlur" yerine **yön bulanıklığı** (`gaussianBlur` yönlü). `sepia`/`bleach` düğüm değil `Fn` (renk işlevi) → piksel düzeyi, doğrudan sarılır. `lut3D` bir 3B doku ister → prosedürel LUT ön ayarları (`Data3DTexture`, doğrulanacak).
- Operatör ctx: `ctx.renderer` yalnız kaynak/compute için (ADR-0018 §3, README: hedef/clearColor yasak); `ctx.body` (maskTex/distTex TSL düğümleri, `store`, `dist`), `ctx.inputs.hand|pose.frame()` (ADR-0021). **README kural 7: operatör yalnız three/tsl/webgpu, `core/render`'ın açtığı yardımcılar ve kendi klasörünü içe aktarır** → operatörler arası `_shared` yok; ortak kod `core/render/` altından açılır ya da klasöre kopyalanır (U-BOUND emsali).
- Varlıklar: ADR-0020 içerik adresli depo (sha256), `platform.assets.import(Blob,{accept})`; türler `image|video|model`; imzalar `config.assets.signatures` (satır eklemek ADR gerektirmez); SVG **çalışma anında ret** (betik riski). `text` operatörü MSDF atlasları `public/fonts/msdf` (`scripts/make-font-atlas.mjs`, msdf-bmfont-xml, yalnız **statik** TTF; değişken font yok); `model` operatöründe ortam/HDRI yok. `public/` 43 MB, `dist/` 46 MB (bugün); macOS paket 365 MB.
- `lab/` emsali: `lab/varlik`, `lab/vision` (Playwright + sayfa). Test: `test/unit/**` (Vitest), `test/e2e/**` (Chromium), `structure-f9b4.test.js` yapı denetimi emsali.

## 2. Kararlar (plan)

1. **ADR-0030 `fx` türü** (Önerildi). F10a1 ve F10b'nin fx yarısı, F10a2 ona bloklu. Onay gelmeden bu görevlere başlanmaz; nesne görevleri (F10b nesne yarısı, F10c–F10e) bloklu değil.
2. **Üreteç = nesne, işleyici = fx** (ADR-0030 §7): tsl-textures dokuları ve ISF `Worley Cells`, `Hyperspace` → `object`; `Kaleidoscope`, `Bad TV`, `Comet Tails`, `Circular Feedback Mask` → `fx` (son ikisi `feedback: true`).
3. **Operatör adları (klasör = `type`):** fx: `bloomFx, izFx, rgbKaydirFx, kromatikFx, filmGrenFx, pikselFx, kenarFx, noktaEkranFx, lutFx, bulaniklikFx, yonBulaniklikFx, sepyaFx, bleachFx, anamorfikFx, isikHalesiFx, kaleydoskopFx, kotuTvFx, kuyrukluYildizFx, daireselGeriBeslemeFx` (sonek `Fx`: id çakışması yok, Kütüphane'de Türkçe `name`); nesne: `uretkenDoku, worleyHucre, hiperuzay, parcacikAlani, karYagmur, suru, sivi, physarum, reaksiyonDifuzyon, fizik`. Adlar uygulayıcı tarafından `kısa Türkçe` düzeltilebilir (klasör adı = type sonradan değişmez).
4. **Hazır varlıklar:** dahili paket (`public/pack/`, git dışı, betikle indirilir) → Kütüphane "Hazır varlıklar" → "Ekle" tıklanınca **ilk kullanımda** `platform.assets.import(Blob)` ile depoya sha256 ile alınır; proje yalnız sha256 başvurusu taşır (ADR-0020 aynen). SVG çalışma anında kullanılmaz: **derleme/indirme betiği PNG'ye (alfa) rasterize eder** (yeni bağımlılık yok: dev'deki Playwright Chromium; doğrulanacak). HDRI için yeni varlık türü `hdri` + imza satırı (`#?RADIANCE`) config'e eklenir (ADR-0020 §1 "satır eklenir, ADR gerekmez" kuralı; tür eklemek sınırda: raporda belirtilir, kullanıcı itirazı olursa ADR-0031).
5. **Fizik:** matter-js ana iş parçacığında, sabit adım (config); beden maskesi → statik poligon (kendi saf kodumuz: marching squares + sadeleştirme, 10 Hz'e kısılmış), el noktaları kinematik daire. Mimari değişiklik yok, ADR yok (lab sonucu rapier2d'ye dönerse güncellenir).
6. **Sim/parçacık ortak yüzeyi:** `core/render/` altında `interaction.js` (saf + TSL yardımcılar: el noktası uniform dizisi, `ctx.body.distTex` ile itme) operatörlere açılır (README kural 7).

## 3. Kütüphane adayları (ADR-0012) ve `lab/` görevleri

| Yetenek | Karar | Aday / lab |
|---|---|---|
| Çıktı efektleri | three addon'ları (yeni bağımlılık yok); `shader-lab` (Apache-2.0) yalnız fikir, **denenmez** | `lab/fx` (T88): 15 düğümün 0.181.2 davranışı |
| Üretken doku | `tsl-textures` 3.0.5 (MIT, ~50 doku) | `lab/tsl-textures` (T102); geçerse `/add-library`; geçmezse seçili 8–12 dokunun kaynağı MIT notuyla kopyalanır |
| ISF | elle TSL çeviri (6 efekt); `isf-to-tsl` aracı yok | dosya başı lisans başlığı tek tek (T101) |
| Parçacık/sim | three r181 `webgpu_compute_*` örnekleri (MIT, kod referansı); `three.quarks` (peer ≥0.182 çakışması) **şartlı**: 0.16.0 + `three/webgpu` yolu var mı | `lab/compute` (T111), lib-scout (T110); quarks geçmezse **ret** |
| Sıvı | `bandinopla/threejs-fluid-simulation` (MIT, `gpu-compute` dalı), `WebGPU-Ocean` (MIT, ağır) referans; kendi TSL | lib-scout (T118) |
| physarum / RD / boids | hazır TSL+izinli repo yok: kendi TSL (texture_pingpong + compute_points + birds temelli); `slime-mold-simulation` (MIT) yalnız algoritma | — |
| Fizik | `matter-js` 0.20.0 (MIT, son yayın 2024-06-23, ~29 ay); yedek `@dimforge/rapier2d-compat` (Apache-2.0, 12 MB) | `lab/fizik` (T125) |
| 3D model / HDRI / SVG / font | Khronos CC0 satırları, Poly Haven API, Kenney, Tabler (MIT), Lucide (ISC), 5 OFL font | lib-scout (T130): her varlığın lisansı ve gerçek kimliği/boyutu |
| Lottie, VJ döngüleri, ambientCG doku | **kapsam dışı** (kullanıcı listesinde yok) | — |
Elenenler (notlardan): lisanssız repolar, Quaternius (özel lisans), Shadertoy kaynaklı (CC BY-NC-SA), Mixkit/Pixabay.

---

## 4. F10a1 "Çıktı efekti platformu" (≈ 3 saat) · ADR-0030'a bloklu

Görünen sonuç: Kütüphane'de "Çıktı efektleri" grubu; 4 fx (Bloom, İz, RGB kaydır, Film gren) sürüklenir, sıralanır, sinyale bağlanır; yüz koruma ve siyah zemin garantili.

```
T87 ADR-0030 taslağı + indeks (architect)                                                                                                     TAMAM (Önerildi)
T88 lab/fx: 15 düğümün 0.181.2 doğrulaması (tek fragment zincirinde art arda kullanım, siyah girdi→çıktı sınıfı, bellek/süre, imzalar)           (studio-dev, 35 dk) [paralel]
T89 `fx` türü: spec/schema/validate/types/README, `config.fxParams` (`mix`), `config.fx`, manifest `fx` doğrulaması, registry           (studio-dev, 40 dk) [paralel]
T90 core/render/fx.js (saf platform modülü): zincir derleme, QuadMesh, siyah sınıf korumaları, mix, feedback hedefi, hata yalıtımı, `maxActive`   (studio-dev, 45 dk) ← T89 sözleşmesi
T91 bridge + index bağlama: `fx` örnekleri, sıra = `state.order`, parametre/`enabled`, hook (postfx'ten sonra, desenden önce), karartma/safety dokunulmaz (studio-dev, 40 dk) ← T89, T90
T92 UI: LIBRARY_GROUPS "Çıktı efektleri", Outliner "Çıktı efektleri" bölümü (`node.move`), Inspector aynı kontroller, `maxActive` ipucu; CSS grup başlığı (studio-dev 40 dk ∥ designer 20 dk CSS) ← T89 [paralel T90]
T93 4 fx operatörü: bloomFx (halo), izFx (halo, AfterImage), rgbKaydirFx (zero), filmGrenFx (zero) + thumb.svg                                 (operator-author, 40 dk) ← T89, T90 sözleşmesi
T94 birim testleri                                                                                                                             (test-engineer, 40 dk) ← T89–T93
T95 e2e E157–E164                                                                                                                              (e2e-verifier, 45 dk) ← T94
```
**Sözleşme (T90/T91/T93 arası sabit):** manifest `fx:{black:'zero'|'halo'|'lifts', feedback?}` · örnek `{ build(input, env), setParams(p, changed), update?(frame), dispose() }` · `env = { time, aspect, size, previous? }` ·
`createFx({ config, program, renderer }) → { setChain([{ id, instance, enabled, mix }]), render(renderer), active, stats() → { builds, active, skipped }, dispose() }` · bridge `fx` düğümünü `ctx` olmadan `create({ assets })` ile kurar.

### Kabul kriterleri (K180–K203)
**Sözleşme ve graph**
- **K180** `validateManifest`: `kind:'fx'` geçerli; `fx.black` ∈ {zero,halo,lifts} zorunlu; `needs`/`edit`/`opacity` yasak; `mix` platform parametresi (aynı ad tanımlanamaz); `operator` hâlâ ayrılmış.
- **K181** Graph: `fx` düğümü eklenir/silinir/`node.move` ile sıralanır; tek geri al; proje kaydet→aç gidiş-dönüş eşit; **proje sürümü artmaz**; eski dosya (fx'siz) uyarısız açılır.
- **K182** `fx` parametreleri sinyale bağlanır (`bindable`), `mix` dahil; bağlama çözümü mevcut yoldan.
**Zincir ve konum**
- **K183** Sıra: iki fx (A,B) için çıktı A→B ile B→A farklıdır (piksel farkı > 1/255); `node.move` zinciri bir sonraki karede değiştirir; `enabled:false` ve `mix=0` halkayı atlar (çıktı baytı fx'siz ile aynı).
- **K184** fx düğümü yok / hepsi atlanmış: `fx` geçişi kurulmaz, çıktı bayt bayt eski (mevcut baseline'lar `body-effects`, `objects`, `preview` değişmeden yeşil); `postfx.js`, `safety.js`, `output.js`, `electron/**` diff **boş**.
- **K185** Parametre değişimi derleme yapmaz (`stats().builds` aynı); açma/kapama/sıra değişimi +1 (kare başına en çok 1).
- **K186** `maxActive` (config) aşılınca fazlası atlanır, `stats().skipped` doğru, tek Inspector ipucu; çökme yok.
- **K187** Hata yalıtımı: `build` atan sahte fx atlanır, bir kez `console.warn`, zincirin kalanı çalışır.
**Güvenlik ve siyah zemin (zorunlu)**
- **K188** Tümüyle siyah program + her fx (4) varsayılan ve uç parametreler (`mix=1`): çıktı **her pikselde (0,0,0)** (Çıktı canvas'ından okunur).
- **K189** `halo` sınıfı: tek küçük parlak nesne + Bloom+İz uç ayarında dört köşe ve nesneden ≥ `config.fx.haloCheckDistance` uzak bölge `(0,0,0)`; `lifts` birim düzeyinde formül (`out` girdi ≈ 0 iken 0).
- **K190** Yüz koruma: yüz elipsi açıkken (sentetik yüz) fx zinciri açık/kapalı fark etmeksizin elips içi parlaklık Çıktı'daki aynı bölgeyle ±2/255 ve `dimMin` altına inmez; `B` karartma tüm çıktıyı siyah yapar; fx `env`'inde yüz/safety alanı yok (birim).
- **K191** Önizleme ve projektör aynı fx çıktısını gösterir (aynı bölgede fark ≤ 2/255).
**Feedback ve platform**
- **K192** `feedback:true` sahte fx: önceki kare `env.previous`'ta, boyut değişince sıfırlanır, siyah girdide 60 karede sürüklenme yok (maks. piksel = 0).
- **K193** `fx.js` three/DOM dışında `core/render` içe aktarmaz kuralları: operatörler `ui/`'ı, `renderer`'ı, `setRenderTarget`'ı kullanmaz (statik denetim); renk sabiti yok; yeni sayılar `config.fx`.
**Arayüz**
- **K194** Kütüphane "Çıktı efektleri" grubu: kart sayısı = fx manifestleri, arama çalışır, çift tık/sürükle ekler (konumsuz, sona); mevcut gruplar (Nesneler, Sinyaller) aynen.
- **K195** Sahne "Çıktı efektleri" bölümü: uygulanma sırasıyla yukarıdan aşağı; sürükle = `node.move` tek geri al; nesne satırları ve sıraları değişmez; `object` listesine fx karışmaz.
- **K196** Inspector fx için mevcut kontroller; dokunma hedefleri ≥ 28 px; `mix` satırı ilk grupta.
**Operatörler**
- **K197** 4 fx: manifest geçerli, varsayılanlar aralıkta, `thumb.svg` var, Bloom açıkken eklenen ışık Bloom kapalıya göre eşiğin üstünde artar (e2e config eşiği), RGB kaydır kanal ayrışması ≥ 1 px, Film gren siyahı değiştirmez (K188), İz hareketli nesnede kuyruk bırakır (kare farkı).
- **K198** Çift işlem: beden efekti + `postfx` bloom + fx Bloom birlikte çökme yok; FPS bozulmaz (K199).
**Performans**
- **K199** Chromium headless: 4 fx birden + 1 nesne ≥ 55 FPS; fx zinciri kare süresi ölçülür ve plana yazılır (ölçüm maddesi; hedef kare maliyeti ≤ 4 ms, aşarsa `maxActive` düşürülür).
**Yapı**
- **K200** `structure-f10a.test.js`: yasak içe aktarmalar, diff-boş dosyalar, `kind` tüketicilerinin hepsinde `fx` ele alınmış (spec/validate/schema/bridge/outliner/library), `package.json` bağımlılık diff'i boş.
- **K201** `lab/fx` doğrulama çıktısı (T88): 15 düğümün tablosu (imza, sınıf, siyah sonucu, kullanılabilir/kullanılamaz) `docs/libraries/notes/F10a-fx-dogrulama.md`'ye yazıldı; karar ADR-0030 "doğrulanacak" (a)-(e) maddelerine geri bağlandı.
**Kullanıcı kontrolü** (otomatik değil; macOS Electron): K202 Bloom/İz/RGB kaydır/Film gren görünümü beğenilir ve gerçek projektörde siyah zemin saf siyah; K203 "Çıktı efektleri" bölümünün yeri/etiketi anlaşılır, sıralama doğal.

### Test planı F10a1
| Dosya | Kapsar |
|---|---|
| `test/unit/fx-contract.test.js` (yeni) | K180–K182, K186–K187, K193 |
| `test/unit/render/fx-chain.test.js` (yeni; sahte fx + sahte renderer) | K183–K185, K188 (sınıf formülleri), K189, K192 |
| `test/unit/ui/fx-outliner.test.js` (yeni) | K194–K196 |
| `test/unit/operators-fx.test.js` (yeni; parametrik: tüm `fx` manifestleri) | K197, K188 manifest düzeyi |
| `test/unit/structure-f10a.test.js` (yeni) | K200 |
| e2e `test/e2e/fx.spec.js` + `test/e2e/helpers/fx.js` (yeni) | aşağıdaki E157–E164 |

| E | Kapsar |
|---|---|
| E157 | Regresyon: fx yokken `body-effects`, `objects`, `preview` baseline'ları aynen, konsol temiz (K184) |
| E158 | Kütüphane → ekle → Sahne bölümü, sıra, sürükleyerek değiştirme, geri al (K183, K194, K195) |
| E159 | Piksel: nesne + Bloom, eklenen ışık eşiği; `enabled:false`/`mix=0` bayt aynı (K183, K197) |
| E160 | Siyah zemin: boş sahne + 4 fx uç parametre `(0,0,0)`; halo köşeleri (K188, K189) |
| E161 | Zorunlu: yüz elipsi ±2/255, `B` karartma, önizleme=projektör (K190, K191) |
| E162 | Sinyale bağlı Bloom şiddeti (LFO) kare kare değişir, derleme sayısı sabit (K182, K185) |
| E163 | FPS ≥ 55, fx kare maliyeti ölçümü (K199); çift işlem (K198) |
| E164 | Kaydet → yeniden aç: zincir ve sıra korunur (K181) |
Koşu bütçesi: tam Chromium bir kez, sonra yalnız düşen; kodlayıcı agent e2e koşmaz. **Otomatik test edilemeyen:** K202, K203.

**Riskler F10a1:** (1) çok geçişli düğümler (bloom, gauss) tek fragment zincirinde art arda sığmıyor olabilir (postfx emsali var: bloom+anamorfik+afterImage çalışıyor) → T88 erken; sığmazsa her fx ayrı ara hedef. (2) HalfFloat hedef + 8-bit çıkışta siyah: ölçülür (K188). (3) `lifts` formülünün parlak sahneyi yumuşatmaması: `blackEps` ölçümle. (4) `kind` tüketicileri dağınık: K200 tarar.

---

## 5. F10a2 "Çıktı efektleri koleksiyonu" (≈ 3 saat) · F10a1 onayından sonra

Görünen sonuç: toplam 15 kullanıcıya açık çıktı efekti.
```
T96  kromatikFx (zero), kenarFx (Sobel, zero), noktaEkranFx (zero)                                                                   (operator-author, 40 dk) [paralel]
T97  bulaniklikFx (gaussianBlur, halo), yonBulaniklikFx (yönlü gaussian, "MotionBlur" yerine), anamorfikFx (halo), isikHalesiFx (lensflare, halo; lab'da çalışmazsa kesilir) (operator-author, 40 dk) [paralel]
T98  sepyaFx (zero), bleachFx (lifts), pikselFx (kendi TSL uv nicemleme, zero), lutFx (lift, prosedürel 3B LUT ön ayarları: sıcak/soğuk/teal-turuncu; `lut3D`) (operator-author, 40 dk) [paralel]
T99  birim testleri (tüm fx parametrik)                                                                                                (test-engineer, 35 dk) ← T96–T98
T100 e2e E165–E168                                                                                                                       (e2e-verifier, 40 dk) ← T99
```
### Kabul kriterleri (K204–K213)
- **K204** 11 yeni fx manifesti geçerli, her biri `fx.black` bildirir (sepya/kromatik/kenar/noktaEkran/piksel zero; bulanıklık/yön/anamorfik/ışık halesi halo; bleach/lut lifts), `thumb.svg` var, varsayılanlar aralıkta; toplam fx = 15 (lensflare kesilirse 14, raporda).
- **K205** Her fx (15) tümüyle siyah girdi → `(0,0,0)`, varsayılan ve uç parametre (K188 genellemesi; parametrik birim + e2e).
- **K206** Halo sınıfı (bulanıklık sigma uçta, anamorfik, ışık halesi): parlak nokta + köşeler `(0,0,0)`.
- **K207** `lifts` (bleach, lut): siyah girdi → `(0,0,0)`; orta gri girdi LUT/bleach açıkken kapalıya göre ≥ 3/255 değişir (efekt gerçekten çalışıyor).
- **K208** Piksel: blok boyutu `n` px için çıktıda `n×n` bloklar sabit renk (örnek 3 blok kontrolü); Sobel: düz renk girdide çıktı `(0,0,0)`, kenarda > 0; Gauss: tek piksel girdinin tepe değeri sigma ile düşer (tek yönlü azalma).
- **K209** Yüz koruma: 15 fx zinciri (hepsi açık, `maxActive` ayarıyla sınırlı) yüz elipsi ±2/255; `B` çalışır (K190 genellemesi).
- **K210** Performans: tek tek her fx + 1 nesne ≥ 55 FPS; `maxActive` kadar fx birden ≥ 45 FPS (ölçülür, eşik raporda; altındaysa `maxActive` düşürülür).
- **K211** `kind:'fx'` toplam 15 kartın Kütüphane aramasında Türkçe ad/etiket ile bulunması (ör. "bulanık", "kenar"); kart sırası `order`.
- **K212** `lutFx` prosedürel LUT: `Data3DTexture` kurulumu `dispose` sızıntısız; ön ayar değişimi derleme yapmaz (uniform/doku değişimi).
- **K213** Yapı: yeni sayılar `operators/<id>/config.js`, yasak içe aktarma yok, `package.json` diff boş.
**Kullanıcı kontrolü:** K213b görünümlerin beğenisi (otomatik değil).

| E | Kapsar |
|---|---|
| E165 | 15 fx tek tek siyah girdi (0,0,0) + uç parametre (K205, K206, K207) |
| E166 | Piksel/Sobel/Gauss/LUT davranış pikselleri (K207, K208) |
| E167 | Zorunlu: tümü açık zincir yüz ±2/255, `B`, konsol temiz (K209) |
| E168 | FPS tek tek + `maxActive` zinciri (K210); Kütüphane arama (K211) |
Test dosyaları: `test/unit/operators-fx.test.js` (ek), `test/unit/operators-fx-math.test.js` (yeni: piksel nicemleme, LUT, formüller), `test/e2e/fx-collection.spec.js`.
**Riskler:** `lensflare`/`lut3D` 0.181.2'de beklenen imzayla çalışmayabilir (T88 sonucuna bağlı, kes); `lut3D` 3B doku WebGPU'da `Data3DTexture` + TSL örnekleme (doğrulanacak); Gauss/Bloom çoklu RT ile 15'li zincir bellek (K210 ölçer).

---

## 6. F10b "Üretken dokular + ISF çevirileri" (≈ 3 saat)

Nesne yarısı ADR-0030'dan bağımsız; fx yarısı (T105, T106) ADR-0030 ve F10a1 sonrası.
```
T101 lib-scout: tsl-textures 3.0.5 (`package.json` peer/import yolu, kalan ~50 dosya başlığı lisansı, `defaults`/parametre meta verisi) + 6 ISF dosyasının başlığı tek tek (CREDIT/MIT satırı, Bad TV Felix Turner MIT metni); not `docs/libraries/notes/F10b-lisans.md` (lib-scout, 35 dk) [paralel]
T102 lab/tsl-textures: three 0.181.2 ile deneme sayfası (her doku `WebGPURenderer`'da derlenir mi, tek three kopyası, süre, çıktı `Color`/`vec3`); geçerse `/add-library` (studio-dev, 40 dk) ← T101
T103 `uretkenDoku` nesnesi: doku enum (en iyi 12), ortak parametreler (ölçek, hız, iki renk), `edit` (konum/boyut), siyah zemin: doku yalnız kendi dikdörtgeninde; THIRD_PARTY + CATALOG   (operator-author, 40 dk) ← T102 geçerse; geçmezse seçili 8 doku kaynağı MIT notuyla kopyalanır
T104 ISF nesneler: worleyHucre, hiperuzay (elle TSL; Vidvox başlığı korunur; THIRD_PARTY)                                                        (operator-author, 40 dk) ← T101 [paralel T103]
T105 ISF fx 1: kaleydoskopFx (zero/halo, bildir), kotuTvFx (Bad TV; Felix Turner MIT başlığı dosyada kalır)                                    (operator-author, 40 dk) ← T101, F10a1 [paralel]
T106 ISF fx 2 (feedback): kuyrukluYildizFx (Comet Tails), daireselGeriBeslemeFx (Circular Feedback Mask)                                          (operator-author, 40 dk) ← T101, F10a1 (`env.previous`) [paralel]
T107 birim testleri                                                                                                                        (test-engineer, 40 dk) ← T103–T106
T108 e2e E169–E172                                                                                                                         (e2e-verifier, 40 dk) ← T107
```
### Kabul kriterleri (K214–K228)
- **K214** Lisans: T101 notunda 6 ISF dosyasının her biri için başlık satırı alıntılanmış ve lisans izinli listede (MIT); biri doğrulanamazsa o efekt **kesilir** (rapora yazılır). tsl-textures MIT + dosya başı notları; THIRD_PARTY'ye her kaynak satırı (yazar, lisans, sürüm/commit).
- **K215** `lab/tsl-textures`: seçilen N doku (hedef ≥ 10) three 0.181.2'de hatasız derlenir, tek `three` kopyası (paket `node_modules` ağacında ikinci three yok; `package-lock` diff'i yalnız tsl-textures), çevrimdışı (CDN yok), doku başına derleme + kare süresi ölçülür ve plana yazılır. Başarısızsa K215b: kopyala-uyarla yolu seçilir ve gerekçe ROADMAP'e yazılır.
- **K216** `uretkenDoku` manifesti geçerli: `doku` enum ≥ 10 seçenek, ölçek/hız/renk parametreleri bağlanabilir; doku değişimi shader yeniden derlemesi yapar ama düğüm yeniden kurulmaz; `time` `frame.now`'dan.
- **K217** Nesne sınırları: `uretkenDoku`, `worleyHucre`, `hiperuzay` kendi dikdörtgeni dışında `(0,0,0)`; `opacity` 0 → çıktı siyah (siyah zemin); `enabled:false` → siyah.
- **K218** Düzenle görünümü: üç nesne sürüklenir/boyutlandırılır (`edit` ADR-0029), Inspector senkron, tek geri al.
- **K219** ISF çevirileri doğruluk: her çeviri için referans (elle hesaplanan ya da GLSL'den türetilen) 8×8 örnek noktada `|fark| ≤ 2/255` (kaleydoskop simetri: 6 dilimde döndürülmüş eşdeğer pikseller eşit ±1/255); Bad TV: sabit tohumla aynı gürültü kare başına.
- **K220** fx siyah zemin: `kaleydoskopFx`, `kotuTvFx`, `kuyrukluYildizFx`, `daireselGeriBeslemeFx` tümüyle siyah girdide `(0,0,0)` (Bad TV gürültüsü/çizgi eklemez; `lifts`/`halo` sınıfı buna göre).
- **K221** Feedback fx: 120 karelik siyah girdide sürüklenme yok; hareketli nesnede iz bırakır; `damp`/azalma parametresi uçta (1.0'a yakın) sonsuz birikmez (üst sınır testi: piksel ≤ 1,0 lineer).
- **K222** Yüz koruma: 7 yeni operatörün hepsi için yüz elipsi ±2/255 (ADR-0006), `B` karartma; `safety.js`/`output.js` diff boş.
- **K223** Performans: `uretkenDoku` (en ağır 3 doku) ve her ISF operatörü ≥ 55 FPS (Chromium headless); tam ekran boyutta en yavaş dokunun kare süresi raporlanır, ≥ 45 FPS altındaki doku listeden çıkarılır (`config` ile elenen doku listesi).
- **K224** Yapı: `operators/**` yasak içe aktarma yok; tsl-textures yalnız `uretkenDoku` klasöründen; `package.json` bağımlılık diff'i yalnız `tsl-textures` (geçerse); yeni sayılar config'te.
- **K225** CATALOG.md: tsl-textures durumu (`kullanılıyor`/`ret`), 6 ISF satırı, gerekçeler.
- **K226** Kütüphane: 7 yeni kart doğru grupta (nesneler `Nesneler`, fx `Çıktı efektleri`), `thumb.svg` var, aranabilir ("kaleydoskop", "doku").
- **K227** Proje kaydet→aç: doku seçimi ve parametreler korunur.
**Kullanıcı kontrolü:** K228 doku/ISF görünümleri (güzellik, projektörde okunurluk) beğenisi.

| Dosya / E | Kapsar |
|---|---|
| `test/unit/operators-uretken.test.js` (yeni) | K216, K217, K219 (saf matematik: kaleydoskop dilimleme, Bad TV), K226 |
| `test/unit/operators-fx.test.js` (ek) | K220, K221 |
| `test/unit/structure-f10b.test.js` (yeni) | K224 |
| E169 `test/e2e/uretken.spec.js` | doku nesneleri piksel/sınır/siyah zemin (K217, K218) |
| E170 | ISF fx siyah girdi + piksel örnekleri (K219, K220) |
| E171 | Zorunlu: yüz ±2/255, `B`, konsol (K222) |
| E172 | FPS + kaydet/aç (K223, K227) |
**Otomatik test edilemeyen:** K228. **Riskler:** tsl-textures peer/`three` çift kopya ya da r182+ API kullanımı (lab T102 ilk adım; başarısızsa kopyala-uyarla); ISF başlığı doğrulanamayan dosyalar kesilir; Comet Tails/Circular Feedback `env.previous`'a bağlı (F10a1 K192); Hyperspace raymarch döngüsü ağır olabilir (K223).

---

## 7. F10c1 "Parçacık ve simülasyon A: parçacık alanı, kar/yağmur, sürü" (≈ 3 saat)

```
T110 lib-scout: three r181 etiketindeki `webgpu_compute_{particles,particles_rain,particles_snow,birds,texture_pingpong,particles_fluid}` dosyalarının varlığı, başlık/lisans (MIT, ek üçüncü taraf varlık notu), API (instancedArray/storage, Fn().compute, renderer.compute); three.quarks 0.16.0 `three/webgpu` yolu var mı (yoksa ret)    (lib-scout, 30 dk) [paralel]
T111 lab/compute: 100k–1M parçacık WebGPU compute, TSL ile `ctx.body.distTex` örnekleme, el noktası uniform dizisi; süre/FPS ölçümü; Electron değil Chromium headless                (studio-dev, 40 dk) ← T110
T112 core/render/interaction.js: el noktaları → uniform dizisi, beden uzaklık alanı itmesi (TSL), `ctx.inputs.hand.frame()` biçimi doğrulaması; operatör sözleşmesine açılır, README   (studio-dev, 40 dk) ← T111
T113 parcacikAlani (parçacık alanı: akım/curl noise, renk, boyut, ömür; el/beden etkileşimi)                                       (operator-author, 40 dk) ← T112 [paralel]
T114 karYagmur (mod: kar/yağmur; rüzgâr; el/beden üstünde çarpma/itme)                                                              (operator-author, 40 dk) ← T112 [paralel]
T115 suru (boids: ayrılma/hizalanma/bağlılık; el/beden kaçınma; projektör düzleminde)                                              (operator-author, 40 dk) ← T112 [paralel]
T116 birim testleri                                                                                                                     (test-engineer, 40 dk) ← T112–T115
T117 e2e E173–E177                                                                                                                      (e2e-verifier, 45 dk) ← T116
```
### Kabul kriterleri (K229–K242)
- **K229** Lisans/kaynak: T110 notu: her r181 örneği için dosya varlığı ve lisans (three MIT); örnekten alınan kod parçasının üstüne "Based on three.js example <ad> (MIT)" notu; THIRD_PARTY'ye satır.
- **K230** `lab/compute`: `count` ≥ 200k parçacık WebGPU'da ≥ 55 FPS (Chromium headless, Metal); ölçüm tablosu (count–FPS) plana yazılır; `texture().sample` compute içinde çalışmıyorsa K230b: uzaklık alanı uniform dokuya blit edilir (karar yazılır).
- **K231** `interaction.js` saf kısmı: el listesi → uniform dizisi (en çok `config.interaction.maxHands`×nokta; fazlası kesilir), bayat/yok → sıfır etki; beden itmesi: `dist` alanı gradyanı yönünde, `strength` ile ölçekli (birim: elle hesaplanan 3 örnek ±1e-6).
- **K232** Parçacık alanı: `count` parametresi (config aralığı) değişince yeniden kurulum (derleme dışı yeniden ayırma ≤ 1 kare), diğer parametreler uniform; `enabled:false` parçacıkları çizmez ve compute çalıştırmaz (`stats().dispatches` 0).
- **K233** Siyah zemin: parçacık yoğunluğu 0 / `opacity` 0 / `enabled:false` → `(0,0,0)`; parçacıklar arkada iz bırakmaz (her kare temiz; birikim yok); `blend` toplamsal olsa bile toplam ışık ≤ 1,0 (kırpma).
- **K234** Etkileşim: sentetik el noktası parçacık kümesinin yakınına konunca kümenin ağırlık merkezi `radius` dışına ≥ `config.minPush` kare yüksekliği kayar (e2e, kamera kapalı, test kancası el girdisi); el yokken kayma yok.
- **K235** Beden: kamera kapalı + `ctx.body` yok → etkileşim kapalı, çökme yok; bayat vision'da parçacıklar dondurulmaz, el/beden etkisi sıfırlanır (K164 emsali).
- **K236** Kar/yağmur: parçacık yere/kenara ulaşınca yeniden doğar (alt sınır altında parçacık yok, 600 karede); rüzgâr işareti yönünde yatay ortalama kayma; mod değişimi derleme yapar ama düğüm yeniden kurulmaz.
- **K237** Sürü: komşu ortalama uzaklığı ayrılma yarıçapının altına düşmez (ihlal oranı ≤ %2, 600 kare); sürü ekran dışına çıkmaz (sınır sarma ya da yansıma; tüm ajanlar `[-aspect, aspect]×[-1,1]` içinde); el yakınında ajanlar kaçar (K234 benzeri ölçüt).
- **K238** Yüz koruma: üç operatör için yüz elipsi ±2/255; parçacıklar yüz elipsine **doğmaz** (`ctx.face` ile spawn yasağı; README) ve içeride parlaklık platform kısmasıyla uyumlu; `B` karartma.
- **K239** Performans: her operatör varsayılan `count` ile ≥ 55 FPS; üç operatör birlikte ≥ 45 FPS (ölçülür); `count` üst sınırı config'te ve ölçümden türetilir.
- **K240** `dispose`: storage buffer'lar/geometriler bırakılır (sahte sayaç), düğüm silinince compute çalışmaz.
- **K241** Yapı: yasak içe aktarma yok; operatör klasörleri birbirini içe aktarmaz; ortak kod yalnız `core/render/interaction.js`; yeni bağımlılık yok (quarks geçerse ayrı `/add-library`, K229'a bağlı karar).
**Kullanıcı kontrolü:** K242 gerçek kamerada el/beden etkileşimi hissi ve parçacık görünümü (macOS).

| Dosya / E | Kapsar |
|---|---|
| `test/unit/render/interaction.test.js` (yeni) | K231 |
| `test/unit/operators-particles.test.js` (yeni; saf kısımlar: boids kuralları, yeniden doğma, spawn yasağı) | K232, K236, K237, K240 |
| `test/unit/structure-f10c.test.js` (yeni) | K241 |
| E173 `test/e2e/particles.spec.js` | siyah zemin, enabled/opacity (K233, K232) |
| E174 | el etkileşimi, kamera kapalı/bayat (K234, K235) |
| E175 | kar/yağmur sınırları, sürü kuralları (K236, K237) |
| E176 | Zorunlu: yüz ±2/255, spawn yasağı, `B` (K238) |
| E177 | FPS tek/üçlü (K239) |
**Riskler:** compute içinde TSL doku örnekleme (K230b yedeği); `webgpu_compute_birds` 3B kuş sürüsü, 2D projeksiyona sadeleştirme gerekir; `ctx.inputs.hand` biçimi (doğrulanacak, T112); headless Chromium compute zamanlaması dalgalı (FPS eşiği medyan).

## 8. F10c2 "Simülasyon B: sıvı/duman, physarum, reaksiyon-difüzyon" (≈ 3 saat)

```
T118 lib-scout: bandinopla/threejs-fluid-simulation `gpu-compute` dalı (lisans MIT, three sürümü, TSL kullanımı), WebGPU-Ocean (referans), three `webgpu_compute_texture_pingpong`/`water`; karar: sıvı çözücü port mu, kendi TSL mi     (lib-scout, 30 dk) [paralel]
T119 core/render/pingpong.js: iki dokulu ping-pong yardımcısı (compute, boyut değişimi, sıfırlama), `interaction.js` ile enjeksiyon (el/beden → kuvvet/boya)          (studio-dev, 40 dk) [paralel]
T120 sivi (2B sıvı/duman ızgarası; kendi TSL stable-fluids: advect, diverge, basınç, boya; el/beden kuvveti)                                             (operator-author, 45 dk) ← T118, T119
T121 physarum (ajan + iz dokusu, yayılma/sönme; el/beden çekici-itici)                                                                                    (operator-author, 40 dk) ← T119 [paralel T120]
T122 reaksiyonDifuzyon (Gray-Scott; besleme/öldürme; el/beden tohumlar)                                                                                  (operator-author, 40 dk) ← T119 [paralel]
T123 birim testleri                                                                                                                                         (test-engineer, 40 dk) ← T119–T122
T124 e2e E178–E181                                                                                                                                          (e2e-verifier, 40 dk) ← T123
```
### Kabul kriterleri (K243–K254)
- **K243** Lisans: sıvı için port kullanılırsa kaynak MIT + başlık notu + THIRD_PARTY; kendi TSL ise tarif kaynağı (Stam, Gray-Scott, Jones) kayıtta; lisanssız repodan kod alınmadığı T118 notunda.
- **K244** `pingpong.js`: iki tampon her adımda yer değiştirir (birim: sahte hedefler), boyut değişiminde sıfırlanır, `dispose` her iki hedefi bırakır; hedef formatı HalfFloat; çözünürlük config'te (`sim.gridSize` varsayılan, ölçümden).
- **K245** Sıvı: sabit boya kaynağı + sabit hız alanı ile 120 kadar adımda toplam boya kütlesi ±%5 (kayıp sınırı; birim, CPU referans çözücü ya da özet istatistik okuma); basınç adımı diverjansı başlangıçtan ≥ %80 azaltır (özet okuma; "doğrulanacak": GPU→CPU okuma maliyeti yalnız testte).
- **K246** Physarum: ajanlar `[0,1]²` içinde kalır (sarma), iz değerleri `[0,1]` (kırpılmış), ajan sayısı `config` aralığında; sönme `decay` ≥ 1 iken iz sıfıra iner (siyaha döner).
- **K247** Reaksiyon-difüzyon: sabit ön ayar (Gray-Scott f,k) 600 adımda desen oluşur (varyans > eşik) ve değerler `[0,1]`; başlangıç tekdüze (v = 0) iken desen oluşmaz ve çıktı siyah (siyah zemin).
- **K248** Siyah zemin: üç operatör sıfır tohum/enjeksiyon/`opacity 0`/`enabled:false` → `(0,0,0)`; Gray-Scott ve sıvıda arka plan rengi siyah (renk haritası 0 → siyah); çıktı kendi dikdörtgeni dışında siyah.
- **K249** Etkileşim: el noktası sıvıda yakın bölgede boya/hız ekler (bölgesel parlaklık > eşik, uzak bölge değişmez); physarum'da el çekici/itici ajanları yöne kaydırır (merkez yer değiştirme > eşik); RD'de el tohumlar.
- **K250** Yüz koruma: üç operatör yüz elipsi ±2/255; enjeksiyon yüz elipsini de besleyebilir ama çıktı platform kısmasından geçer (elips içi = Çıktı aynı bölge); `B`.
- **K251** Performans: her operatör varsayılan ızgarada ≥ 55 FPS; ikisi birlikte ≥ 45 FPS; `sim.gridSize` üst sınırı ölçümle.
- **K252** Sızıntı/yaşam: düğüm silinince compute durur, hedefler bırakılır; boyut değişimi/Düzenle görünümünde taşıma simülasyonu sıfırlamaz (konum/boyut yalnız çizim dönüşümü).
- **K253** Yapı: ortak kod yalnız `core/render/{pingpong,interaction}.js`; yeni bağımlılık yok.
**Kullanıcı kontrolü:** K254 sıvı/physarum/RD görünümü ve el etkileşimi hissi (macOS, gerçek kamera).

| Dosya / E | Kapsar |
|---|---|
| `test/unit/render/pingpong.test.js` (yeni) | K244 |
| `test/unit/sim-reference.test.js` (yeni; CPU referanslar: kütle, Gray-Scott adımı, physarum sınırları) | K245–K247 |
| `test/unit/structure-f10c.test.js` (ek) | K253 |
| E178 `test/e2e/sim.spec.js` | siyah zemin, enabled/opacity, tohumsuz çıktı (K248) |
| E179 | etkileşim (K249), taşıma sıfırlamaz (K252) |
| E180 | Zorunlu: yüz ±2/255, `B`, konsol (K250) |
| E181 | FPS (K251) |
**Riskler:** sıvı çözücü en riskli (basınç iterasyon sayısı vs 60 FPS; gerekirse "duman" olarak basit basınçsız sürüm, kapsam daralması rapora); GPU→CPU özet okuma yalnız test için; ping-pong WebGPU'da aynı doku hem okuma hem yazma yasağı (iki hedef şart).

---

## 9. F10d "Fizik: matter-js" (≈ 2,5 saat)

```
T125 lib-scout (matter-js 0.20.0 son yayın 2024-06-23 → bakım/36 ay kuralı, ESM + Vite + Electron CSP, rapier2d-compat yedeği) + lab/fizik (200 gövde adım süresi, maske kontür poligonları)   (lib-scout 20 dk → studio-dev 40 dk)
T126 `/add-library matter-js` (package.json, THIRD_PARTY, CATALOG) + saf modül `operators/fizik/contour.js` (maske/uzaklık alanı → sadeleştirilmiş poligonlar; marching squares + Douglas-Peucker)   (operator-author, 40 dk) ← T125 [paralel T127]
T127 `fizik` nesnesi: top/kutu/parça gövdeleri (instanced çizim), yer çekimi, sekme, doğma hızı/rengi, sabit adım, el noktası kinematik daire, beden statik poligonlar (10 Hz)  (operator-author, 45 dk) ← T125 (arayüz: contour.js imzası ortak)
T128 birim testleri                                                                                                                              (test-engineer, 35 dk) ← T126, T127
T129 e2e E182–E185                                                                                                                               (e2e-verifier, 35 dk) ← T128
```
**Sözleşme:** `contour(distOrMask:{data,width,height}, {threshold, simplify, maxPolys}) → number[][]` (maske uzayı [0,1]², satır 0 üstte) · `fizik` adım `1/config.physics.hz`, `ctx.body.maskToWorld` ile dünya uzayına çevrilir.
### Kabul kriterleri (K255–K266)
- **K255** Lisans/bakım: matter-js MIT (T125 raw LICENSE), sürüm sabitlenir; son yayın tarihi ve açık bakım durumu kayda; lab'da çalışmıyorsa K255b: rapier2d-compat (Apache-2.0) ile devam, karar ROADMAP'e.
- **K256** `contour`: dolu disk maskesi → tek poligon, köşe sayısı ≤ `maxVerts`, alan orijinalin ±%5'i; boş maske → `[]`; iki ayrı küme → iki poligon; satır 0 üstte (yön testi).
- **K257** Fizik adımı sabit: değişken `dt` (8–40 ms) altında sonuç kare hızından bağımsız (aynı toplam süre → konum farkı ≤ `config.physics.tolerance`); `maxBodies` aşılınca en eski gövde kaldırılır (sayı üst sınırda kalır).
- **K258** Etkileşim: sentetik el dairesi düşen topu iter (top x'i > eşik değişir); beden poligonu (sentetik maske) topu taşır/sektirir (top poligon içine geçmez: 300 karede içeride kalma oranı ≤ %1).
- **K259** Yüz koruma: gövdeler yüz elipsinde doğmaz (`ctx.face`); elips içi parlaklık ±2/255 Çıktı ile; `B`.
- **K260** Siyah zemin: gövde yokken / `opacity 0` / `enabled:false` → `(0,0,0)`; gövdeler kendi renginde, arka plan siyah; çıktıda gövde dışı alan (0,0,0).
- **K261** Beden yokken (kamera kapalı) fizik yine çalışır (zemin/duvar sınırları, yalnız el); kamera bayat → beden poligonları kaldırılır (gövdeler boşluğa düşer), çökme yok.
- **K262** Performans: 200 gövde + kontür güncelleme ≥ 55 FPS (Chromium headless); adım süresi p95 ≤ 4 ms (Vitest yaklaşık; e2e `metrics`).
- **K263** `dispose`: Matter `World`/`Engine` temizlenir, instanced geometri bırakılır; düğüm silinince adım yok.
- **K264** Kaydet→aç: parametreler korunur; gövdeler kaydedilmez (durum proje dışı).
- **K265** Yapı: matter-js yalnız `operators/fizik/` içinden içe aktarılır; çalışma anında CDN yok (`dist`'te yerel); `package.json` diff'i yalnız `matter-js`.
**Kullanıcı kontrolü:** K266 gerçek elde/bedende itme hissi, top/kutu görünümü.

| Dosya / E | Kapsar |
|---|---|
| `test/unit/operators-fizik.test.js` (yeni) | K256, K257, K263, K264 (contour + adım) |
| `test/unit/structure-f10d.test.js` (yeni) | K265 |
| E182 `test/e2e/fizik.spec.js` | siyah zemin, doğma, `maxBodies` (K260, K257) |
| E183 | el/beden etkileşimi, kamera kapalı/bayat (K258, K261) |
| E184 | Zorunlu: yüz ±2/255, `B`, konsol (K259) |
| E185 | FPS + kaydet/aç (K262, K264) |
**Riskler:** matter-js 29 aydır sürüm almadı (bakım riski, 36 ay sınırı yaklaşıyor; rapier2d yedek); beden maskesi → statik poligon yeniden kurulumu gövdeleri takıldırabilir (10 Hz + sadeleştirme; yeniden kurulumda gövde içeride kalırsa dışarı itilir); CPU adımı + 200 instanced çizim headless'ta sınırda.

---

## 10. F10e1 "Varlık paketi A: altyapı + 3D modeller" (≈ 3 saat)

```
T130 lib-scout: ~15 modelin gerçek kimlik/URL/boyut/lisansı (Khronos Models.md satırı CC0 olanlar, Poly Haven API `files/<id>` 1k glTF toplamı, Kenney seçilmiş .glb'ler), toplam ≤ 40 MB; Poly Haven API şartı; çıktı: `studio/scripts/pack/pack.manifest.json` taslağı (kimlik, url, lisans, atıf, tahmini bayt)   (lib-scout, 40 dk)
T131 `scripts/fetch-asset-pack.mjs` (Node; ADR-0009): manifestten indirir, `size_bytes` ve SHA-256 doğrular, GLB'yi tek dosyaya çevirir/sıkıştırır (`@gltf-transform` dev aracı, mevcut), `public/pack/` (git dışı), `ATIF.md` + THIRD_PARTY satırları üretir, ≤ 40 MB bütçe denetimi   (studio-dev, 40 dk) ← T130
T132 `core/assets/pack.js` + künye `pack.json`: paket varlığı "Ekle" → `platform.assets.import(Blob)` (tembel, sha256) → mevcut `ctx.assets` yolu; pack dosyası yoksa kart "indirilmedi" (hata değil)   (studio-dev, 40 dk) ← T131 sözleşmesi [paralel T133 arayüz sözleşmesiyle]
T133 Kütüphane "Hazır varlıklar" bölümü: grup + kartlar (ad, tür, boyut, lisans etiketi), Ekle → varlık içe aktar + uygun operatör düğümü (model → `model`; görsel → `image`) ; mevcut grup/kart deseni; CSS (studio-dev 40 dk ∥ designer 20 dk) ← T132 sözleşmesi
T134 birim testleri                                                                                                                              (test-engineer, 35 dk) ← T131–T133
T135 e2e E186–E189 + paket boyutu ölçümü (`test:paket` ek madde)                                                                                (e2e-verifier, 40 dk) ← T134
```
**Sözleşme:** `pack.json = { version, items: [{ id, kind:'model'|'image'|'hdri'|'font', name, file, bytes, sha256, license:'CC0'|'MIT'|'ISC'|'OFL-1.1', source:url, credit }] }` · `pack.status(item) → 'ready'|'missing'` · `pack.add(item) → Promise<{ assetId }>` (içe aktarma sha256 = `item.sha256` doğrulaması).
### Kabul kriterleri (K267–K280)
- **K267** Lisans: her model için lisans satırı **CC0** (Khronos Models.md tablosu ya da Poly Haven/Kenney lisans sayfası), `pack.manifest.json`'da kanıt URL'si; CC0 olmayan/BrainStem/Duck/Sponza/PlaysetLightTest/CC-BY-NC öğeler yok; Fox/DamagedHelmet yok. Biri doğrulanamazsa listeden çıkar.
- **K268** Boyut: modeller toplamı ≤ 40 MB (ölçülür, indirme betiği bütçeyi aşarsa hata verir); tek dosya ≤ 10 MB; model adedi ≥ 12 (hedef 15; altına düşerse sebep raporda).
- **K269** Betik: Node ile çalışır (platforma özel kabuk komutu yok); SHA-256 uyuşmazlığında ya da `size_bytes` farkında durur; ikinci koşuda mevcut doğru dosyayı yeniden indirmez; ağ yoksa net Türkçe hata; Poly Haven yalnız resmi API (`api.polyhaven.com`) ile, site taranmaz.
- **K270** `ATIF.md`/THIRD_PARTY: her varlık için ad, yazar/kaynak URL, lisans, indirme tarihi; birim testi manifestteki her öğenin kayıtta olduğunu doğrular.
- **K271** Çevrimdışı: `dist/pack` yerel; çalışma anında ağ isteği yok (e2e ağ engelli, ADR-0006).
- **K272** Tembel içe aktarma: yalnız "Ekle" tıklanan varlık depoya alınır (e2e: `platform.assets.has` önce false, sonra true); aynı öğe iki kez eklenince tek depo girdisi (sha256), iki düğüm; proje dosyası yalnız sha256 taşır (boyut artmaz; `project.maxBytes` içinde).
- **K273** Model Ekle: `model` düğümü + `src` = kimlik; model ≤ `config` zaman aşımı içinde yüklenir (Draco/meshopt çözücüleri mevcut, ADR-0020 §5); GLB doğrulaması mevcut imza yolundan (ADR-0020 §1) geçer.
- **K274** Kütüphane "Hazır varlıklar": gruplanmış (Modeller …), arama çalışır, "indirilmedi" durumu kart üzerinde ve Ekle pasif; mevcut gruplar etkilenmez; ölçü ≥ 28 px.
- **K275** Siyah zemin: eklenen model sahnede kendi alanında, dışında `(0,0,0)`; ışık yokken siyah; model `dispose` sızıntısız.
- **K276** Yüz koruma: model yüz elipsini kapladığında elips içi ±2/255, `B` (platform; `safety.js` diff boş).
- **K277** Paket boyutu ölçümü: `npm run paketle` çıktısı `release/` klasör boyutu (MB) ölçülüp planın "Ölçümler"ine yazılır (taban: 365 MB; hedef artış ≈ pack boyutu + 5 MB); `dist/` 46 MB + pack.
- **K278** Çalışma anı hataları: eksik/bozuk pack dosyası → kart "eksik", konsolda tek uyarı; uygulama çökmez; `npm run build` pack'siz de geçer.
- **K279** Yapı: `core/assets/pack.js` `platform/` dışında dosya yolu üretmez (ADR-0016, renderer yol görmez); `electron/**` diff boş (pack `dist` içinden HTTP/`varlik://` ile okunur: **doğrulanacak**, aksi halde preload gerekir ve plan durur).
**Kullanıcı kontrolü:** K280 15 modelin görsel kalitesi/seçimi, Ekle akışı ve "Hazır varlıklar" yeri (macOS Electron paketli).

| Dosya / E | Kapsar |
|---|---|
| `test/unit/scripts-pack.test.js` (yeni; sahte ağ) | K268, K269, K270 |
| `test/unit/pack.test.js` (yeni) | K272, K278 |
| `test/unit/ui/library-pack.test.js` (yeni) | K274 |
| E186 `test/e2e/pack.spec.js` | Ekle akışı, tembel içe aktarma, aynı öğe iki kez (K272, K273) |
| E187 | ağ engelli çevrimdışı, eksik dosya (K271, K278) |
| E188 | Zorunlu: model + yüz ±2/255, `B`, siyah zemin (K275, K276) |
| E189 | Paket boyutu betiği (`test:paket` ek, K277) |
**Riskler:** Poly Haven 1k glTF `.bin` 4k yolundan gelebilir (`size_bytes` kontrolü); Khronos CC0 listesinin güncel tabloyla çakışması; çok dosyalı `.gltf` → tek GLB dönüşümü (`@gltf-transform`; ADR-0020 yalnız GLB); API şartları; paketli uygulamada `pack` yolu (K279).

## 11. F10e2 "Varlık paketi B: HDRI, SVG şekil/ikon, fontlar" (≈ 3 saat)

```
T136 HDRI: Poly Haven 5–6 1k `.hdr` (CC0, ≈ 8 MB) + `hdri` türü (config.assets: kind + imza `#?RADIANCE` + uzantı) + `model` operatörüne isteğe bağlı `ortam` (asset `accept:'hdri'`) parametresi: yalnız aydınlatma/yansıma (`scene.environment`), **arka plan siyah kalır**  (studio-dev, 45 dk) ← F10e1
T137 SVG: Tabler (MIT) + Lucide (ISC) seçili ~40 şekil/ikon → indirme betiği Chromium ile alfa PNG'ye (512 px) rasterize eder; çalışma anında SVG yok; `pack.json`; "Hazır varlıklar › Şekiller"; `image` düğümüne eklenir (F9b-4 maske kaynağı olabilir)  (studio-dev, 40 dk) [paralel T136]
T138 Fontlar: 5 OFL font (Unbounded, Bebas Neue, Space Grotesk, JetBrains Mono, Caveat; statik TTF doğrulanır) → `make-font-atlas.mjs` ile MSDF atlas, `text` operatörü `fonts` 2 → 7, OFL.txt + THIRD_PARTY; Türkçe glif denetimi    (operator-author, 40 dk) [paralel]
T139 "Hazır varlıklar" bölümüne HDRI/Şekiller/Fontlar kartları, atıf/lisans özeti satırı, THIRD_PARTY + `ATIF.md` birleştirme           (studio-dev, 30 dk) ← T136–T138
T140 birim testleri                                                                                                                             (test-engineer, 35 dk) ← T136–T139
T141 e2e E190–E193 + paket boyutu                                                                                                              (e2e-verifier, 40 dk) ← T140
```
### Kabul kriterleri (K281–K294)
- **K281** HDRI lisans: 5–6 öğe CC0 (Poly Haven lisans sayfası), toplam ≤ 10 MB, tek dosya ≤ 2,5 MB (1k `.hdr`); `size_bytes` doğrulanır.
- **K282** `hdri` türü: `config.assets` imza satırı + `kinds`/`kindLabels`/`maxBytes`; `sniff.js` ve `electron/lib/assets.js` aynı fikstürde aynı sonuç (ADR-0020 §1 iki eşleştirici testi); PNG/JPEG HDRI sanılmaz; geçersiz dosya Türkçe hata. **`electron/lib/assets.js` değişir:** Electron'a dokunur, kapıda bir Electron e2e koşusu (yalnız `assets` spec'i) gerekir (plan açık sorusu).
- **K283** `model.ortam`: yüklenince `scene.environment` PMREM ile kurulur; yansıtıcı malzemeli model (IridescenceSuzanne) HDRI'lı/HDRI'sız çıktıda ≥ 8/255 fark; **arka plan her zaman siyah** (modelden uzak piksel `(0,0,0)`); `ortam` boş = bugünkü davranış, bayt aynı; `HDRLoader`/`RGBELoader` adı three 0.181.2'de doğrulanır (`.d.ts`).
- **K284** SVG: çalışma anında SVG içe aktarma/yükleme yok (ADR-0020 ret aynen; test: `.svg` bırakma hâlâ reddedilir); paketteki PNG'ler alfa kanallı, 512 px, toplam ≤ 3 MB; adet ≥ 30; her biri Tabler/Lucide lisans satırı + sürüm.
- **K285** Şekil → `image` düğümü: alfa maske olarak F9b-4 kaynak seçicide seçilebilir (beden efekti Kaynak listesinde görünür); `x/y/height` Düzenle ile taşınır.
- **K286** Fontlar: 5 font MSDF atlas (JSON + PNG) üretilir; her atlasta `ğ Ğ ş Ş ı İ ç Ç ö Ö ü Ü` glifleri var (birim, JSON `chars` taraması); Türkçe örnek metin "Işık Ğüzel Çöl" `text` operatöründe hatasız çizilir (piksel ≠ siyah); OFL.txt atlasla birlikte; font adı yeniden adlandırma yok (OFL "reserved name" kontrolü: T138 notu).
- **K287** Font sınırı: statik TTF bulunamayan font (ör. değişken-only) eşdeğer OFL statik font ile değiştirilir, değişiklik rapora yazılır; atlas boyutu toplam ≤ 3 MB.
- **K288** `text.fonts` 7 girdi; mevcut iki font ve varsayılanlar bayt aynı (mevcut `text` testleri değişmeden yeşil); font enum'u Inspector'da `.st-select` (7 > `segmentedMax`).
- **K289** THIRD_PARTY + `ATIF.md`: HDRI/SVG/font öğelerinin her biri kayıtlı (birim); CC-BY öğe yok (varsa atıf alanı dolu).
- **K290** Paket boyutu: F10e1 + F10e2 toplam pack ≤ 60 MB (modeller ≤ 40 + HDRI ≤ 10 + SVG ≤ 3 + font ≤ 3 + pay); `paketle` çıktısı ölçülür ve plana yazılır.
- **K291** Siyah zemin/yüz koruma: HDRI'lı model, şekil ve yeni fontlu metin için K276/K275 kapıları (yüz ±2/255, `B`, saf siyah zemin).
- **K292** Çevrimdışı: tüm pack öğeleri yerelden, ağ engelli e2e'de ekleme çalışır.
- **K293** Yapı: `scripts/` Node ile (platforma özel komut yok); `package.json` bağımlılık diff'i boş (rasterize için Playwright dev bağımlılığı mevcut).
**Kullanıcı kontrolü:** K294 HDRI'ların model yansımalarına katkısı, ikon/şekil seti ve fontların görünümü/Türkçe okunurluğu (macOS).

| Dosya / E | Kapsar |
|---|---|
| `test/unit/assets-hdri.test.js` (yeni; iki eşleştirici) | K282 |
| `test/unit/fonts.test.js` (ek) | K286–K288 |
| `test/unit/scripts-pack.test.js` (ek) | K281, K284, K289 |
| E190 `test/e2e/pack-b.spec.js` | HDRI Ekle + model ortamı, arka plan siyah (K283, K291) |
| E191 | Şekil Ekle → Kaynak seçici (K284, K285), `.svg` bırakma reddi |
| E192 | Fontlar Türkçe örnek piksel (K286, K288) |
| E193 | Çevrimdışı, paket boyutu, `assets` Electron spec'i (K282, K290, K292) |
**Riskler:** Google Fonts'ta Unbounded/Space Grotesk/Caveat çoğunlukla değişken TTF (opentype.js değişken font desteklemez) → statik yol yoksa değiştirme (K287); `three/addons/loaders/` altında HDR yükleyici adı sürüme göre (`RGBELoader` ya da `HDRLoader`, doğrulanacak); `electron/lib/assets.js` değişikliği ADR-0016 kapsamında kalır ama Electron e2e gerektirir; HDRI için yeni `kind` ADR-0020 §1'in "satır eklenir" kuralının sınırında (kullanıcı isterse ADR-0031).

---

## 12. Genel test koşu bütçesi (ADR-0025) ve kullanıcıya sorular

- Her kapıda tam birim (`npm run test:q`) ve tam Chromium e2e (`test:e2e:q`) **bir kez**, sonra yalnız düşen test; en fazla 3 tur otomatik düzeltme; Electron e2e yalnız F10e2 (K282 `assets`) ve F10e1 `test:paket`.
- Kodlayıcı agent e2e koşmaz; `lab/` denemeleri Chromium'da.
- **Açık sorular (bloklamaz, öneri verildi):**
  1. **ADR-0030 onayı** (F10a1, F10a2, F10b fx yarısı buna bloklu). Özellikle: `postfx` ile fx Bloom çift işlem (taşıma Sonra) ve fx `mix` ortak parametresi.
  2. Outliner'da "Çıktı efektleri" bölümü ve Kütüphane grubu: yeni ekran değil (mevcut satır/başlık deseni), `/tasarim` turu atlansın mı? (öneri: atla, ADR-0011 mevcut dil).
  3. HDRI yeni `hdri` türü ADR-0031 gerektirsin mi, yoksa "imza satırı eklenir" kuralıyla mı? (öneri: gerektirmesin; itiraz halinde F10e2 öncesi yazılır). HDRI için tüketici: yalnız `model.ortam`, görünür arka plan değil (ADR-0006 siyah zemin).
  4. Sıra: F10c/F10d/F10e bağımsız, F10a1 ve nesne yarısı F10b'den sonra istediğiniz sırada; öneri F10a → F10b → F10c → F10d → F10e.
  5. `isikHalesiFx` (lensflare) ve `lutFx` lab'da çalışmazsa kesilsin mi (öneri: kes, rapora yaz)? "MotionBlur" yerine yön bulanıklığı ve kendi TSL Pixelation kabul mü?
  6. matter-js bakım riski (29 ay): lab geçerse devam, aksi halde rapier2d (Apache-2.0, 12 MB) otomatik mi, sorulsun mu? (öneri: lab sonucu raporlanır, kullanıcı seçer.)
  7. Kenney paketlerinden hangi `.glb`'ler (T130 önerir, boyut bütçesine göre): kullanıcı onayı gerek mi? (öneri: T130 listesi onaya sunulur.)

## 13. Ölçümler (kapı sonlarında doldurulur)
_(boş: F10a1 kare maliyeti, F10b doku süreleri, F10c count–FPS, F10e paket boyutu)_
