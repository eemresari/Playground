# Stüdyo: arayüz yeniden tasarımı için brief

Bu belge Claude Design'a verilmek üzere yazıldı. Uygulamanın ne olduğunu, kimin nasıl kullandığını, içinde ne
bulunduğunu ve tasarımın uyması gereken kuralları anlatır. Görsel dil (renk, tipografi, düzen) **baştan serbesttir**;
yalnız "Değişmez kısıtlar" bölümündekiler bağlayıcıdır.

---

## 1. Uygulama nedir

**Stüdyo**, TouchDesigner ruhunda bir **yaratıcı teknoloji masaüstü uygulaması**. Projeksiyon, kamera, ses ve hareketle
çalışan görsel işleri tek yerde kurmayı, denemeyi ve **canlı çalmayı** sağlar.

Ana fikir: boş bir sahne açılır. İçine nesne (çizgi, şekil, metin, görsel, video, 3D model, ses görselleştirici)
eklenir, üstüne efekt zinciri kurulur, her sayısal parametre canlı bir **sinyale** (müziğin bas bandı, elin konumu,
kolun açıklığı, LFO) bağlanır. Sonuç ayrı bir pencerede **projektöre** gönderilir: bir insanın bedenine, duvara,
zemine ya da bir nesneye yansıtılır.

Dört kullanım alanı:

| Alan | Örnek |
|---|---|
| **Beden projeksiyonu** | Kamera kişiyi bulur, efekt bedenin üstüne oturur: beden ışıkla parçalanır (gommage), silüet parlar, hologram taraması geçer. |
| **Ses reaktif görseller** | Müzik visualizer'ı: mikrofon ya da müzik dosyası; dalga, spektrum, spektrogram, lissajous; efektler vuruşla tetiklenir. |
| **El ve beden etkileşimi** | Elin konumu bir parametreyi sürer, parmak kıstırması tetikler, kol açıklığı efektin şiddetini belirler. |
| **Projection mapping / enstalasyon** | Projektör kamera ile kalibre edilir, görüntü gerçek yüzeye hizalanır; ziyaretçiye tepki veren operatörsüz işler. |

Hedef duygu: **esneklik ve sürtünmesizlik.** Kafadaki görsel fikir birkaç dakikada sahneye dökülebilmeli.

## 2. Kim kullanır, nerede, nasıl

- **Tek kullanıcı:** yaratıcı teknolog, uygulamanın sahibi. Uzman; her gün, uzun oturumlarda kullanır. Yeni başlayan
  kullanıcı akışı öncelik değil, ama ekran yine de **temiz ve anlaşılır** olmalı ("sistem karıştı" şikâyeti var).
- **Ortam:** çoğunlukla **karanlık bir projektör odası** ya da sahne. Laptop ekranı ışık saçmamalı, göz yormamalı.
- **Donanım:** RGB webcam, mikrofon/ses kartı, tek projektör (ikinci ekran), laptop. İleride telefon kumanda.
- **Ekranlar:** laptop ekranı (çalışma alanı, en az 1440×900) + projektör (yalnız çıktı, tam ekran, arayüz yok).
- **Platform:** macOS (geliştirme) ve Windows + NVIDIA ekran kartı (sahne). Electron masaüstü uygulaması.
- **Dil:** arayüz tamamen **Türkçe**.
- **Klavye yoğun:** sık işlerin hepsi kısayolla yapılır; canlı gösteride fareye uzanmak istenmez.

## 3. Bir oturumdaki dört iş

Tasarım bu dört modu ayrı ayrı iyi desteklemeli. Aynı ekran olmak zorunda değiller.

1. **Kurulum / kalibrasyon** (oturum başında, 2–5 dk): kamera seç, projektörü (ikinci ekran) seç, ses girişini seç,
   kamera ile projektörü kalibre et (projektör nokta deseni yansıtır, kamera bulur), ince ayar, gecikme.
