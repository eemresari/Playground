# 0045: Kamera maskesi kalitesi ve canlı maske ayarları

- **Durum:** Önerildi
- **Tarih:** 2026-12-17
- **İlgili:** ADR-0021 §2 (maske sözleşmesi; bu ADR genişletir), ADR-0023 (kurulum ayarı), ADR-0024 (vision worker), ADR-0026

## Bağlam

Emre'nin canlı kamera denemesi (2026-12-17): beden sınırları titrek, basamaklı ve düşük kaliteli. Eşik gibi ayarları
değiştirmek de mümkün değil. Kodda bulunanlar:

1. **Ayarlar uygulanmıyor.** Kurulum şemasında (ADR-0023) `segmentation { maskLo, maskHi, emaAlpha, brightness, contrast, crop }`
   var ama çalışma anında hiçbiri okunmuyor: eşik `config.mask.lo/hi`'den, parlaklık/kontrast/kırpma worker'a açılışta
   `config`'ten gidiyor. Vision → Maske Inspector'ında yalnız "Yumuşatma" (`emaAlpha`) yazılabilir, eşik salt okunur.
2. **Kenar kaba.** `selfie_segmenter` 256×256 güven haritası üretir. Bu harita kamera boyutuna (1280×720) büyütülür.
   Kenar, kişinin görüntüdeki gerçek sınırını izlemez: yumuşak ve basamaklı bir leke olarak kalır, hareket ettikçe şekil değiştirir.
3. **Zaman yumuşatması sabit.** `mask.js` her pikselde aynı EMA'yı (α = 0,6) uygular. Kenardaki küçük kare kare
   gürültü geçer (titreme). α düşürülünce de hareket gecikir. İkisi aynı anda çözülemiyor.
4. (Bağımsız düzeltme, v0.37.2 çalışma ağacında) Kişi kare kırpmaya sığmayınca kırpma her karede açılıp kapanıyordu.

Kısıt: canlı gösteride 30 Hz kamera, ana iş parçacığı serbest kalmalı (ADR-0024). Maske tüm operatörlerin,
uzaklık alanının ve yüz korumanın girdisi olduğu için iyileştirme platformda yapılmalı, operatör başına değil.

## Seçenekler

### 1. Kenarı görüntüye oturtma

