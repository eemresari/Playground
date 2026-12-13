# Seçilen tasarımlar

ADR-0011 ve `/tasarim` skill'i. Her ekran için kullanıcının Claude Design varyasyonları arasından seçtiği tasarım.
UI kodu bu tablodaki tasarıma göre yazılır.

| Ekran | Seçilen | Bağlantı | Tarih | Not |
|---|---|---|---|---|
| Tasarım dili | **Stüdyo** (B · Konsol renkleri + C · Sahne biçimi) | https://claude.ai/artifact/JvM5f1YH1rwdsZZ6v9jq8Q | 2026-11-30 | Kullanıcı: "renk paleti B, diğer tasarım elemanları C". Karşılaştırma: https://claude.ai/artifact/FCxLcTGuLMD1bm55GrAcFa · seçilmeyen: A · Kor (eski tema), saf B, saf C |
| Sahne görünümü | **A · Üç panel** + bağlama: **menüden seç** | https://claude.ai/artifact/U2AFj8Vr8Y2HHZ7XV6Kb5A#artboard-Main | 2026-11-30 | Sol: Sahne/Kütüphane sekmeleri + nesne listesi; orta: önizleme + canlı sinyal şeridi; sağ: Inspector. "+ Bağla" menüsü: sinyal, aralık, yumuşatma, eğri, ters. Seçilmeyen: B · Sinyal rafı (sürükle bırak), C · Sahne odaklı (öğrenme modu) |
| Önizleme / çıktı düzeni | **1 · Tek monitör + projektör kartı** | https://claude.ai/artifact/M7UXxv12q67d9RyZWnk97j#artboard-Main | 2026-11-30 | Tek önizleme, 1–4 ile görünüm (Simülasyon/Maske/Hizalama/Çıktı); sağda projektör kartı (küçük çıktı, çözünürlük, kalibrasyon hatası, gecikme, Karart). Seçilmeyen: 2 · Program/Preview + cue listesi, 3 · Monitör ızgarası |
| Vision paneli | **Dört düzen, ayardan seçilir** · varsayılan **A · Katman listesi** | https://claude.ai/artifact/M7UXxv12q67d9RyZWnk97j#page-vision | 2026-11-30 | Kullanıcı: "ayarlardan seçilebilir bir ayar olarak 4 seçeneği ekle". A · Katman listesi (sol panelde Vision sekmesi, Inspector'da katman ayarları) · B · İşlem hattı (Kamera→Kırpma→Segmentasyon→Maske→Kenar→Poz/el→Yüz kartları + kare bütçesi) · C · Katman mozaiği (3×2 ayrı monitör, ⇧1–6) · D · Karışık (A + B'nin kare bütçesi). Ayar: Ayarlar › Görünüm › "Vision paneli düzeni" (kullanıcı ayarı, proje dosyası değil), panelde `V` ile sırayla geçiş. Yüz koruma her düzende görünür, kilitli |
| Kurulum / kalibrasyon | **1 · Sihirbaz (adım adım)** | https://claude.ai/artifact/M7UXxv12q67d9RyZWnk97j#artboard-KurulumSihirbaz | 2026-11-30 | Solda 6 adım (Kamera → Projektör → Ses girişi → Kalibrasyon → İnce ayar → Gecikme), ortada etkin adım kartı. Kalibrasyonda Otomatik/Manuel seçimi, kamera + projektör görüntüsü yan yana, 5×4 nokta ilerlemesi (bulundu/reddedildi/bekliyor), kabul: ort. hata ≤ 3 px. İçe/dışa aktar, Geri/Atla/İleri. Seçilmeyen: 2 · Cihaz kartları (tek sayfa), 3 · Yan yana kalibrasyon (manuel odaklı) |
| Kütüphane / içe aktarma | **1 · Panel sekmesi + 2 · Tarayıcı** (ikisi birlikte) | https://claude.ai/artifact/M7UXxv12q67d9RyZWnk97j#page-kutuphane | 2026-11-30 | Kullanıcı: "1 ve 2". Panel sekmesi (#artboard-KutuphanePanel): Sahne görünümü A'nın sol panelinde Kütüphane sekmesi, arama, girdi çipleri (Beden/Ses/El/Benim), gruplu liste, sürükle-bırak ile sahneye/bedene uygula, altta dosya bırakma alanı, Inspector'da öğe ayrıntısı (kaynak, girdi, maliyet, lisans). Tarayıcı (#artboard-KutuphaneTarayici): tam ekran kart ızgarası, filtreler (tür/girdi/kaynak), sağda içe aktarma raporu (dönüştürme adımları, eşlenen ve uyarı veren girdiler, lisans). İçe aktarma her iki yerden başlar, rapor tarayıcıda açılır. Seçilmeyen: 3 · Hızlı ekle paleti (Tab/⌘K) |
| Telefon kumandası | **A · Kontrol listesi** | https://claude.ai/artifact/M7UXxv12q67d9RyZWnk97j#artboard-TelefonListe | 2026-11-30 | 390×844. Üstte bağlantı durumu + sahne adı, Kontroller/Sahneler sekmeleri, stüdyoda "Kumandada yayınla" ile seçilen parametreler nesneye göre gruplu (44 px slider, renk, aç-kapa; sinyale bağlı parametrede bağ çipi). Altta her zaman: önceki/sonraki sahne + büyük Karart. Seçilmeyen: B · Performans pad'i (sahne pad'leri, XY, fader), C · Sensör modu (dokunma/eğim/sallama sinyal kaynağı; ileride sekme olarak eklenebilir) |
| Giriş ekranı (F12d, ADR-0034) | **C · Seç, önizle, karıştır** | https://claude.ai/artifact/9jDDqSrW12Ssha3VcYT7D9#artboard-Odak | 2026-12-08 | Solda 4 tür (1–4), sağda önizleme + "Başlangıçta açılanlar" kutuları (türün varsayılanı; değiştirilince "karma" etiketi), birincil düğme "<Tür> başlat ↵", üst çubukta "Kaldığın yerden devam ⌘↵", altta son projeler şeridi. Kaynak: `kaynak/ekranlar/GirisOdak.dc.html`. Seçilmeyen: A · Kart ızgarası (`GirisKartlar`), B · Kenar çubuğu + satırlar (`GirisKenar`) |

