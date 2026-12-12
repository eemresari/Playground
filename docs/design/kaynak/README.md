# Tasarım kaynak dosyaları (yerel kopya)

Claude Design tuvallerinin yayınlanan `.dc.html` / token dosyaları. Bağlantılar bazı oturumlarda okunamadığı için
(2026-12-01, "artifact not found") F1 oturumunun yayınladığı dosyalar buraya kopyalandı. **Seçim kaynağı yine
`docs/design/README.md` tablosudur**; burası uygulama sırasında bakılacak referanstır.

| Klasör | Tuval | Seçilen |
|---|---|---|
| `dil/` | Tasarım dili (tokens.json, bileşen önizlemeleri) | Stüdyo (B renkleri + C biçimi) |
| `sahne/` | Sahne görünümü | `Main.dc.html` = **A · Üç panel**. `Raf` (B) ve `Odak` (C) seçilmedi |
| `ekranlar/` | Stüdyo · Ekranlar | `Main` = Önizleme 1, `VisionKatman/Hat/Mozaik/Karisik` + `VisionAyar`, `KurulumSihirbaz`, `KutuphanePanel` + `KutuphaneTarayici`, `TelefonListe` |

Kopyalanma: 2026-12-01, F6 başlangıcı. Tuval sonradan değişirse bu kopya eskir; değişiklik yine `/tasarim` ile.

`v3/` (Grafit, ADR-0035, 2026-12-13): arayüz v3 tuvalleri ve `tokens.json`. **Tek sapma:** `muted` `#8F897F` yerine `#918B81`
(field üzerinde 4,46:1 → 4,58:1); `studio/src/ui/styles/tokens.css` ile `v3/tokens.json` aynı değeri taşır. `v3/*.dc.html` içindeki
`#8F897F` tasarım kaynağı olarak kaldı (değiştirilmedi). `dil/tokens.json` eski Stüdyo dilidir; güncel kaynak `v3/tokens.json`.
