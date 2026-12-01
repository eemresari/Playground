# F5 raporu: Yeni iskelet + graph veri modeli

Faz kapısı 2026-12-01 sabahı (06:20), kullanıcının verdiği özerk karar yetkisiyle onaylandı. Teyit listesi en altta.

**Yapılanlar**
- Eski prototip `legacy/app/`'e taşındı (salt okunur, `.claude/settings.json`); yeni uygulama `studio/` (ADR-0016).
- Graph modeli + komutlar + undo/redo + proje dosyası `.studyo` + sürüm taşıma + otomatik kayıt (ADR-0017; immer,
  valibot).
- Render: WebGPU program sahnesi → güvenlik bileşimi (yüz koruma, kapatılamaz) → projektör ve önizleme; graph → render
  köprüsü; operatör sözleşmesi + ilk operatör `shape` (ADR-0018).
- Platform adaptörü (tarayıcı: localStorage/indirme; Electron: `studioHost` preload, `fs`, native diyaloglar, atomik
  yazım). Electron kabuğu F3'ten taşındı ve sıkılaştırıldı. Teknik arayüz kabuğu (F6'da tasarımlı Sahne görünümü).

**Testler:** birim 279/279 · e2e 41/41 (Chromium + Electron, 3 kasıtlı atlanan, 2,0 dk) · legacy birim 268/268,
e2e 82/82 (taşıma sonrası) · inceleme: kritik yok, 3 önemli + 8 küçük, hepsi düzeltildi ya da F6'ya not.

**Kütüphaneler:** immer 11.2.14, valibot 1.5.0 `dependencies`'e girdi (F4 seçimi). Yeni kütüphane yok.

**Ölçümler (macOS M-serisi)**

| Ölçüm | Değer |
|---|---|
| Komut (1200 düğüm) p95 | setParam 0,18 ms · node.add 0,30 ms · geri al 0,17 ms |
| Büyük dosya | 19,5 MB 49 ms; döngülü dosya 38 ms'de reddedilir |
| Boş sahne | projektör + önizleme tüm pikseller 0 |
| Komut → piksel | 1 kare (Electron 8 ms) |
| Yüz/gövde oranı | 0,15 (sınır 0,20) |
| Güvenlik bileşimi | 720p 0,8 ms · 1080p 1,2 ms / kare |
| Electron açılış | `studioReady` ~330 ms, `--smoke` 0,55 s |
| FPS | Electron 120 (120 Hz ekran); Chromium headless 30 (headless'a özgü) |

**Otomatik düzeltilenler (2 tur)**
1. Açılamayan dosyanın yolu "mevcut proje" kalıp Kaydet'te üzerine yazılabiliyordu → yol yalnız yükleme onaylanınca.
2. Döngü denetimi O(E·(V+E)) → tek geçiş (Tarjan) + düğüm/bağlantı sınırı.
3. Siyah zemin operatör güncellemesinden sonra ve bileşimden önce de uygulanıyor; config derin donmuş.
4. Otomatik kayıt kuyruğu sıra numaralı; UTF-8 BOM; `isPlainObject` prototip denetimi; kararlı bağlantı sırası.
5. Electron: bozuk kayıt rename yeniden denemesi, uzantı sonradan eklenince üzerine yazmama, paketlide loopback kapalı,
   üretim build'inde CSP, kapanış hatasında pencere kapanır.
6. Tur 2: E42'deki `studioHost` anahtar listesi yeni `projectOpened` kanalıyla güncellendi.

**ADR'den bilinçli sapmalar (teyit et)**
- `node.add` komutunda operatör kimliği `operator` alanında (`type` komut adı).
- `node.add` / `connection.add` isteğe bağlı `id` alır (komut günlüğü yeniden oynatma).
- Doğrulama immer tarifinden önce, donmuş durumda (sonuç aynı).
- Geri al/yinele kendi yama uygulayıcımızla (immer `applyPatches` `constructor` kimliğini reddediyor).
- Eksik operatörlü düğümün parametreleri elle doğrulanıyor (valibot `record` `__proto__`/`constructor`'ı atlıyor).
- Platform yüzüne `project.reset()`, `project.opened(token)`, `onBeforeClose(fn)` eklendi.

**Senin kontrol etmen gerekenler**
1. `cd studio` → `npm install` → `npm run studio`: tarayıcısız pencere, üstte Yeni/Aç/Kaydet, Geri al/Yinele,
   Şekil ekle, Projektör. Şekil ekle → önizlemede ve projektörde beyaz kare. Opaklığı değiştir, Cmd/Ctrl+Z.
2. Kaydet → Yeni → Aç: aynı sahne geri gelmeli. Uygulamayı kapatıp açınca son durum (otomatik kayıt) gelmeli.
3. Windows: Türkçe/OneDrive yolunda kaydet, Görev Yöneticisi ile kapatınca otomatik kayıt; `npm run paketle`.
4. Gerçek projektör/ikinci ekran: projektör penceresi orada çerçevesiz açılmalı.
5. Eski uygulama hâlâ `cd legacy/app` → `npm run studio` ile açılır (efektler F8'e kadar orada).

**Açık kalanlar / riskler**
- Test kancalarının kodu üretim paketinde duruyor (çalışma anında kapalı: `?test=1` gerekir, paketli adres sabit) →
  F6'da derleme dışı.
- Yeni/Aç'ta kaydedilmemiş değişiklik onayı yok → F6.
- Yüz koruma mekanizması hazır ama F5'te yüz kaynağı sentetik; canlı kamera yüzü F8'de. F8'e kadar `studio/` çıktısı
  kişilere yansıtılmamalı.
- `window.studio.store` tam yetkili; kullanıcı kodu (HTML Kaynak/Shadertoy) aynı realm'de çalışmadan önce yeniden ele
  alınmalı.
- Alt ajanın tam e2e koşusu otomatik izin sınıflandırıcısınca bir kez reddedildi; faz kapısı koşusunu ana oturum yaptı.

**Gece verdiğim kararlar (teyit et):** ADR-0016, 0017, 0018 → Kabul; yukarıdaki sapmalar; `legacy/**` düzenleme yasağı.

**Sonraki faz:** F6, Sahne görünümü (dockview panelleri, Outliner, Viewport, Inspector, temel nesneler; ADR-0015).
