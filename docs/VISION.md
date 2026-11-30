# Vizyon

Emre'nin kendi kullanacağı, TouchDesigner ruhunda bir **yaratıcı teknoloji stüdyosu**: projeksiyon, kamera, ses ve
hareketle çalışan görsel işleri tek yerde kurmak, denemek ve canlı çalmak için.

Bu belge "ne istiyoruz"u anlatır. "Nasıl"ın kararları `decisions/`, güncel yapı `ARCHITECTURE.md`, sıradaki iş `ROADMAP.md`.

## Alanlar

- **Beden projeksiyonu:** Kamera kişiyi bulur, efekt bedene oturur (gommage, silüet ışığı, parçacık ve sıvı).
- **Ses reaktif görseller:** Müzik visualizer'ları. Mikrofon/line-in analizi, müzik dosyası çalma, ileride ses üretme.
- **El ve beden etkileşimi:** Sürekli kontrol (elin konumu bir parametreyi sürer), fiziksel etkileşim (el simülasyonu
  iter/çeker), jest tetikleme, tam beden iskeleti.
- **Projection mapping:** İnsan bedeni, sabit nesneler ve yüzeyler (corner pin, mesh warp, maske çizimi), duvar/zemin.
- **İnteraktif enstalasyon:** Operatörsüz, ziyaretçiye tepki veren işler.

## Ana deneyim

Boş bir sahne açılır. Ses reaktif bir çizgi, 2D/3D nesne, video, parçacık sistemi ya da simülasyon eklenir. Nesnelere
özellik ve hareket verilir, her parametre bir sinyale (ses bandı, el, poz, telefon fader'ı, LFO) bağlanabilir.
Dışarıdan efekt, model, video, shader ve HTML/WebGL efektleri içe aktarılabilir. Amaç: **esneklik** ve hayal gücünü
sürtünmesiz aktarabilmek.

## Çalışma biçimi

- Tek veri modeli (graph), iki görünüm: önce **Sahne görünümü** (Outliner + Viewport + Inspector + "bağla"),
  sonra **Node görünümü** (TD tarzı kablolama). Bkz. ADR-0003.
- Yeni operatör ve efektleri Claude kodla üretir, Emre stüdyoda görsel olarak birleştirir.
- Oturumda dört iş var: kurulum/kalibrasyon, sahne kurma, canlı performans, yeni efekt üretme.

## Arayüz

Sık ve uzun kullanılacak, bu yüzden **temiz ve anlaşılır** olmalı. Olması gerekenler:
- Önizleme ekranları (Program / Preview / Simülasyon)
- Ayrı pencerede projektör çıktısı (saf siyah zemin)
- Görüntü işleme katmanları: maske, kenar alanı, iskelet, el noktaları, yüz koruma bölgesi
- Yerleştirilebilir paneller

## Donanım ve ortam

- RGB webcam, mikrofon/ses kartı, tek projektör.
- **Kumanda:** Stüdyonun sunduğu web sayfası, telefonda QR ile açılır (ADR-0007). İleride kendi kumanda uygulaması.
- macOS (geliştirme) ve Windows + RTX 5070 (sahne), ikisi de birinci sınıf (ADR-0009).
- Web çekirdek + Electron kabuk eğilimi (ADR-0002, F3'te kanıtlanacak).

## Çıktılar

- Canlı projeksiyon.
- Video kaydı: temiz projektör çıktısı ve simülasyon görünümü (kamera + efekt), sesli.

## Açık kaynak

GitHub'daki açık kaynak ses, visualizer, görüntü işleme, animasyon ve efekt kütüphaneleri serbestçe kullanılabilir
(yayın yok, olursa açık kaynak). Lisanslar yine de `libraries/CATALOG.md`'de kayıt altında tutulur.

## TouchDesigner ile ilişki

İlham TouchDesigner. `.toe` dosyaları kısmen içe aktarılabilir (GLSL, parametreler, DAT metni), tam ağ çalıştırılamaz.
Canlı köprü (OSC, NDI/Syphon/Spout) ile iki yazılım birlikte kullanılabilir (ADR-0008).

## Korunacaklar

Mevcut prototipin sağlam parçaları (kalibrasyon, homografi, segmentasyon, maske, yüz koruma, iki pencere) ve
**5 efekt** (gommage, Silüet Işığı, neonGlitch, hologram, cyberScan) yeni yapıya taşınır (ADR-0004).

## MVP

1. Sahne + nesne + sinyal bağlama.
2. Beden efektleri + kalibrasyonun taşınması.
