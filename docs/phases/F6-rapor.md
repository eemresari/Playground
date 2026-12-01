# F6a raporu: Sahne görünümü (paneller, Outliner, Viewport, Inspector, + Bağla, nesneler)

Faz kapısı 2026-12-01. F6 kullanıcı onayıyla ikiye bölündü: bu rapor **F6a**. F6b (görsel/video/3D model) ADR-0020'ye
bağlı, başlanmadı. Dal `faz/06-sahne-gorunumu`, commit yok; onay bekleniyor.

**Yapılanlar**
- Seçilmiş tasarıma göre tam arayüz (`studio/src/ui/`): dockview panelleri (Sahne/Kütüphane, Önizleme, Sinyaller,
  Projektör, Inspector), düzen kaydı + "Düzeni sıfırla", eski teknik kabuk (`ui/shell.js`) kaldırıldı.
- Outliner (üstteki önce, sürükle-bırak sıra, F2 yeniden adlandırma, Görünür, Delete + tek geri al), Inspector
  kontrolleri (kaydırıcı, metin, renk, seçim, anahtar), düzenleme oturumu = tek geri al adımı.
- "+ Bağla" menüsü (kaynak çipleri, aralık/yumuşatma/eğri/ters, düzenle, kaldır; döngü ve kendisi menüde yok) ve
  sinyal şeridi (canlı seviye çubukları).
- Yeni operatörler: `line` (dalgalı şerit), `text` (MSDF, Türkçe glifler, Manrope 700 varsayılan); fontlar çevrimdışı.
- Kaydedilmemiş değişiklik onayı (yalnız Yeni/Aç; Electron'da yerel diyalog), test kancaları paket derlemesinden çıkarıldı.
- ADR-0020 Varlıklar yazıldı (Kabul; saklama A senin seçimin), F6b'nin temeli.

**Testler:** birim 605/605 + perf 1/1 · e2e tam koşu Chromium + Electron 97/98 (5 kasıtlı atlanan, 7,8 dk); düşen tek
test (E59 Electron) düzeltildi, ilgili iki dosya Electron'da yeniden koşuldu: 16/16 (2 kasıtlı atlanan) · `npm run build`
temiz · inceleme: bulgular düzeltme turu 1'de giderildi.
Kaldırılan test yok: `test/unit/ui/shell-helpers.test.js` (parseRangeInput, 3 test) `test/unit/ui/params.test.js`'e taşındı (K20).

**Kütüphaneler:** eklenen `dockview-core` 8.11.0, `three-msdf-text-utils` 1.2.1, `@fontsource-variable/manrope` 5.3.0,
`@fontsource/dm-mono` 5.3.0, dev: `msdf-bmfont-xml` 2.8.0 · ret: `tweakpane` 4.0.5 (renk açılır paneli Inspector
kaydırmasında kırpılıyor, tek kontrol için ~150 KB) → yerel `<input type=color>`.

**Ölçümler (macOS M-serisi; Chromium / Electron)**

| Ölçüm | Değer |
|---|---|
| Ekle → görünür (K1) | şekil, çizgi, metin: 1 kare (ikisinde de; metin önceki turda 3–4 kareydi) |
| Konum X +0,5 (K2) | projektör +270,00 px (sanal 1920), önizleme +268,8 |
| Önizleme FPS, boş / 3 nesne | 60 / 60 · 120 / 120 |
| UI saati p95, 20 nesne + 10 bağ (K16, ≤ 1,5 ms) | 0,40 / 0,30 ms; Inspector açık/kapalı kare oranı 0,997 |
| Panel yeniden boyutlandırma FPS oranı (K10) | 1,00 |
| Şerit çubuğu − çıkış farkı / güncelleme | 0,011 / 0,021 · 30 Hz |
| LFO 2 Hz → Konum X (K7) | 2,00 Hz |
| Yüz/gövde oranı, yüzü örten metin / çizgi (≤ 0,20) | 0,149 / 0,150 |
| `npm run paketle` | Playground.app 281 MB, test kancası dizgeleri 0 |

**Otomatik düzeltilenler (2 tur)**
1. İnceleme bulguları: Delete/Backspace yalnız odak gövde/canvas/Outliner'dayken siler; diyalog açıkken Delete/F2/Esc
   genel dinleyiciye düşmez; Outliner yalnız seçim değişince kaydırır; `ipcRules` güvenli `replace`; projektör açma hatası
   bildirime; sabitler config'e. Ayrıca ilk Metin'in 3–4 kare gecikmesi font ön ısıtmasıyla 1 kareye indi (E56).
2. E59 Electron: test yardımcısı menüden geri al/yinele tıklayıp IPC'nin uygulanmasını beklemeden dönüyordu; yardımcı
   artık geçmiş değişene kadar bekliyor (uygulama hatası değil, test yarışı). Eşik gevşetilmedi.

**Senin kontrol etmen gerekenler** (`cd studio` → `npm run studio`)
1. Tasarım benzerliği: `studio/test-results/objects-E56-ekle-→-görünür-8d487-öşe-yaması-0-Türkçe-glifler-electron/e56-tam-arayuz.png`
   ya da uygulamada 1440×900.
2. Tasarımdan farklar: bağlı kaydırıcının tutamağı taban değerde durur (tasarımda oynuyordu); üst çubukta durum
   iletisi var (tasarımda yok).
3. Hiç kaydedilmemiş otomatik kayıt açılışta "kirli" görünür (Yeni dersen onay sorar).
4. Windows: DPR ölçekleme, Türkçe klavyede kısayollar (Ctrl+Z, F2, Delete).
5. Gerçek projektörde metin/çizgi okunurluğu ve ilk Metin'in görünme süresi gerçek GPU'da.

**Açık kalanlar / riskler**
- `npm test` ikiye bölündü (`vitest run --exclude perf-core && npm run test:perf`): K12 perf testi 40 dosyalık paralel
  koşuda 2,1–2,9 ms ölçüyor (sınır 2), tek başına p95 0,33 ms. Eşik değişmedi, yalnız izole koşuyor.
- Karartma (blackout) ve kapanışta kaydetme onayı bu fazda yok (otomatik kayıt korur); sonraki faza.
- Chromium'da E37 Electron projektör / E36 üretim modu, Electron'da E40 / E67 tarayıcı / E71 kasıtlı atlanıyor
  (ilgili projede koşuyorlar).

**Teyit et (özerk verdiğim kararlar):** ADR-0020 teknik ayrıntıları (`varlik://` şeması, CSP `'wasm-unsafe-eval'`,
boyut sınırları) · tweakpane reddi · kapanışta onay yok · `npm test` bölünmesi · metin varsayılanı Manrope 700.

**Sonraki adım:** onayla birlikte F6a commit + main'e birleştirme; ardından F6b (görsel/video/3D model, ADR-0020).
