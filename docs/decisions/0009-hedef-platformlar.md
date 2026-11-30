# 0009: Hedef platformlar: macOS + Windows

- **Durum:** Kabul
- **Tarih:** 2026-11-30
- **İlgili:** ADR-0002

## Bağlam

Kullanıcı iki makinede çalışıyor: macOS (geliştirme, bu oturumlar) ve Windows + NVIDIA RTX 5070 (sahne/kurulum).
Eski proje yalnız Windows varsayıyordu (`baslat.bat`).

## Karar

İki platform da birinci sınıf.
- Yol ayırıcı, satır sonu ve kabuk komutu farkları kodda soyutlanır. npm script'leri iki platformda çalışır
  (Node script'i tercih edilir, `.bat`/`.sh` yerine).
- Otomatik testler macOS'ta koşar. Windows'a özgü doğrulamayı (GPU, ekran seçimi, kamera) faz raporu
  "kullanıcının kontrol etmesi gerekenler" altında listeler.
- Platforma özel native eklentiler (Syphon yalnız macOS, Spout yalnız Windows) adaptör arkasında, yoksa sessizce devre dışı.

## Sonuçlar

- `app/baslat.bat` gibi tek platformlu başlatıcılar yeni yapıda Node script'iyle değiştirilir.
