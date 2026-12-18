# 0046: Yüzey projection mapping: yüzey modeli, render yeri ve geriye uyum

- **Durum:** Kabul (Emre, 2026-12-19)
- **Tarih:** 2026-12-19
- **İlgili:** ADR-0006 (yüz koruma, saf siyah), ADR-0017 (graph modeli, komutlar, geri al, dosya sürümü), ADR-0018 (operatör sözleşmesi, `ctx.space`),
  ADR-0021 (beden katmanı, postfx), ADR-0022 (yüz koruma kaynağı), ADR-0023 (kalibrasyon; bu ADR dokunmaz), ADR-0030 (fx §3 konum),
  ADR-0036 (otomatik kayıt), ADR-0042 (fx hedefi + efekt katmanı; ayrı mekanizma, birlikte çalışır), ADR-0026 (Emre'nin açık isteği),
  ADR-0011/0035 (tasarım), ADR-0012 (kütüphane), `docs/phases/F20-plan.md`

## Bağlam

Emre (2026-12-19): "Yüzeylere kendi efektlerimizi ekleyebilelim, her biri ayrı projeksiyon çıktısıymış gibi." Kararları: **tek projektör**
(tek çıktı penceresinde birden çok yüzey); ilk kapıda hizalama aracı **köşe (corner pin) + çokgen maske**; mesh/ızgara warp sonraki kapı.
VISION.md:14 "Projection mapping: yüzeyler (corner pin, mesh warp, maske çizimi)" der; ROADMAP "Sonra" listesindeki "yüzey mapping" çekirdeğe alınır.

Koddaki durum (v0.38.0):
- Program sahnesi tek `program.target` (HalfFloat, çıktı en-boyunda) → postfx (beden) → tüm-çıktı fx → desen → `safety.render` (yüz koruma + karartma,
  projektöre ve önizlemeye). ADR-0042 katmanları (`fxLayers.js`) aynı hedefe screen blend ile bileşilir; bu desen yüzeyler için de kullanılabilir.
- Düğüm şeması `strictObject { id, type, kind, name, enabled, params, targets? }`; `params` yalnız bool/string/number. Proje dosyası kök `strictObject`,
  sürüm 2 (`assets`), `migrations` tablosu hazır.
- `core/calib/homography.js` saf 3x3 homografi çözücüsü (`solveHomography` DLT + Hartley, `applyH`, `invert`) kalibrasyonda kullanılıyor.
- Operatörler konumlarını `ctx.space.outAspect()` ve `frame.outAspect` ile çıktı en-boyuna göre hesaplar (örn. reaksiyonDifuzyon).
- `antialias: false` (renderer.js): program hedefi MSAA'sız.

## Seçenekler

### A. Yüzey = proje düzeyinde liste + nesnede `surface` alanı; yüzey başına içerik hedefi, homografi ile bükülerek program hedefine bileşilir
- Artı: "her yüzey bir mini projektör" modeli birebir (kendi sahne, hedef, fx zinciri, en-boy); ADR-0042 katman altyapısı (sahne taşıma, screen bileşim,
  tembel kurulum) yeniden kullanılır; yüz koruma ve zemin zaten en sonda; yüzey yokken çıktı bayt bayt aynı. Mesh warp sonradan aynı ağın köşe
  sayısını artırarak eklenir.
- Eksi: yüzey başına HalfFloat hedef + geçiş; operatörlere yüzey başına `outAspect` gerekir; şema/komut/UI yüzeyi genişler.

### B. Her yüzeyi bir graph düğümü (`kind: 'surface'`) yapmak
- Eksi: `params` yalnız sayı/metin/bool; köşe ve maske noktası listesi taşıyamaz; "nesne hangi yüzeyde" için bağlantı türü gerekir; sinyal bağlama
  gereksiz (köşeler canlı kullanım değil kurulum verisidir). **Reddedildi.**

### C. Çıktıyı yüzeye göre kırpıp tek program hedefinde çizmek (kamera/viewport ile)
- Eksi: köşe bükme (perspektif) yapılamaz; yüzey başına bağımsız efekt zinciri yok. **Reddedildi.**

### D. Yüzey ayarını kurulum verisine (ADR-0023) koymak
- Eksi: yüzey içeriği (hangi nesne hangi yüzeyde) projeye aittir; köşeler aynı proje farklı salonlarda farklı olabilir ama "hangi nesne nerede" proje
  verisidir. Kalibrasyon (kamera↔projektör) ile karışır. Salon farkı için sonraki adım "yüzey ön ayarı dışa/içe aktar" (Sonra). **Seçilmedi.**

## Karar

**A**, şu çerçevede:

1. **Veri modeli (proje dosyası sürüm 3).** Durum ve dosyaya kök dizi `surfaces: Surface[]` (sıra = liste sırası). Sürüm `2 → 3`, `migrations[2]`:
   `surfaces: []` ekler. Eski dosya aynen açılır (boş liste = bugünkü davranış); sürüm 3 dosyayı eski uygulama açamaz (`newer-version`; ADR-0030 §9 kabulü).
   ```
   Surface = { id: 's_xxxx', name, enabled, opacity: 0..1,
               corners: [x0,y0,x1,y1,x2,y2,x3,y3],   // çıktı uv (0..1, sol-üst orijin, y aşağı); sıra: sol-üst, sağ-üst, sağ-alt, sol-alt; aralık [-0.5, 1.5]
               mask: null | [u0,v0,...],               // içerik uv (0..1) çokgen, 3..16 nokta; null = tüm dikdörtgen
               aspect: 0 | 0.25..4,                    // içerik tuvali en-boyu; 0 = çıktı en-boyu
               quality: 0.25..1 }                      // içerik çözünürlüğü = program yüksekliği × quality (üst sınır config)
   ```
   Köşeler **çıktıya göre normalize** (çözünürlük/ekran bağımsız); düzlem sayı dizileri düz (`params` benzeri) olduğu için şema yalnız number dizileri alır.
   Geçerlilik (komutta ve dosya yüklemesinde, saf `core/graph/surfaces.js`): köşeler dışbükey ve alanı ≥ `surface.minArea`; maske basit çokgen (kendini kesmeyen,
   ≥ 3 nokta, tekrarsız); en çok `config.surface.maxSurfaces` (8) yüzey. Hata kodları: `surface-corners`, `surface-mask`, `surface-limit`, `surface-unknown`.
2. **Nesnenin yüzeyi.** `kind: 'object'` ve `kind: 'fx'` düğümüne isteğe bağlı `surface: string` (yüzey kimliği). **Alan yok = ana katman** (bugünkü program, "Tüm çıktı"):
   ayrı bir "tüm çıktı yüzeyi" kaydı yoktur, böylece migrasyon yalnız boş liste ekler. Kurallar: yüzey var olmalı (`surface-unknown`); **beden ışığı veren (`bodyLight`)
   nesne yüzeye atanamaz** (`surface-body`; kamera hizalı beden katmanı yalnız ana katmandadır; ADR-0042 §6 ile aynı gerekçe); yüzeyli fx `targets` taşıyamaz
   (`surface-targets`: nesne hedefli fx yüzey içinde Sonra); `node.setSurface` nesneyi yüzeye alırken o nesneyi her fx'in `targets`'ından aynı işlemde çıkarır
   (ADR-0042 §7 emsali: boşalırsa fx atıl kalır, tüm çıktıya dönmez).
3. **Komutlar** (hepsi tek geri al adımı; ADR-0017): `surface.add` (varsayılan köşeler ortada 0,5×0,5 dikdörtgen), `surface.remove` (o yüzeydeki nesne ve fx'ler ana
   katmana döner, aynı adım), `surface.update { id, patch }` (köşe sürüklemesi `coalesceKey` ile birleşir; ADR-0040 emsali), `surface.reorder`, `node.setSurface { id, surface | null }`,
   `node.add`'e isteğe bağlı `surface`. Kopyala/yapıştır (ADR-0043): aynı projede `surface` korunur, projede yoksa düşer.
4. **Render yeri** (ADR-0030 §3 ve ADR-0042 §3 sırasının genişlemesi):
   program tabanı (ana katman nesneleri + gövde quad'ı) → hedefli fx katmanları (ADR-0042) → postfx (beden) → **yüzey bileşimi** → tüm-çıktı fx → kalibrasyon deseni → **güvenlik bileşimi (yüz koruma, karartma)**.
   Her etkin yüzey: (a) kendi `Scene` + ortografik kamera (dikey [-1,1], yatay [-a,a], a = yüzey en-boyu ya da çıktı en-boyu) ve kendi HalfFloat hedefi (siyaha temizlenir);
   (b) yüzeyli fx'ler `state.order` sırasıyla o hedefte `createFx` zinciri (kendi ara hedef çifti; yüzeyde fx yoksa hiç yaratılmaz); (c) **bükme**: içerik hedefi, köşeleri
   `solveHomography(birim kare → corners)` ile çıktıya eşlenen bir ağ üzerinden `program.target`'a **screen** bileşimle (`src + dst·(1−src)`, src ∈ [0,1] kıskaçlı; ADR-0042 §3'ün aynı formülü)
   yazılır. Perspektif doğruluğu için ağ köşeleri homojen koordinatla (`clip = (2X−W, W−2Y, 0, W)`, `H·(u,v,1) = (X,Y,W)`) verilir ve içerik uv'si GPU'nun perspektif-düzeltmeli
   ara değeriyle örneklenir; maske çokgeni CPU'da üçgenlenir (three çekirdeği `ShapeUtils.triangulateShape`, kütüphane eklenmez). Ağ yöntemi E1 lab ölçümüyle doğrulanır; olmazsa yedek:
   tam ekran dörtgende parça gölgelendiricide `H⁻¹` ve maske dokusu (karar bu ADR'nin Sonuçlar'ında not edilir, ADR değişmez).
   - **Tüm-çıktı fx yüzeyleri de işler** (yüzey bileşimi ondan önce): "çıktı efekti" gerçekten çıktının tamamıdır; beden postfx'i yalnız ana katmanı işler (yüzey bileşimi ondan sonra).
   - **Katmanlar toplamsaldır** (ışık modeli): ana katman ve yüzeyler üst üste biniyorsa ışıklar toplanır (ADR-0042 §3 "ışıklar toplanır" kararıyla aynı); yüzey sırası görsel sonucu değiştirmez
     (liste sırası yalnız Sahne listesi ve ileride "opak" kipi içindir).
   - **Yüzey yokken** (`surfaces` boş ya da hepsi `enabled: false`) hiçbir hedef/geçiş kurulmaz; çıktı bayt bayt aynıdır (ADR-0042 §3 emsali).
5. **Yüz koruma ve zemin (ADR-0006, değişmez).** `safety.js`, `output.js`, `postfx.js` dokunulmaz. Yüzey bileşimi `program.target`'a yazar, güvenlik bileşimi ondan SONRA okur:
   yüz elipsi (projektör uzayında) ve karartma bükülmüş yüzey piksellerini de kısar/siyaha çeker. Yüzey hedefi saf siyaha temizlenir, ağ dışında src = 0 olduğundan zemin saf siyah kalır;
   `opacity` yalnız azaltır, `[0,1]` kıskacı ışığı artıramaz. Hiçbir yüzey alanı yüz korumayı kapatamaz; yüzey kaydı `face`/`safety` alanına erişemez.
6. **Operatör bağlamı.** Yüzeydeki nesnenin `ctx.space.outAspect()` ve `frame.outAspect`'i **o yüzeyin en-boyudur** (köprü düğüm başına verir). Operatör kodu değişmez; sim
   nesneleri (el/beden etkileşimi) çıktı uzayında çalıştığı için yüzeyde **etkileşimsiz** sayılır (kabul; beden/el yüzey içeriğine eşlenmez, Sonra).
7. **Maliyet ve tavan** (`config.surface`): `maxSurfaces: 8`, `maxFxPerSurface: 4`, `maxSurfaceRings: 8` (tüm yüzeylerde toplam halka), `maxContentHeight: 2160`, `maxMaskPoints: 16`.
   Aşım: komut reddi (`surface-limit`) ya da atlama (`stats().surfaces.skippedFx`). Yüzey başına +1 HalfFloat hedef + sahne geçişi + bileşim ağı (nesne çizimi ana
   sahneden taşındığı için net 0). Sayılar E1 lab ölçümüyle (1080p/4K, 4 yüzey) kesinleşir; ölçüm tavanı karşılamazsa `maxSurfaces` düşer, ADR değişmez.
8. **Test deseni** (yüzey hizalama): oturum durumu (projeye/undo'ya/ayara yazılmaz, `r.surfaces.testPattern(id | 'all' | null)`); yüzey içeriğinin üstüne ızgara + köşe renkli işaretleri çizilir
   (yüz kısması ve karartma yine en sonda). Operatöre açılmaz.
9. **Kapsam dışı (Sonra):** mesh/ızgara warp (aynı ağın iç köşelerle genişlemesi), yumuşak kenar karıştırma (iki yüzey arası), çok projektör/çok pencere, yüzeye beden efekti,
   yüzeye bağlı kamera/beden etkileşimi, yüzey ön ayarı dışa/içe aktarma, projektör penceresinde doğrudan köşe sürükleme, yüzeyli fx'e nesne hedefi.

## Sonuçlar

- Kolaylaşan: her yüzeye kendi nesneleri ve efekt zinciri; köşe + maske ile fiziksel nesneye oturtma; aynı model sonra mesh warp'a açılır; eski projeler değişmeden açılır.
- Zorlaşan: bridge nesne gruplarını yüzey sahnelerine taşır (ADR-0042 katmanlarıyla aynı grup bir anda iki yerde olamaz: hedefli fx + yüzey birlikte yok, madde 2); render sırası uzar;
  operatör bağlamı düğüm başına değişir; şema/komut/UI yüzeyi genişler; eski sürüm dosyayı açamaz.
- Etkilenen: `core/graph/{schema,commands,rules,model,spec}.js` + yeni `core/graph/surfaces.js`, `core/project/migrate.js`, `core/render/{bridge,index}.js` + yeni
  `core/render/{surfaces,surfaceMath}.js`, `config.js` (`project.version 3`, `surface.*`), `testHooks.js`, `core/graph/clipboard.js` (küçük), UI: `ui/{outliner-model,dnd}.js`,
  `ui/panels/{scene,inspector,viewport}.js`, `ui/overlay`/`ui/edit` (köşe/maske tutamaçları, yüzey içeriği görünümü), `ui/shortcuts.js`. `electron/**`, `safety.js`, `output.js`, `postfx.js`, `fx.js` (yalnız kullanılır) dokunulmaz.
- Yeni bağımlılık yok (ADR-0012: homografi mevcut `core/calib/homography.js`, üçgenleme three çekirdeği).
- **Lab sonucu (F20 Y1, 2026-12-19, `studio/lab/surface/SONUC-F20.md`):** ağ yöntemi (`vertexNode` homojen klip, w hilesi) doğrulandı: uv hatası ≤ 0,0005, w = 1 kontrolünde 0,36;
  y çevirmesi sarımı terslediği için ağ materyali `DoubleSide`. Yedek (`H⁻¹` tam ekran) aynı doğrulukta ama 4K'da ~2 kat yavaş, yalnız yedek. **Maske CPU üçgenlemesi yerine sınır kutusu +
  parça gölgelendiricide çokgen SDF** ile çizilir (≤ 16 kenar, içbükey doğru, kenar yumuşatma dahil; tırtık hatası ort. 0,25 → 0,03-0,06); program hedefine MSAA eklenmez,
  maske şeması değişmez. Ölçüm (Mac headless, 4 yüzey × 3 nesne, medyan): 1080p 1,3-1,5 ms, 4K 2,6-4,8 ms. `config.surface.maxContentHeight = 1080`, `maxFxPerSurface = 2`.
  RTX 5070 ölçülmedi.
- **Uygulama notu (F20a1):** hata kodları ayrıntılıdır: `surface-corners-range|area|concave`, `surface-mask-points|range|self-intersect|area`, `surface-aspect|quality|opacity`,
  `surface-limit|unknown|body|targets`; alan eşikleri `config.surface.minAreaUv` / `minMaskAreaUv`. Yüzey silinince üstündeki fx `targets: []` (atıl) ile ana katmana döner
  (tüm çıktıya birden yayılmaz, sahne güvenliği); yüzeye atanmış nesne fx hedefi olamaz (`surface-targets`, dosyada onarılır).
- **Uygulama notu (F20a2):** kapalı (`enabled: false`) yüzeyin nesneleri ve fx'i **çizilmez** (köprü sahneye bağlı olmayan bir tutucuda park eder;
  ana katmana bükülmeden yayılmaz, sahne güvenliği); kaynak kurulmaz (`targets` 0). Yüzey bileşimi çıktısı `[0,1]` kıskaçlı. Yüzey içeriği v çevirmesiz örneklenir
  (lab parçasındaki `1 − v` üretim yolunda görüntüyü ters çeviriyordu; e2e K14 köşe renkleriyle doğrulandı).
- **Doğrulanacaklar (lab görevi Y1, kabul öncesi):** (a) `NodeMaterial.vertexNode`'un 4 bileşenli klip konumu verip ara değerin perspektif-düzeltmeli olması (kaynakta `vertexNode` var, davranış denenecek);
  (b) `ShapeUtils.triangulateShape` `three/webgpu` altında erişilebilir mi ve ≤ 16 noktalı dışbükey olmayan çokgende doğru mu; (c) **kenar kalitesi:** program hedefi MSAA'sız (`antialias: false`), bükülmüş kenarlar tırtıklı
  olabilir; seçenekler: yüzey ağında kenar mesafesi niteliğiyle yumuşatma, program hedefine `samples` (baseline etkisi ölçülür) ya da kabul; (d) per-düğüm `ctx.space.outAspect()` ile operatör çağrı yerleri
  (`outAspect()` 2 kullanım + `frame.outAspect` okuyanlar); (e) 4 yüzey × 3 nesne, 1080p ve 4K kare süresi/bellek (headless Mac; RTX 5070 ölçülmedi).
- **Açık soru (Emre):** yüzeyler arası örtüşmede toplamsal ışık yeterli mi, yoksa "üstteki örter" opak kipi gerekir mi (bu ADR: toplamsal, opak Sonra).
