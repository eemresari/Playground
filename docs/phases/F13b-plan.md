# F13b · Retro/glitch + geometri (13 fx) · plan

Dal `faz/13b-retro`. Dayanak: ADR-0033 (kaynak/lisans), ADR-0030 (fx türü, siyah sınıfı), ADR-0031 (test bütçesi). Yeni ADR yok
(gerekçe en altta). Mevcut fx'lere (bloomFx, filmGrenFx, izFx, rgbKaydirFx ve F13a'nın 13'ü) dokunulmaz.
Not: F11-13-plan.md "11 fx" der ama listede 13 ad var (bulanıklık/yonBulanıklık ayrı sayılınca); kapsam 13 fx.
Tasarım (ADR-0011): yeni ekran yok; fx Kütüphane/Inspector'daki mevcut kalıpla görünür (F12c Inspector, kategori `Retro/Glitch` ve
`Geometri` `validate.js CATEGORIES`'te hazır). Bloklu görev yok.

## 1. Karar: kromatikFx ayrı fx (kesilmez)
`rgbKaydirFx` = tüm kareye uygulanan **yönlü** (açı) kırmızı/mavi kayması. `kromatikFx` = **radyal** mercek sapması: merkezden
uzaklıkla artan, merkez x/y ayarlı. Görünüm ve kullanım farklı (merkez temiz, kenar renkli saçaklı; el/yüz takip eden merkez).
r181'de hazır `tsl/display/ChromaticAberrationNode.js` (`chromaticAberration(node, strength, center, scale)`, `ls` ile doğrulandı) var,
maliyet ~1 küçük dosya. rgbKaydirFx'e dokunulmaz; kromatikFx açıklamasında "yönlü kayma için RGB kaydır" ipucu. Kesmek 1 fx kazandırır,
iki ayrı Kütüphane girdisinden doğan karışıklık yok sayılır; dosya/bütçe etkisi önemsiz → tut.

## 2. fx tablosu
Sayılar `config.js`'te; param anahtarları Türkçe-ASCII, hepsi `bindable` (sinyale bağlanır) aksi belirtilmedikçe. Siyah sınıfı: tablo "S".
Genel ilke: gürültü/titreme **toplamaz**, ofset ve kazanç olarak çarpar (siyah girdi → siyah, `zero`); gerçekten ışık yayan tek sınıf bulanıklık (`halo`).