2. **Sahne kurma** (uzun, masa başı): nesne ve efekt ekle, parametreleri ayarla, sinyallere bağla, önizlemede dene,
   kaydet. Zamanın çoğu burada geçer.
3. **Canlı performans** (sahnede): paneller gizli, büyük önizleme, birkaç kritik parametre, **tek tuşla karartma**,
   durum göstergeleri (projektör bağlı mı, FPS, kamera/ses canlı mı). Hata pahalıdır; yanlış tıklama sahneyi bozmamalı.
4. **Yeni efekt üretme:** yeni efektleri Claude kodla yazar; kullanıcı uygulamada dener, kütüphaneden ekler. Arayüzde
   karşılığı: kütüphanede yeni öğenin görünmesi, içe aktarma raporu, efekt ayrıntısı (kaynak, lisans, maliyet).

### Proje türleri (giriş ekranında seçilir)

Tür kilit değildir, yalnız başlangıç önayarıdır. Her projede her şey kullanılabilir.

| Tür | Başlangıçta açılanlar |
|---|---|
| **Beden projeksiyonu** | Kamera + beden ayırma (segmentasyon), örnek beden efekti, kurulum sihirbazına kısa yol |
| **El ve görüntü** | Kamera + el izleme, örnek görüntü efekti |
| **Ses reaktif** | Ses girişi + ses görselleştirici, kamera kapalı |
| **Boş / karma** | Hiçbir şey |

## 4. Temel kavramlar (tasarımın görselleştirmesi gerekenler)

- **Sahne (graph):** projenin tek veri modeli. Sıralı bir düğüm listesi. Her düğüm bir **operatör** örneğidir.
- **Operatör türleri:**
  - **Nesne** (`object`): sahnede çizilen şey. Konumu, boyutu, dönüşü, opaklığı var; önizlemede sürüklenebilir.
  - **Çıktı efekti** (`fx`): tüm görüntüyü işleyen son işlem halkası (bloom, glitch, kaleydoskop…). Konumu yok,
    **sırası** önemli: zincirde önce gelen önce uygulanır. Her fx'in ortak "Karışım" (0–1) ayarı var.
  - **Beden efekti:** kameradaki kişinin maskesine oturan efekt (gommage, silüet parıltısı, hologram…). "Kaynak"
    seçicisi var: kamera bedeni ya da sahnedeki bir görsel.
  - **Sinyal** (`signal`): sayı üreten kaynak (Ses, El, Poz, LFO). Her birinin birkaç çıkışı var (aşağıda).
- **Parametre:** sayı (kaydırıcı), aç/kapa, renk, seçim listesi, metin, dosya (görsel/video/model), düğüm başvurusu.
  Parametreler **temel** (5–8 anlaşılır ayar) ve **gelişmiş** olarak gruplanır.
- **Bağlama ("+ Bağla"):** bir sayı parametresini bir sinyal çıkışına bağlamak. Bağın ayarları: **sinyal**, **aralık**
  (min–max eşleme), **yumuşatma**, **eğri**, **ters çevir**. Bağlı parametre görsel olarak belli olmalı (canlı değer,
  hangi sinyale bağlı olduğu). Bağ kaldırılabilir.
- **Tetikle / Sıfırla:** bazı nesne ve efektler tek seferlik tetiklenir (ör. gommage dağılması), sıfırlanır.
- **Önizleme görünümleri:** aynı sahneyi farklı bakışlarla gösterir (aşağıda §6.4).
- **Vision katmanları:** kamera görüntü işleme hattının ara sonuçları: kamera, kırpma, maske, kenar alanı, iskelet,
  el noktaları, yüz koruma bölgesi.
- **Yüz koruma:** kişinin yüzü algılanır, o elips bölgede projektör ışığı kısılır (göz güvenliği). **Kapatılamaz.**
- **Karartma:** projektör çıktısını anında tamamen siyaha çeker (tek tuş `B`). Sahne güvenliği.
- **Varlıklar:** kullanıcının içe aktardığı görsel, video, 3D model dosyaları. Eksik varlık projeyi bozmaz; yer
  tutucu ve uyarı gösterilir.

