# 0008: `.toe` yaklaşımı: kısmi içe aktarma + canlı köprü

- **Durum:** Önerildi
- **Tarih:** 2026-11-30
- **İlgili:** ADR-0002

## Bağlam

Kullanıcı TouchDesigner kullanıyor ve `.toe` dosyalarının okunabilmesini istiyor. `.toe` kapalı, binary bir format.

## Seçenekler

### A. `.toe`'yu tam çalıştırmak
- Mümkün değil: TD'nin operatörlerini ve motorunu yeniden yazmak gerekir.

### B. Kısmi içe aktarma
- TouchDesigner kurulumuyla gelen `toeexpand` aracı `.toe`'yu metin klasörüne açar. Bu yolla GLSL kodu, parametreler
  ve DAT içerikleri alınabilir.
- Eksi: Kullanıcının makinesinde TD kurulu olmalı. Ağ yapısı bire bir taşınamaz.

### C. Canlı köprü
- OSC ile veri, Syphon (macOS) / Spout (Windows) / NDI ile görüntü alışverişi. TD ve stüdyo birlikte çalışır.

## Karar (öneri)

B + C. `.toe`'dan GLSL ve parametreler kısmen alınır. Gerisi canlı köprüyle TD'nin kendisinde çalışır.

## Doğrulanacaklar

- `toeexpand`'in TD'nin güncel sürümünde mevcut olduğu ve çıktı biçimi (bu fazda doğrulanmadı).
- Electron'da Syphon/Spout/NDI eklentilerinin durumu (F4 kütüphane kataloğunda).
