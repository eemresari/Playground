# Seçilen tasarımlar

ADR-0011 ve `/tasarim` skill'i. Her ekran için kullanıcının Claude Design varyasyonları arasından seçtiği tasarım.
UI kodu bu tablodaki tasarıma göre yazılır.

| Ekran | Seçilen | Bağlantı | Tarih | Not |
|---|---|---|---|---|
| Tasarım dili | **Stüdyo** (B · Konsol renkleri + C · Sahne biçimi) | https://claude.ai/artifact/JvM5f1YH1rwdsZZ6v9jq8Q | 2026-11-30 | Kullanıcı: "renk paleti B, diğer tasarım elemanları C". Karşılaştırma: https://claude.ai/artifact/FCxLcTGuLMD1bm55GrAcFa · seçilmeyen: A · Kor (eski tema), saf B, saf C |
| Sahne görünümü | **A · Üç panel** + bağlama: **menüden seç** | https://claude.ai/artifact/U2AFj8Vr8Y2HHZ7XV6Kb5A#artboard-Main | 2026-11-30 | Sol: Sahne/Kütüphane sekmeleri + nesne listesi; orta: önizleme + canlı sinyal şeridi; sağ: Inspector. "+ Bağla" menüsü: sinyal, aralık, yumuşatma, eğri, ters. Seçilmeyen: B · Sinyal rafı (sürükle bırak), C · Sahne odaklı (öğrenme modu) |
| Önizleme / çıktı düzeni | **1 · Tek monitör + projektör kartı** | https://claude.ai/artifact/M7UXxv12q67d9RyZWnk97j#artboard-Main | 2026-11-30 | Tek önizleme, 1–4 ile görünüm (Simülasyon/Maske/Hizalama/Çıktı); sağda projektör kartı (küçük çıktı, çözünürlük, kalibrasyon hatası, gecikme, Karart). Seçilmeyen: 2 · Program/Preview + cue listesi, 3 · Monitör ızgarası |
| Vision paneli | (F1) | | | |
| Kurulum / kalibrasyon | (F1) | | | |
| Kütüphane / içe aktarma | (F1) | | | |
| Telefon kumandası | (F1) | | | |

Eski prototipin onaylı tasarımı (referans): `docs/archive/PLAN-v1.md` §11.

## Devam notu (F1 yarıda, 2026-11-30)

- Bitti: tasarım dili, Sahne görünümü, Önizleme/çıktı.
- Kalan ekranlar: **Vision paneli**, **Kurulum / kalibrasyon**, **Kütüphane / içe aktarma**, **Telefon kumandası (390×844)**.
- Nereye: "Stüdyo · Ekranlar" tuvali https://claude.ai/artifact/M7UXxv12q67d9RyZWnk97j — her ekran yeni bir **sayfa**
  (`pages`), 2–3 artboard, 1440×900, `expand: "fill"`. Tasarım sistemi `studyo` olarak kurulu.
- Ekranlar seçilen dili kullanır: renkler tokens.json (B · Konsol), Manrope + DM Mono, 40 px yuvarlak kontroller.
  Sahne görünümü A'nın kabuğu (sol panel · orta önizleme · sağ Inspector) korunur.
- Her ekrandan sonra seçim bu tabloya yazılır. Hepsi bitince ADR-0011 "Seçilen tasarımlar" doldurulur, ROADMAP F1
  işaretlenir (kullanıcı onayıyla), faz raporu verilir.
