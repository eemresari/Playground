# F14 · Arayüz v3 (Grafit + esnek düzen) · taslak

**Durum:** planlı, plan bekliyor. Otomasyon bu fazı başlatmaz. F13c ve F13d bittikten sonra planlama Emre ile birlikte sürer
(karar 2026-12-12). Plan onaylanınca `/faz F14` ile yürür.

Dayanak: ADR-0035 (Kabul), ADR-0011, ADR-0015 (vanilla + dockview-core), ADR-0031 (test bütçesi), ADR-0032 (§1, §3-5, §7-8 geçerli).
Tasarım: `docs/design/README.md` satırı "Tasarım dili + çalışma alanı v3", kaynak `docs/design/kaynak/v3/`
(tokens.json, Grafit, GrafitOdak, GrafitEsnek oynanabilir prototip). Tuval: https://claude.ai/artifact/VUBABoj1K7AtwneRJvZrBn

## Kararlaşanlar (ADR-0035)
- Grafit renkleri ve Atkinson Hyperlegible Next/Mono (yerel paket), `tokens.css` yeniden.
- Üst çubuk: proje, Kurulum/Sahne/Canlı, cihazlar düz metin, fps, Karart. Dekoratif durum noktası yok.
- Önizleme sütunu: görünüm sekmeleri + düzen araçları, önizleme, katlanır sinyal şeridi.
- Tek sağ sütun: Sahne listesi üstte, ayarlar altta; sınırı sürüklenir. Sol ikon şeridi kalkar.
- Esnek düzen: sütun kenarı sürüklenir (260-480 px), panel sağ/sol, `⌘\` gizle, hazır düzenler Dengeli/Geniş/Ayar/Odak, düzen kaydedilir.
- Kütüphane "Ekle ⌘K" katmanı; Vision Maske görünümünde.
- Alan-kaydırıcı (satırın tamamı sürüklenir); bağlı parametre camgöbeği kutu + aralık çizgisi + sinyal etiketi.

## Planlamada konuşulacaklar
- Kapsam ve alt kapılar (dil/token, düzen, Inspector kontrolleri, kütüphane katmanı, Vision taşıma).
- Diğer ekranların yeni dile uyarlanması: giriş, kurulum sihirbazı, sahne modu/Canlı, ayarlar, telefon (yeni tasarım turu gerekir mi).
- Kullanım iyileştirmeleri (Emre'nin istekleri, ADR-0026 ölçütüyle sınıflanacak):
  - sürükle-bırak ile dosya/proje açma
  - ses giriş ve çıkış cihazı seçimi
  - (yeni öneriler planlamada eklenecek)
- Doğrulanacaklar: Türkçe glifler ve font paketleme, dockview-core ile sütun içi bölme ve taraf değiştirme, kontrast ölçümü,
  e2e arayüz akışlarının güncellenme maliyeti.
