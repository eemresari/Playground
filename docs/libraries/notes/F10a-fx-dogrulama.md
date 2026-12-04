# F10a lab/fx: çıktı efekti düğümlerinin three 0.181.2 doğrulaması (T88, K201)

Tarih: 2026-12-04. Yöntem: `studio/lab/fx/` (Vite + headless Chromium WebGPU, macOS; `cd studio && node lab/fx/run.mjs`; ham sonuç
`lab/fx/.tmp/sonuc.json`, git'e girmez). Sahne 640x360 HalfFloat: HDR disk (1.5,1.0,0.6; r=43 px) + parlak nokta (4,4,4); siyah girdi = tümüyle (0,0,0).
Ölçüt: `max` en büyük kanal; `near` silüet çevresi (6 px) DIŞI en büyük değer (halo ayrımı); `far` 120 px dışı; `neg` negatif (< -1e-4) kanal sayısı.
Sınıf kuralı: siyah girdide çıktı > 0.5/255 ise `lifts`; değilse çevre dışında ışık varsa `halo`; yoksa `zero`.
ms = kare başına süre (30 kare ortalaması, readback dahil, bu Mac'in GPU'su; **RTX 5070 / Windows ölçülmedi**).
Zincir4 = `rgbShift > düğüm > chromaticAberration > film` (ya da komşu listesinden), tek fragment zinciri, tek geçişli QuadMesh.

## Tablo

Tümünde: siyah girdi (HalfFloat ve 8-bit) → tümüyle 0, NaN/Inf yok, konsol hatası yok (aşağıdaki chromaticAberration varsayılanı hariç).

| Düğüm | Gerçek imza (0.181.2) | Sınıf (ölçülen) | Siyah | Tek (max / near / neg) | Zincir4 (max / near / neg) | ms tek | Kullanılabilir | Not |
|---|---|---|---|---|---|---|---|---|
| bloom | `bloom(node, strength=1, radius=0, threshold=0)` | halo | 0 | 6.22 / 0.60 / 0 | 12.4 / 1.42 / 0 | 0.17 | evet | Yalnız ışık üretir: fx = `girdi + düğüm.rgb`. Uzak kuyruk (>120 px) 0.038 |
| afterImage | `afterImage(node, damp=0.96)` | zero | 0 | 4 / 0 / 0 | 8 / 0 / 0 | 0.12 | evet | Durumlu (kendi RT'si); (e) bakın. Kare başına bir kez ilerler |
| rgbShift | `rgbShift(node, amount=0.005, angle=0)` | zero | 0 | 4 / 0 / 0 | 10.8 / 0 / 0 | 0.09 | evet | |
| chromaticAberration | `chromaticAberration(node, strength=1, center=null, scale=1.1)` | zero | 0 | 4 / 0 / 0 | 10.8 / 0 / 0 | 0.12 | evet, `center` AÇIKÇA verilirse | Varsayılan `center=null` 0.181.2 hatası, aşağıda |
| film | `film(inputNode, intensityNode=null, uvNode=null)` | zero | 0 | 8 / 0 / 0 | 10.2 / 0 / 0 | 0.09 | evet | Gren siyahı kaldırmıyor (çarpımsal) |
| sobel | `sobel(node)` | zero | 0 | 17.9 / 0 / 0 | 31.3 / 6.2 / 0 | 0.09 | evet | Kenar; HDR girdide büyük değer (sınırsız) |
| dotScreen | `dotScreen(node, angle=1.57, scale=1)` | zero | 0 | 38.9 / 0 / **673128** | 75.1 / 18.8 / 672704 | 0.11 | kıskaçla | `avg*10 - 5 + 4·sin·sin`: karanlıkta HEP negatif (siyah girdide 691200/691200 kanal). Çıktıya `max(0)` şart |
| lut3D | `lut3D(node, texture3D(Data3DTexture), size, intensity)` | zero (LUT'a bağlı) | 0 | 1 / 0 / 0 | 2 / 0 / 0 | 0.12 | evet | `Data3DTexture` + `texture3D()`; çıktı LUT'la 0..1'e sınırlı. Siyahı 0.04 kaldıran LUT: siyah girdi → 0.0392 (10/255) = `lifts` |
| gaussianBlur | `gaussianBlur(node, directionNode, sigma, {premultipliedAlpha, resolutionScale})` | halo | 0 | 1.48 / 0.42 / 0 | 2.96 / 0.93 / 0 | 0.09 | evet | Yönlü: `directionNode=vec2(6,0)` → yatay yayılım ölçüldü (spreadX > 3·spreadY). Kuyruk sonlu (far=0) |
| anamorphic | `anamorphic(node, threshold=.9, scale=3, samples=32)` | halo | 0 | 80.5 / 33.8 / 0 | 131 / 76 / 0 | 0.07 | evet | Yalnız ışık: `girdi + düğüm.rgb`. HDR girdide çok parlak; `intensity` düşük tutulmalı |
| lensflare | `lensflare(node, {ghostTint, threshold, ghostSamples, ghostSpacing, ghostAttenuationFactor, downSampleRatio})` | halo | 0 | 4 / 1.0 / 0 | 8 / 2.0 / 0 | 0.09 | evet | Yalnız ışık. Hayaletler ekran boyunca yayılır (far=0.19, gerçek ışık) |
| sepia | `sepia(color)` (Fn) | zero | 0 | 5.4 / 0 / 0 | 10.8 / 2.2 / 0 | 0.09 | evet | Doğrusal matris, siyah→siyah |
| bleach | `bleach(color, opacity=1)` (Fn) | zero (ADR `lifts` varsaymıştı; siyahı kaldırmıyor) | 0 | 1.06 / 0 / **492** | 12.8 / 1.4 / 426 | 0.11 | kıskaçla | HDR girdide negatif; aşağıda. `bleach-clamp` (girdi 0..1) → neg=0 |
| hashBlur | `hashBlur(textureNode, bluramount=0.1, {repeats=45, premultipliedAlpha})` (Fn) | halo | 0 | 2 / 0.75 / 0 | 3.6 / 1.5 / 0 | 0.37 | evet | Gürültülü örnekleme; en pahalı tekil düğüm |
| boxBlur | `boxBlur(textureNode, {size=1, separation=1, premultipliedAlpha})` (Fn) | zero (ölçüm: yayılım < 6 px) | 0 | 4 / 0 / 0 | 8 / 0.31 / 0 | 0.11 | evet | `size/separation` büyürse halo olur: manifestte `halo` ilan edilmeli |
| pixelation (kendi TSL) | `convertToTexture(node).sample(floor(uv*res/px+.5)*px/res)` | zero | 0 | 4 / 0 / 0 | 8 / 0.48 / 0 | 0.07 | evet | `pixelationPass` ve `motionBlur` sahne/hız tamponu ister: kullanılamaz (ADR-0030 b) |

Birleşik koşular: F8 zinciri (afterImage>bloom>anamorphic>film) siyah 0, 8-bit 0, 0.25 ms. 16 düğümün hepsi art arda (tek fragment zinciri): siyah 0, 8-bit 0,
**1.44 ms** (640x360), hata yok. Bu bir ADR-0030 (a) kanıtıdır.

## chromaticAberration varsayılanı (hata)

`chromaticAberration(node)` çağrısı `center=null` bırakırsa `nodeObject(null)` null döner; derleme `Cannot read properties of null (reading 'build')`
atar (`THREE.TSL: TypeError`), çıktı siyah kalır. İlk koşuda `cases` bu yüzden boş görünüyordu: asıl neden vaka listesinde bilerek bırakılan
`chromaticAberration-null` idi (hata bu vakadan, düğüm düzgün kullanılınca yok). Kural: **`center`'ı her zaman `vec2(0.5, 0.5)` ver.**
404 satırı: Chromium'un `/favicon.ico` isteği olması çok olası; `index.html`'e `<link rel="icon" href="data:,">` eklendi, yeniden koşulmadı (doğrulanmadı).

## bleach negatifi ve zincir neg=35648

`bleach`: `result2 = 1 - 2·(1-lum)·(1-c)`. HDR girdide (lum > 1, c > 1) iki çarpan da negatiftir, çarpım pozitif ve büyür, sonuç büyük negatif olur
(nokta (4,4,4): 1 - 2·9 = -17). Tek başına 492 kanal negatif (yalnız parlak nokta). Tüm zincirde 35648: `bleach`, anamorphic/lensflare'in ürettiği HDR ışıktan
(130'a kadar) sonra geliyor ve arkasındaki hashBlur/boxBlur negatifi yayıyor. Kanıt: zincir bleach'siz koşulunca neg=0 (`hepsi-bleachsiz`),
`bleach-clamp` (girdi `rgb.clamp(0,1)`) neg=0. 8-bit çıkış negatifi 0'a kırpar ama float zincirde sonraki halo/bulanıklık negatifi çıkarıp komşu ışığı eksiltir.
Gereken: `bleach` sarmalayıcısı girdiyi `clamp(0,1)` ile besler (HDR fazlası `girdi - clamp(girdi)` olarak geri eklenebilir) **ve** çıktıya `max(0)` uygular.
`dotScreen` de aynı sınıftan: karanlıkta her zaman negatif (siyah girdide tüm kanallar); çıktı `max(0)` kıskacı zorunlu, girdi HDR ise ayrıca `min(1)`.
Genel kural: fx platform sarmalayıcısı her düğüm çıktısını `max(out, 0)` (ve NaN koruması) ile kıskaçlar. (`hepsi-bleachsiz` zincirinde dotScreen negatifini lut3D 0..1'e kırpıyor, `bleach+dotScreensiz` de neg=0.)

## ADR-0030 "Doğrulanacaklar"

- (a) Tek fragment zincirinde art arda kullanım: **evet**. 15 düğüm + kendi pixelation'ı, 4'lü zincirlerde ve 16'sı art arda: çalışıyor, hata yok (chromaticAberration varsayılanı hariç). Çoklu geçişli düğümler (bloom, gaussianBlur, anamorphic, lensflare, afterImage) kendi geçişlerini yönetiyor.
- (b) `pixelationPass` (sahne+kamera ister) ve `motionBlur` (hız tamponu ister) doku girdili fx olamaz: doğrulandı (imza). Pixelation kendi TSL ile (uv nicemleme, 0.07 ms); yön bulanıklığı `gaussianBlur` yönlü (`directionNode`) ile, yön yayılımı ölçüldü.
- (c) `lifts`: ölçülen tek `lifts` örneği siyah kaldıran LUT (0.0392). Bleach siyahı kaldırmıyor (zero). Formül `smoothstep(0, blackEps, max(in))` geçerli; zincirde yan etki: kaldırılmış siyah sonraki düğümlerde katlanıyor (lut3D-lifted zincir4 siyah 0.078), bu yüzden maske HER düğümde uygulanmalı, zincir sonunda değil.
- (d) HalfFloat zincir ve 8-bit çıkışta saf siyah: **evet**. Tüm düğümler tek tek, F8 zinciri ve 16 düğümün hepsi: siyah girdi → HalfFloat max 0, 8-bit max 0 (lifts LUT hariç, o korumayla sıfırlanır). Negatifler (dotScreen, bleach) siyahı bozmuyor ama sarmalayıcı `max(0)` ile kıskaçlanmalı.
- (e) Geri besleme (afterImage) boyut davranışı: geri besleme RT'leri `renderer.getDrawingBufferSize`'a göre boyutlanıp her karede `setSize` ediliyor; çıkış RT'si drawingBuffer'dan farklı boyutta olsa da hata yok. rAF döngüsünde sönüm doğru (damp 0.9: 3.6, 3.24, 2.91, 2.62, 2.36, 2.12 = 4·0.9^k). drawingBuffer boyutu değişince geçmiş SIFIRLANIYOR (siyah kaynakla ilk kare 0, 4 kare 0). Aynı kare içinde birden çok `render` geçmişi ilerletmez (`FRAME` güncellemesi); fx kare başına bir kez çizilmeli. Platform `env.previous` yerine AfterImage kendi tamponunu yönetir (ADR madde 5 notuyla uyumlu); `dispose` çağrılmalı.

## config.fx için öneri (ölçüme dayalı)

- `blackFloor` **0.006 kalsın**. Halo düğümleri siyah girdide tam 0 üretiyor; floor yalnız silüet çevresindeki kuyruğu keser. Ölçülen uzak kuyruklar (bloom 0.038, lensflare 0.19) floor'un çok üstünde, yani floor görünür ışığı bozmaz; gaussian/hash/box kuyruğu sonlu (far=0). 0.006 = 1.5/255, yarım-LSB eşiğinin (0.00196) 3 katı. Daha düşük değerin (örn. 0.002) 8-bit çıkışta farkı gösterilemedi; alt sınır ölçülmedi.
- `blackEps` **0.004 kalsın** (≈ 1/255). Siyah kaldıran LUT 10/255 (0.039) ekliyor: `smoothstep(0, 0.004, max(in))` girdi tam 0'da kaldırmayı sıfırlar, 1/255 üstünde tam etki verir. Kaldırma yalnız kare dışı/siyah zeminde görünür olduğundan bu aralık yeterli.
- `maxActive` için veri: tek düğüm 0.07-0.37 ms, 16'sı art arda 1.44 ms (640x360, Mac). 1080p'de piksel 9 kat; ölçülmedi, RTX 5070'te F10a sonunda e2e FPS ile doğrulanacak.
- Sınıf eşlemesi: halo = bloom, gaussianBlur, hashBlur, boxBlur (yarıçap > ~6 px), anamorphic, lensflare; lifts = lut3D (LUT'a bağlı, her zaman ilan et); zero = afterImage, rgbShift, chromaticAberration, film, sobel, dotScreen, sepia, bleach, pixelation. Bleach'in `lifts` ilanı gerekmez ama `clamp` gerekir.
- Additive düğümler (bloom, anamorphic, lensflare) sarmalayıcıda `girdi + vec4(düğüm.rgb, 0)` ile uygulanır; düğüm çıktısı girdiyi içerdiği kabul edilmez.