### Sinyal çıkışları

| Sinyal | Çıkışlar |
|---|---|
| **Ses** (mikrofon ya da dosya) | seviye, bas, orta, tiz, vuruş, tempo (BPM) |
| **El** (kamera) | elin konumu (x, y), parmak kıstırması, el açıklığı, görünen el sayısı |
| **Poz** (kamera) | seçilen eklemin konumu, kol açıklığı, gövde eğimi (−1…1) |
| **LFO** | sinüs / üçgen / kare / testere ile 0–1 arası salınım |

## 5. İçerik envanteri (kütüphane)

Şu an ~55 operatör var ve büyüyor (simülasyon, parçacık, fizik eklenecek). Kütüphane **100+ öğeye** ölçeklenmeli.
Her öğenin adı, kısa açıklaması, kategorisi, küçük önizleme görseli (200×96) ve "ne ister" etiketi (kamera, beden,
ses, el, poz) var.

| Kategori | Öğeler |
|---|---|
| **Geometri** (nesne) | Çizgi, Şekil (dikdörtgen/elips), Metin, Görsel, Video, 3D model |
| **Visualizer** (nesne) | Ses görselleştirici (dalga, bar, daire, radyal), Spektrogram, Lissajous |
| **Beden efektleri** (kamera maskesine oturur) | Gommage (ışıkla dağılma), Silüet parıltısı, Neon glitch, Hologram, Siber tarama |
| **Işık** (fx) | Bloom |
| **Stilize** (fx) | ASCII, Dither, Halftone, Piksel, Posterize, Kenar (Sobel), Kuwahara (yağlı boya), Tarama (crosshatch), Vinyet |
| **Renk** (fx) | Renk ayarı, Gradyan harita, LUT görünüm, Termal |
| **Retro/Glitch** (fx) | CRT, VHS, Glitch, Kötü TV, Dilim, Kromatik sapma, RGB kaydır, Film gren |
| **Geometri** (fx) | Ayna, Kaleydoskop, Dalga, Şok dalgası, Lens bozulması, Bulanıklık, Yönlü bulanıklık |
| **Geri besleme** (fx) | İz, Zoom geri besleme, Kuyruklu yıldız, RGB iz, Slit-scan |
| **Sinyal** | Ses, El, Poz, LFO |
| **Simülasyon** (planlı) | Sıvı (el/beden itmeli), reaksiyon-difüzyon, sürü, parçacık alanı |

İçe aktarma (planlı ama tasarımda yer olmalı): kullanıcı dosyası (görsel/video/GLB) bugün var; ISF, Shadertoy, GLSL,
HTML/WebGL efekti ve TouchDesigner `.toe` parçaları ileride. İçe aktarma bir **rapor** üretir: dönüştürme adımları,
eşlenen ve uyarı veren girdiler, lisans.

## 6. Ekranlar ve bileşenler

Bugün olanlar "var", yol haritasında olanlar "planlı". Tasarım ikisini de kapsamalı; planlı olanlar için yer bırakmak
yeterli olabilir.

### 6.1 Giriş ekranı (var)
Açılışta ve `⌘N` ile. Dört proje türü (1–4 tuşlarıyla seçilir), seçilen türün önizlemesi ve "başlangıçta açılanlar"
kutuları (değiştirilince "karma" olur), birincil düğme "<Tür> başlat ↵", "Kaldığın yerden devam ⌘↵" (otomatik kayıt),
son projeler (en çok 8), "Aç…".

### 6.2 Çalışma alanı (ana ekran, var)
Bugünkü düzen (değiştirilebilir): solda ikon şeridi (Sahne, Kütüphane, Vision, Kurulum, Ayarlar), katlanır sol
paneller, ortada büyük önizleme, sağda tam boy Inspector, altta katlanır canlı sinyal şeridi, üstte projektör durum
çipi. İçerdiği bölümler:

