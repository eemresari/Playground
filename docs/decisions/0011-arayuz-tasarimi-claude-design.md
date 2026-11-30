# 0011: Arayüz tasarımı Claude Design ile, kullanıcı varyasyonlardan seçer

- **Durum:** Kabul
- **Tarih:** 2026-11-30
- **İlgili:** ADR-0003, ROADMAP F1, `/tasarim` skill'i

## Bağlam

Stüdyo sık ve uzun kullanılacak, arayüzün temiz ve anlaşılır olması şart. Eski prototipin arayüzü de bir Claude tasarım
artifact'ıyla onaylanmıştı (`docs/archive/PLAN-v1.md` §11). Kullanıcı geliştirmeye başlamadan tasarımı Claude Design
ile yapmak ve varyasyonlar arasından kendisi seçmek istiyor.

## Seçenekler

### A. Tasarımı kodla birlikte yapmak (designer agent, faz içinde)
- Artı: Hızlı.
- Eksi: Kullanıcı ancak kod yazıldıktan sonra görür. Seçenek sunulmaz.

### B. Önce Claude Design ile varyasyonlar, kullanıcı seçer, sonra kod
- Artı: Kod yazılmadan görsel karar verilir. Her ekran için birden fazla seçenek.
- Eksi: Ek bir faz.

## Karar

B. Kod yazılmadan önce (F1) tasarım dili ve ana ekranlar Claude Design ile tasarlanır. Her biri için 2–3 varyasyon
üretilir, **seçimi kullanıcı yapar**. Seçilen tasarımların bağlantıları `docs/design/README.md`'de tutulur. UI kodu
(F6 ve sonrası) seçilen tasarıma göre yazılır. Sonradan yeni bir ekran gerekirse aynı süreç tekrarlanır.

## Sonuçlar

- `designer` ve `studio-dev` UI işinde `docs/design/README.md`'deki seçilen tasarımı esas alır. Sapma gerekiyorsa
  kullanıcıya sorulur.
- Tasarım kararları (renk paleti, panel düzeni) değişirse yeni varyasyon turu yapılır ve bu ADR'ye "seçilen tasarım"
  güncellemesi eklenir.

## Seçilen tasarımlar

(F1'de doldurulacak.)
