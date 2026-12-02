# F9 planı: Sağlamlaştırma (çekirdek kesimi, ADR-0026)

- **Dal:** `faz/09-saglamlastirma`. **Kapsam:** ROADMAP "Çekirdek" listesindeki üç madde (karartma, kapanışta onay, macOS paket testi) +
  §7'deki "fark edilen eksikler" bu turun dışında (kullanıcı kararı). Windows/RTX 5070 → Sonra (2026-12-02).
- **Dayandığı ADR'ler (hepsi Kabul):** 0006 (madde 3 blackout), 0018 (§4 "Blackout bu geçişle aynı yerdedir"), 0022 (otomatik
  blackout ayrı karar; F9'da yalnız elle düğme), 0014 (paket + Playwright paketli ikiliyi süremez), 0016, 0026. Yeni ADR gerekmez
  (aşağıdaki §1 kararları plan düzeyinde; kullanıcı itiraz ederse ADR açılır).
- **Süre / kapı:** ≈ 3 saat duvar saati (≈ 5 saat ajan emeği). Tek kapı. Eksikler (§7) ayrı alt kapıdır (F9b), bu planın parçası değil.
- **Tasarım (ADR-0011):** Projektör kartındaki "Karart" düğmesi seçili tasarımda var (`docs/design/README.md` satır 10, Önizleme 1 ·
  projektör kartı). "KARARTMA" rozeti seçili tasarımda yok: küçük durum rozeti, mevcut "Yüz koruma açık" rozeti stilinden türetilir
  (yeni ekran değil); görsel beğeni kullanıcı kontrolünde.

## 1. Kararlar (plan)

**Karartma**
1. **Yeri:** güvenlik bileşimi (`core/render/safety.js`). Tek `blackout` uniform'u, projektör geçişinde son çarpan: `rgb × faceK × (1 − blackout)`;
   sonuç saf `0x000000` (ADR-0006). Operatör bağlamına (`ctx`) ve operatör dizinlerine **hiç açılmaz** (ADR-0018 §4). Yüz korumayı
   zayıflatmaz (yalnız ek karartır; `faceDim()` hesaplanmaya devam eder).
2. **Durum nerede:** render çekirdeğinde tek boolean (`api.blackout.get/set/toggle`), `window.studio.blackout` ve `commands.toggleBlackout`
   ile açılır. Projektör penceresi **ayrı süreç/kanal gerektirmez**: projektör canvas'ı kontrol penceresindeki motordan çizilir
   (`src/projector.js` yalnız tam ekran). IPC/BroadcastChannel yok; karartma bir sonraki kompozit karesinde (≤ 1 kare) geçerli.
3. **Proje dosyasına yazılmaz, undo'ya girmez, dirty'yi tetiklemez, ayara da yazılmaz.** Gerekçe: bir performans/oturum güvenlik durumu,
   içerik değil. Geri alma/Yeni/Aç karartmayı kaldırırsa sahnede beklenmedik ışık (göz güvenliği) çıkar; karartmayı yalnız kullanıcı elle
   kaldırır. Açılışta **kapalı** başlar (yeniden açılan uygulamada ya da yüklenen projede sürpriz siyah ekran istenmez). Kayıtlı projeye
   karartma bayrağı koymak, başka makinede açan kişiyi yanlış karartırdı.
4. **Önizleme:** önizleme karartılmaz (operatör sahneyi görmeye devam eder), "KARARTMA" rozeti görünür. Yalnız projektör çıktısı siyah.
5. **Kısayol:** `B` (değiştiricisiz). Çakışma yok (kullanılanlar: `1`-`4`, Shift+`1`-`6`, `M`, `R`, `Space`, `V` bağlanmaz, Del/F2/Esc,
   Cmd/Ctrl+Z/Y/S/O/N). Acil kısayol olduğundan Space/R gibi "odak gövdede olmalı" kısıtı yok: metin alanı dışında her yerde (düğme/kaydırıcı
   odağında ve diyalog açıkken de) çalışır; `repeat` yok sayılır. Projektör penceresi odaktayken de çalışmalı (tam ekrana çift tıkla girilir,
   odak orada kalır): `src/projector.js` `B`'yi `window.opener`'a iletir (**doğrulanacak:** Electron `setWindowOpenHandler` penceresinde
   opener erişimi; olmazsa Electron ana süreç `before-input-event` ile projektör penceresine kısayol, T36 ilk adımı).
