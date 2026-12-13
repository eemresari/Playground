# 0035: Çalışma alanı v3: Grafit tasarım dili ve esnek düzen

- **Durum:** Kabul (Emre, 2026-12-12: Grafit dili ve esnek düzen prototipi onaylandı); §5'in Kütüphane kısmı yerini aldı: ADR-0038 (kısmen yerini aldı; Vision/Maske kısmı sürer)
- **Tarih:** 2026-12-12
- **İlgili:** ADR-0011 (tasarımı kullanıcı seçer), ADR-0015 (arayüz yığını), ADR-0032 (çalışma alanı v2; §2 ve §6'nın yerini alır), ADR-0006 (karanlık oda, çevrimdışı)

## Bağlam

Emre'nin en büyük şikâyeti: çalışma alanında önizleme küçük. v2 düzeninde (ADR-0032) sol ikon şeridi + sol panel +
sağ Inspector + alt sinyal şeridi önizlemeyi 1440×900 ekranda yaklaşık 856×480 px'e sıkıştırıyor. Ayrıca arayüz
"sistem karıştı" hissi veriyor: renkli durum noktaları, çok vurgu rengi, ayrı Vision/Kütüphane panelleri. Emre
arayüzü baştan, kendi seçeceği bir dille istedi ve "AI işi gibi durmayan, ergonomik, göz yormayan" bir tasarım
istedi (2026-12-12). Claude Design'da iki tur varyasyon üretildi:
https://claude.ai/artifact/VUBABoj1K7AtwneRJvZrBn (sayfa "2. tur").

## Seçenekler

### A. v2 düzenini koru, yalnız panelleri daralt
- Artı: Kod değişikliği küçük, e2e akışları bozulmaz.
- Eksi: Önizleme en fazla ~%20 büyür; karışıklık şikâyeti çözülmez.

### B. Grafit: tek sağ sütun, esnek düzen, nötr gri dil (seçilen)
- Artı: Önizleme dengeli düzende ~1068×600 (bugünün ~1,5 katı alan), Odak'ta ~1330×750. Liste ve ayarlar aynı
  sütunda, göz yolu kısa. Renk yalnız anlam taşır. Kullanıcı düzeni kendi ayarlar.
- Eksi: Arayüz akışlarının e2e testleri güncellenir; yeni font paketlenir; kayıtlı dock düzenleri sıfırlanır.

### C. Mürekkep: aynı düzen, kutulu (boşlukla ayrılmış) paneller, soğuk palet
- Artı: Daha "modern" görünüm.
- Eksi: Kutular arası boşluk önizlemeden ~16 px yer yer; soğuk ton karanlık odada daha sert. Seçilmedi.

## Karar

**B · Grafit.** Ayrıntı ve maket: `docs/design/README.md`, kaynak `docs/design/kaynak/v3/`.

1. **Dil:** sıcak nötr grafit zemin (`#171615` uygulama, `#1D1C1A` panel, `#262422` alan), metin `#E6E1D8`.
   Renk yalnız anlam taşır: **kehribar** (`#E0A456`) seçim ve odak, **camgöbeği** (`#7FB6C8`) sinyale bağlı
   parametre, **kırmızı** yalnız Karart ve hata, **sarı** yalnız uyarı. Dekoratif durum noktası yok: cihazlar düz
   metin ("Ses: Scarlett 2i2"), renk yalnız sorun olunca. Büyük harf etiket yok. Köşe 6 px (kontrol), 7 px (segment).
2. **Yazı:** Atkinson Hyperlegible Next + Atkinson Hyperlegible Mono (OFL), uygulamayla paketlenir (CDN yok).
   Taban 13 px, sayılar mono ve tabular.
3. **Düzen:** üst çubuk (proje, Kurulum/Sahne/Canlı modu, cihazlar, fps, Karart) · önizleme sütunu (görünüm
   sekmeleri + düzen araçları, önizleme, katlanır sinyal şeridi) · **tek sağ sütun**: üstte Sahne listesi, altta
   ayarlar (Inspector). Sol ikon şeridi kalkar.
4. **Esnek düzen:** sütun kenarı ve liste/ayar sınırı sürüklenir; panel sağa/sola alınır; `⌘\` paneli gizler;
   hazır düzenler **Dengeli / Geniş / Ayar / Odak**; düzen kullanıcı ayarı olarak kaydedilir. Yığın aynı:
   dockview-core (ADR-0015).
5. **Kütüphane** _(yerini aldı: ADR-0038, kalıcı yan panel)_ kalıcı panel değil: "Ekle ⌘K" ile önizleme üstünde açılan katman. **Vision** ayrı panel değil:
   Maske görünümünde katman listesi sağ sütunda.
6. **Kontrol:** sayı parametresi satırın tamamı sürüklenen alan-kaydırıcı (28 px). Bağlı parametre camgöbeği
   kutu + aralık çizgisi + "Ses, bas" etiketi; bağsızda "Bağla" üzerine gelince görünür.

## Sonuçlar

- ADR-0032 §2 (düzen) ve §6 (yoğunluk, renk) bu ADR'ye geçer; §1, §3, §4, §5, §7, §8 geçerli kalır.
- `studio/src/ui/styles/tokens.css` ve kaynağı `docs/design/kaynak/v3/tokens.json` yenilenir; `fonts.css` yeni font.
- `layout.js`, `panels/`, `workspace-model.js`, Outliner/Inspector/kütüphane/Vision paneli etkilenir. Arayüz e2e akışları
  güncellenir (ADR-0031 bütçesiyle). Kayıtlı dock düzeni sürümü artırılır.
- Kurulum, giriş, sahne modu, telefon ekranları yeni dile ayrıca uyarlanır (sonraki tasarım turu).
  _Ek (2026-12-13, Emre):_ ayrı tasarım turu yapılmadı; F14a'da bu ekranların düzeni korunarak Grafit dili uygulandı
  (`docs/phases/F14-plan.md` Kararlar 2). Telefon sayfası studio'da yok, kapsam dışı.
- **Doğrulanacaklar:** Atkinson Hyperlegible Next/Mono'nun Türkçe glifleri (ı İ ğ ş) ve yerel paketlenmesi; dockview-core
  ile sütun içi dikey bölme ve panel tarafı değiştirme; renk kontrastları (`#8F897F` ikincil metin ≥ 4,5:1).
