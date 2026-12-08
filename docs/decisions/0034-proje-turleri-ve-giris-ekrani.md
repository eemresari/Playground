# 0034: Proje türleri ve giriş ekranı

- **Durum:** Kabul (Emre, 2026-12-08)
- **Tarih:** 2026-12-08
- **İlgili:** ADR-0011 (tasarımı kullanıcı seçer), ADR-0017 (proje dosyası), ADR-0019 (girdi sağlayıcıları),
  ADR-0026 (çekirdek önce), ADR-0032 (çalışma alanı v2)

## Bağlam

Uygulama açılınca doğrudan çalışma alanına, son otomatik kayda ya da boş projeye düşüyor. Kütüphanede 25 operatör
var ve F13 ile ~50'ye çıkacak. Emre "sistem biraz karıştı" dedi (2026-12-08). Bir projeye başlarken ne yapılacağı
(bedene efekt, el/görüntü etkileşimi, ses reaktif) baştan belli ama arayüz bunu bilmiyor: kamera, segmentasyon ve
ses girdisi elle eklenmek zorunda, kütüphane hepsini aynı ağırlıkta gösteriyor.

ADR-0026 ölçütüne göre bu ekran tam çekirdek sayılmaz. Ancak yanlış girdiyle başlamayı (gereksiz kamera/ML yükü,
eksik ses girdisi) azaltıyor ve kullanıcı açıkça istedi. Küçük bir faz olarak F13a'dan önce yapılır.

## Karar

1. **Giriş ekranı:** uygulama açılışında ve `⌘N`/`Ctrl+N` ile gösterilir. İçerik: yeni proje türü kartları, son
   projeler, "Aç…", varsa "Otomatik kayıttan devam" kartı (en üstte, tek tıkla eski davranış).
2. **Dört proje türü:**
   - `beden`: Beden projeksiyonu. Kamera + segmentasyon açık, örnek beden efekti (silhouetteGlow), kurulum
     sihirbazına kısa yol.
   - `etkilesim`: El ve görüntü işleme. Kamera + el izleme (`hand`), örnek görüntü fx'i; F13d'den sonra simülasyon.
   - `ses`: Ses reaktif. Ses girdisi (`audio`) + `audioViz`; kamera kapalı başlar.
   - `bos`: Boş / karma. Hiçbir şey eklenmez.
3. **Tür kilit değil, başlangıç önayarıdır.** Her projede tüm operatörler ve girdiler kullanılabilir: ses projesine
   kamera, beden projesine ses eklenebilir (ses + görüntü birlikte etki etme özelliği kalır). Tür yalnız şunları
   belirler: başlangıç graph'ı (hangi kaynak ve örnek düğümler), Kütüphane'nin varsayılan kategori sırası, giriş
   ekranındaki etiket ve simge.
4. **Şablonlar veridir:** `studio/src/core/project/templates.js` her tür için başlangıç graph'ını mevcut komutlarla
   kurar; sayılar `studio/src/config.js` `project.templates` altında. Şablon çıktısı normal yükleme denetiminden geçer.
5. **Proje dosyası:** `meta.tur` isteğe bağlı alan (`'beden'|'etkilesim'|'ses'|'bos'`), `version` 1 kalır. Alanı
   olmayan eski dosyalar `bos` sayılır. Bu sürümden eski uygulamalar `meta.tur` içeren dosyayı reddeder
   (`strictObject`); tek kullanıcılı kurulumda kabul edilir.
6. **Son projeler:** Electron ana süreçte `userData/son-projeler.json` (en çok 8, yolu kaybolanlar listeden düşer),
   platform adaptörü `platform.project.recent()`. Tarayıcıda yalnız otomatik kayıt kartı gösterilir.
7. **Tasarım (ADR-0011):** ekran `/tasarim` ile 2–3 varyasyon üretilir, Emre seçer. Seçilmeden kod yazılmaz.

## Sonuçlar

- Artı: proje doğru girdilerle başlar, gereksiz kamera/ML yükü olmaz; kütüphane türüne göre sade görünür; yeni
  kullanıcı için net başlangıç.
- Eksi: açılışta bir tık fazla (otomatik kayıt kartı bunu tek tıka indirir). Şema değişikliği (`meta.tur`) ve
  Electron'a yeni IPC (son projeler) e2e'ye bir akış ekler.