| fx (order) | Kaynak, lisans | S | Ana parametreler | Notlar |
|---|---|---|---|---|
| crtFx (300) | kendi TSL, Lottes/Timothy CRT ilkeleri (yayımlanmış matematik, kod alınmaz) | zero | scanline (şiddet), sayi (çizgi sayısı), maske (yok/aperture/slot; şiddet), egrilik, kose (yuvarlak köşe) | eğrilik dışı = siyah; mask/scanline çarpar |
| vhsFx (301) | kendi TSL; sinyal-bozulma fikri | zero | izKayma (satır kayması), renkTasma (chroma blur), takip (tracking bandı, hız), gurultu (çarpan) | `env.time`; çarpan gürültü |
| glitchFx (302) | keijiro/Kino Digital+Analog Glitch (Unlicense; başlık satırı) uyarlanır | zero | blok (şiddet), blokBoyu, analog (titreme), renkAyrim, tohum/hiz | tetik `bindable` (ses/LFO) |
| kotuTvFx (303) | Vidvox ISF-Files "Bad TV" (MIT repo; **dosya başlığı doğrulanacak**) | zero | bozulma, ince/kalin, yatayKayma, dik kayma, statik (çarpan) | Başlıkta CREDIT/Shadertoy/Felix Turner-dışı lisans satırı varsa kesilir → kendi kodla yazılır (ilham). Ashima simplex kullanılıyorsa MIT, THIRD_PARTY'ye eklenir |
| aynaFx (310) | kendi TSL (UV katla) | zero | mod (yatay/dikey/dörtlü), merkezX, merkezY, kenar | ofsetli ayna ekseni |
| kaleydoskopFx (311) | kendi TSL (kutupsal katlama) | zero | dilim (segment sayısı), donme (derece), merkezX/Y, yakinlik | dilim tamsayı |
| dalgaFx (312) | kendi TSL (radyal sinüs yer değiştirme) | zero | genlik, frekans, hiz, merkezX/Y, sonum | `env.time` |
| sokDalgasiFx (313) | kendi TSL (halka sönümlü yer değiştirme, tek ya da döngülü halka) | zero | yaricap (0..1, **sinyale bağlanır**: tetik/LFO ile genişler), kalinlik, guc, merkezX/Y | yarıçapı sinyal sürer; zamanı kendisi yürütmez |
| dilimFx (320) | constraint-systems/sift (MIT; yalnız fikir, kod TSL'de yeniden) | zero | sayi (N şerit), kayma (şerit başına), yon (yatay/dikey), tohum, hiz | şerit hash'iyle kayma; `kayma` bağlanır |
| lensBozulmaFx (321) | kendi TSL (Brown-Conrady k1/k2, fısheye) | zero | k1 (varil/yastık), k2, zoom, merkezX/Y | uzak UV = siyah, zoom kenarı kapatır |
| kromatikFx (322) | three r181 `ChromaticAberrationNode.js` (MIT, mevcut) | zero | guc, merkezX/Y, olcek | radyal; yönlü için rgbKaydirFx |
| bulaniklikFx (323) | three r181 `hashBlur.js` / `boxBlur.js` (MIT, mevcut; `GaussianBlurNode.js` da var) | halo | miktar, kalite (tekrar) | derleme gerektiriyorsa (sigma sayı) kendi tek geçişli N-tap (aşağı) |
| yonBulaniklikFx (324) | r181 `GaussianBlurNode.js` direction düğümü ya da kendi 1B N-tap | halo | miktar, aci, ornek | **doğrulanacak:** `directionNode` uniform ile derlemesiz değişir mi; `sigma` sabit sayı. Aksi halde kendi tek geçiş 1B örnekleme |

`ls three/examples/jsm/tsl/display`: AfterImage, Anamorphic, Bleach, Bloom, ChromaticAberration, Denoise, DotScreen, FXAA, Film, GaussianBlur,
Lensflare, Lut3D, MotionBlur, Outline, RGBShift, Sepia, Sobel, boxBlur, hashBlur… (r181). Lens/glitch/CRT/ayna için hazır düğüm **yok**, kendi TSL.
Bulanıklık çok geçişli düğüm (GaussianBlur) fx zincirinde `bloomFx` emsaliyle çalışır mı → `lab/` kısa deneme (aşağı, L1).
UV örneği kalıbı: `input.sample(uvNode)` (pikselFx emsali); dışarı UV = **siyah** (`select`, kenar yinelemesi yok, `zero` korunur).

## 3. Yüz koruma / geometri riski değerlendirmesi (ADR-0030 §3, E161)
- Güvenlik bileşimi (yüz elipsi + karartma) **fx zincirinden sonra** ve çıktı koordinatında çalışır, yüz elipsi izlenen yüzün gerçek konumundadır;
  fx çıktısındaki içerik ne kadar kopyalansın/çevrilsin elips aynı yerde kalır. "Yüz maskesinin aynayla kopyalanması" **olmaz**: maske fx girdisinde yoktur.
- Risk 1 (kabul, kapsamlı): geometri fx'i parlak içeriği elips üstüne getirebilir (ayna/kaleydoskop/lens/şok dalgası). Zincir sonu [0,1] kıskacı +
  güvenlik bileşimi `dim` kısması bunu karşılar; yeni kod yok. Bunu E161'in mevcut "elips içine ışık eklemez" testi kanıtlar; **uç parametre**
  (ör. kaleydoskop dilim=24, ayna dörtlü) sınamaya girer.
- Risk 2 (yeni): kaleydoskop/ayna parlak gövdeyi ekranda **çoğaltır**: yüzün ayna kopyası elips dışında parlak yüz görüntüsü oluşturur. Bu göz güvenliği değil
  (elips gerçek yüzü korur), kullanıcıya şeffaf: Inspector açıklamasında tek satır not. Kabul, ADR gerekmez.
- Risk 3: bulanıklık/yönBulanıklık `halo`: gövde dışına ışık taşırır; `blackFloor` çıkarılır (fxProtect), E161 kıskacı ışığı elipste keser.
- Risk 4: `dilimFx`/`glitchFx` hızlı titreme/flaş: ışık şiddeti sıçraması (fotosensitif). `glitchFx`/`dilimFx` `hiz` üst sınırı config'te (≤ 12 Hz;
  "flaş hızı" kullanıcı kontrolüne). Beyaz tam-kare flaş üretilmez (kazanç ≤ 1, girdi tavanı).