6. **Kalibrasyon:** desen program hedefinde çizilir, karartmayla görünmez olur; otomatik kalibrasyon/gecikme ölçümü karartma açıkken
   başlatılmaz ("Karartma açık" uyarısı), sessizce karartmayı kaldırmak yok.
7. Otomatik karartma (kamera kaybı, ADR-0022 C) **yapılmaz** (ayrı karar).

**Kapanışta onay**
1. **Electron:** tek karar noktası ana süreçteki kontrol penceresi `close` olayı (pencere X'i, Cmd+W, Cmd+Q → `app.quit` pencereleri
   kapatır, Windows Alt+F4 hepsi buradan geçer). Ana süreç `studio:document-edited` IPC'sinden kirli bayrağı **yansıtır** (renderer'ın
   tracker'ı doğruluk kaynağı; ek kanal yok). Kirliyse `preventDefault` → yerel diyalog (mevcut `confirmUnsaved` düğmeleri: Kaydet /
   Kaydetme / Vazgeç): Vazgeç → açık kalır; Kaydetme → mevcut flush + kapanış; Kaydet → `callStudio('saveProject')` bekler (zaman aşımı yok,
   kullanıcı "farklı kaydet" diyaloğunda olabilir), ardından yansıyan bayrak temizse kapanır, değilse (iptal/hata) açık kalır.
   Eşzamanlı ikinci `close` (Cmd+Q iki kez) tek diyaloğa indirilir (`closing` bayrağı). Projektör penceresinin kapanışı onay istemez.
   `--smoke` ve temiz proje diyaloğa uğramaz. e2e: `mockDialogs` zaten `showMessageBox`'ı taklit eder; `close()` yardımcısı kirli projede
   takılmasın diye diyalog yanıt kuyruğuna 'discard' varsayılanı eklenir (T39 kapsamı, test yardımcısı T44/T46'da).
2. **"Kaydetme" otomatik kurtarmayı silmez:** otomatik kayıt dosyası korunur, sonraki açılışta çalışma geri gelir (kullanıcı çalışmasını
   kaybetmez; mevcut davranış, ADR-0020/F6). Kullanıcıya sorulacak: "Kaydetme"nin otomatik kurtarmayı da silmesi istenir mi (§8, bloklamaz).
3. **Tarayıcı:** `beforeunload` (kirliyse `preventDefault` + `returnValue`; yalnız `platform.kind === 'browser'`; Electron'da renderer'da
   beforeunload bağlanmaz, çünkü sessizce kapanışı engellerdi).

**macOS paket (ADR-0014)**
1. Playwright paketli Electron'u süremez (fuse). Otomatik kısım: (a) paket içerik denetimi (Node, `.app` içini okur), (b) paketli ikiliyi
   `child_process` ile `--smoke` ve `--user-data-dir=<geçici>` ile başlatıp çıkış kodu + tek satır JSON raporu okuma, (c) tek-örnek: aynı
   userData ile ikinci başlatma. `--smoke` argüman olarak paketlide de çalışır (env değişkenleri kapalı, argv değil); genişletilmiş rapor
   ana süreçte `executeJavaScript` ile üretilir, test kancası değildir (K18 dizgeleri pakete girmez).
2. Gerçek kamera/izin istemi, MediaPipe canlı akışı, Draco'lu GLB'nin sahnede görünmesi, gerçek H.264 dosya oynatma, ikinci ekran,
   Gatekeeper ilk açılış → **kullanıcı kontrolü** (§6).

## 2. Dosya sahipliği (aynı dosyaya yalnız tek görev dokunur; `main.js` sahipleri sıralı)

| Dosya | Görev |
|---|---|
| `src/core/render/safety.js`, `src/core/render/index.js`, `src/config.js` (`safety.blackout`) | T35 |
| `src/main.js` (komut, `window.studio.blackout`) | T35 → T36 (ileti dinleyici) → T40 (beforeunload kancası) |
| `src/ui/shortcuts.js`, `src/projector.js` | T36 |
| `src/ui/panels/projector.js`, `src/ui/app.js`, `src/ui/setup/step-calibration.js` (+ `setup-model.js`) | T37 |
| ilgili stil dosyası (karart düğmesi, rozet; `src/ui/` altı stil, **doğrulanacak**) | T38 |
| `electron/main.js`, `electron/lib/ipc.js`, `electron/lib/closing.js`, `electron/config.js` | T39 → T41 |
| `src/platform/browser.js`, `src/platform/index.js` yorumu | T40 |
| `electron/lib/smokeProbe.js` (yeni), `electron/main.js` smoke dalı | T41 |
| `scripts/duman-paket.mjs` (yeni), `package.json` (`test:paket`) | T42 |

## 3. Görevler ve sıra (her biri ≤ ~40 araç çağrısı; ADR-0025)

```
T35 karartma çekirdeği: safety uniform + api.blackout + window.studio.blackout + commands.toggleBlackout       (studio-dev, 35 dk)  [önce]
 ├─ T36 B kısayolu + projektör penceresinden iletme                                                          (studio-dev, 30 dk)  ← T35
 ├─ T37 projektör kartı "Karart" düğmesi + KARARTMA rozeti + kalibrasyon koruması                              (studio-dev, 35 dk)  ← T35
 └─ T38 karart düğmesi/rozet stili                                                                           (designer, 20 dk)    ← T37 (sınıf adları sabit)
T39 Electron kapanış onayı: ipc kirli yansıtma + close akışı + closing.js saf karar + config                    (studio-dev, 40 dk)  [T35 ile paralel; electron/ ayrı]
T40 tarayıcı beforeunload                                                                                   (studio-dev, 20 dk)  ← T36 (main.js sırası)
T41 paketli `--smoke` genişletme: smokeProbe (WebGPU, H.264 canPlayType, wasm/model/Draco fetch, varlik://, rAF FPS, başlangıç URL) (studio-dev, 40 dk) ← T39 (electron/main.js)
T42 paket duman betiği + `npm run test:paket` (içerik denetimi, --smoke, tek-örnek)                          (e2e-verifier, 40 dk) ← T41
T43 paketle + duman koşusu (macOS), kullanıcı kontrol listesi netleştirme                                   (e2e-verifier, 25 dk) ← T42
T44 birim testleri                                                                                          (test-engineer, 45 dk) ← T35–T41
T45 e2e Chromium (E111–E118, E120)                                                                          (e2e-verifier, 45 dk) ← T44
T46 e2e Electron (E117, E119) + tam koşu bir kez                                                            (e2e-verifier, 30 dk) ← T45
```
Paralellik: T35 ∥ T39; sonra T36 ∥ T37 (T38 T37'den sonra); T40 T36'dan sonra; T41 T39'dan sonra, T40 ile paralel (farklı dosya). Kapıda
**Electron projesi bir kez** (T46 + paket duman T43), Chromium tam koşu bir kez, sonra yalnız düşen test (ADR-0025).

**Sözleşmeler.** `render.blackout = { get(): boolean, set(on: boolean): boolean, toggle(): boolean }` (dönüş yeni durum, geçersiz girdi → TypeError değil
`Boolean(on)`); `safety.setBlackout(on)`/`safety.blackout` yalnız render çekirdeğinde, `ctx`'e girmez. `window.studio.blackout` aynı yüz + `commands.toggleBlackout()`.
`shortcutFor` → `'toggleBlackout'`; `EDIT_SHORTCUTS`'a eklenir (metin alanında yazım), `SELECTION_SHORTCUTS` ve `inDeleteScope` kısıtına **eklenmez**.
Ana süreç: `closing.js` saf `decideClose({ dirty, smoke, forced, busy }) → 'close'|'confirm'|'ignore'` ve `afterConfirm(choice, savedClean) → 'close'|'stay'`.
`config`: `safety.blackout = { shortcutKey: 'b' }` (platform), `shell.close.confirm = true` (electron/config.js), smoke eşikleri `shell.smoke = { fpsMin: 50, fpsWindowMs: 2000, timeoutMs: 30000 }`.

## 4. Kabul kriterleri (F9; K60–K80)

**Karartma**
- **K60** Dolu sahnede (≥ 1 görünür nesne, projektör canvas'ı maks. kanal > 0) karartma açılınca projektör canvas'ı **tüm piksellerde (0,0,0)**, 3 ardışık okuma; ekran görüntüsü de saf siyah. Yüz elipsi açıkken de aynı.
- **K61** Karartma açıkken önizleme canvas'ında sıfırdan farklı piksel > 0 (içerik görünür) ve "KARARTMA" rozeti DOM'da görünür (`aria-live` durumu).
- **K62** Karartma kalkınca projektör içeriği ≤ 2 rAF içinde geri; açma/kapama gecikmesi: `set` çağrısından sonraki ilk `readOutput` siyah (≤ 1 kare). Toggle sırasında FPS düşüşü yok (≥ 55 FPS Chromium headless, `metrics` yardımcısıyla).
- **K63** Projektör kapatılıp yeniden açılınca, Yeni proje ve Aç sonrası karartma durumu aynıdır (açıksa açık); uygulama açılışında kapalıdır.
- **K64** Karartma proje serileştirmesine girmez (`serialize` karartmalı/karartmasız aynı bayt), `dirty` olmaz, undo yığınını (geçmiş uzunluğu) değiştirmez; Cmd/Ctrl+Z karartmayı kaldırmaz.
- **K65** Yüz koruma bozulmaz: karartma açıkken `faceDim()` yüz elipsinde `≥ dimMin` raporlamaya devam eder; karartma kapalıyken mevcut yüz testleri (E36–E39 ailesi) değişmeden yeşil; `operators/**` ve `ctx` içinde `blackout` dizgesi yok (yapı testi).
- **K66** `B`: odak gövde/düğme/kaydırıcı/canvas'ta ve açık diyalogda toggle eder; metin alanında (input/textarea/select) etmez; Cmd/Ctrl/Alt+B ve basılı tutma (repeat) tetiklemez; Electron projektör penceresi odaktayken de çalışır.
- **K67** Projektör kartında "Karart" düğmesi: `aria-pressed`, etkinken etiket "Karartmayı kaldır"; projektör bağlı değilken de çalışır (durum tutulur); düğme dokunma hedefi ≥ 32 px yükseklik.
- **K68** Karartma açıkken otomatik kalibrasyon/gecikme ölçümü başlamaz, kullanıcıya "Karartma açık" mesajı döner; karartma kendiliğinden kalkmaz.

**Kapanışta onay**
- **K69** Electron: kirli projede pencere kapanışı (X ve `app.quit`) yerel diyalog açar (`showMessageBox` ≥ 1 çağrı); Vazgeç → pencere açık kalır; Kaydetme → kapanır; Kaydet → dosya diske yazılır ve kapanır; Kaydet'te "farklı kaydet" iptal edilirse pencere açık kalır. Temiz projede diyalog çağrısı 0.
- **K70** Diyalog tek: pencere X + `app.quit` art arda ≥ 2 kez → eşzamanlı `showMessageBox` ≤ 1.
- **K71** `--smoke` ve kirli projede e2e `close()` takılmaz (≤ `closeTimeoutMs`); projektör penceresi kapanışı diyalog açmaz (0 çağrı).
- **K72** Tarayıcı: kirli projede `beforeunload` iptal edilir (`page.close({ runBeforeUnload: true })` ile Playwright `dialog` olayı `beforeunload`), temiz projede olmaz.
- **K73** Kaydetme/Kaydet seçimlerinde otomatik kayıt flush'ı çalışır (mevcut E41 yeşil kalır); "Kaydetme" sonrası yeniden açılışta otomatik kurtarma dosyası durur.

**macOS paket (kullanıcı makinesi: macOS arm64)**
- **K74** Paket içerik denetimi: `release/mac-*/*.app` içinde `Info.plist` `NSCameraUsageDescription` ve `NSMicrophoneUsageDescription` dolu; asar içinde `dist/index.html`, `dist/projector.html`; MediaPipe wasm dosyaları, `*.task`/model dosyaları ve Draco çözücü dosyaları var (yol listesi `config`'ten/`public/` taramasından; **doğrulanacak**); çalıştırılabilir ve `.app` adı ASCII (`Projeksiyon Studyosu`); `dist/`'te `hookStrings` 0 (K18, `paketle` zaten denetler).
- **K75** Paketli `--smoke` ≤ 30 s (soğuk ilk açılış 13,6 s ölçülmüştü) çıkış kodu 0; stdout'ta tek `[smoke] {json}` raporu.
- **K76** Rapor: `webgpu: true` (adapter alındı), `h264` canPlayType `'probably'|'maybe'` (`video/mp4; codecs="avc1.42E01E"`), MediaPipe wasm ve bir model dosyası `studio://app/...` fetch 200 + wasm `application/wasm`, Draco çözücü dosyası fetch 200, `varlik://depo/<geçersiz-id>` yanıtı ağ hatası değil HTTP 4xx (protokol kayıtlı), `startUrl` `studio://app/...` (paketli ortamda `STUDIO_URL=http://example.com` yok sayılır).
- **K77** Rapor: 2 s pencerede rAF ortalaması `fps ≥ 50` (60/120 Hz ekran; bilgi amaçlı eşik, gerçek sahne FPS'i kullanıcı kontrolü).
- **K78** Tek-örnek kilidi: aynı `--user-data-dir` ile ikinci paketli başlatma ≤ 5 s içinde kendiliğinden çıkar (kod 0), ilk süreç yaşar; ikisi ayrı userData ile birlikte çalışır (kilit userData başına).
- **K79** Paketli ikili `studio://app` dışında hiçbir ağ isteği yapmaz (çevrimdışı; smoke sırasında `webRequest` ile loopback/ağ isteği sayısı 0, **doğrulanacak** hook'suz yoldan).
- **K80** `npm run paketle` hatasız biter, ≤ 60 s, `.app` boyutu rapora yazılır (F3 baz: 365 MB, 11 s).

## 5. Test planı

**Birim (Vitest; T44, `test-engineer`)**
| Dosya | Kapsar |
|---|---|
| `test/unit/core/blackout.test.js` | K60 (uniform çarpanı saf işlev), K62 (set/toggle dönüşleri), K64 (`serialize` aynı bayt, dirty/undo etkisiz), K65 (yapı: `operators/**`, `ctx` blackout içermez) |
| `test/unit/ui/shortcuts.test.js` (ek) | K66: `B` eşleme, değiştirici/`repeat`, metin alanı, diyalog açık, düğme odağı |
| `test/unit/ui/panel-projector.test.js` (ek) | K67: `aria-pressed`, etiket, bağlı değilken çalışır, `projectorView` |
| `test/unit/ui/setup-calibration-blackout.test.js` | K68: karartma açıkken başlatma reddi + mesaj |
| `test/unit/electron/closing-confirm.test.js` | K69/K70/K71 saf karar: `decideClose`, `afterConfirm`, çift close, smoke; Kaydet iptal → stay |
| `test/unit/platform/browser-unload.test.js` | K72: kirli → `preventDefault`, temiz → yok |
| `test/unit/paket-content.test.js` | K74 saf parça: plist ayrıştırma, gerekli dosya listesi (paket yoksa `skip`) |
| `test/unit/structure-f9.test.js` | `shortcutFor` çakışma tablosu (tüm kısayollar tekil), `shell.smoke`/`safety.blackout` config anahtarları, yeni dosyalar `three`/DOM kuralları |

**e2e (T45 Chromium, T46 Electron; `e2e-verifier`; numaralar E111'den)**
| No | Proje | Kapsar |
|---|---|---|
| E111 | chromium + electron | Karartma açılınca projektör tüm pikseller 0 (dolu sahne, yüz elipsiyle de); kapatınca içerik döner. K60, K62, K65 |
| E112 | chromium | Önizleme içerikte kalır + KARARTMA rozeti + Karart düğmesi `aria-pressed`. K61, K67 |
| E113 | chromium | Projektör kapat/aç, Yeni proje, dosya Aç sonrası durum korunur; sayfa yenilenince kapalı. K63 |
| E114 | chromium | Karartma undo/dirty/serialize'a girmez (undo sonrası hâlâ siyah). K64 |
| E115 | chromium | Yüz koruma + karartma birlikte; `faceDim()` ≥ dimMin; mevcut E36–E39 koşulur. K65 |
| E116 | chromium | `B` kısayol odak matrisi (gövde, düğme, kaydırıcı, metin alanı, diyalog, repeat). K66 |
| E117 | electron | Projektör penceresi odakta `B` (opener/`before-input-event`); `window.studio.blackout.get()` doğrulanır. K66 |
| E118 | chromium | Kalibrasyon sihirbazı karartmada başlatılamaz, mesaj. K68 |
| E119 | electron | Kapanış: kirli + X/`app.quit` → Vazgeç/Kaydetme/Kaydet(+iptal), tek diyalog, temiz → diyalogsuz, projektör kapanışı diyalogsuz, otomatik kurtarma durur. K69–K71, K73 |
| E120 | chromium | `beforeunload` kirli/temiz. K72 |
| E121 | Node betiği (`npm run test:paket`, Playwright dışı; paket yoksa atlanır/uyarır) | Paket içerik, `--smoke` raporu, FPS, tek-örnek, env yok sayma. K74–K79 |
Mevcut Electron `smoke.spec.js`, E41, E37 (siyah zemin) korunur. **Electron projesi gerekiyor:** evet (E117, E119; kabuk `close` akışı). Chromium tam koşu bir kez.

**Otomatik test edilemeyen → kullanıcı kontrolü (macOS, paketli `.app`)**
1. Çift tık açılış: Gatekeeper uyarısı (sağ tık › Aç), kamera ve mikrofon izin istemi metni, izin sonrası canlı kamera.
2. Kamera + MediaPipe canlı segmentasyon çalışıyor, FPS gözle ve Vision paneli sayaçlarıyla (hedef: eski ölçüm segFps ≈ 30, çıktı 60+ FPS).
3. Draco'lu `.glb` sürükle-bırak sahnede görünür (`varlik://` + çözücü); H.264 `.mp4` sahnede oynar (ses/kare takılması yok).
4. Gerçek projektör/ikinci ekran: karartma `B` ve "Karart" düğmesi ile piksel anında siyah; kalkınca geri; projektör penceresi odakta iken `B`.
5. Cmd+Q, kırmızı X ve Cmd+W ile kirli projede onay, "Kaydetme" sonrası yeniden açılışta kurtarma.
6. Paket ikinci açılışta (çift tık) mevcut pencereyi öne getirir.
7. Görsel: Karart düğmesi, KARARTMA rozeti, diyalog metinleri okunur/uygun (tasarım beğenisi).

## 6. Kütüphane adayları (ADR-0012)

Yok. Karartma tek uniform çarpanı (sıfırdan, güvenlik bileşiminin parçası); kapanış onayı Electron `dialog` + mevcut yol; paket
duman testi Node `child_process`. `lib-scout`/`lab` denemesi gerekmez.

## 7. Kullanıcının fark ettiği eksikler

Bu turun dışında: üç madde bitince kullanıcı kendisi test edip yazacak; liste gelince ADR-0026 ölçütüyle süzülür ve **kullanıcı testi sonrası ayrı alt kapı (F9b)** olarak planlanır (T47+, K81+, E122+).

## 8. Riskler ve kullanıcıya sorulacaklar (bloklamaz)

- **Opener yolu:** Electron'da `window.open` ile açılan sandbox'lı pencerede `window.opener` erişimi doğrulanacak; yoksa `before-input-event` yedeği (T36).
- **`B` metin alanında çalışmaz:** metin alanı odaktayken acil karartma yok; Karart düğmesi ve (projektör odakta) `B` çalışır. İstenirse Cmd/Ctrl+Shift+B ek kısayolu (karar: şimdilik yok).
- **Kaydet akışı:** `callStudio('saveProject')` dönüşü yalnız bulundu/bulunmadı; başarıyı yansıyan kirli bayrağından çıkarırız (sıralama: `setDocumentEdited(false)` IPC'si `save` sonrası, kapanış kontrolünden önce gelmeli; sınanır, gerekirse `commandDone` yanıtı sonuç taşır).
- **Paketli `--smoke` genişletmesi** yalnız argv ile; test kancası değil (K18 dizgeleri sızmamalı: `hookStrings` taraması T41 sonrası yeniden).
- **`--user-data-dir` argümanı** Electron'da Chromium anahtarı olarak geçerli (**doğrulanacak**, aksi halde `STUDIO_USER_DATA` yalnız paketsizde çalışır ve K78 paketli için `HOME` yönlendirmesiyle yapılır).
- **FPS eşiği** boş sahne rAF hızıdır; 120 Hz ekranda 50 sınırı gevşektir (bilgi amaçlı).
- **Sorular:** (1) "Kaydetme" otomatik kurtarmayı da silsin mi (öneri: hayır, korunur)? (2) Önizleme karartmada içerik göstermeye devam etsin mi (öneri: evet + rozet)? (3) `B` yerine başka tuş?
