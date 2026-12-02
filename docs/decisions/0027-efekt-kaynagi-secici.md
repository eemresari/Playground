# 0027: Efekt kaynağı seçici (kamera bedeni ya da sahnedeki görsel)

- **Durum:** Kabul
- **Tarih:** 2026-12-02
- **İlgili:** ADR-0018 (operatör sözleşmesi), ADR-0021 (gövde katmanı), ADR-0022 (yüz koruma kaynağı), ADR-0026, ROADMAP F9b

## Bağlam

Kullanıcı testi (2026-12-02): içe aktarılan bir görsele efekt uygulanamıyor. Beden efektleri (gommage, silhouetteGlow,
neonGlitch, hologram, cyberScan) `needs: ['body']` ile yalnız kamera gövde maskesi ve kenar alanını (`ctx.body`: R8 maske +
iç/dış uzaklık, homografi ile projektör uzayına) okuyor. Graph yalnız sinyal bağlantısı taşıyor; bir düğümün görüntüsünü
başka bir düğüme verecek yol yok.

## Seçenekler

### A. Kaynak seçici
Her beden efektine platform düzeyinde bir "Kaynak" parametresi: `Kamera bedeni` (varsayılan, bugünkü davranış) ya da
sahnedeki bir görsel düğümü. Görsel seçilince platform o görselin alfa (yoksa parlaklık) maskesini ve uzaklık alanını
bir kez CPU'da üretir. Efekt aynı `ctx.body` arayüzünü alır. Maske uzayı, kamera homografisi yerine görselin
dönüşümünden (konum/ölçek/dönüş) türetilir.
- Artı: mevcut 5 efekt yeniden yazılmaz, operatör sözleşmesi değişmez. Kısa iş. Yüz koruma ve güvenlik bileşimi aynı kalır.
- Eksi: yalnız "maske tabanlı" efektlere uyar. Gerçek görüntü işleme (bulanıklık, renk, distorsiyon zinciri) bununla gelmez.
  Video kaynağı her karede okuma ister (ilk sürümde yok).

### B. Tam görüntü zinciri (TouchDesigner TOP benzeri)
Her düğüm bir doku çıktısı üretir, `texture` türünde bağlantılar efektleri birbirine bağlar.
- Artı: en esnek yol, TD ruhuna en yakın.
- Eksi: graph modeli, operatör sözleşmesi, render sırası ve Node görünümü değişir. Büyük bir mimari faz gerekir, çekirdek
  ölçütünü (ADR-0026) aşar.

## Karar

**A.** Kullanıcı 2026-12-02'de seçti. Görsele efekt bugünkü efektlerle ve en küçük değişiklikle gelir. B kapanmış değildir:
"Sonra" listesinde Node görünümüyle birlikte yeniden değerlendirilir. A'nın kaynak arayüzü (maske + uzaklık + uzay dönüşümü)
B'de bir doku girdisine sarılabilir.

## Sonuçlar

- Etkilenen: `core/render/body.js` (maske kaynağı soyutlaması, kaynak başına homografi/afin), `core/render/bridge.js`
  (`ctx.body` kaynağa göre), `_legacy/bridge.js` manifestleri (ortak `source` parametresi), Inspector (görsel düğümü seçme
  listesi), graph doğrulaması (silinen kaynak düğüm → efekt `Kamera bedeni`ne döner ya da kapanır, undo ile tutarlı).
- Birden fazla efekt farklı kaynaklara bakabilir. Kaynak başına bir maske/uzaklık önbelleği tutulur.
- Yüz koruma değişmez: platformdadır, kaynaktan bağımsız son geçiştir (ADR-0006, ADR-0018 §4).
- **Doğrulanacaklar:** (1) Görselin alfa kanalı yoksa parlaklık eşiği yeterli mi, yoksa ayrı bir eşik parametresi mi gerekir?
  (2) Kaynak kapalıyken (`enabled: false`) efekt görünmeli mi? Öneri: kaynak görünmese de maske kullanılır, gizlemek
  kullanıcının elinde. (3) Uzaklık alanı üretim süresi büyük görselde (4K) bir kareyi aşmamalı. Aşarsa küçültülmüş
  çözünürlükte üretilir.