## 4. Görevler (3 paralel `operator-author`, her biri ~40 araç çağrısı; dosyalar yalnız kendi klasörleri)
Her fx: `src/operators/<id>/{index.js,config.js,thumb.svg}` (F13a kalıbı: vinyetFx; `fx:{black}`, `category`, `order`, `bindable`).
`defineFx.js` yardımcısı **yok** (F13a'da açılmadı; her fx kendi dosyasında, paylaşılan kod dosyası açılmaz).
- **G1 Retro (300–309):** crtFx, vhsFx, glitchFx, kotuTvFx. Kaynak başlığı kontrolü (Kino, Bad TV) bu agentta; Bad TV başlığı 3 araç çağrısında doğrulanamazsa kendi koduyla yaz.
- **G2 Geometri (310–319):** aynaFx, kaleydoskopFx, dalgaFx, sokDalgasiFx. UV fonksiyonları ortak formül: dışarı=siyah.
- **G3 Karma (320–329):** dilimFx, lensBozulmaFx, kromatikFx, bulaniklikFx, yonBulaniklikFx (kromatik/bulanıklık ince sarmalayıcı; L1 spike'ı önce).
**Çakışma önleme:** agent **yalnız** kendi `src/operators/<id>/` klasörlerini yazar. `registry.js` glob'la toplar (kayıt satırı yok). Şunlara agent **dokunmaz**:
`studio/THIRD_PARTY.md`, `docs/libraries/CATALOG.md`, `test/e2e/e2e.config.js` (`extremeOverride`), `docs/ROADMAP.md`, `package.json`. Agent bitirirken raporuna
"KAYIT BLOĞU" ekler: (a) THIRD_PARTY satırı (kopyalanmış/uyarlanmışsa), (b) CATALOG "F13 efekt referansları" satırı, (c) `extremeOverride` önerisi (varsa). **Ana oturum**
üç raporu toplayıp bu dosyaları tek commit'te işler. `order` aralıkları ayrık (yukarıda), `id`'ler farklı; git çakışması yok. Thumb: her fx klasöründe elle yazılmış `thumb.svg` (F13a emsali).

Sıralı ön görev: **L1 (ana oturum veya `studio-dev`, ≤15 çağrı, G3'ten önce):** `lab/` altında r181 `gaussianBlur`/`hashBlur`/`chromaticAberration` fx zincirinde çalışıyor mu, parametre değişimi derlemesiz mi (doğrulanacak).
Sonuç G3 görevini şekillendirir; G1/G2 L1'den bağımsız, hemen başlar.
Kapanış (ana oturum): THIRD_PARTY/CATALOG satırları → birim + e2e → ROADMAP işareti → sürüm 0.14.0 → `npm run paketle` (hafıza: paketli uygulama güncelliği; Mac).

## 5. Kabul kriterleri ve test planı
Yeni test dosyası yok (ADR-0033 §6). Birim: `test/unit/operators-contract.test.js` registry'deki her manifesti kendiliğinden kapsar (id listesi yok).
| K | Kriter (ölçülebilir) | Test |
|---|---|---|
| K1 | 13 yeni manifest `registryErrors` boş, id=klasör, `kind:'fx'`, `fx.black ∈ {zero,halo,lifts}`, category `Retro/Glitch`\|`Geometri`, `mix` ayrılmış, tüm parametre `bindable`'lar `min/max/default` taşır | `operators-contract` (parametrik) |
| K2 | Her fx `create→build→setParams(uç değer)→dispose` atmaz; uç `setParams` derleme tetiklemez (uniform; `bulaniklikFx`/`yonBulaniklikFx` istisna ise kurala yazılı) | `operators-contract` |
| K3 | Tüm siyah girdide her fx, varsayılan ve uç parametrelerde çıktı tam `(0,0,0)` (zero/lifts/halo sınıfına göre), ADR-0030 | `fx.spec.js` "boş sahne + fx dilimi" (tüm fx dilimleri, `maxActive`=6 → toplam 30 fx ≈ 5 dilim) |
| K4 | E161: elips çekirdeğinde fx açık/kapalı fark ≤ 2/255 ve elips içine ışık eklenmez; kaleydoskop/ayna/lens/şok dalgası uç parametreleriyle dahil | `fx.spec.js` E161 (parametrik, ek test yok) |
| K5 | fx açık: önizleme–projektör hücre farkı ≤ 2/255 (K191) | `fx.spec.js` K191 |
| K6 | fx etkinken 1280×720 kare maliyeti ≤ `fxMsBudget` 4 ms/fx, fps ≥ 55 (K199, headless; **gerçek GPU ms ölçülmedi**, Windows ayrı) | `fx.spec.js` K199 |
| K7 | Pozitif kontrol: her yeni fx smallBright'ı değiştirir (çıktı farkı > 1/255); uç parametre nesneyi yutarsa `extremeOverride` | `fx.spec.js` (ana oturum `extremeOverride` ekler) |
| K8 | `dilimFx.kayma`, `sokDalgasiFx.yaricap`, `glitchFx` tetik: LFO bağlanınca ≥ 4 ayrı çıktı (K182/K185) | `fx.spec.js` LFO testi (`config.fx.lfo`) |
**e2e bütçesi (ADR-0031, ≤ 45 Chromium):** fx.spec.js testleri fx sayısıyla **büyümez**; fx'ler dilimlerle tek testte dolaşılır (şimdi 17 fx = 3 dilim,
yeni toplam 30 fx = 5 dilim). Test sayısı 45/45 kalır, süre artar (tahmin +30–60 sn). Süre kabul edilmezse yeni fx'ler sınama dilimine
**yarım yarım** (uç parametre yalnız birinci geçişte) birleştirilir; test sayısı artırılmaz, yeni spec açılmaz.
Elle (otomatik değil): görsel beğeni (CRT/VHS/glitch görünümü), gerçek kamera ile ayna/kaleydoskop, projektörde flaş hızı, Windows/RTX 5070 ms ölçümü → "kullanıcı kontrolü".
Thumb adımı: `scripts/thumbs.mjs` render'ı iskelet (TODO, F13a'da çalışan sürüm açılmadı, hiç `thumb.webp` yok) → **bu fazda kapsam dışı** (çekirdek değil, ADR-0026);
her fx `thumb.svg` ile Kütüphane'de görünür. Çalışan sürüm "Sonra"ya, ROADMAP'e not.

## 6. Kütüphane adayları (ADR-0012)
three r181 hazır: ChromaticAberrationNode, hashBlur, boxBlur, GaussianBlurNode (→ L1 spike). keijiro/Kino (Unlicense) glitch referansı: kod okunur, TSL'de yeniden yazılır (lib-scout gerekmez).
Vidvox ISF-Files Bad TV (MIT repo, dosya başı kontrolü G1'de). sift (MIT, CATALOG'ta kayıtlı). CRT/VHS/lens için yaygın kütüphane **yok/kullanılmaz** (Shadertoy türevleri CC BY-NC-SA → ilham); kendi TSL.
Yeni `lab/` denemesi yalnız L1.

## 7. Yeni ADR gerekmez
Kaynak/lisans ADR-0033'te; fx türü, siyah sınıfı, kıskaç ADR-0030'da; test ADR-0031'de. Geometri fx'leri mevcut güvenlik sırasını (fx → güvenlik bileşimi) değiştirmez.
Kullanıcıya sorulacak: yok (Bad TV kodu kesilirse kendi koduyla yazılır). "Sonra": thumb.webp render'ı, ISF içe aktarma.
