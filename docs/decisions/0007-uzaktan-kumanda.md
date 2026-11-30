# 0007: Uzaktan kumanda: stüdyonun sunduğu web sayfası

- **Durum:** Kabul (protokol ayrıntısı Önerildi, kumanda fazında ayrı ADR)
- **Tarih:** 2026-11-30
- **İlgili:** ADR-0002

## Bağlam

Kullanıcı canlı performansta stüdyoyu telefon/tablet ile yönetmek istiyor. İleride kendi kumanda uygulamasını yazmayı
düşünüyor.

## Seçenekler

- **A. Stüdyonun sunduğu web sayfası:** QR ile açılır, kurulum yok, iOS ve Android.
- **B. Native mobil uygulama:** Dokunma/jiroskop/haptik daha iyi, ayrı proje.
- **C. Hazır OSC uygulaması (TouchOSC vb.):** Hızlı başlangıç, arayüz bizde değil.

## Karar

A. Stüdyo yerel ağda bir sunucu çalıştırır ve kumanda sayfasını sunar. Telefon ile stüdyo arasında WebSocket kullanılır.
Kumandada hangi parametrelerin görüneceğini kullanıcı stüdyodan "yayınla" diye seçer.

## Sonuçlar

- Yerel sunucu gerektirir → ADR-0002 (Electron) ile uyumlu. Tarayıcı modunda ayrı bir Node süreci gerekir.
- Protokol, bir native uygulama ya da OSC köprüsü sonradan bağlanabilecek biçimde tasarlanmalı.
