# F6b raporu: varlıklı nesneler (görsel, video, 3D model)

Tarih 2026-12-01 · dal `faz/06b-varliklar` · plan `docs/phases/F6b-plan.md` · karar ADR-0020 (Kabul).

## Yapılanlar
- Varlık deposu (ADR-0020 A): içerik adresli (sha256), Electron `userData/varliklar/` (8 MB IPC parçaları, artımlı
  karma, tekilleştirme, oturum sınırı, gezinme/çöküş/boşta iptali, Windows için artan beklemeli `rename`), tarayıcı
  IndexedDB. Renderer yol görmez; Electron `varlik://depo/<sha256>` (salt okunur, tek aralık 206, HEAD, 405/404/416).
- `asset` parametre türü, `asset.register` komutu (tek geri al adımı), kural 9, proje dosyası sürüm 2 (`assets` tablosu,
  yalnız başvurulanlar, kanonik) + `migrations[1]` (v1 açılır, v2 kaydedilir).
- `image`, `video` (sessiz, döngü, Hız bağlanabilir), `model` (GLB; Draco/Meshopt yerel çözücü; düğüme kapsanmış ışık,
  spin) operatörleri; `ctx.assets` (doku/video/glTF, başvuru sayımı, `fail`, yer tutucu); eksik/hatalı → yer tutucu +
  uyarı, proje reddedilmez.
- UI: Inspector "Dosya seç…" satırı (eksik/hata/ilerleme), Kütüphane altında kompakt dosya bırakma alanı, Outliner uyarı
  ışığı, açılışta tek "Eksik varlık" uyarısı, pencere düzeyinde dosya bırakma engeli.
- CSP: `script-src 'self' 'wasm-unsafe-eval'`, `img/media/connect-src` + `varlik:` (dış origin yok).

## Testler
- Birim 1050/1050 + perf 1/1 (605 → 1050; 445 yeni). E2E tam koşu 135 geçti, 5 kasıtlı atlanan (F5/F6a ile aynı),
  10,5 dk (Chromium + Electron). E72–E85 + E84b iki projede (E80 üretim CSP'si, E81/E85 yalnız Electron).
- Kasıtlı sözleşme değişikliğiyle güncellenen mevcut testler (K41): `project-core` "NaN…, boyut sınırı, bozuk JSON"
  (daha yeni sürüm = güncel + 1), "sahte v1→v2 taşıması" → "sahte v2→v3 taşıması uygulanır", `hardening-core` "~20 MB
  dosya" (`assets: []`), `hardening-electron` "CSP: yalnız build'de…" (`'unsafe-eval'` tırnaklı belirteç),
  `platform/browser` "iki adaptör de aynı yüzü sunar" (`assets`), `styles-config` sayı izin listesi (`100`),
  `electron/projector.spec.js` `studioHost` anahtar listesi (+5). `test/unit/support/scan.js`: üye çağrısı `.import(`
  dinamik içe aktarma sayılmaz.

## Ölçümler (macOS M-serisi; Chromium 159 / Electron 45.5.0)
- Ekle → görünür: yer tutucu 1 kare, görsel `ok` ile aynı kare. Konum X +0,5 → +270,00 px; Yükseklik 1 → 0,5: 360 → 180 px.
- Video görünür 32–61 ms, kare farkı 81–86/255, döngü 1, Hız 2 → 1,995–1,998; `seeked` < 1 ms (yerel dosya).
- Model Dönüş Y farkı 133/255; ön yüz luma 0,871 (ışık düzeltmesinden önce 1,0 doygun).
- Yüz/gövde: Görsel 0,15, Video 0,079, Model 0,162 (eşik 0,20).
- E85 Electron: FPS 119,9 @ 120 Hz, UI saati p95 0,20 ms; 128 MB içe aktarma 213–286 ms (eşik 1000), notify p95 3–5 ms.
- T10b: 256 MB IPC ~600 MB/s; Draco çözme 20 ms; `maxTextureDimension2D` 8192 (adaptör 16384).

## Düzeltme turları (1)
İnceleme (T17) + birim + e2e bulguları tek turda: başarısız istekte kira/URL bırakılmıyordu (durum takılı, sayaç
sızıntısı), model yerleştirme hatası (`ctx.assets.fail`), hızlı geri al/yinele'de blob URL'nin yükleme sürerken
bırakılması (E84b), gezinme/çöküşte içe aktarma oturumu iptali + boşta zaman aşımı, Windows `rename` yeniden denemesi ve
tekilleştirme yarışı, depodan silinen dosyanın `missing` sayılması, iletide `{name}`, tarayıcı deposunda bellek kopyası
ve kota iletisi, model ışık doygunluğu, Kütüphane bırakma alanının sıkıştırılması (178 → 82 px).

## ADR-0020 içinde kalan uygulama ayrıntıları (teyit)
`import` `onProgress`; AVIF/HEIC `ftyp` markaları dışlanır; çözücü kopyası Vite eklentisinden de; `window.studio.assets`;
bozuk ama imzası geçerli görsel içe aktarılır, hata render'da (`decode`); `ctx.assets.fail`; config `assets.decodeTimeoutMs`
20 s, `video.frameFallbackMs`, `messages.quota`; Electron `assets.sessionIdleMs` 60 s, `renameRetry` (~5 s).

## Açık kalanlar
- Windows/RTX 5070: H.264 MP4, `maxTextureDimension2D`, `rename`/antivirüs, uzun yol; paketli `.app`/exe'de `varlik://`
  ve Draco; gerçek Finder/Explorer sürükle-bırak; 1–2 GB video içe aktarma süresi.
- Model ışığı yalnız ön yüzde ölçüldü; beğeni kullanıcıda. Mac → Windows taşımada varlıklar eksik görünür ("varlıklarla
  dışa aktar" ayrı iş). Depo çöp toplamasız büyür.
- E85 bir kez (düzeltme turunda, kaynak eşzamanlı değişirken) "Execution context was destroyed" ile düştü; tek başına
  ve kapı koşusunda geçti. Kök neden doğrulanmadı.