| **Tasarım dili + çalışma alanı v3** (ADR-0035) | **Grafit** + **esnek düzen** | https://claude.ai/artifact/VUBABoj1K7AtwneRJvZrBn#artboard-Grafit · oynanabilir: #play-GrafitEsnek | 2026-12-12 | Emre: "önizleme küçük, daha geniş çalışma alanı", "AI işi gibi durmasın, ergonomik, göz yormasın", "çalışma alanını istediğim gibi genişletebileyim". Sıcak grafit gri, kehribar seçim, camgöbeği sinyal bağı, Atkinson Hyperlegible Next/Mono. Tek sağ sütun (Sahne listesi + ayarlar), sürüklenen kenarlar, panel sağ/sol, hazır düzenler Dengeli/Geniş/Ayar/Odak, `⌘\` gizle. Kütüphane "Ekle ⌘K" katmanı, Vision Maske görünümünde. Kaynak: `kaynak/v3/` (tokens.json + 4 artboard). Bu satır "Tasarım dili" ve "Sahne görünümü" satırlarının yerini alır. Seçilmeyen: Mürekkep (kutulu paneller, soğuk palet); 1. tur A · Gece Konsolu, B · Yumuşak Karanlık, C · Sahne ("AI işi gibi duruyor") |
| Kütüphane yan paneli (ADR-0038, F15b2) | **Panel sekmesi** (2026-11-30 seçimi) Grafit diliyle | — (sözlü karar, /tasarim yok) | 2026-12-13 | Emre: "⌘K katmanı çok yer kaplıyor; eskisi gibi kenarda düğmeyle açılıp kapanan ince, uzun yan panel; önizlemeden kısma, pencereyi büyüt". 280 px panel + 20 px ray, Sahne'nin karşı kenarı, tek sütun satır listesi. v3 satırındaki "Kütüphane Ekle ⌘K katmanı" kısmının yerini alır. |

Eski prototipin onaylı tasarımı (referans): `docs/archive/PLAN-v1.md` §11.

## Tuval ve açık tasarım soruları (F1 sonu, 2026-11-30)

- Tüm ekranlar "Stüdyo · Ekranlar" tuvalinde, her ekran ayrı sayfa: https://claude.ai/artifact/M7UXxv12q67d9RyZWnk97j
  (sayfalar: onizleme, vision, kurulum, kutuphane, telefon). Sahne görünümü ayrı tuvalde (yukarıdaki bağlantı).
- Açık sorular (ilgili fazda karar verilecek):
  - `V` kısayolu çakışması: eski prototipte "kamera penceresini taşı", yeni tasarımda "Vision düzenini değiştir". F6/F8'de kısayol tablosu.
  - Ayarlar ekranı ayrıca tasarlanmadı. Şimdilik yalnız "Vision paneli düzeni" kartı var (#artboard-VisionAyar).
  - Kütüphane tarayıcısının açılış kısayolu (öneri: panelden "Tümü" ve `⌘L`).
  - Telefonda Sensör modu (C) ileride ayrı bir sekme olabilir. Telefon kumandası fazında yeniden sorulacak.
- Nereye: "Stüdyo · Ekranlar" tuvali https://claude.ai/artifact/M7UXxv12q67d9RyZWnk97j — her ekran yeni bir **sayfa**
  (`pages`), 2–3 artboard, 1440×900, `expand: "fill"`. Tasarım sistemi `studyo` olarak kurulu.
- Ekranlar seçilen dili kullanır: renkler tokens.json (B · Konsol), Manrope + DM Mono, 40 px yuvarlak kontroller.
  Sahne görünümü A'nın kabuğu (sol panel · orta önizleme · sağ Inspector) korunur.
- Her ekrandan sonra seçim bu tabloya yazılır. Hepsi bitince ADR-0011 "Seçilen tasarımlar" doldurulur, ROADMAP F1
  işaretlenir (kullanıcı onayıyla), faz raporu verilir.