**A. Hızlı guided filter (He ve Sun, 2015), worker'da, CPU.** Kılavuz, kamera karesinin gri tonu. Katsayılar düşük çözünürlükte
(kılavuzun 1/4'ü) kutu filtreleriyle hesaplanır, çift doğrusal büyütülür. Çıktı `q = a·I + b`, rafine çözünürlükte üretilir.
- Artı: Maske kenarı görüntüdeki gerçek sınıra yapışır. Bilinen ve basit bir yöntem (O(N), birkaç kutu filtresi), yeni bağımlılık yok.
  Maske ana iş parçacığına zaten rafine edilmiş olarak gelir. Uzaklık alanı, tüm operatörler ve yüz koruma bir şey değişmeden
  iyileşir. Çıktı çözünürlüğü (ör. 640×360) bugünkü 1280×720 Float32 aktarımından 4 kat küçük, ana iş parçacığındaki EMA da ucuzlar.
- Eksi: Worker'da kare başına ek iş: kılavuzu küçültüp okumak + filtre, tahmini 2–4 ms (ölçülecek). Arka plan kişiyle
  aynı renkteyse kenar yine model kenarına düşer.

**B. Aynı filtre GPU'da (TSL), maske dokusu örneklenirken.**
- Artı: Tam çözünürlükte, CPU maliyeti yok.
- Eksi: Kamera dokusu her beden görünümüne bağlanmalı. Uzaklık alanı (CPU) rafine edilmemiş maskeden hesaplanır, kenarlar
  tutarsız kalır. Her `bodyAt` örneklemesi pahalılaşır (gommage, neonGlitch vb. kenarı çok kez örnekler).

**C. Daha iyi model (selfie_multiclass).** Kullanıcı kararıyla Sonra. A ile birlikte de çalışır.

### 2. Zaman yumuşatması

**A. Piksel başına uyarlamalı EMA.** `d = |yeni − eski|`. α = `alphaMin + (1 − alphaMin) · smoothstep(d0, d1, d)`.
Küçük fark (kenar gürültüsü) güçlü yumuşatılır, büyük fark (hareket) hemen izlenir. 1€ filtresinin maske karşılığı.
- Artı: Bir satırlık değişiklik, ucuz. Titreme gider, gecikme gelmez. `emaAlpha` anlamını korur ("en düşük α").
- Eksi: d0/d1 için iki yeni sayı, gerçek kamerayla ayarlanmalı.

**B. Sabit EMA'yı korumak, yalnız kullanıcıya açmak.** Bugünkü takas sürer.

### 3. Canlı ayarlar

**A. Vision → Maske Inspector'ına yazılabilir ayarlar; kaynak kurulum ayarı (ADR-0023).**
Eşik ve kenar sertliği (`maskLo/maskHi`'ye çevrilir), yumuşatma, parlaklık, kontrast, kırpma aç/kapa, kenar oturtma aç/kapa.
Değişiklik anında uygulanır: eşik GPU uniform'u, yumuşatma `Mask`, diğerleri worker'a `segConfig` mesajı. Kurulum dosyasına
yazılır, açılışta okunur, kurulum dışa/içe aktarmasıyla taşınır. Mevcut Inspector denetimleri kullanılır, yeni ekran yok.
- Artı: Şema zaten var. Ayar makineye ve mekâna bağlıdır (ışık, kamera), projeye değil. Bu yüzden kurulum doğru yer.
- Eksi: `emaAlpha` bugün Vision görünüm durumunda saklanıyor. Kuruluma taşınması gerekiyor (eski değer bir kez okunur).

**B. Proje dosyasında saklamak.** Eksi: aynı mekânda her projede yeniden ayar. Reddedildi.

## Karar

**1A + 2A + 3A.** Maske hattı şu hale gelir: model → kırpmadan yerleştirme → **guided filter (worker)** → aktarım →
**uyarlamalı EMA (ana)** → eşik `smoothstep(maskLo, maskHi)` (GPU). Kenar oturtma, maske platform katmanında kalır ve
hiçbir operatör kapatamaz. Kullanıcı yalnızca Inspector'dan açıp kapatabilir. Yüz koruma da bu maskeyi kullandığı için
güvenlik kuralı değişmez. Ayarların kaynağı kurulum ayarıdır. `config`'teki sayılar varsayılan ve sınırdır
(`config.mask.refine`, `config.mask.adaptive`, `config.ui...mask` aralıkları).

## Sonuçlar

- Etkilenen dosyalar: `core/inputs/{segmenter,workerCore,vision,mask}.js`, yeni saf `core/inputs/guidedFilter.js`,
  `core/render/body.js` (eşik uniform'una yazma), `core/calib/setup.js` (alanlar: `refine`, alanlar korunur, sürüm 1 kalır),
  `ui/vision-model.js`, `ui/vision-panel-model.js`, `ui/panels/vision-inspector.js`, `main.js`, `config.js`.
- Maske çözünürlüğü kamera boyutu yerine rafine çözünürlük olur (genişlik `config.mask.refine.width`). Maske texel ölçüsü
  değişir. Ölçeklenen kenar örneklemeleri ve F2 baseline'ı kontrol edilir. Sentetik maske (`testSize`) değişmez, baseline etkilenmemeli.
- Worker protokolüne `{ type: 'segConfig', ... }` eklenir. Kılavuz için worker'ın bitmap'i küçültüp okuması gerekir
  (`OffscreenCanvas` + `getImageData`).
- Doğrulanacaklar: (a) worker'da guided filter süresi ≤ 4 ms (M1/M-serisi, 30 Hz); (b) d0/d1 ve guided filter yarıçapı/ε için
  varsayılanlar gerçek kamerayla (Emre) seçilir; (c) kenar oturtma, beden ışığı ve yüz korumada görünür artefakt üretmiyor
  (saç, kol-gövde arası boşluk).
- Model seçeneği (selfie_multiclass) Sonra listesine girer.