- **Sahne listesi (Outliner):** düğümlerin sıralı listesi. Nesneler, efektler, sinyaller. Seç, yeniden adlandır (F2),
  sil, gizle/göster, **sürükleyerek sırala** (fx zincirinin sırası buradan değişir). Seçili düğüm Inspector'u doldurur.
- **Kütüphane:** arama, kategori çipleri, girdi çipleri (Beden / Ses / El / Benim), önizleme görselli kart ızgarası.
  Kartı sahneye ya da bedene sürükle-bırak; tıklayınca ayrıntı (kaynak, girdi, maliyet, lisans). Altta dosya bırakma
  alanı. Ayrıca tam ekran **kütüphane tarayıcısı** + içe aktarma raporu.
- **Önizleme:** sahnenin canlı görüntüsü. Altta ince araç çubuğu: görünüm seçici, ayna, kaynak (Kamera / Sahne),
  katman aç/kapa. Düzenle görünümünde nesneler sürüklenir, köşe tutamaçlarıyla boyutlandırılır.
- **Inspector:** seçili düğümün parametreleri, katlanır gruplar (temel / gelişmiş). Her sayı parametresinin yanında
  "+ Bağla". Bağlı parametrede canlı değer ve sinyal çipi. Tetikle / Sıfırla düğmeleri. Vision katmanı seçiliyse o
  katmanın ayarları.
- **Bağla menüsü:** sinyal seçimi (Ses → bas, El → x …), aralık, yumuşatma, eğri, ters. Canlı önizlemeli olmalı.
- **Sinyal şeridi:** etkin sinyallerin canlı mini göstergeleri (ses seviyesi, bantlar, vuruş, el, poz, LFO).
  Katlanır (ince / geniş).
- **Durum çubuğu / projektör çipi:** projektör bağlı mı, çözünürlük, kalibrasyon hatası (px), gecikme, FPS, kamera ve
  ses canlı ışıkları, **Karart** düğmesi (her zaman görünür, bir tık uzakta).

### 6.3 Sahne modu (var)
`Tab` ile tüm paneller gizlenir; yalnız önizleme ve durum çipi kalır. Canlı gösteri modu. Tasarım bu modu
güçlendirebilir: büyük karartma, birkaç sabitlenmiş parametre, sahne geçişi (önceki/sonraki), uyarılar.

### 6.4 Önizleme görünümleri (var, 1–5 tuşları)
1. **Simülasyon:** kamera görüntüsü + üstünde efekt (kişinin görüp yansıtılmış hâlini anlamak için)
2. **Maske:** beden maskesi ve Vision katmanları
3. **Hizalama:** kalibrasyon ızgarası, projektör/kamera hizası
4. **Çıktı:** projektöre giden görüntünün birebir aynısı (saf siyah zemin)
5. **Düzenle:** nesneleri tuvalde taşıma/boyutlandırma (çerçeve, ızgara, tutamaçlar)

### 6.5 Vision paneli (var)
Kamera görüntü işleme katmanları: Kamera, Kırpma, Maske, Kenar alanı, İskelet, El, **Yüz koruma (kilitli, her zaman
görünür)**, Sahne. Her katman aç/kapa (`Shift+1…7`) ve opaklık. Bugün dört düzen ayardan seçiliyor: katman listesi,
işlem hattı (Kamera → Kırpma → Segmentasyon → Maske → Kenar → Poz/el → Yüz kartları + kare bütçesi ms), katman
mozaiği (3×2 monitör), karışık.

### 6.6 Kurulum sihirbazı (var: Kamera, Projektör, Kalibrasyon; planlı: Ses, İnce ayar, Gecikme)
Adım adım: Kamera → Projektör → Ses girişi → Kalibrasyon → İnce ayar → Gecikme. Kalibrasyonda Otomatik/Manuel, kamera
ve projektör görüntüsü yan yana, 5×4 nokta ilerlemesi (bulundu / reddedildi / bekliyor), kabul ölçütü ortalama hata
≤ 3 px. Kalibrasyonu içe/dışa aktar. Geri / Atla / İleri.

