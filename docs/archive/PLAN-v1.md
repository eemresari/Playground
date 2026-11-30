# Gommage Projection — Tarayıcı Prototipi Planı

Clair Obscur: Expedition 33'teki "gommage" efektini (kişinin yaprak ve toza dönüşüp yok olması),
projeksiyonla gerçek bir insanın üzerine uygulayan, **tarayıcıda çalışan** prototip.

- Efektin nasıl görünmesi gerektiği: `reference/EFFECT_REFERENCE.md` (+ `reference/ref_0X_*.png`)
- Temel alınan repo: `WebGPU-clair-obscur-gommage-codrops/` (MIT, upstream commit `f2ed512`). **Bu klasöre dokunulmaz**, referans olarak kalır.
- Çalışılacak kod: `app/` (Faz 0'da upstream'den kopyalanarak oluşturulur).

---

## 1. Fiziksel kurulum

```
   [DUVAR - düz, mümkünse mat]
          |
        (kişi)  ← duvardan ~0.5–1 m önde
          |
          |
   [PROJEKTÖR + KAMERA]  ← karşıda, ikisi de kişiye ve duvara dönük
          |
        [PC]  RTX 5070, Windows, Chrome
```

- **Oda karanlık olmalı.** Projektör tek ışık kaynağı olacak. Çıktıda arka plan **saf siyah** (`#000000`) olmalı.
- Kamerayı projektör lensine **olabildiğince yakın** monte et (paralaks hatasını azaltır).
- Kişi duvara yakın durursa tek bir 2D homografi kalibrasyonu yeterli olur. Kişi duvardan uzaklaştıkça hizalama hatası büyür.
- **Bilinen fiziksel kısıt (RGB kamera):** Kamera, vücuda düşen projeksiyonu da görür. Vücut karardığında (çözünme) kamera kişiyi karanlıkta göremez → canlı maske çöker. Bu yüzden prototip **"freeze mask"** modunu esas alır: tetikleme anında maske dondurulur, efekt donmuş maske üzerinde oynar, kişi hareketsiz durur. Canlı takip ancak derinlik/IR kamerayla sağlam olur (kapsam dışı, bkz. §9).

> **AÇIK SORU:** Kamera tipi henüz bilinmiyor (RGB webcam varsayıldı). Derinlik/IR ise mimari değişir; Emre'ye sor.

---

## 2. Teknoloji yığını

