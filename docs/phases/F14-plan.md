# F14 · Arayüz v3 (Grafit + esnek düzen)

**Durum:** F14a tamam (v0.17.0), F14b1 tamam (Emre onayı 2026-12-13, v0.18.0). Sıradaki F14b2. Her kapı sonunda DUR + onay; kapı raporundan önce `npm run paketle`.
Dal: `faz/14-arayuz-v3`. Otomasyon bu fazı başlatmaz (2026-12-12 kararı).

Dayanak: ADR-0035 (Kabul), ADR-0011, ADR-0015 (vanilla + dockview-core 8.11.0), ADR-0031 (test bütçesi), ADR-0032 (§1, §3-5, §7-8 geçerli),
ADR-0026 (hepsi çekirdek: önizleme genişliği ve arayüz tutarlılığı canlı gösteri güvenini doğrudan etkiler), ADR-0006 (çevrimdışı, saf siyah çıktı).
Tasarım: `docs/design/README.md` satırı "Tasarım dili + çalışma alanı v3"; kaynak `docs/design/kaynak/v3/` (tokens.json, Grafit, GrafitOdak, GrafitEsnek).
Tuval: https://claude.ai/artifact/VUBABoj1K7AtwneRJvZrBn

## Kararlar (Emre, 2026-12-13)
1. **3 alt kapı:** F14a Grafit dili + üst çubuk + diğer ekranlar + cihaz seçimi · F14b tek sağ sütun + esnek düzen + sinyal şeridi · F14c kontroller + Kütüphane katmanı + Vision Maske + proje sürükle-bırak.
2. **Çalışma alanı dışı ekranlar** (giriş, kurulum sihirbazı, Sahne/Canlı modu, ayarlar, telefon sayfası): **yeni tasarım turu yok**. Düzenleri korunur; Grafit renk, font, kontrol stili ve kurallar uygulanır (renk yalnız anlam, büyük harf etiket yok, köşe 6/7 px, dekoratif nokta yok). ADR-0035 sonuçlar bölümündeki "sonraki tasarım turu" cümlesinin yerine bu karar geçer (ADR metni değişmez; bu dosya kayıttır).
3. **Kullanım iyileştirmeleri üçü de F14'te:** ses giriş cihazı (F14a), ses çıkış cihazı (F14a), proje dosyası sürükle-bırak (F14c).

