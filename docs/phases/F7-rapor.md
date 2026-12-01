# F7 raporu (çekirdek tur): Sinyaller ve bağlama, arayüzsüz

Faz kapısı 2026-12-01 07:30, kullanıcının verdiği özerk karar yetkisiyle onaylandı. F6 (Sahne görünümü) tasarım
erişimi beklediği için bu tur öne alındı; el/poz (F7b) ve tasarımlı "+ Bağla" menüsü (F6) kapsam dışı.

**Yapılanlar**
- Bağlama motoru (`studio/src/core/signals/`): normalize → üstel yumuşatma → eğri → ters → aralık → hedef kırpma;
  sinyaller topolojik sırada, sonra nesneler. Çözülen değer store'a, geçmişe, otomatik kayda girmez (ADR-0019).
- `lfo` (sin/üçgen/kare/testere, hız, faz) ve `audio` (seviye, bas/orta/tiz, flux, onset, vuruş, BPM) sinyal operatörleri.
- Ses girdisi (`core/inputs/audio.js`): mikrofon + dosya, tek AudioContext/AnalyserNode, realtime-bpm-analyzer
  (worklet `?url`, üretim CSP'si altında çalışıyor). Electron yalnız mikrofon iznine evet der; macOS Info.plist metni.
- Teknik kabukta: LFO ekle, Ses ekle, Mikrofon / Dosya… / Durdur, seçili parametre için basit "Bağla" ve bağlantı listesi.

**Testler:** birim 381/381 · e2e 63/63 (Chromium + Electron, 3 kasıtlı atlanan, 4,4 dk) · inceleme: kritik yok,
2 orta + 5 düşük/stil, hepsi düzeltildi.

**Kütüphaneler:** realtime-bpm-analyzer 6.3.1 `dependencies`'e (F4 seçimi). Ses öznitelikleri kendi kodumuz (Meyda reddi).

**Ölçümler (macOS M-serisi)**

| Ölçüm | Değer |
|---|---|
| 2 Hz bas → bağlı opaklık | 2,00 Hz (çözülmüş değer ve piksel; Chromium ve Electron) |
| BPM (fikstür) | 120,00, ~4,2 s'de oturur (dev ve Electron üretim) |
| LFO → x | 2,00 Hz |
| Yüz/gövde oranı, ses bağlıyken | 0,152 (sınır 0,20) |
| Köprü kare başı | p95 0,1 ms (bütçe 0,5) |
| Ses açık/kapalı kare oranı | Chromium 1,00 · Electron 0,998 |
| Mikrofon açılış (sahte cihaz) | ~0,2 s |

**Otomatik düzeltilenler (1 tur):** mikrofon izni beklerken dosya seçilince oluşan kaynak yarışı; dosya boyut (100 MB),
süre (20 dk) ve tür sınırı; operatörlere salt okunur ses cephesi; sayı olmayan hedef parametre savunması; mikrofon
çıkarılınca / ses bağlamı askıya alınınca durum; boş aralık kutusu reddi; `audioUpdateMs` ölçüm kancası.

**Senin kontrol etmen gerekenler**
1. `cd studio` → `npm run studio`: Şekil ekle, Ses ekle → "Mikrofon" → müzik çal; şekli seç, Opaklık'ı ses → bas'a
   "Bağla": şekil ritimle yanıp sönmeli. LFO ekle → x'e bağla: şekil sağa sola gitmeli.
2. macOS ilk mikrofon izni istemi; Windows'ta mikrofon gizlilik ayarı kapalıyken uygulama çökmeden "reddedildi" demeli.
3. Gerçek müzikte BPM ve onset makul mü; yumuşatma ve eğri hissi.
4. Değerler: `signals.smoothMaxSec` 1 s ve `inputs.audio.maxFileSec` 1200 s (benim seçimim).

**Açık kalanlar / riskler**
- Düzeltme turunda ses e2e'leri bir kez 8 testte boş girdiyle düştü; aynı komutun tekrarında ve kapıda geçti. Neden
  doğrulanmadı (eşzamanlı oturumlar / ses aygıtı paylaşımı şüphesi). Kararsız olabilir; tekrar ederse araştırılmalı.
- Electron testlerinde `--use-fake-ui-for-media-stream` kullanılmıyor (kabuğun izin işleyicisini atlıyordu).
- F7b: el/poz sinyalleri (MediaPipe, 1€ filtresi) F8 kamera hattıyla birlikte. Tasarımlı bağlama menüsü F6.

**Gece verdiğim kararlar (teyit et):** ADR-0019 → Kabul; F6'yı atlayıp F7 çekirdeğini öne alma; yukarıdaki iki değer.

**Sonraki adım:** F6 için Claude Design tasarım bağlantılarının yeniden paylaşılması; ardından F6, F7b, F8.
