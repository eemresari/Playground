# 0002: Çalışma ortamı: web çekirdek + Electron kabuk

- **Durum:** Kabul (2026-12-01, F3 kanıtlarıyla; kullanıcının gece verdiği özerk karar yetkisiyle, sabah teyit edilecek)
- **Tarih:** 2026-11-30
- **İlgili:** ADR-0005, ADR-0007, ADR-0009, ROADMAP F3

## Bağlam

Prototip tarayıcıda çalışıyor. Stüdyo bundan fazlasını istiyor:
- macOS ve Windows'ta aynı davranış (ADR-0009)
- Telefon kumandası için yerel sunucu (ADR-0007)
- Diskten dosya okuma/yazma (proje klasörü, varlıklar)
- Sesli video kaydı
- İleride OSC/UDP, Syphon/Spout/NDI, TouchDesigner köprüsü

İnternetteki efektlerin çoğu HTML/JS/WebGL biçiminde. Kullanıcı bunları kullanabilmek istiyor.

## Seçenekler

### A. Saf tarayıcı
- Artı: Kurulum yok, mevcut kod olduğu gibi.
- Eksi: UDP/OSC, yerel sunucu, Syphon/Spout/NDI yok. Dosya erişimi kısıtlı. Telefon kumandası için yine ayrı bir
  Node süreci gerekir.

### B. Web çekirdek + Electron kabuk
- Artı: Electron Chromium'u içinde taşır → HTML/JS/WebGL/WebGPU kodu tarayıcıdakiyle aynı çalışır. Node erişimi
  (dosya, ağ, native eklentiler) var. İki işletim sisteminde aynı motor.
- Eksi: Büyük paket boyutu. Native eklentiler (Syphon/Spout/NDI) platforma özel derleme isteyebilir.

### C. Tauri
- Artı: Küçük paket.
- Eksi: Sistem webview'i kullanır (macOS'ta WebKit, Windows'ta WebView2). WebGPU ve davranış iki sistemde farklı olur.

### D. Native motor (Rust/wgpu, C++, openFrameworks)
- Artı: En yüksek performans ve donanım erişimi.
- Eksi: Mevcut kod ve HTML efektleri kaybolur, iş yükü çok büyük.

## Karar (öneri)

B. Stüdyo tamamen web kodu olarak yazılır ve tarayıcıda da açılır (geliştirme ve otomatik test için). Native
yetenekler bir **platform adaptörünün** arkasında durur: tarayıcıda kısıtlı, Electron'da tam çalışır.

**HTML efektleri hakkında açık not:** Bir HTML/WebGL efekti kendiliğinden bizim WebGPU hattımıza girmez. İki yol var:
1. **HTML Kaynak operatörü:** Efekt izole bir iframe/canvas'ta çalışır, çıktısı her kare texture olarak sahneye alınır.
   Kopyalama maliyeti olur.
2. **Doğrudan çeviri:** Shadertoy/GLSL/ISF kodu shader operatörüne çevrilir. En hızlı yol.

## Kabul için F3'te kanıtlanacaklar

- Electron'da WebGPU, kamera, MediaPipe ve ikinci ekranda projektör penceresi çalışıyor (macOS; Windows'ta kullanıcı).
- Yerel WebSocket sunucusu + telefonda kumanda sayfası (QR).
- HTML Kaynak: bir WebGL efekti texture olarak WebGPU sahnesinde. Kare başı kopyalama maliyeti (ms) ölçülmüş.
- Bir Shadertoy shader'ı shader operatörüne çevrilmiş.
- Aynı e2e testleri hem tarayıcıda hem Electron'da geçiyor.

## Sonuçlar

- F5 klasör yapısında `platform/` adaptörü ve `electron/` kabuğu ayrı durur. Çekirdek Electron'u bilmez.
- Doğrulanmamış: Electron sürümünün WebGPU desteği, Playwright'ın Electron desteğinin kapsamı. F3'te doğrulanacak.

## Doğrulananlar (F3, 2026-12-01, macOS M-serisi)

Ayrıntı ve ölçümler: `docs/phases/F3-plan.md`, `docs/ROADMAP.md` F3 notları, `app/test-results/f3-metrics.json`.

- **Sürüm:** Electron 45.5.0, Chromium 156.0.8078.109, Node 24.22.3. ESM ana süreç çalışıyor.
- **WebGPU:** Ek Chromium anahtarı gerekmeden gerçek adaptör (apple / metal-3, fallback değil), `isWebGPUBackend`,
  `timestamp-query` var.
- **Kamera + MediaPipe:** Sahte ve gerçek kamera açılıyor; segmentasyon 29,6 fps, 9,1 ms (sahte kamera).
- **Projektör penceresi (R1):** `window.open` popup'ı aynı süreçte kalıyor, opener WebGPU ile popup canvas'ına çiziyor.
  Koşul: projektör penceresinin `webPreferences`'ı opener'la aynı kalmalı (Electron 45 kuralı). İkinci ekran seçimi
  sahte ekran listesiyle doğrulandı; gerçek ikinci ekran kullanıcı kontrolünde.
- **Üretim modu:** `studio://app` özel protokolü (wasm, modeller, localStorage kalıcı). B planına (yerel HTTP) gerek
  kalmadı. Açılış: `studioReady` ~1,1–1,3 s, projektör bağlı ~1,9–2,4 s.
- **FPS:** Varsayılan sahne + 1280×720 projektör: 120 Hz ekranda 120 fps (`displayFrequency` oranı 1,0).
- **Yerel sunucu + telefon (ADR-0007):** Node `http` + `ws`, token'lı WebSocket, QR (yerel `qrcode`). Loopback RTT
  p50 0,9 ms.
- **HTML Kaynak:** Aynı origin iframe canvas'ı → `CanvasTexture` (`copyExternalImageToTexture`). Kare başı CPU kopya
  p50 0,1 ms (960×540 ve 1080p); GPU farkı ölçüm gürültüsü düzeyinde. Uygulanabilir.
- **Doğrudan çeviri:** Shadertoy "Grid glow tracer" (CC0) TSL'e çevrildi, orijinale göre maks. fark 1/255.
- **Test:** Aynı e2e testleri Chromium'da (19/19) ve Electron'da (31/31) geçiyor; Playwright `_electron` yeterli.
  Not: Playwright'ın `--force-color-profile=srgb` anahtarı Electron'a kendiliğinden geçmez, açıkça verilir.
- **Paketleme:** ADR-0014 (electron-builder `--dir`), macOS `.app` açıldı. macOS'ta paket adı ASCII olmalı.
- **Doğrulanmayan (kullanıcı):** Windows + RTX 5070, gerçek ikinci ekran/projektör, gerçek telefon ve güvenlik duvarı,
  pencere küçültülünce projektör akışı (otomasyonda OS küçültmeyi uygulamadı).