### Plan kararları (bu planda verildi; kapı raporlarında Emre'ye sorulacak olanlar işaretli)
- **Cihaz kimliği = kullanıcı ayarı, proje değil.** Cihaz makineye özgüdür; proje taşınınca başka makinede kimlik anlamsızdır. Anahtar `playground.audio.devices` = `{ version: 1, inputId, outputId }` (`platform.settings`; `config.audio.devicesKey`). Kamera seçimi `studyo.kurulum.camera.deviceId`'de (ADR-0023 §1) kalır: kalibrasyon/projektör kaydının parçası; ses ise kalibrasyondan bağımsız, kurulum kaydı şemasına dokunmamak için ayrı anahtar.
- **Geri düşüş:** kayıtlı cihaz yoksa (`NotFoundError`/`OverconstrainedError`/listede yok) sistem varsayılanına düşülür, bir kez `notify('warn', "Kayıtlı ses cihazı bulunamadı, varsayılan kullanılıyor")`; **kayıt silinmez** (cihaz geri takılınca yeniden kullanılır). Üst çubukta cihaz adı yerine "Ses: Varsayılan" yazılır. Cihaz listesi `devicechange` olayında yenilenir.
- **Çıkış cihazı yalnız dosya kaynağını etkiler:** mikrofon asla hoparlöre gitmez (config `monitorFile` yalnız dosya). Tek AudioContext olduğundan `AudioContext.setSinkId(id)` (Chromium ≥110). **Doğrulanacak:** Electron 45 / Chromium 156'da `setSinkId` ve `enumerateDevices` `audiooutput` etiketleri (T7 spike; izin politikası `speaker-selection` Electron izin işleyicisinde engellenmiş olabilir). Destek yoksa menü satırı pasif + "Bu ortamda desteklenmiyor" ve görev "Sonra"ya düşer; kapıyı bloklamaz.
- **Üst çubuk modları eşlemesi** (tasarımda tek geçiş; **kapı raporunda Emre teyidi**): *Kurulum* = Kurulum sihirbazını açar (bugünkü rail düğmesi) · *Sahne* = normal çalışma alanı · *Canlı* = bugünkü "sahne modu" (paneller gizli, önizleme tam alan; ADR-0032 §3, `workspace.sceneMode`). Davranış değişmez, yalnız giriş noktası üst çubuk olur.
- **`muted` (#8F897F) kontrastı:** bg 5,21 · panel 4,91 · field **4,46** (<4,5). **Karar (2026-12-13):** `muted` bir ton açılır (field üzerinde ≥4,5 olacak en yakın sıcak gri; T1 hesaplar, `tokens.json` ile birlikte). Böylece kullanım kuralı gerekmez; test tüm zeminlerde ≥4,5 ister.
- **Kütüphane adayı (ADR-0012):** font paketi `@fontsource-variable/atkinson-hyperlegible-next` ve `@fontsource/atkinson-hyperlegible-mono` (npm'de var, **5.3.1, OFL-1.1**, doğrulandı; manrope/dm-mono ile aynı aile, aynı `unicode-range` deseni). Deneme: T2'de Türkçe glif + yerel yükleme doğrulaması (lab gerekmez). Eski `@fontsource-variable/manrope` ve `@fontsource/dm-mono` kaldırılır (kullanım kalmıyorsa). Başka kütüphane yok: sütun kenarı/bölme dockview-core'da, alan-kaydırıcı ve katman vanilla. `lib-scout` gerekmez.
- **Yeni ADR yok.** Bütün kararlar ADR-0035 ve ADR-0015 içinde; yukarıdakiler uygulama düzeyi (kullanıcı ayarı anahtarı, eşleme). Proje dosyası biçimi değişmez.

## Test bütçesi (ADR-0031)
Birim ≈500 sınırı, e2e Chromium ≤45, Electron ≤12 (bugün 45 + 12). **Yeni e2e dosyası açılmaz**; senaryolar mevcut spec'lere dilim olarak eklenir. Yeni birim dosyası yalnız saf model için (3 tane: `tokens.test.js`, `audio-devices-model.test.js`, `panel-layout-model.test.js`); toplam ≤ +30 birim.
Etkilenen e2e (grep): `workspace.spec.js` (W1: rail, dock, şerit, yoğunluk, v1 kayıt; **F14b'de yeniden yazılır**), `ui.spec.js` (giriş, E62 Bağla, slider, E67), `boot.spec.js`, `setup-wizard.spec.js` (E105 metinler), `dnd.spec.js`, `preview.spec.js` (rail), `trigger.spec.js` (Inspector), `edit.spec.js` (slider), `vision*.spec.js`, `signals.spec.js` (şerit); seçiciler `test/e2e/e2e.config.js` `workspace`/`ui.selectors` altında (railButtons, panels, libraryTab, inspector, strip). Seçici değişimi yalnız `e2e.config.js`'te yapılır.
Birleştirme önerisi: W1 tek spec olarak kalır, F14a'da üst çubuk, F14b'de yeni düzen, F14c'de alan-kaydırıcı/bağlı gösterim dilimlenir. Cihaz seçimi e2e'si `signals.spec.js` içindeki ses senaryosuna (sahte cihaz bayrakları `e2e.config.js` `audioArgs` zaten var) dilim olur; proje drop'u `dnd.spec.js` ve `electron/files.spec.js`'e dilim. **Electron e2e gereken kapılar:** F14a (font paketli yükleme + `setSinkId`, `electron/smoke.spec.js` dilimi) ve F14c (drop ile proje açma, `electron/files.spec.js` dilimi); F14b yalnız Chromium (Electron'a dokunmaz; faz sonunda `npm run paketle` + sürüm etiketi).

---

## F14a · Grafit dili, üst çubuk, diğer ekranlar, ses cihazları

**Hedef:** tüm arayüz Grafit renk/font/kontrolle görünür; çalışma alanı **düzeni** (rail, dock) bu kapıda değişmez. Üst çubuk yeni. Ses giriş/çıkış cihazı seçilebilir.
Tahmin ~3 saat; T3-T4 ve T8-T10 paralel.

### Görevler
| # | Görev | Dosyalar | Agent | Bağımlılık |
|---|---|---|---|---|
| T1 | **Tokens:** `tokens.css` yeniden, `tokens.json` (v3) ile birebir; eski adlar (`--raised`, `--line-2`, `--accent-soft`, `--sig-*`, `--panel-glass*`...) için köprü/yeniden eşleme: sinyal tek camgöbeği (`--signal`), `--sig-audio/hand/pose/phone/lfo` yalnız Vision katman/overlay rengi olarak kalıyorsa ayrı "veri rengi" grubuna alınır (kararı T1 yazar). Hex yalnız `tokens.css`'te (K11 taraması bozulmaz). `docs/design/kaynak/` kopya notu güncellenir | `studio/src/ui/styles/tokens.css` | studio-dev | yok (önce) |
| T2 | **Font:** iki paket kur, `fonts.css` (index.css'teki gibi `index.css` içe aktarımları; alt küme dosyaları tek tek DEĞİL, `unicode-range` korunur), `--font-ui/--font-mono`, taban 13 px; `THIRD_PARTY.md` + OFL notu; Manrope/DM Mono kaldırılır. Türkçe glif ı İ ğ ş ç ö ü doğrulaması: `latin-ext` dosyası, `document.fonts.check('13px "Atkinson Hyperlegible Next Variable"', 'ığşİ')` e2e'de | `studio/package.json`, `studio/src/ui/styles/fonts.css`, `THIRD_PARTY.md` | studio-dev | ∥ T1 |
| T3 | **Temel bileşen stilleri:** düğme, segment (7 px), alan, seçim, anahtar, diyalog yüzeyi, ipucu, odak halkası (kehribar), `text-transform:uppercase` ve büyük harf etiketler kaldırılır (bugün 2 yerde), renkli durum noktaları kalkar (renk yalnız anlam), köşe 6/7 px, sayılar mono + `font-variant-numeric: tabular-nums` | `components.css`, `inspector.css`, `assets.css`, `palette.css`, `ui/controls/*.js` (yalnız sınıf/etiket) | designer | T1, T2 |
| T4 | **Panel + dock + önizleme stilleri:** panel yüzeyleri (`--panel`), dock ayraç/sekme, önizleme kabuğu `#121110`, çıktı zemini `#000000` dokunulmaz (ADR-0006), araç çubuğu, sinyal şeridi, Outliner satırı (28 px, seçim kehribar). Düzen ölçüleri (rail 48, gap 6, şerit 32/96, çip 24) **değişmez** (W1 ölçümleri) | `panels.css`, `dock.css`, `preview.css`, `app.css` (yalnız yüzey/renk; üst çubuk T5'te) | designer | T1, T2, ∥ T3 (ayrı dosyalar) |
| T5 | **Üst çubuk:** `app.js` başlık şeridi yeniden: proje adı (+ kirli göstergesi metin "Kaydedilmedi", nokta değil), mod grubu **Kurulum / Sahne / Canlı** (eşleme yukarıda; segment, `aria-pressed`), cihazlar düz metin "Kamera: ..., Ses: ..., Projektör: ..." (renk yalnız sorunda: `warn`/`danger`), fps (kaynak: viewport metrics; doğrulanacak), **Karart** (kırmızı), Ayarlar (dişli). Durum noktası `st-led` kaldırılır. Yükseklik 44. Rail'deki Kurulum/Ayarlar düğmeleri üst çubuğa taşınır; rail'de yalnız Sahne/Kütüphane/Vision kalır (F14b'de kalkar). Sınıflar `app-setup`/`app-settings` korunur (odak dönüşü) | `studio/src/ui/app.js`, `styles/app.css`, `ui/panels/projector.js` (çip), `ui/workspace-model.js` (yok; mod yalnız bağlanır) | studio-dev (+ designer incelemesi) | T1, T3, T4 |
| T6 | **Ses giriş cihazı:** saf model `ui/audio-devices-model.js` (liste çöz, kayıtlı kimlik → geri düşüş, `devicechange`, etiket yedeği "Mikrofon N"), `audio.useMic({ deviceId })` (`getUserMedia({ audio: { ...cfg.mic, deviceId: { exact } } })`, hata → varsayılan + uyarı; kayıt korunur), `config.audio.devicesKey`, kullanıcı ayarı yazma. Üst çubuk "Ses: ..." metni cihaz menüsünü açar (listbox popover, `step-camera.js` örüntüsü) | `src/core/inputs/audio.js`, `src/config.js`, `src/ui/audio-devices-model.js`, `src/ui/app.js` (menü bağlama), `src/ui/panels/signals.js` (gerekirse) | studio-dev | T5 (menü), model ∥ T1 |
| T7 | **Ses çıkış cihazı:** önce **spike** (Electron 45'te `AudioContext.setSinkId`, `speaker-selection` izni, `enumerateDevices` audiooutput etiketi; sonuç plana ve CATALOG notuna), sonra `audio.setOutput(id)` (`ac.setSinkId`; yalnız dosya kaynağı monitor'ü), aynı menüde "Çıkış" bölümü, geri düşüş kuralı aynı | `src/core/inputs/audio.js`, `src/ui/audio-devices-model.js`, `electron/main.js` (izin işleyicisi gerekirse) | studio-dev | T6 |
Spike (2026-12-13): Electron 45.5 / Chromium 156 (macOS): `AudioContext.prototype.setSinkId` var; `''` ve gerçek `audiooutput` kimliği çalışır, olmayan kimlik `NotFoundError` verir. `enumerateDevices` etiketleri dolu. Chromium `speaker-selection` iznini yalnız SORAR (check handler); handler `false` dönse de `setSinkId` çalıştı, bu yüzden `electron/main.js` izin listesi değişmedi.
| T8 | **Giriş ekranı** Grafit'e uyar (düzen aynı; tür kartları, son projeler, devam) | `ui/giris/giris.js` (yalnız sınıf/etiket), `styles/giris.css` | designer | T1-T3 |
| T9 | **Kurulum sihirbazı** (3 adım) Grafit'e uyar: adım göstergesi, kamera önizleme çerçevesi, kalibrasyon desenleri çıktı siyahı dokunulmaz | `styles/setup.css`, `ui/setup/*.js` (yalnız sınıf/etiket) | designer | T1-T3, ∥ T8 |
| T10 | **Sahne/Canlı modu + Ayarlar + telefon sayfası:** Canlı modunda ipucu/çip/projektör çipi stilleri, Ayarlar diyaloğu kartları (`THUMBS` token'dan), Vision stili (`vision.css` yüzeyleri/renkleri; yerleşim F14c'de). **Telefon kumanda sayfası:** `studio/` altında yok (2026-12-13 grep), kapsam dışı | `settings-dialog.js`, `styles/vision.css`, `styles/preview.css` (yalnız mod kısmı; T4 ile çakışmasın diye T4 bitince) | designer | T4, ∥ T8 |
| T11 | **Birim testleri:** `tokens.test.js` (tokens.css = tokens.json eşitliği, kontrast ≥4,5 tablo, hex yalnız tokens.css, `uppercase` yok, muted-field kuralı), `audio-devices-model.test.js` (geri düşüş, kayıt korunur, `devicechange`), `audio` testlerine `useMic({deviceId})`/`setOutput` (sahte mediaDevices), `fonts` paket dosyası + `unicode-range` U+011E/011F/0130/0131/015E/015F kapsıyor | `test/unit/ui/tokens.test.js` (yeni), `test/unit/ui/audio-devices-model.test.js` (yeni), `test/unit/inputs/audio*.test.js` | test-engineer | T6, T7, T1-T2 |
| T12 | **e2e güncelleme + doğrulama:** `e2e.config.js` seçicileri, boot/ui/setup-wizard metinleri, W1 üst çubuk dilimi (yükseklik 44 ± 1, Karart görünür, mod düğmeleri, "Ses" metni menü açar, sahte cihaz seçimi → `running`, kayıt kalıcı + yenileme, olmayan kimlik → varsayılan + uyarı, kayıt korunur), font yüklü (`document.fonts.check`), W1 ölçümleri (rail 48, gap 6, şerit 32/96, çip 24) bozulmadı, ekran görüntüleri (giriş, sihirbaz, çalışma alanı, Canlı) Masaüstü'ne. **Electron:** smoke dilimi (font yerel, `setSinkId` türü) bir kez | `test/e2e/*.spec.js` (mevcut), `e2e.config.js`, `electron/smoke.spec.js` | e2e-verifier | T1-T10 |
| T13 | Faz içi inceleme (diff) + kapı raporu | — | reviewer | T12 |

Sıra: T1 ∥ T2 → (T3 ∥ T4) → T5 → T6 → T7; T8 ∥ T9 ∥ T10 T3/T4'ten sonra (T6/T7 ile paralel); T11 T7 sonrası; T12; T13.

### Kabul kriterleri (F14a) → test
| Kriter | Test |
|---|---|
| `tokens.css` değerleri `tokens.json` (v3) ile birebir; hex renk yalnız `tokens.css`'te | birim `tokens.test.js` |
| Kontrast: text/text2/accent/signalText/danger/warn, bg/panel/field üzerinde ≥4,5:1 (muted: bg ve panel üzerinde ≥4,5; field üzerinde kullanılmaz); sinyal/danger/warn metin kendi zemininde ≥4,5 | birim `tokens.test.js` |
| Yerel font paketi: `latin-ext` + `latin` dosyaları, `unicode-range` ı İ ğ ş kodlarını kapsar; CDN/`fonts.googleapis` yok (`dist/` taraması) | birim + `test:paket` |
| Çalışma anında UI fontu Atkinson (`document.fonts.check` true, ı İ ğ ş ç ö ü ile) ve sayı alanları mono | e2e W1 dilimi; Electron smoke dilimi |
| Büyük harf etiket yok (`text-transform: uppercase` = 0), dekoratif durum noktası `.st-led` yok; köşe kontrol 6 px, segment 7 px (hesaplanmış stil) | birim (css taraması) + e2e W1 |
| Üst çubuk yüksekliği 44 ± 1 px; içerik: proje adı, Kurulum/Sahne/Canlı, "Kamera/Ses/Projektör" metinleri, fps, Karart (kırmızı), Ayarlar | e2e W1 dilimi |
| Çalışma alanı ölçüleri değişmedi: rail 48, gap 6, şerit 32/96, çip 24 (±1) | e2e W1 (mevcut) |
| Mod düğmeleri: Kurulum sihirbazı açar; Canlı = sahne modu (önizleme ≥1430 px, geri dönüş ±1); Sahne = normal | e2e W1 (mevcut sahne modu ölçümü) |
| Ses giriş cihazı seçimi: sahte cihaz → `audio.status === 'running'` ≤5 s; kimlik `playground.audio.devices.inputId`'e yazılır, yenilemede kalır | e2e `signals.spec` dilimi + birim |
| Kayıtlı kimlik yoksa: varsayılana düşer, uyarı bir kez, kayıt silinmez, üst çubukta "Ses: Varsayılan" | birim + e2e |
| Ses çıkışı: `setSinkId` çağrılır (sahte AudioContext), hata → varsayılan; mikrofon kaynağı hoparlöre bağlanmaz (`monitorFile` yalnız dosya) | birim (`audio` + sahte ac) |
| Giriş ekranı, sihirbaz (E105: yasak metin yok, Esc + odak), Ayarlar, Canlı modu Grafit tokenlarıyla (hex dışı renk yok; kontrast ≥4,5) ve işlevsel (mevcut senaryolar geçer) | e2e (boot, ui, setup-wizard mevcut senaryolar) |
| Çıktı zemini saf siyah, yüz koruma değişmedi | e2e E68 + black/blackout (mevcut, değişmeden geçer) |

**Otomatik olmayan / kullanıcı kontrolü:** Grafit'in göz yormaması, tipografi ve boşluk beğenisi, sihirbaz/giriş ekranının yeni dille tutarlılığı (ekran görüntüleri), gerçek ses arayüzü/hoparlör seçimi (çok çıkışlı Mac/Windows), `muted` açılsın mı kararı, mod eşlemesi teyidi, telefon sayfası varlığı.
**Kapı çıkışı:** birim tam paket bir kez; e2e Chromium tam bir kez (düşen yalnız tekrar); Electron bir kez; `npm run paketle` + sürüm etiketi (0.17.0).

---

## F14b · Tek sağ sütun + esnek düzen + sinyal şeridi (+ Canlı'dan fareyle çıkış)

**Hedef:** önizleme 1440×900'de dengeli düzende ≥1068×600; sol rail yok; düzen kullanıcıya ait ve kalıcı; Canlı modundan fareyle çıkılır.
**Bölme önerisi (ADR-0025): 2 alt kapı, tahmin toplam ~5-6 saat.** Her alt kapı sonunda DUR + `npm run paketle` + sürüm etiketi (0.18.0 / 0.19.0; F14c 0.20.0). Arada `/clear`.
- **F14b1 · Sütun iskeleti (~3 saat):** B1 spike, B2 model, B3a/B3b dock + rail kaldırma + geçici Kütüphane/Vision erişimi, B5a testler. Kullanıcı görür: rail yok, tek sağ sütun, kenar ve Sahne/Inspector sınırı sürüklenir, kalıcı.
- **F14b2 · Düzen araçları (~2,5 saat):** B4 önizleme araç çubuğu + şerit + `⌘\` + hazır düzenler + taraf değişimi, B6 Canlı'dan fareyle çıkış, B5b testler. Spike (B1) kanıtlanmadan B4 başlamaz.
Gerekçe: B1 başarısızsa (aşağıda) tek kapıda geri dönüş maliyeti büyür; W1/dnd/preview/trigger seçici süpürmesi (rail kalkışı) B3'te topluca gelir, B4/B6 ayrı çalıştırılırsa e2e kırığı ayrışır.

### Kararlar (bu planda verildi)
- **Geçici Kütüphane/Vision erişimi (ROADMAP'taki "⌘K paleti/Maske sekmesi" yerine):** `sahne` paneli (sütunun üstü) başlığında segment `Sahne | Kütüphane | Vision` (aynı anda tek bölüm; `aria-pressed`). Gerekçe: dnd/preview/trigger/vision e2e'leri Kütüphane DOM'una bağlı; seçici `libraryTab` (`role=button, name=Kütüphane`) aynı kalır, F14c'de Kütüphane katmana, Vision katman listesi sütuna taşınınca segment kalkar. `workspace-model` açık-bölüm kümesi (`open`) tek `section` olur. Mimariyi değiştirmez, ADR gerekmez.
- **Şerit:** `stripClosed` 32 → **34** (tokens `signalStrip`), açık yükseklik `config.ui.layout.stripOpen` (B4'te belirlenir; üst sınır hesabı: 900−44−40−34−boşluk ≥600 için ≤150). Hazır düzen `serit:true/false` = şerit **görünür/gizli** (GrafitEsnek: `stripOn ? 34 : 0`); şeridin 34 ↔ açık kipi kullanıcı eylemi, hazır düzenden bağımsız. Kapalı = yalnız yükseklik (içerik/akış sürer).
- **`⌘\` = Odak ile aynı durum** (sütun gizli, tutamak yok; geri dönüş `⌘\`, Düzen menüsü ya da `Dengeli`). ROADMAP'taki "≥1430" Canlı modu eşiğiydi; dock boşluğu payıyla **≥1400** olarak yazıldı (B1 ölçer; tutarsızsa Emre'ye bildirilir).
- **Ölçüm hedefi:** "önizleme" = `[data-panel=onizleme]` içindeki canvas kutusu (e2e `preview()` yardımcısı). 16:9 letterbox varsa B1 hangi kutunun ölçüleceğini yazar (tasarımda 16:9 çerçeve kullanılıyor).
- **Sürümler:** dock kaydı `config.ui.layout.version` 2→**3**, `WORKSPACE_VERSION` 1→**2** (eski sürüm sessiz varsayılan; bozuk kayıt uyarı: mevcut `layout.js` deseni).
- **Taraf değişimi** dockview'da iki grubu taşıyıp bölme oranı korumak yerine **düzeni yeniden kurarak** yapılır (`dock.clear()` + `defaultLayoutPlan({side})`, boyutlar modelden); B1 doğrudan taşıma yolunu da dener, çalışırsa o kullanılır.

### dockview-core 8.11.0 (d.ts'den okunan; canlı doğrulama B1)
Var: `addPanel({ position: { referencePanel, direction: 'above'|'below'|'left'|'right' }, initialWidth, initialHeight, minimumWidth, maximumWidth, minimumHeight, maximumHeight })` (`Partial<Constraints>`); `group.api.setConstraints()` ve `setSize({width,height})` (kısıt dahilinde kırpar); `group.api.moveTo({ group, position: 'left'|'right'|'top'|'bottom'|'center' })`, `dock.moveGroup/moveGroupOrPanel`; `group.minimumWidth/maximumWidth` okunur; `group.api.setVisible`; `onDidLayoutChange`; sash sürükleme yerel (`.dv-sash`). Mevcut kod zaten `minimumWidth`, `setConstraints`, `setVisible`, `setSize` kullanıyor.
**Doğrulanacak (B1):** (1) sütundaki iki grup (Sahne üst, Inspector alt) tek sütun genişliğini paylaşır mı, `setSize({width})` ikisini birden taşır mı; (2) kısıtlar iki gruba verilince sash 260/480'de gerçekten durur mu (sürükleme + `setSize` kıstırma); (3) `moveTo` ile sütun taşınırken Sahne/Inspector dikey oranı; (4) `fromJSON` sonrası kısıtların yeniden uygulanması (şimdiki desen: `stripConstraints`); (5) Sahne/Inspector sınırı sürüklemesinin yenilemede ±3 px içinde dönmesi (mevcut `pins` mekanizması dikey eksene genişletilir: yeni `PIN_KEYS`); (6) gizli grup (Odak/`⌘\`/Canlı) `setVisible(false)` → geri açılışta boyut.
**Geri düşüş (B1 başarısızsa):** dockview yalnız Önizleme+Şerit için kalır, sağ sütun düz DOM flex sütundur (kendi sürüklenen ayraçları, `panel-layout-model` aynen); bu ADR-0015 kapsamının dışına çıkarsa `/adr` ile yeni karar taslağı yazılır ve B3b/B4 "bloklu" olur.

### Görevler
| # | Görev | Dosyalar | Agent | Bağımlılık |
|---|---|---|---|---|
| B1 | **Spike** (yukarıdaki 6 madde): scratchpad Playwright betiği + Vite dev (kalıcı test/`lab` yok); sonuç bu bölümün altına "B1 sonucu" olarak yazılır, geri düşüş kararı verilir. ~30 araç çağrısı | `docs/phases/F14-plan.md` (sonuç), `studio/node_modules/dockview-core/dist/cjs/*.d.ts` (yalnız okuma) | studio-dev | yok (önce) |
| B2 | **`panel-layout-model.js`** (saf, DOM'suz): `PRESETS` (Dengeli 340/şerit açık, Geniş 280/şeritsiz, Ayar 460/şerit, Odak 0/şeritsiz; `tokens.json hazirDuzen`'den, sayılar config'te), `clampWidth(w)` (260-480), durum `{ side:'right'|'left', width, hidden, preset }`, `setSide/setWidth/toggleHidden/applyPreset/detectPreset`, `parse/serialize` (bozuk → varsayılan). Config: `ui.layout.panel: { minWidth:260, maxWidth:480, defaultWidth:340, presets, ... }`, `sceneExitHideMs`. Kayıt `workspace` kaydının `panel` alanı (v2) | `studio/src/ui/panel-layout-model.js` (yeni), `studio/src/config.js` | studio-dev | ∥ B1 |
| B3a | **Saf katman:** `layout.js` `defaultLayoutPlan(cfg, panelState)` (kolon: `sahne` üst + `inspector` alt, `side` ile önizlemenin sağı/solu; `sceneGroupWidth` ve bölüm genişlikleri kalkar), `PIN_KEYS` → `kolon.width`, `sahne.height`, `sinyaller.height`, `validateLayout` v3 + v1/v2 sessiz varsayılan; `workspace-model.js`: `open` kümesi → tek `section` (scene/library/vision), `leftWidth` kalkar, `WORKSPACE_VERSION=2`, panel durumu alanı, sahne modu/şerit/Inspector katlama korunur | `studio/src/ui/layout.js`, `studio/src/ui/workspace-model.js`, `studio/src/config.js` | studio-dev | B1, B2 |
| B3b | **Bağlama:** `app.js` rail kalkar (`nav.rail`, `railButton`, `syncRail`), `syncLeft` → `syncColumn` (genişlik, kısıt 260-480, gizli durum), `pinGroup/currentPins` sütun anahtarlarına, `syncSceneMode` kolon gruplarını gizler (rail kodu kalkar), `scene.js` sekmesiz tek bölüm + başlıkta segment (`Sahne | Kütüphane | Vision`, `libraryTab` seçicisi korunur), `app.css/dock.css` rail kuralları silinir | `studio/src/ui/app.js`, `studio/src/ui/panels/scene.js`, `studio/src/ui/styles/app.css`, `dock.css`, `panels.css` | studio-dev (+ designer: segment/sütun yüzeyi) | B3a |
| B4a | **Önizleme araç çubuğu:** `viewport.js` yüzen `.vp-toolbar` (alt, 12 px) kalkar; önizleme panelinin üstünde **40 px** çubuk: görünüm sekmeleri (mevcut `P.views`), ayna/kaynak/meta, sağda düzen araçları (Düzen ▾ menüsü: Dengeli/Geniş/Ayar/Odak, "Paneli sola/sağa al", "Paneli gizle ⌘\"). Seçici ve `aria-label` sözleşmesi korunur (`role=toolbar`, "Önizleme araçları") | `studio/src/ui/panels/viewport.js`, `studio/src/ui/styles/preview.css`, `studio/src/config.js` (`viewport.toolbarBottomPx` kalkar, `toolbarHeightPx: 40`) | studio-dev (mantık) + designer (CSS) | B3b |
| B4b | **Şerit 34 px + `⌘\` + hazır düzen bağlama:** `stripClosed` 34, `shortcuts.js` `toggleColumn` (`⌘\`/`Ctrl+\`; metin alanında etkisiz, kısayol listesine "Genel" grubunda eklenir), menü eylemleri model + dock'a bağlanır (`app.js` `applyPanelState`), `Düzen` seçimi kalıcı | `studio/src/ui/shortcuts.js`, `studio/src/ui/app.js`, `studio/src/ui/panels/signals.js` (yalnız yükseklik), `studio/src/config.js` | studio-dev | B4a, B2 |
| B6 | **Canlı'dan fareyle çıkış:** sahne modunda köşede (sağ üst; üst çubuk gizli olduğundan boş) küçük `Sahne` düğmesi `.scene-exit` (`<button>`, `tabindex=-1`: Tab akışı değişmez; Tab çıkışı aynen sürer). Yalnız `pointermove` sonrası görünür, `config.ui.layout.sceneExitHideMs` (varsayılan 2500) sonra `data-fade` ile söner; fare düğme üstündeyken sönmez. Tıklama = `workspace.exitSceneMode()` (odak Sahne mod düğmesine döner: mevcut `sceneBtn.focus()`). Düğme **yalnız kontrol penceresi DOM'unda** (`app.js`, `projector.html` bu modülü yüklemez; çıktı penceresine yansımaz). Saf görünürlük mantığı `topbar-model.js` `sceneExitView({ sceneMode, lastMoveAt, now, hideMs, hover })` | `studio/src/ui/app.js`, `studio/src/ui/topbar-model.js`, `studio/src/ui/styles/preview.css` (yalnız `.scene-exit`), `studio/src/config.js` | studio-dev (+ designer: stil) | B3b (sahne modu kodu); B4'ten bağımsız |
| B5a | **Birim (F14b1):** `panel-layout-model.test.js` (yeni; B2), `layout.test.js` + `workspace-model.test.js` güncellenir (v3/v2, bölüm tek, v1/v2 sessiz, bozuk uyarı, PIN_KEYS) | `studio/test/unit/ui/panel-layout-model.test.js`, `layout.test.js`, `workspace-model.test.js` | test-engineer | B2, B3a |
| B5b | **Birim (F14b2):** `shortcuts.test.js` (`toggleColumn`), `topbar-model.test.js` (`sceneExitView`), `panel-layout-model.test.js` genişler | `studio/test/unit/ui/*.test.js` | test-engineer | B4b, B6 |
| B7a | **e2e (F14b1):** `e2e.config.js` (`workspace`: `railWidth/railButtons` kalkar, `column: { min:260, max:480, balanced:340, tol:2 }`, `previewBalancedMin:{w:1068,h:600}`, `previewFocusMin:{w:1330,h:750}`, `stripClosed:34`), `workspace.spec.js` W1 yeniden yazılır (tek spec, adımlar), `preview.spec`/`dnd.spec`/`trigger.spec`/`vision*.spec`/`signals.spec` seçicileri `libraryTab`=segment düğmesi; `helpers/ui.js`, `helpers/preview.js` rail yardımcıları | `studio/test/e2e/e2e.config.js`, `workspace.spec.js`, `helpers/ui.js`, `helpers/preview.js`, ilgili spec'ler | e2e-verifier | B3b, B5a |
| B7b | **e2e (F14b2):** W1'e dilimler (araç çubuğu 40, şerit 34 ↔ açık, hazır düzenler, `⌘\`, taraf değişimi, **B6**); `signals.spec` şerit-kapalı akış dilimi | `workspace.spec.js`, `signals.spec.js`, `e2e.config.js` | e2e-verifier | B4b, B6, B5b |
| B8 | Faz içi inceleme + kapı raporu (her alt kapıda): `npm run paketle`, sürüm, ekran görüntüleri Masaüstü'ne (Dengeli, Odak, Geniş, Ayar, sol taraf, Canlı + fare düğmesi) | — | reviewer | B7a / B7b |

Sıra: **F14b1:** (B1 ∥ B2) → B3a → B3b → (B5a ∥ B7a) → B8. **F14b2:** B4a → B4b; B6 ∥ B4a (farklı bölge: `app.js` çakışması için B6, B4b'den önce biter) → B5b → B7b → B8.

### Kütüphane adayları (ADR-0012)
Yeni kütüphane yok: sütun/sash/kısıt dockview-core'da (ADR-0015), hazır düzen ve menü vanilla (`audio-menu.js` popover örüntüsü), `⌘\` mevcut `shortcuts.js`. `lib-scout` gerekmez; dockview yetmezse B1 geri düşüşü (düz DOM sütun) devreye girer.

### Kabul kriterleri (1440×900) → test
| Kriter | Test |
|---|---|
| Dengeli (340): önizleme canvas kutusu ≥1068×600 | e2e W1 |
| Odak: ≥1330×750; `⌘\` ile gizlenince ≥1400 genişlik, geri gelince önceki sütun genişliği (±2) | e2e W1; birim `shortcuts` (`toggleColumn` eşlemesi, metin alanında etkisiz) |
| Geniş: sütun 280 ±2; Ayar: 460 ±2 (hazır düzen tablosu `tokens.json` ile aynı) | e2e W1; birim `panel-layout-model` (preset tablosu = config) |
| Sütun kenarı sürüklenince genişlik 260-480; 260 altı/480 üstü denemesi kıstırılır | e2e W1 (sash `.dv-sash`); birim `clampWidth` |
| Sahne/Inspector sınırı sürüklenir, yenilemede ±3 px kalır; sütun genişliği yenilemede ±2 kalır | e2e W1 |
| Panel sol/sağ (menü): sütun önizlemenin sol/sağında, yenilemede kalır; Sahne üstte Inspector altta | e2e W1; birim `panel-layout-model` serialize/parse |
| Dört hazır düzen düğmesi uygulanır, ardından elle sürüklenince hiçbiri seçili görünmez (`detectPreset`) | e2e W1; birim |
| Eski dock (v1/v2) ve workspace (v1) kaydı sessiz varsayılana döner (uyarı yok); bozuk kayıt uyarı + varsayılan | birim `layout.test`, `workspace-model.test`; e2e W1 (mevcut `v1Seed`) |
| `nav.rail` DOM'da yok; Kütüphane ve Vision segment düğmeleriyle (`aria-pressed`) açılır; dnd/preview/trigger/vision senaryoları değişmeden geçer | e2e W1 + mevcut spec'ler |
| Önizleme araç çubuğu üstte, yükseklik 40 ±1; görünüm sekmeleri çalışır (`1`-`5` kısayolları değişmez) | e2e W1, `preview.spec` |
| Şerit: kapalı 34 ±1, açık `stripOpen` ±1; kapalıyken sinyal değerleri güncellenmeye devam eder | e2e W1 + `signals.spec` dilimi |
| **B6:** Canlı'da fare hareketi ≤300 ms içinde `.scene-exit` görünür; hareketsiz `sceneExitHideMs`+500 ms sonra `data-fade` (görünmez); tıklama sahne modunu kapatır (`data-scene-mode` yok, önizleme ±1 geri döner, odak `Sahne` mod düğmesinde); Tab ile giriş/çıkış aynen çalışır; sahne modu dışında düğme görünmez; çıktı (projektör) penceresi belgesinde `.scene-exit` yok | e2e W1 **Canlı dilimi** (mevcut sahne modu bloğu, satır ~61-70 ve ~171-190); birim `topbar-model.test` (`sceneExitView`); çıktı belgesi: `black.spec.js` mevcut popup'ında `.scene-exit` sayısı 0 (tek assert dilimi) |
| Çıktı zemini saf siyah, yüz koruma değişmez | e2e E68, `black.spec`, `blackout.spec` (mevcut) |
| Düzen sayıları config'te, hex yalnız `tokens.css` | birim `tokens.test` (mevcut taramalar geçer) |

**Test bütçesi:** yeni e2e dosyası yok (dilim: W1, signals, black); Chromium toplam ≤45; Electron e2e yok (F14b yalnız Chromium; `main.js`/preload'a dokunulmaz). Yeni birim dosyası yalnız `panel-layout-model.test.js` (≈10-12 test); diğerleri mevcut dosyalara eklenir, `workspace-model.test` bölüm testleri azalır (net ≈ +8).
**Çıkış (her alt kapı):** birim tam paket bir kez, e2e Chromium tam bir kez (düşen yalnız tekrar), `npm run paketle` + sürüm etiketi.
**Otomatik olmayan / kullanıcı kontrolü:** düzenin elde hissi, sürükleme akıcılığı, hazır düzenlerin işe yaraması, sol taraf düzeni, B6 düğmesinin köşe konumu/solma hızı ve gerçek projektörde çıktıya yansımadığı (gerçek ikinci monitör; Chromium e2e popup'ı yalnız DOM'u doğrular), Odak'ta geri dönüş yolunun bulunabilirliği (tutamak yok).

### B1 sonucu (2026-12-13)
Spike (scratchpad, dockview-core 8.11.0, 1440x856 dock, gap 6, gerçek fare): ağaç `onizleme | [sahne / inspector]` + `sinyaller` önizlemenin altında (`addPanel` yönleri: sahne `right` of onizleme, inspector `below` sahne, sinyaller `below` onizleme). Hepsi geçti, geri düşüş **gerekmiyor (hayır)**. Ortak not: `setSize` ve kısıtlar gap payını (gap/2 = 3 px) içerir, `api.width/height` kutudur; mevcut `shares` düzeltmesi geçerli.
1. **Geçti:** iki grup tek ızgara düğümünde, aynı genişlik (337/337). `sahne.api.setSize({width})` ikisini birden taşıdı (400→397/397); inspector'a vermek de aynı. Çağrı: `g.api.setSize({ width: w + 3 })`.
2. **Geçti:** sash sürükleme ve `setSize` kısıta kıstırılır. Kısıt kutuya +3 olarak verilmeli: `minimumWidth:263, maximumWidth:483` (iki gruba da) → kutu 260/480 (260/480 verilirse 257/477). Sürükle: -400 px → 477, +600 px → 257 (kısıtsız kıstırma gap payı kadar kayar). Çağrı: `addPanel({minimumWidth, maximumWidth})` ya da `g.api.setConstraints()` (ikisi de çalıştı).
3. **Doğrudan taşıma oranı KORUMAZ:** `sahne.api.moveTo({position:'left'})` (group verilmezse kök kenarı) + `inspector.api.moveTo({group: sahne.group, position:'bottom'})` yüksekliği 300/550 → 425/425, genişliği 340 → 474'e bozdu (sağ→sol ve sol→sağ aynı); sütun ve şerit konumu doğru (şerit yalnız önizlemenin altında). Taşıma + `setSize({width:w+3,height:h+3})` yeniden uygulaması 340/300/550'yi tam geri verdi.
4. **Geçti (kısıt kalır):** `toJSON` min/max'ı yazar; `fromJSON` sonrası `minimumWidth/maximumWidth` 260/480 (yeniden uygulamak gerekmedi). Yine de B3b'de `stripConstraints` deseni sütun için kalsın (kısıt değeri +3 uyumu).
5. **Geçti:** sahne/inspector sınırı -137 px sürüklendi (288/562); `toJSON→fromJSON` ham: 287/563 (±1), genişlik 337→335 (-2), 5 turda sürüklenme yok; pins yeniden yazılınca 288/562 / 337. **Şart:** `fromJSON` ve `clear()` sonrası `dock.layout(w, h, true)` çağrılmalı (çağrılmazsa dock 480 px'e çöktü, ikinci `fromJSON`'da ve `clear()` sonrasında yeniden üretildi); mevcut `relayout(w,h,true)` bunu zaten yapar, B3b'de `fromJSON`/`clear` sonrasına zorunlu eklenir.
6. **Kısmen:** `setVisible(false)` iki grupta → önizleme **1440** (dock paddingsiz spike; uygulamada `.app-dock` dolgusu `--gap` 6+6 olduğundan beklenen **1428**, canlı e2e'de ölçülür, hedef ≥1400 tutar; ≥1430 tutmaz, nedeni dock dolgusu). `setVisible(true)` genişliği geri verdi (400→400), **dikey oran geri gelmedi** (300/550 → 97/753, sıra tersine 753/97): açarken `setSize({width,height})` yeniden uygulanmalı (yeniden uygulama 300/550'yi verdi). Önizleme canvas'ı CSS'te panele tam oturur (letterbox yok; Düzenle görünümünde `--vp-edit-pad`), runtime'da doğrulanmadı.
**Taraf değişimi:** `dock.clear()` + `dock.layout(w,h,true)` + `defaultLayoutPlan({side})` + `setSize` (genişlik, sahne yüksekliği modelden); sol/sağ/sol 3 tur 340/300/550 tam (dock 1440). Doğrudan taşıma (3) oranı korumadığı için seçilmedi. Gizle/göster ve `fromJSON` sonrası boyutlar modelden yeniden yazılır (`pins`: `kolon.width`, `sahne.height`).

### Riskler (F14b)
- **Spike (B1):** sütun kısıtı/dikey bölme/taraf değişimi beklenenden farklıysa geri düşüş (düz DOM sütun) + olası ADR taslağı; B3b/B4 bloklanır.
- **Boyut sabitleme:** `pinBoxes` mekanizması yatay/dikey iki eksene genişler; sütun gizliyken `shares` önbelleği bozulabilir (mevcut sahne modu kodundaki sıra kuralı korunur).
- **e2e kırılganlığı:** W1 ölçüleri (K3/K4/K6/K8) topluca değişir; bu yüzden B7a B3b'den hemen sonra koşar, B4 öncesi.
- **Canlı düğmesi:** sahne modunda `app.js`'te mevcut gizleme döngüsü (`bar.children`) yeni düğmeyi gizlememeli (düğme `bar` dışında, `root` altında).

---

## F14c · Alan-kaydırıcı, bağlı parametre, Kütüphane katmanı, Vision Maske, proje drop

Görev başlıkları:
- C1 Alan-kaydırıcı: satırın tamamı sürüklenir (28 px), klavye (ok tuşları, Shift ×10), çift tık değer girişi, `aria-valuenow`; `controls/slider.js` + `inspector.css` (studio-dev + designer).
- C2 Bağlı parametre gösterimi: camgöbeği kutu + aralık çizgisi + sinyal etiketi ("Ses, bas"), bağsızda hover "Bağla" (mevcut `+ Bağla` akışı E62 korunur) (studio-dev + designer).
- C3 Kütüphane "Ekle ⌘K" katmanı: önizleme üstünde açılan katman (palet + ızgara/kategori/önizleme görseli F12c bileşenleri yeniden kullanılır; kalıcı Kütüphane paneli kaldırılır), Esc kapatır, odak yakalama, sürükle-bırak önizlemeye korunur (studio-dev + designer).
- C4 Vision → Maske görünümünde katman listesi sağ sütunda (ayrı Vision paneli kalkar; `vision-panel-model.js` dört düzenden yalnız katman listesi sağ sütuna taşınır, Ayarlar kartları buna göre sadeleşir; **bloklu değil**, F8b1 modeli kullanılır) (studio-dev + designer).
- C5 **Proje dosyası sürükle-bırak:** `.studyo` uzantılı dosya (config `extension: 'studyo'`) pencereye bırakılınca mevcut `openFlow` (kirliyse kaydet/vazgeç onayı, E67) ile açılır. `dnd.js` `classifyDragTypes` dosya türüne `project` ekler; `main.js` pencere drop kalkanı (~satır 515) proje bırakmasını da işler. Tarayıcıda `File.text()`; Electron'da yolu `webUtils.getPathForFile` ile (preload; **doğrulanacak**) alıp `project.open` yoluyla, yol alınamazsa metinle açılır ve "Farklı kaydet" ister. Bozuk/yanlış dosya: ileti, durum değişmez (studio-dev).
- C6 Birim + e2e dilimleri + Electron drop dilimi (test-engineer, e2e-verifier).

Kabul kriterleri: slider satırının herhangi bir noktasından sürükleme değeri değiştirir; satır yüksekliği 28 ± 1 px; ok tuşu 1 adım, Shift+ok 10 adım; bağlı parametre kutusu camgöbeği token'ıyla ve etiket metnini içerir; bağsızda "Bağla" yalnız hover/odakta görünür; "Ekle ⌘K" katmanı ≤150 ms açılır (ölçüm), Esc kapatır ve odak eskisine döner, katmandan eklenen operatör ≤2 karede sahnede görünür (K1 eşiği); Kütüphane paneli DOM'da yok; Maske görünümünde katman listesi sağ sütunda ve katman görünürlüğü önizlemeyi değiştirir; `.studyo` bırakınca proje açılır (kirliyken onay sorulur, Vazgeç durumu korur), `.studyo` olmayan/bozuk dosya reddedilir ve durum aynı kalır; varlık bırakma (görsel/ses/model) ve operatör bırakma değişmeden çalışır (dnd.spec). Test: birim (`dnd-model`, `dnd-router`, `bind-model`, `palette`, `vision-panel-model`), e2e `ui.spec` (E62/slider), `edit.spec`, `dnd.spec` (proje drop dilimi), `vision*.spec`; **Electron e2e gerekli** (`electron/files.spec.js` drop dilimi + tam Electron paketi bir kez). Kullanıcı kontrolü: slider el hissi, katman kalabalıklığı, bağlı gösterim okunabilirliği.
**Faz sonu:** `npm run paketle` + sürüm etiketi (0.17.0 / 0.18.0 F14b1 / 0.19.0 F14b2 / 0.20.0 F14c, kapı başına minör; Emre .app'ten açıyor), ROADMAP işaretlenir.

## Riskler
- **dockview-core sınırı:** sütun kısıtı, dikey bölme ve taraf değişimi 8.11.0'da beklenen gibi olmayabilir (F14b spike; olmazsa kendi sütun düzeni, ADR-0015 kapsamında yeniden değerlendirme).
- **e2e kırılganlığı:** W1 ve rail'e bağlı seçiciler F14b'de topluca değişir; F14a'da düzen sabit tutularak risk ayrıştırıldı.
- **Electron 45 `setSinkId`/izin** belirsiz (T7 spike); `getPathForFile` (F14c) doğrulanacak.
- **`--sig-*` renkleri:** Grafit "renk yalnız anlam" der; Vision katman/overlay renkleri veri rengi olarak ayrı kalır, T1'de karar.
- **Kontrast:** `muted` field üzerinde 4,46.
- **Telefon sayfası** studio'da bulunamadı; kapsam dışı olabilir.
- Bellek/FPS: yalnız CSS ve DOM değişir; render yoluna dokunulmaz; e2e FPS eşikleri aynı.

## Kullanıcıya sorulacak (F14b başında)
Kapandı: `muted` açıldı (#918B81), `setSinkId` Electron 45'te var, telefon sayfası studio'da yok (kapsam dışı).
Yanıtlandı (Emre, 2026-12-13, F14b başı):
1. Mod eşlemesi **teyit**: Kurulum = sihirbaz, Sahne = çalışma alanı, Canlı = Tab sahne modu.
2. Canlı modunda **fareyle çıkış olsun**: köşede küçük "Sahne" düğmesi, yalnız fare hareketinde belirir, çıktı penceresine yansımaz (F14b görevi B6).
3. ADR-0035 Sonuçlar'a ek **düşüldü**.
F14a'dan kalan not: kamera metninde cihaz adı yok (yalnız durum); W1 projektör popover'ının açıldığını doğrulamıyor.

**F14b2 başı kararları (Emre, 2026-12-13):** (1) Sütun gizliyken (`⌘\`/Odak) `.app-dock` dolgusu 0 olur, önizleme ≥1430 tutar (eşik ≥1400 yerine ≥1430). (2) Sahne grubunda Kütüphane ya da Vision bölümü açıkken grup sütun yüksekliğinin ~%60'ına büyür, Sahne'ye dönünce kullanıcının pinlenmiş yüksekliğine iner (pin değişmez). İkisi B4b'ye eklendi.

**F14b planında kapı raporunda Emre'ye bildirilecek sapmalar:** (1) Kütüphane/Vision geçici erişimi palet yerine sütun başlığında segment; (2) `⌘\` gizliyken eşik ≥1430 yerine ≥1400, gizli sütunda tutamak yok; (3) hazır düzen `şerit` = görünür/gizli (34 px), şeridin açık kipi ayrı; (4) iki alt kapı (0.18.0/0.19.0, F14c 0.20.0).
