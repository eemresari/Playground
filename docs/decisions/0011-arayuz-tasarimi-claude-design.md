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

F1'de (2026-11-30) kullanıcı seçti. Ayrıntı, bağlantılar ve seçilmeyenler: `docs/design/README.md`.

F20 (2026-12-19, ADR-0046) yüzey mapping ekranları: Yüzey listesi **A · Yüzeyler grubu**, Hizalama **B · Küçük resimler + büyüteç**,
Yüzey içeriği **A · Tuval + mini önizleme** (https://claude.ai/artifact/JkSSVnBGrLs91SZGBWJXAL).

| Ekran | Seçilen |
|---|---|
| Tasarım dili | Stüdyo: B · Konsol renkleri + C · Sahne biçimi (Manrope + DM Mono, 40 px yuvarlak kontroller) |
| Sahne görünümü | A · Üç panel (Outliner · Viewport · Inspector), bağlama "+ Bağla" menüsüyle |
| Önizleme / çıktı | 1 · Tek monitör (1–4 görünüm) + projektör kartı |
| Vision paneli | Dört düzen ayardan seçilir (Katman listesi · İşlem hattı · Katman mozaiği · Karışık), varsayılan Katman listesi |
| Kurulum / kalibrasyon | 1 · Sihirbaz (6 adım) |
| Kütüphane / içe aktarma | 1 · Panel sekmesi + 2 · Tam ekran tarayıcı (içe aktarma raporu) |
| Telefon kumandası | A · Kontrol listesi (yayınlanan parametreler + Karart) |
| Giriş ekranı | C · Seç, önizle, karıştır (2026-12-08, F12d) |
| Tasarım dili + çalışma alanı (v3) | **Grafit** + esnek düzen (2026-12-12, ADR-0035). Önceki "Stüdyo" dilinin ve "A · Üç panel" düzeninin yerini alır |
