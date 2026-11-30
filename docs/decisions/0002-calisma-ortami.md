# 0002: Çalışma ortamı: web çekirdek + Electron kabuk

- **Durum:** Önerildi (F3 denemesiyle kanıtlanıp kullanıcı onayıyla Kabul olacak)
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