### 6.7 Projektör penceresi (var)
İkinci ekranda tam ekran. **Hiç arayüz yok**, yalnız çıktı, zemin saf siyah. Tasarlanacak bir şey yok; yalnız
kalibrasyon deseni ve "projektör yok" durumu çalışma alanında nasıl gösterilir, o tasarlanmalı.

### 6.8 Ayarlar (kısmen var)
Bugün sağdan açılan çekmece; yalnız Vision paneli düzeni var. Gelecek: görünüm/yoğunluk, kısayollar, varsayılan
cihazlar, kayıt, kumanda.

### 6.9 Komut paleti ve kısayol kartı (var)
`⌘K`: komutlar, panel aç/kat, "Ekle: <operatör>" (kütüphanedeki her şey aranabilir). `?`: gruplu kısayol kartı.

### 6.10 Diyaloglar ve uyarılar (var)
Kaydedilmemiş değişiklik onayı (kapanışta), eksik varlık uyarısı + yer tutucu, dosya reddi (tür/boyut iletisi),
kamera izni yok, ses girişi yok, projektör ekranı yok.

### 6.11 Telefon kumandası (planlı, 390×844)
Stüdyonun sunduğu web sayfası, telefonda QR ile açılır. Üstte bağlantı durumu + sahne adı; Kontroller / Sahneler
sekmeleri; stüdyoda "Kumandada yayınla" ile seçilen parametreler nesneye göre gruplu (44 px kaydırıcı, renk, aç/kapa,
bağlı parametrede bağ çipi); altta her zaman önceki/sonraki sahne + büyük **Karart**.

### 6.12 Planlı, yer bırakılacaklar
- **Node görünümü:** aynı graph'ın TouchDesigner tarzı kablolu görünümü (Sahne görünümünün kardeşi, ayrı sekme/mod).
- **Kayıt:** temiz projektör çıktısı ve simülasyon görünümü, sesli video kaydı (kayıt düğmesi, süre, durum).
- **Sahneler / cue listesi:** canlıda sahneler arası geçiş.
- **Dış bağlantılar:** OSC, MIDI, TouchDesigner köprüsü (durum göstergesi, eşleme).
- **Simülasyon önizlemesi:** sıvı/parçacık; el ve bedenle etkileşim göstergesi.

## 7. Durumlar (her ekranda düşünülmeli)

- Boş sahne (ilk açılış, hiçbir şey yok): ne yapılacağı belli olmalı.
- Kamera yok / izin yok · ses girişi yok · projektör bağlı değil · kalibrasyon yapılmamış.
- **Karartma açık:** her yerden çok net görünmeli (çıktı siyah, unutulmamalı).
- Yüz algılandı / algılanmadı (yüz koruma etkin bölgesi).
- FPS düştü, kare bütçesi aşıldı (ms).
- Eksik varlık, yükleniyor, hata.
- Seçim yok / tek seçim. Bağlı parametre / bağsız parametre.

## 8. Değişmez kısıtlar