| Parça | Seçim | Not |
|---|---|---|
| Render | three.js **0.181.x** `three/webgpu` + TSL | Upstream ile aynı sürüm. **Yükseltme yapma** (API değişiklikleri riski; npm'de güncel 0.187). `package.json`'da `^0.181.0` zaten 0.181.x'e kilitler. |
| Segmentasyon | `@mediapipe/tasks-vision` (npm, güncel 1.2.2) | `ImageSegmenter` (selfie segmenter modeli) veya `PoseLandmarker` + `outputSegmentationMasks: true` (maske + iskelet tek modelde). Faz 1'de ikisi denenip seçilir. |
| Build | Vite 7 (upstream) | |
| UI | tweakpane 4 (upstream'de var) | Parametre ayarı + kalibrasyon. |
| Animasyon | gsap (upstream'de var) | Aşama zamanlaması. |
| Tarayıcı | Chrome (WebGPU) | Firefox/Safari hedef değil. |

**Doğrulanmış API bilgileri** (`@mediapipe/tasks-vision` d.ts'den):
- `ImageSegmenter.createFromOptions(wasmFileset, { baseOptions: { modelAssetPath, delegate: 'GPU' }, runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false })`
- `segmentForVideo(video, timestampMs)` → `ImageSegmenterResult` (`confidenceMasks: MPMask[]`)
- `MPMask.getAsFloat32Array()`, `MPMask.getAsWebGLTexture()`, `MPMask.close()`
- `PoseLandmarkerOptions.outputSegmentationMasks`, `PoseLandmarkerResult.segmentationMasks: MPMask[]`

**Doğrulanmamış, Claude Code çalışırken kontrol etmeli:**
- Model URL'leri (ör. `https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite`). İndirip `app/public/models/` altına koy, CDN'e bağımlı kalma (kurulumda internet olmayabilir).
- Maske çıktı çözünürlüğü (giriş boyutunda mı model boyutunda mı?). Runtime'da logla.
- MediaPipe GPU delegate WebGL kullanır, three.js WebGPU kullanır → doğrudan texture paylaşımı yok. Maske CPU üzerinden (`getAsFloat32Array`) `THREE.DataTexture`'a yüklenecek. Performans yetmezse ölç, sonra optimize et.

---

## 3. Mimari

```
getUserMedia ─► <video> ─► Segmenter (MediaPipe, ~30fps) ─► Float32 mask (cam space)
                                                          │
                                       ┌──────────────────┤
                                       ▼                  ▼
                              MaskStore (live/frozen)   Pose landmarks (yüz koruma, jest)
                                       │
          Homography H (proj→cam)  ────┤
                                       ▼
 ┌─────────────────────── WebGPU (three.js, ORTHOGRAPHIC kamera, projektör pikseli = dünya) ─┐
 │  BodyQuad: fullscreen quad, TSL shader                                                    │
 │    maskUV = H * projUV  → mask → grade → pitting → dissolve → edge flakes → face dim      │
 │  PetalParticles (instanced, upstream'den uyarlanmış)                                      │
 │  DustParticles  (instanced, upstream'den uyarlanmış)                                      │
 │  Bloom (düşük)                                                                            │
 └───────────────────────────────────────────────────────────────────────────────────────────┘
          ▲
   GommageSequencer (state machine + gsap) — uProgress, uGrade, uPitting, spawn oranları
   EdgeSampler (CPU): maske + aynı perlin texture'un CPU kopyası → çözünme cephesinden spawn noktaları
```

### Dosya yapısı (`app/src/`)

> **2026-11-08 itibarıyla geçersiz:** çok efektli platforma geçildi; güncel yapı, pencereler ve tuşlar için **§11**.

```
main.js                 giriş, render loop, mod geçişleri
config.js               tüm sabitler/parametreler tek yerde (renkler, süreler, eşikler)
input/camera.js         getUserMedia, cihaz seçimi, video dosyası modu
input/segmenter.js      MediaPipe sarmalayıcı (ImageSegmenter | PoseLandmarker)
input/maskStore.js      live/frozen maske, EMA yumuşatma, CPU kopyası, DataTexture
calib/homography.js     4 nokta → 3x3 H (DLT), ters matris, JSON kaydet/yükle
calib/calibrationUI.js  köşe sürükleme overlay'i
fx/bodyMaterial.js      TSL: grade + pitting + dissolve + flakes + face dim
fx/petalParticles.js    upstream'den uyarlanmış
fx/dustParticles.js     upstream'den uyarlanmış
fx/edgeSampler.js       çözünme cephesinden spawn noktası örnekleme (CPU)
fx/sequencer.js         IDLE→GRADE→PITTING→DISSOLVE→CLOUD→GONE→RESET
ui/debugPane.js         tweakpane, FPS/gecikme göstergesi
```

### Çalışma modları (klavye)

> Güncel tuşlar §11'de (1–4 artık önizleme görünümleri; projektör çıktısı ayrı pencerede).

| Tuş | Mod |
|---|---|
| `1` | **Monitor preview:** kamera görüntüsü + efekt bindirmesi (projektörsüz geliştirme, oyundaki görünüm) |
| `2` | Ham maske görünümü |
| `3` | Projektöre warp edilmiş maske (kalibrasyon kontrolü) |
| `4` | **Projector output:** sadece efekt, siyah arka plan |
| `C` | Kalibrasyon modu |
| `Space` | Gommage tetikle |
| `R` | Reset |
| `F` | Freeze mask aç/kapa |
| `H` | Debug panelini gizle/göster |

Ayrıca **video dosyası modu**: webcam yerine kayıtlı bir `.mp4` girdi olarak kullanılabilsin (`?video=/test/clip.mp4`). Hem geliştirme hem de Claude Code'un tekrarlanabilir test etmesi için.

---

## 4. Efekt shader tasarımı (`fx/bodyMaterial.js`)

Girdi: `mask` (0..1), `perlin` (upstream `perlin.webp`, 256×256), uniform'lar `config.js`'den.

```
m        = smoothstep(maskLo, maskHi, mask(H*uv))           // yumuşak kenar, dilate parametresi
light    = mix(uIdleColor, uColdColor, uGrade)              // ılık → soğuk mavi-gri
// PITTING: yüksek frekanslı noise, küçük koyu benekler
pitN     = perlin(uv * uPitScale + seed)
pits     = step(1.0 - uPitting * uPitAmount, pitN)          // 1 = delik
// DISSOLVE: düşük frekans noise + yön gradyanı (yukarıdan/yandan, parametre)
dN       = mix(perlin(uv * uDisScale), dirGradient(uv), uDirWeight)
alive    = step(uProgress, dN)
// EDGE FLAKES: cephenin hemen önünde açık renkli pul bandı
edge     = 1 - smoothstep(0, uEdgeWidth, abs(dN - uProgress))
flakeN   = perlin(uv * uFlakeScale)
flakes   = edge * step(uFlakeThresh, flakeN)
color    = (light * alive * (1 - pits) + uFlakeColor * flakes) * m * faceDim
```

- Upstream'deki `step(uProgress, perlinRemap)` mantığı ve remap parametreleri (`uNoiseRemapMin/Max`) korunur.
- `faceDim`: PoseLandmarker'dan burun/göz noktaları → elips içinde parlaklık `uFaceDim` (ör. 0.3). **Göz güvenliği için Faz 5'te zorunlu.**
- Tüm sayısal değerler `config.js` + tweakpane'den ayarlanır, koda gömülmez.

---

## 5. Parçacıklar

Upstream `petalParticles.js` / `dustParticles.js` temel alınır. Değişiklikler:

1. **Kamera:** Perspective → **Orthographic** (dünya birimi = normalize projektör koordinatı, `[-aspect,aspect]×[-1,1]`). Yaprak ölçeği buna göre yeniden ayarlanır. 3D dönüş/bükülme korunur.
2. **Spawn noktası:** `getRandomPositionInMesh()` (bbox) yerine `EdgeSampler.sample(n)`:
   - Maskenin CPU kopyasında rastgele piksel seç, `mask > 0.5` ve `|perlinCPU(uv) - uProgress| < band` olanları kabul et (rejection sampling, frame başına üst sınırlı deneme).
   - `perlinCPU`: aynı `perlin.webp` bir canvas'a çizilip `getImageData` ile okunur. **GPU ile birebir aynı UV/ölçek/remap formülü** kullanılmalı, yoksa yapraklar cepheden kopuk doğar.
   - Kamera pikseli → `H⁻¹` → projektör koordinatı → dünya koordinatı.
3. **Renk:** `instanceIndex % 3` iki renk yerine 3 renk ailesi (koyu kırmızı / pembe / soluk beyaz-gri, bkz. EFFECT_REFERENCE). Oran parametresi.
4. **Hareket:** Sabit `-x` rüzgâr yerine vücut merkezinden **dışa doğru radyal itme** + upstream'in turbulence/rise/spin'i.
5. **Kapasite:** `MAX_PETAL` 400 → parametre (başlangıç 2000), `MAX_DUST` 100 → parametre (başlangıç 800). FPS'e göre ayarla.
6. Spawn hızı `uProgress` hızı ve cephe uzunluğuyla orantılı olsun (aşamaya göre sequencer belirler).
7. Ekstra: kenar pulları için ayrı küçük, düz, açık renkli quad parçacıklar (dust sistemi kopyası, kısa ömür).

---

## 6. Kalibrasyon (kamera ↔ projektör)

**v1, manuel 4 nokta:**
1. `C` tuşu → projektör çıktısında 4 sürüklenebilir köşe + canlı maske/kamera görüntüsü %50 opak bindirilir.
2. Duvara 4 işaret (bant) konur. Kamera görüntüsünde bu 4 noktaya tıklanır, projektör çıktısında köşeler işaretlerin üstüne sürüklenir.
3. 4 eşleşme → DLT ile 3×3 `H` hesaplanır (8×8 lineer sistem). Ters matris spawn için tutulur.
4. `localStorage` + JSON dışa/içe aktarma (`calibration.json`).

**v2 (opsiyonel):** Projektörden satranç tahtası/ArUco yansıt → OpenCV.js ile otomatik tespit → `findHomography`.

Kabul kriteri: Kişinin silüeti ile projekte edilen maske gözle hizalı. Kenarda taşma `maskDilate` ile kapatılır.

---

## 7. Fazlar ve kabul kriterleri

Her fazın sonunda: çalışan durum, `PLAN.md`'de checkbox işaretle, kısa not düş.

### Faz 0: Kurulum
- [x] `WebGPU-clair-obscur-gommage-codrops/` → `app/` olarak kopyala (upstream'e dokunma)
- [x] `index.html`'den tympanus analytics/sponsor `<script>`'lerini ve codrops header'ını kaldır
- [x] `npm i @mediapipe/tasks-vision` (three'yi yükseltme)
- [x] MediaPipe wasm dosyalarını `node_modules/@mediapipe/tasks-vision/wasm` → `app/public/mediapipe/wasm`'a kopyalayan script (`npm run copy-wasm` veya postinstall)
- [x] Model(ler)i indir → `app/public/models/`
- [x] `setClearColor(0x000000)` (upstream `0x111111`; projektörde duvarı gri yakar)
- **Kabul:** `npm run dev` ile upstream demo yerelde çalışıyor, internet olmadan da açılıyor.
- _Not (2026-11-06):_ Node 26.13 / npm 11.20 kuruldu. three 0.181.2. `three-msdf-text-utils` 1.2.1'e sabitlendi (1.5.0'da `MSDFTextNodeMaterial` `/webgpu` alt yoluna taşınmış, build kırılıyordu). Modeller: `npm run fetch-models` (selfie_segmenter, pose_landmarker lite/full; URL'ler doğrulandı). Build geçiyor, tüm varlıklar yerelden servis ediliyor. Chrome'da görsel doğrulama kullanıcıda.

### Faz 1: Kamera + segmentasyon
- [x] `camera.js`: cihaz listesi, seçim, 1280×720 isteği, video dosyası modu
- [x] `segmenter.js`: ImageSegmenter ve PoseLandmarker(+mask) varyantları, config ile seçilebilir
- [x] `maskStore.js`: Float32 → `DataTexture`, EMA yumuşatma, CPU kopyası
- [x] Debug: mod `2` ham maske, FPS ve segmentasyon süresi (ms) ekranda
- **Kabul:** Webcam önünde maske stabil. Segmentasyon FPS ve ms değerleri ölçülmüş ve bu dosyaya not edilmiş. İki model karşılaştırılıp biri seçilmiş.
- _Not (2026-11-06):_ Giriş artık `src/main.js` (upstream `experience.js` vb. Faz 3'te taşınmak üzere `src/`'de duruyor). Test parametreleri: `?model=selfie|poseLite|poseFull`, `?delegate=GPU|CPU`, `?video=...`. Headless Edge + sahte kamerada üç model de çalıştı; selfie maskesi tek kanal, çıkış = giriş çözünürlüğü (1280×720). poseFull GPU'da `getAsFloat32Array` sırasında `glReadPixels: Invalid format` uyarısı verdi (headless yazılımsal GL olabilir, gerçek GPU'da kontrol edilecek). **Kabul bekliyor:** gerçek webcam + kişi ile ölçüm ve model seçimi. Makinede Chrome yok, Edge (Chromium) kullanılıyor.

### Faz 2: Gövde efekti (monitörde)
- [x] Orthographic kamera + fullscreen `BodyQuad`
- [x] `bodyMaterial.js` (§4): grade, pitting, dissolve, edge flakes
- [x] `sequencer.js`: aşamalar ve süreler `config.js`'den, `Space`/`R`
- [x] Mod `1` monitor preview: kamera görüntüsü desatüre + efekt (çözülen yer siyah)
- **Kabul:** Monitörde webcam görüntünde, referans görsellere benzeyen grade → benek → çözünme sırası oynuyor.
- _Not (2026-11-06):_ Efekt hesabı maske uzayında (v aşağı), gürültü uzayı `maskUV*(aspect,1)`. Yön gradyanı CPU'da hesaplanan gövde bbox'ına normalize (`maskStore.bbox`). Pit/pul için döndürülmüş 2. oktav (`noise2`) eklendi, perlin tekrarını kırıyor. `perlin.webp` aralığı 0.40–0.87 (medyan 0.69) ölçüldü → remap 0.5–0.85. Mod 1 = projeksiyon simülasyonu `albedo*(ışık*gain+ambient)`, mod 4 = saf ışık çıktısı (H yok). `?testmask=1` sentetik silüet. Kullanıcı: maske webcam'de iyi algılıyor (FPS ölçümü bekleniyor). **Kabul bekliyor:** gerçek webcam'de görsel onay.

### Faz 3: Parçacıklar
- [x] Upstream parçacıklarını `fx/`'e taşı, ortho'ya uyarla
- [x] `edgeSampler.js` (§5.2), CPU/GPU noise eşleşmesi doğrulanmış
- [x] 3 renk ailesi, radyal itme, kapasite parametreleri, kenar pulları
- **Kabul:** Yapraklar çözünme cephesinden doğuyor, cepheden kopuk spawn yok. 60 FPS hedefi (ulaşılamazsa ölçülen değer not edilir).
- _Not (2026-11-06):_ Tek genel `fx/particles.js` (kind: mesh/sprite/quad) → 3 sistem: petals (petal.glb), dust (dustParticle.png), flakes (düz pul). Hareket: sönümlü radyal itme (gövde bbox merkezinden) + rüzgâr + yükselme + perlin türbülans; upstream dönüş/bükülme korundu; petal.glb XZ→XY çevrildi. Spawn: `EdgeSampler` bbox içinde rejection sampling, `dN ∈ [progress-band, progress]`; kota = `perBody × çözülen alan kesri` (bant isabetinden tahmin). CPU/GPU dN doğrulaması (`gommage.verifyNoise()`, 160×90 float RT readback): **max hata 7e-5** (iki parametre setinde). Readback satır 0 = üst. Simülasyon saati `timeScale` ile ölçekli. Headless (sahte kamera, testmask): spawn 0.46 ms/kare. Eski upstream dosyaları `app/src`'den silindi (orijinaller upstream klasöründe). **Kabul bekliyor:** gerçek GPU'da FPS.
- _Revizyon (2026-11-06, kullanıcı geri bildirimi):_ Yukarıdan süpüren cephe istenmedi. İstenen: vücut **sınırlarından** yaprakların yavaşça çıkıp kenardan kopması. Değişiklik: `fx/distanceField.js` (maskeden chamfer kenar uzaklığı, 192 px genişlik, R8 texture + birebir CPU bilinear) → `dN = mix(mix(noise, dist, edgeWeight), grad, dirWeight)`, varsayılan edgeWeight 0.65, dirWeight 0, disScale 2.4 → gövde her yerden kenardan içe aşınır, ince uzuvlar önce gider. Parçacıklar merkezden değil **kenar normali** (−∇dist) boyunca çıkar; hız profili v(t)=vel·(1−e^(−peel·t))·e^(−drag·t) → kenara yapışık başlar, büyüyerek belirir (popIn 0.15), yavaşça kopar. Rüzgâr/yükselme/dönüş aynı rampayla devreye girer. Zaman çizelgesi uzatıldı (dissolve 1.5–11 s). CPU/GPU dN doğrulaması tekrar: max hata 9e-5.
- _Revizyon 2 (2026-11-06, kullanıcı):_ Efekt **sürekli** olmalı: vücut kenarlarından durmadan yaprak kopsun. **Sürekli mod varsayılan** (`config.continuous`): gövde kalır (grade 0.5, pitting 0.2), `progress = erosion` (0.18) sabit → kenar bandı ufalanır; ufalanma deseni `seedDis` kaydırılarak (driftX/Y) sürekli değişir; yapraklar `EdgeSampler.sampleBand` ile ufalanmış kenar bandından `rate`/s (petals 45, dust 30, flakes 25) doğar, canlı maskeyi takip eder. Space → tam gommage dizisi (sürekli değerlerin altına inmez; dizi cephesi ufalanmayı geçene kadar dökülme sürer, tetiklemede patlama yok). R → sürekli moda dön. Not: canlı maske + projeksiyon geri beslemesi (§1) Faz 5'te gerçek kurulumda test edilmeli.

### Faz 4: Projektör modu + kalibrasyon
- [x] Mod `4` saf çıktı, tam ekran (projektör ekranında Chrome F11)
- [x] `homography.js` + `calibrationUI.js` (§6), mod `3`
- [ ] Gecikme ölçümü: kamera → projeksiyon (ör. ekranda yanıp sönen kare + kamera ile ölçüm), sonucu not et
- **Kabul:** Duvar önünde duran kişinin silüetine maske hizalı yansıyor.
- _Not (2026-11-06):_ `calib/`: `homography.js` (N≥4 nokta, Hartley normalizasyonlu en küçük kareler DLT; test: 4 noktada tam, 20 nokta + ±1 px gürültüde gerçeğe ort. 0.24 px), `calibration.js` (H: proj→cam, Hinv; localStorage + JSON dışa/içe aktarma; pencere boyutu uyuşmazlığı HUD'da uyarı), `calibrationUI.js`, `camProbe.js`. Mod 3/4'te quad tüm ekranı kaplar, shader `maskUV = H·projUV` (3 vec3 uniform, kamera dışı bölge siyah); spawn `H⁻¹` ile projektör uzayına, kenar normali H Jacobian'ıyla (sonlu fark) taşınır. Projektörde ayna kapalı. **Manuel (C):** projektörde 4 artı + köşede canlı kamera penceresi (V ile taşınır); artılar duvara yayılır, kamera penceresinde aynı numaralı halka artının göründüğü yere sürüklenir — bant/işaret gerekmez. **Otomatik (panel):** 5×4 ızgara noktası tek tek yansıtılır; her nokta için önceki siyah kare referans, fark görüntüsünde ağırlıklı merkez (sentetik testte 0.03 px), leke dışında parlaklaşma varsa (hareket) ret, aykırı değer eleme, ort. hata > 3 px ise eski kalibrasyon korunur. Sahte kamerada doğru şekilde reddediyor (0/20). **Gecikme (panel):** tam ekran beyaz flaş → kameranın parlak kareyi JS'e teslimine kadar (rAF→RVFC), 10 deneme medyanı; HUD'da "tur + seg ms". Gerçek projektör+kamera ile ölçüm ve hizalama onayı bekliyor.
- _Revizyon (2026-11-06, kullanıcı: "maske vücudu algılamakta zorlanıyor, projektörde gövde beyaz görünmesin"):_ Mod 4'te gövde ışığı varsayılan 0 (`config.projector.bodyLight`, panelde "gövde ışığı") → sadece parçacıklar yansır; bu aynı zamanda kişiye düşen ışığın maskeyi bozmasını (geri besleme) azaltır. Maske: yeni modeller `multiclass` (selfie_multiclass_256x256, kişi = 1 − arka plan kanalı; yeni varsayılan) ve `poseHeavy`; selfie modeli yakın plan için, tüm vücutta zayıf. Girdi iyileştirme (`config.input` parlaklık/kontrast, sadece modele giden kare, canvas filtresi). `mask.holdMs` 600: model kişiyi bir an kaybederse son maske tutulur. Mod 2 artık teşhis görünümü (soluk kamera + kırmızı maske bindirmesi). Headless: multiclass 20 fps / 9.2 ms (sahte kamera).
- _Revizyon 2 (2026-11-06, kullanıcı: "kolumu algılamıyor, biraz kayma var"):_ **Kişiye kırpma** (`config.input.crop`, segmenter modelleri): önceki maskenin kutusu etrafında kare bölge 1:1 piksel kesilip modele verilir (model kareyi 256²'ye küçülttüğü için uzaktaki kişide kol birkaç piksele düşüyordu); maske kırpma kenarına değerse sonraki kare tam kareden yapılır. Test (MediaPipe `pose.jpg`, kollar açık, kişi kare yüksekliğinin ~%30'u): selfie gövde kapsaması 0.37 → 0.93, kollar 0.49/0.25 → 0.53/0.59 (kol kutusu arka plan içerir); multiclass tam karede arka planda pus (0.08) üretiyor → **varsayılan tekrar selfie (+kırpma)**. Mod 2 artık eşiklenmiş maskeyi (maskLo/Hi) gösterir. **İnce ayar** (`calibration.nudge`): duvar düzleminde yapılan kalibrasyonun kişi önde durunca kalan paralaks kayması için projektör uzayında kaydırma + ölçek (`Heff = H·N`); mod 3/4'te ok tuşları / +/- (Shift ×5), panelde slider; kalibrasyonla birlikte kaydedilir.
- _Revizyon 3 (2026-11-06, kullanıcı: "yapraklar çok yayılıyor, vücut sınırına oturmuyor"):_ Sürekli modda spawn artık **silüet sınırında**: aday nokta sınıra `edgeBand` (0.025 kare yüksekliği; `DistanceField.scale` ile mutlak) yakın olmalı, sonra tam çözünürlüklü maskede dışa normal boyunca yürütülüp sınıra yapıştırılır (`snapToEdge`, `insetPx` 1.5 içeride). `patchiness` 0.6: ufalanma yamaları ağırlıklı ama tüm sınırdan da doğar. Hareket toplandı (petals hız 0.025–0.09, randomness 0.15, drag 0.3, türbülans 0.06, ömür 3–5 s; dust/flakes benzer). Gommage dizisinde `timeline.speedBoost` 3 ile daha savrulur. Test (pose.jpg beslemesi): spawn noktası sınıra ortanca 1 px, %96'sı ≤3 px.
- _Revizyon 4 (2026-11-06, kullanıcı):_ Panel kaydırılabilir (`.tp-dfwv` max-height + overflow). Yapraklar silüet çizgisinin **dışında** doğar (`edgeSampler.outsetPx` 4 maske pikseli) ve daha fazla dağılır (petals hız 0.04–0.16, randomness 0.22, drag 0.2, ömür 4–6 s). **Genel rüzgâr** (`config.wind.strength`, panelde Gommage altında "rüzgâr ← →", + sağa): parçacık başına doğumda sabitlenir (`windResponse`, `windJitter` ±%30) → ayar değişince uçan yapraklar sıçramaz. Not: WebGPU 8 vertex buffer sınırı — rüzgâr `aVel`'e vec4 olarak paketlendi (ayrı attribute pipeline'ı kırıyordu).

### Faz 5: Freeze mask, yüz koruma, tetikleme
- [ ] `F` / otomatik: tetiklemede maske dondurulur, IDLE'da canlı
- [ ] IDLE ışığında projeksiyon geri beslemesinin maskeyi bozup bozmadığını test et, bozuyorsa IDLE ışığını düşür veya düz renk yap
- [x] PoseLandmarker ile yüz elipsi → `faceDim`
- [ ] Jest tetikleme: iki el baş üstünde ~1 s → gommage (opsiyonel, `Space` her zaman çalışır)
- **Kabul:** Karanlık odada kişi tetikler, kişi efektle "yok olur", yapraklar duvara savrulur, reset sonrası tekrar oynar.
- _Not (2026-11-06, kullanıcı: "yapraklar kafamın kenarından değil yüzümden çıkıyor gibi"):_ `input/faceTracker.js`: PoseLandmarker lite (ana model selfie iken ayrıca, her 2 karede bir; ana model pose ise onun noktaları) yüz noktalarından (0–10) elips; kulaktan kulağa yarı genişlik × 0.85 → elips kafa silüetinin içinde kalır, saç/kafa hattı serbest. Yüz elipsinden yaprak doğmaz; gövde ışığı ve üstünden geçen parçacıklar `face.dim` 0.85 kısılır (göz güvenliği). `DistanceField`: kadraja bağlı olmayan küçük iç boşluklar (`holeMaxArea` 0.004; yüzde göz/ağız düşük güveni) doldurulur → sahte iç kenar yok. Test (MediaPipe `portrait.jpg`, önden yüz): yüz bulundu (5.6 ms), 180 yeni yapraktan 0'ı yüz elipsinde.

### Faz 6: Ayar ve kayıt
- [ ] `reference/` görselleriyle yan yana karşılaştırıp renk/süre/yoğunluk ayarı
- [ ] Preset kaydet/yükle (JSON)
- [ ] Ekran/çıktı kaydı (opsiyonel: `MediaRecorder` ile canvas kaydı)

---

## 8. Riskler

| Risk | Etki | Önlem |
|---|---|---|
| RGB kamera projeksiyon altında maskeyi bozuyor | Yüksek | Freeze mask; IDLE ışığını sade tut; ileride derinlik/IR |
| Ortam ışığı | Kişi "yok olmaz" | Tam karanlık oda |
| Gecikme | Hareket ederken maske kayar | Freeze mask, `maskDilate`, ölçüp not et |
| Paralaks | Kenarda hizasızlık | Kamera lense yakın, kişi duvara yakın |
| Göz kamaşması | Güvenlik/konfor | `faceDim` zorunlu, projektör parlaklığını kıs |
| WebGL (MediaPipe) ↔ WebGPU (three) texture paylaşımı yok | CPU kopyası maliyeti | Maske küçük; ölç, gerekirse maskeyi küçült |
| three.js sürüm uyumsuzluğu | Build kırılır | 0.181.x'te kal |

---

## 9. Kapsam dışı (sonraki adımlar)

- Derinlik kamerası (Kinect/RealSense/Orbbec) veya IR kamera ile canlı takip
- TouchDesigner portu (GLSL TOP + POP/particlesGPU), Spout/NDI ile hibrit
- Çoklu kişi
- Ters gommage (kişinin yapraklardan yeniden oluşması)
- Yaprakların yere düşüp birikmesi

---

## 10. Not defteri (Claude Code doldurur)

- Seçilen segmentasyon modeli: _ (varsayılan selfie + kişiye kırpma; kullanıcı testi bekliyor)
- Segmentasyon FPS / ms: selfie (GPU), webcam 16 fps (ms ölçülmedi). Headless sahte kamera: ~5.8 ms
- Render FPS: 180 fps (Faz 2, parçacıksız, kullanıcı ölçümü). Faz 3 (petal 2500/dust 1500/flake 1000 kapasite): ölçüm bekliyor
- Kamera→projeksiyon gecikmesi: _
- Kamera modeli / projektör çözünürlüğü: _

---

## 11. Çok efektli platform (2026-11-08)

Amaç: tek efektli prototipi, efektlerin kütüphaneden seçilip **katmanlı** uygulandığı bir platforma çevirmek;
sade ayarlar (Temel + Gelişmiş) ve gizlenebilir panel. Tasarım (onaylandı): https://claude.ai/artifact/SXZncwGkN58SsbhUm92A34

### Mimari
- **İki pencere.** Kontrol penceresi (`index.html`: Stüdyo + Kurulum) ve projektör penceresi (`public/output.html`,
  saf siyah, UI yok). Motor kontrol penceresinde; tek `WebGPURenderer`, iki `CanvasTarget` (three 0.181). Projektör
  penceresi açıkken döngü onun `requestAnimationFrame`'iyle döner (kontrol penceresi örtülse de çıktı donmaz).
- **Efektler yalnızca projektör uzayında çizer** → render hedefi `rt` (HalfFloat). `rt` projektör penceresine birebir
  kopyalanır; önizleme bundan üretilir: Çıktı (rt), Simülasyon (kamera × H⁻¹ ile geri bindirilen rt ışığı), Maske
  (teşhis), Hizalama (projektöre de gider). Render hedefi örneklenirken v aşağı (deneme ile doğrulandı).
- **Katmanlar** (`engine/layers.js`): ışıklar toplamsal birleşir (projeksiyon ışığı fiziksel olarak toplanır), sonra
  platform yüz kısmasını uygular. Opaklık/açık-kapalı uniform (derleme yok), ekle/çıkar gövde shader'ını yeniden kurar.
- **Efekt sözleşmesi:** `effects/types.js` + rehber `effects/README.md`. Yeni efekt = `effects/<id>/` klasörü
  (`import.meta.glob` ile otomatik), `_template/` iskeleti.
- **Config:** platform sayıları `src/config.js`; efekt sayıları `effects/<id>/config.js`. Maske eşiği (lo/hi) artık
  platformda (`config.mask`), `bodyLight` gommage'a taşındı.
- **Sahne kaydı** (`engine/scene.js`): katmanlar + ayarlar localStorage'a otomatik, JSON dışa/içe aktarma.
  Yüz koruma açık/kapalı kaydedilmez (açılışta her zaman açık).

```
src/main.js                 giriş: UI iskeleti → Engine.init → SceneStore → UI bağlanır
src/engine/engine.js        döngü, segmentasyon, yüz koruma, projektör/önizleme sahneleri, efekt bağlamı (ctx)
src/engine/layers.js        katman yığını          src/engine/scene.js     sahne kaydı
src/engine/outputWindow.js  projektör penceresi (aç, ekran seç, tam ekran, kapanma/yeniden yükleme)
src/engine/distanceField.js kenara uzaklık (fx/'ten taşındı)   src/engine/assets.js  doku/GLTF/perlin CPU
src/engine/params.js        "a.b.c" yolu, assignDeep
src/effects/registry.js     kütüphane   types.js  sözleşme   README.md  rehber   _template/
src/effects/gommage/        index.js (tanım + create), config.js, bodyMaterial.js, particles.js, edgeSampler.js, sequencer.js
src/effects/silhouetteGlow/ Silüet Işığı (iç kontur + dış hâle + nefes), katman API'sinin kanıtı
src/ui/app.js               Stüdyo/Kurulum arayüzü   controls.js  şemadan kontrol   icons.js
css/app.css                 koyu, düşük parlaklıklı tema
```

### Tuşlar (kontrol ve projektör penceresinde aynı)
`1` Simülasyon · `2` Maske · `3` Hizalama · `4` Çıktı · `Space` Tetikle · `R` Sıfırla · `F` maskeyi dondur ·
`C` manuel kalibrasyon · `V` kamera penceresini taşı · ok tuşları / `+` `−` ince ayar (Shift ×5) · `H` paneli gizle ·
`Esc` otomatik kalibrasyon/gecikme iptal. Projektör penceresinde çift tık = tam ekran.

### Fazlar
- [x] A — Arayüz tasarımı (Claude tasarım artifact'ı, kullanıcı onayladı)
- [x] B — Platform / efekt ayrımı (gommage `effects/gommage/`'a, davranış aynı)
- [x] C — İki pencere (CanvasTarget, döngü bağlamı, kalibrasyon overlay'i projektör penceresinde, tuş iletimi)
- [x] D — Kontrol arayüzü (kütüphane, katmanlar, Temel/Gelişmiş, durum, Kurulum; tweakpane kaldırıldı)
- [x] E — İkinci efekt: Silüet Işığı + `_template` + rehber
- [x] F — Sahne kaydı (otomatik + JSON). İsimli sahne listesi yok (gerekirse sonra).
- [ ] Gerçek kurulumda doğrulama: iki ekran (laptop + projektör), ekran seçimi (Window Management izni), tam ekran,
      gerçek kamera ile simülasyon görünümü, kalibrasyonun projektör penceresinde yapılması.

### Notlar
- _2026-11-08:_ Doğrulama headless Edge (sahte kamera, `?testmask=1`) üzerinde yapıldı:
  - build temiz;
  - konsolda hata yok;
  - tek renderer ile projektör penceresine çizim çalışıyor; döngü pencereye geçiyor, pencere kapanınca geri dönüyor;
  - projektör penceresinde zemin piksel düzeyinde `#000`, UI sızıntısı yok; Hizalama görünümü projektöre gidiyor;
  - Space/R projektör penceresinden iletiliyor;
  - iki katman (gommage + Silüet Işığı) birlikte çalışıyor;
  - sahne yenilemede geri geliyor.
- _Regresyon:_ Gövde ışığı rengi eski sürümle aynı noktada **birebir aynı** (204,196,200; bodyLight 1, pitting 0,
  nefes 0). Yani rt (HalfFloat) üzerinden geçiş renk/gamma değiştirmiyor. Taşınan tüm config değerleri programla
  karşılaştırıldı, aynı.
- _CPU/GPU dN:_ `gommage.verifyNoise()` max hata **9.8e-5** (sürekli mod) / **8.5e-5** (kapalı). Not: sürekli modda
  `seedDis` her kare kaydığından CPU değerleri artık render ile aynı anda hesaplanıyor. Eski sürüm readback'i
  bekledikten sonra hesaplıyordu, bu yüzden sürekli modda ~7e-3 sahte hata verirdi.
- _Davranış farkı (bilinçli):_ Simülasyon görünümü artık projektörün gerçekte yansıttığını gösteriyor:
  albedo × (projektör ışığı × kazanç + oda ışığı), parçacıklar dahil. Eskiden mod 1 gövde efektini her zaman tam
  ışıkla, parçacıkları ise ayrıca üstte çiziyordu. Gövde ışığı 0 iken gövdenin grade/benek görünümü simülasyonda
  görünmez; görmek için Gövde ışığı'nı artır.
- _Bilinen kısıt:_ Kontrol penceresi simge durumuna küçültülürse tarayıcı arka plandaki video kod çözmeyi
  kısabilir → segmentasyon yavaşlar. Kontrol penceresini dizüstü ekranında açık tut (örtülmesi sorun değil).
- _Yazı tipleri:_ Tasarımdaki Inter / Space Grotesk / JetBrains Mono CDN'den yüklenmiyor (çevrimdışı kuralı); sistem
  fontlarına düşer. İstenirse `public/fonts/` altına konup `@font-face` ile eklenir.

