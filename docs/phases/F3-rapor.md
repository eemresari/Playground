# F3 raporu: Çalışma ortamı kanıtı → ADR-0002

Faz kapısı 2026-12-01 gecesi, kullanıcının verdiği özerk karar yetkisiyle onaylandı. Sabah teyit edilecekler en altta.

**Yapılanlar**
- Stüdyo artık masaüstü uygulaması: `cd app` → `npm run studio` ile tarayıcısız "Projeksiyon Stüdyosu" penceresi
  (Electron 45.5.0). Türkçe uygulama menüsü, tek örnek kilidi.
- Projektör penceresi: ikinci ekran varsa açılışta orada, çerçevesiz ve saf siyah zeminle; ekran sökülünce ana ekrana
  çerçeveli pencere olarak geçer. Tek ekranda menü › Stüdyo › Projektör penceresi.
- Telefon kumandası kanıtı: menü › Telefon kumandası… → QR → telefonda "Merhaba" stüdyoda görünür (token'lı WebSocket).
- HTML Kaynak efekti (WebGL sayfası → WebGPU texture) ve Shadertoy çevirisi "Grid Glow" (CC0) efekt kütüphanesinde.
- Çift tıkla açılış: `npm run paketle` → `release/` altında `.app` / `Projeksiyon Studyosu.exe` (ADR-0014).

**Testler:** birim 190/190 · e2e 50/50 (Chromium 19, Electron 31; 5,1 dk) · inceleme: 1 kritik + 4 önemli + 5 küçük
bulgu, hepsi düzeltildi (biri bilinçli risk kabulü, aşağıda).

**Kütüphaneler:** kullanılıyor: electron 45.5.0, ws 8.23.1, qrcode 1.5.4, electron-builder 26.18.0, jsqr 1.4.0
(yalnız test). Ret: Electron Forge (Vite yapısını yeniden düzenletir). Yedek: qrcode-generator, Star Nest shader.

**Ölçümler (macOS M-serisi, 120 Hz ekran)**

| Ölçüm | Değer |
|---|---|
| Electron FPS (gommage + 1280×720 projektör) | 120 (ekranla aynı) |
| Açılış → hazır / projektör bağlı | ~1,1–1,3 s / ~1,9–2,4 s (ilk soğuk açılış ~13,6 s) |
| MediaPipe (sahte kamera) | 29,6 fps, 9,1 ms |
| HTML Kaynak kare başı kopya | 0,1 ms (960×540 ve 1080p) → uygulanabilir |
| Shadertoy çeviri farkı | maks. 1/255 |
| Grid Glow maliyeti | ağır: 1080p ~42 ms (Apple GPU), 120 Hz ekranda ~65 fps |
| Telefon gidiş-dönüş (yerel) | p50 1 ms |
| Paket | `.app` 365 MB, 11 s |

**Otomatik düzeltilenler (1 tur):** E11 Electron'da düşüyordu → kök neden P3 ekranda sRGB profilinin Electron'a
geçmemesi, test argümanına eklendi (baseline değişmedi). Kumanda sunucusu: bozuk URL'de çökme, açma/kapama yarışı,
kalp atışı ve hız sınırı. Paketli sürümde test ortam değişkenleri kapalı. Alt çerçeve gezinme kısıtı, izin denetimi
sıkılaştı. Projektör çerçevesi ekran değişiminde doğru. Postinstall ağ yokken düşmüyor.

**Senin kontrol etmen gerekenler**
1. **Windows + RTX 5070:** `cd app` → `npm install` → `npm run fetch-models` → `npm run studio`. Pencere açılmalı,
   tarayıcı açılmamalı. Panelde FPS; terminalde `[studio] hazır <ms>` satırı.
2. **Projektör:** bağlıyken uygulamayı aç → projektörde çerçevesiz siyah pencere. Kabloyu çıkar/tak → çökmemeli.
3. **Kontrol penceresini küçült** → projektör akmaya devam etmeli (otomasyonda OS küçültmeyi uygulamadı).
4. **Gerçek kamera + kişi:** maske ve yüzde ışık kısık (göz güvenliği).
5. **Telefon:** menü › Telefon kumandası… → QR'ı okut → "Merhaba". Windows Güvenlik Duvarı sorarsa **Özel ağ**.
6. **Çift tık:** `npm run paketle` → `release\win-unpacked\Projeksiyon Studyosu.exe`. SmartScreen: Ek bilgi › Yine de
   çalıştır.
7. **Görsel beğeni:** Grid Glow (Shadertoy) ve HTML Kaynak efektleri.
8. Shadertoy kaynağı: gist'in 1. satırı `// CC0: Grid glow tracer` (shadertoy.com otomatik erişime kapalıydı).

**Açık kalanlar / riskler**
- Kumanda sunucusu tüm ağ arayüzlerini dinliyor (0.0.0.0), `GET /` token'sız. Kanıt fazı için risk kabul; kumanda
  fazında tek arayüz + ADR-0007 notu.
- Grid Glow ağır; ürünleşirken kalite/çözünürlük parametresi gerekir.
- Kontrol penceresi arka plandayken akış Chromium anahtarlarına dayanıyor; kalıcı çözüm (motoru projektör penceresinde
  ya da worker'da sürmek) F5 kararına not.
- macOS ve Windows'ta paket dosya adı ASCII (`Projeksiyon Studyosu`), görünen ad Türkçe.

**Gece verdiğim kararlar (teyit et)**
- ADR-0002 → Kabul (F3 kanıtlarıyla). ADR-0014 → Kabul (bunu sen onayladın).
- Shadertoy olarak Grid glow tracer (CC0) seçildi; lisans testi gist URL'sini kabul edecek şekilde gevşetildi.
- Electron ikilisi `npm install` sırasında iner (postinstall), ağ yoksa uyarıyla geçer.
- Exe dosya adı ASCII.
- bindHost 0.0.0.0 risk kabulü.

**Sonraki faz:** F4, kütüphane keşfi ve `lab/` altında uygulama içi deneme.
