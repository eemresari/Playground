# Gommage Efekt Referansı (Clair Obscur: Expedition 33)

Kaynak: Emre'nin verdiği 4 oyun görüntüsü (bu klasördeki `ref_0X_*.png`). Video yok; zamanlama bilgisi
görsellerden çıkarılamaz, aşağıdaki süreler **tahmindir** ve ayarlanabilir parametre olarak tasarlanmalıdır.

## Görsellerde gözlenenler

| Dosya | Ne görülüyor |
|---|---|
| `ref_01_kirmizi_yapraklar.png` | Erken/orta aşama. Renk hâlâ kısmen var. Yüzde ve kıyafette **küçük koyu benekler/delikler** (pitting). Alt gövde (yaka/göğüs) beyaz pul parçalara ve **koyu kırmızı + pembe yapraklara** dönüşüyor. Yapraklar karakterin önünde ve etrafında yoğun bulut. |
| `ref_02_sapka_parcalanma.png` | Görüntü tamamen **soğuk mavi-gri** desatüre. Sol omuz sağlam, göğüs/sağ taraf parçalanıyor → çözünme **bölgesel ve tek yönlü ilerliyor**, her yerde aynı anda değil. Kenarda **beyaz/açık gri pul (boya kabuğu gibi) parçalar**, aralarında koyu toz benekleri ve pembe yapraklar. Şapkadaki koyu kırmızı gül renkli kalmış (tek renk aksanı). |
| `ref_03_iki_kisi_yuz.png` | Soğuk gri-mavi grade. Yüzlerde koyu delik benekleri yoğun; sağdaki kişi daha ileri aşamada (aynı sahnede farklı ilerleme). **Büyük, yarı saydam soluk pembe yapraklar** önde, küçük beyaz parıltı noktaları. |
| `ref_04_yaprak_bulutu.png` | Son aşama. Gövde neredeyse tamamen **soluk beyaz-gri yapraklardan bir buluta** dönüşmüş, yapraklar dışa doğru savruluyor. Silüet hâlâ okunuyor ama içi yaprak. El ve kafanın bir kısmı son kalan parçalar. |

## Efektin bileşenleri (uygulama için)

1. **Renk grade (desatürasyon):** Başlangıçta renkli → soğuk mavi-griye kayar. Arka plan çok koyu.
2. **Pitting:** Çözünmeden önce yüzeyde yüksek frekanslı **küçük koyu benekler** belirir ve büyür.
3. **Çözünme cephesi:** Düşük frekanslı noise + yön gradyanı. Bir taraftan/bölgeden başlar, düzensiz ilerler.
4. **Kenar pulları:** Cephede parlak beyaz/açık gri düzensiz parçalar (glow değil, mat açık renk pul). Kısa ömürlü.
5. **Yapraklar:** 3 renk ailesi, karışık. Büyük ve küçük boyutlar. Yarı saydamlık var. Dönerek, dışa doğru ve hafif yukarı savrulur; hepsi aynı rüzgâr yönünde değil.
6. **Toz/benek parçacıkları:** Küçük koyu ve küçük beyaz noktalar, yapraklardan daha hızlı ve küçük.
7. **Son:** Gövde tamamen yaprak bulutu → bulut dağılır → boşluk (siyah).

## Renk paleti

Ölçülen = görsellerden k-means ile örneklendi (JPEG/ekran görüntüsü sıkıştırması nedeniyle yaklaşık).
Gözle = net ölçülemedi, görsel tahmin.

| Rol | Değer | Kaynak |
|---|---|---|
| Arka plan koyu | `#0D1016` – `#161B26` | ölçülen (ref_02/03) |
| Orta soğuk gri-mavi | `#4D556B`, `#7E8AA3` | ölçülen (ref_02) |
| Soluk yaprak / pul | `#B4B3C2`, `#BABCD2` | ölçülen (ref_03/04) |
| Koyu kırmızı yaprak | ~`#8B1A1A` (repo: `#9B0000`) | gözle |
| Pembe yaprak | ~`#C97A86` | gözle |
| Ilık ten/kumaş (ref_01) | `#9A7368`, `#B79085` | ölçülen |

**Projeksiyon notu:** Projektör sadece ışık ekler. Siyah = ışık yok = "yok olmuş". Soğuk grade, vücuda
soğuk tonlu ışık yansıtılarak taklit edilir; kişinin kıyafet rengini gerçekten desatüre edemeyiz.
Koyu benekler (pitting) = vücuda siyah nokta yansıtmak → projeksiyonda **iyi çalışır**.

## Aşama zaman çizelgesi (TAHMİN — parametre yap)

| Aşama | Süre (s) | Olay |
|---|---|---|
| IDLE | ∞ | Vücut ılık/nötr ışıkla aydınlık, hafif nefes alan noise |
| GRADE | 0.0 – 1.0 | Işık ılıktan soğuk gri-maviye geçer |
| PITTING | 0.5 – 2.5 | Koyu benekler belirir, büyür |
| DISSOLVE | 2.0 – 8.0 | Cephe ilerler; kenarda pul + yaprak + toz doğar |
| CLOUD | 6.0 – 10.0 | Kalan silüet yaprak bulutu, yapraklar dışa savrulur |
| GONE | 10.0+ | Siyah; son yapraklar sönümlenir → RESET |
