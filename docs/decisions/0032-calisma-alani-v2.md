# 0032: Çalışma alanı v2 (arayüz yeniden düzeni)

- **Durum:** Kabul (Emre maketi onayladı, 2026-12-08); §2 ve §6 yerini aldı: 0035 (2026-12-12)
- **Tarih:** 2026-12-08
- **İlgili:** ADR-0011 (tasarımı kullanıcı seçer), ADR-0015 (arayüz yığını), ADR-0029 (Düzenle görünümü), ADR-0030 (fx)

## Bağlam

F6–F10'da arayüz parça parça büyüdü. Sol panel Sahne, Vision ve Kütüphane'yi tek sekme şeridinde topluyor: nesne
eklerken sahne listesi görünmüyor. Projektör kartı sağ sütunun büyük kısmını alıyor, Inspector dar kalıyor. Paneller
katlanamıyor, canlı gösteri için "yalnız önizleme" modu yok. Kontroller 40 px, aralıklar geniş: ekran kalabalık ama
bilgi az. Kütüphane düz liste ve 25 operatörle bile taranması zor; F13 ile ~50'ye çıkacak. Emre "daha modern, sade,
rahat çalışılabilir" bir çalışma alanı istedi ve tasarım kararını Claude'a bıraktı (2026-12-07).

## Karar

1. **Yığın aynı:** vanilla ESM + dockview-core + `tokens.css` (ADR-0015). Yeniden yazım değil, yeniden düzen.
2. **Düzen:** sol 48 px ikon şeridi (Sahne, Kütüphane, Vision, Kurulum, Ayarlar); paneller ikonla açılır/katlanır,
   Sahne ve Kütüphane yan yana açılabilir. Ortada büyük önizleme, görünüm/ayna/kaynak seçici altta yüzen ince araç
   çubuğunda. Sağda tam boy Inspector, katlanır grup başlıkları (manifestteki `group`). Projektör kartı üst çubukta
   durum çipine iner. Alt sinyal şeridi katlanır (32/96 px).
3. **Sahne modu** (`Tab`): tüm paneller gizlenir, yalnız önizleme ve üst çip kalır. `Tab` yalnız odak metin
   alanında değilken sahne moduna geçer; panel içinde normal odak gezintisi sürer (Emre onayı 2026-12-08).
4. **Komut paleti** (`⌘K`/`Ctrl+K`) ve **kısayol kartı** (`?`). Ayarlar ve Kurulum modal yerine sağdan çekmece.
5. **Kütüphane v2:** arama + kategori çipleri + önizleme görselli kart ızgarası. Manifeste isteğe bağlı `category`
   alanı (`validate.js`, `operators/README.md`). Görseller `scripts/thumbs.mjs` ile headless render edilir (elle).
6. **Yoğunluk:** kontrol 32 px, taban yazı 13 px, panel köşe 10 px, panel arası 6 px; renkler hafif nötrlenir, tek
   vurgu. Hex yalnız `tokens.css`'te kuralı sürer.
7. **ADR-0011 süreci:** bu yeniden düzen için Claude Design varyasyonları yerine tek statik maket
   (`docs/design/kaynak/ekranlar/calisma-alani-v2.html`) Emre'ye gösterilir; onayı seçim yerine geçer.
8. Kayıtlı dock düzeni sürümü artırılır; eski kayıt sessizce varsayılana döner.

## Sonuçlar

- Artı: Önizleme ve Inspector büyür; nesne eklerken sahne görünür kalır; canlı gösteride tek tuşla temiz ekran;
  büyüyen kütüphane taranabilir.
- Eksi: F6–F10 e2e arayüz akışları güncellenir (F11 sonrası az sayıda). Eski kayıtlı düzenler sıfırlanır.