| Kısıt | Tasarıma etkisi |
|---|---|
| **Projektör çıktısı saf siyah zemin** (`#000000`) | Çıktı görünümü ve projektör önizlemesi siyah; arayüz rengi çıktıya sızmaz. |
| **Yüz koruma kapatılamaz** | Vision'da kilitli katman olarak her zaman görünür; hiçbir yerde "kapat" düğmesi olmaz. |
| **Karartma her an tek tuş** (`B`) | Karart düğmesi her modda (sahne modu dahil) görünür ve erişilebilir. |
| **Karanlık oda** | Koyu, düşük parlaklıklı arayüz; büyük beyaz alan yok; tek ve ölçülü vurgu rengi. Durum renkleri (iyi/uyarı/hata) ayırt edilebilir. |
| **Çevrimdışı** | Fontlar ve ikonlar uygulamayla gelir, CDN yok. Açık lisanslı font seçilmeli. |
| **Türkçe** | Tüm etiketler Türkçe; ı, ğ, ş, ç, ö, ü, İ düzgün; Türkçe metinler İngilizceden ~%20–30 uzun. |
| **Masaüstü, 1440×900 ve üstü** | Laptop ekranında rahat; büyük ekranda ölçeklenir. Dokunmatik birincil değil (kumanda hariç). |
| **Yoğun ama okunur** | Uzman aracı: bilgi yoğunluğu yüksek, kontroller kompakt (bugün 32 px), taban yazı ~13 px. |
| **Klavye** | Her sık iş kısayolla; odak durumu görünür. |
| **Teknik yığın** | Vanilla HTML/CSS/JS + dockview-core (yerleştirilebilir paneller). Renk ve ölçüler tek token dosyasında (CSS değişkenleri). Tasarım bu yığınla kodlanabilir olmalı (React varsayma). |

## 9. Kısayollar (bugün)

| Grup | Kısayol | İş |
|---|---|---|
| Genel | `⌘K` | Komut paleti |
| | `?` | Kısayol kartı |
| | `Tab` | Sahne modu |
| | `B` | Karartma |
| Dosya | `⌘N` / `⌘O` / `⌘S` / `⇧⌘S` | Yeni / Aç / Kaydet / Farklı kaydet |
| Düzen | `⌘Z` / `⇧⌘Z` | Geri al / Yinele |
| | `Delete` · `F2` · `Esc` | Sil · Yeniden adlandır · Seçimi kapat |
| | `Space` · `R` | Seçili nesneyi tetikle · sıfırla |
| Önizleme | `1`–`5` | Simülasyon, Maske, Hizalama, Çıktı, Düzenle |
| | `M` | Ayna |
| | `⇧1`–`⇧7` | Vision katmanı aç/kapa |

## 10. Neden yeniden tasarım

Mevcut arayüz fazlar boyunca parça parça büyüdü. Bilinen sorunlar:
- Kullanıcı "sistem karıştı" diyor; nereden başlanacağı ve ne nerede net değil.
- Kütüphane hızla büyüyor (25 → 55 → 100+); taramak ve doğru efekti bulmak zorlaşıyor.
- Nesne, fx, beden efekti ve sinyal aynı listede; aralarındaki ilişki (fx sırası, hangi parametre hangi sinyale bağlı)
  görsel olarak zayıf.
- Canlı gösteri modu yalnız "panelleri gizle"; sahnede ihtiyaç duyulan kontroller (sabitlenmiş parametreler, sahne
  geçişi, net durum) yok.
- Kurulum, ayarlar ve Vision ayrı ayrı tasarlandı; bütünlüklü bir dil yok.

## 11. Claude Design'dan beklenen

1. **Tasarım dili:** renk paleti (koyu, karanlık oda), tipografi (açık lisanslı, Türkçe glifli; biri mono), boşluk,
   köşe, ikon dili, temel bileşenler (kaydırıcı, aç/kapa, renk, seçim, düğme, çip, sekme, panel başlığı, liste satırı,
   kart, çekmece, menü). CSS değişkenleri olarak token listesi.
2. **Ekranlar** (her biri 2–3 varyasyon, 1440×900):
   - Çalışma alanı (sahne kurma) — en önemli ekran
   - Bağla menüsü ve bağlı parametre gösterimi
   - Kütüphane (panel + tam ekran tarayıcı)
   - Sahne modu / canlı performans
   - Giriş ekranı
   - Kurulum sihirbazı (kalibrasyon adımı)
   - Vision paneli
   - Ayarlar
   - Telefon kumandası (390×844)
   - (İsteğe bağlı) Node görünümü taslağı
3. Her ekranda §7'deki kritik durumlardan en az biri (karartma açık, projektör yok, boş sahne).
4. Gerçekçi Türkçe içerik: §5'teki operatör adları, §4'teki sinyal çıkışları.
