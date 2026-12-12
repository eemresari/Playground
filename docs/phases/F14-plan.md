# F14 · Arayüz v3 (Grafit + esnek düzen)

**Durum:** F14a tamam (Emre onayı 2026-12-13, v0.17.0). Sıradaki F14b. Her kapı sonunda DUR + onay; kapı raporundan önce `npm run paketle`.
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

## F14b · Tek sağ sütun + esnek düzen + sinyal şeridi

**Hedef:** önizleme 1440×900'de dengeli düzende ≥1068×600; sol rail yok; düzen kullanıcıya ait ve kalıcı. Dockview-core 8.11.0 spike ile başlar (**doğrulanacak:** sütun içi dikey bölme, panel tarafını değiştirme, `minimumWidth/maximumWidth` kısıtı, sürüklenen sınır).

Görev başlıkları (ayrıntı F14b başında genişletilir):
- B1 Spike: dockview'da sağ sütun = Sahne (üst) + Inspector (alt) dikey bölme, sınır sürükleme, sütun 260-480 px kısıtı, panel taraf değişimi (studio-dev, `lab/` değil, saf test + e2e kancası).
- B2 `panel-layout-model.js` (saf): panel tarafı (sağ/sol), sütun genişliği, hazır düzenler Dengeli 340 / Geniş 280 şeritsiz / Ayar 460 / Odak 0 (tokens.json `hazirDuzen`), kayıt `{version:2}`; `WORKSPACE_VERSION` 2 ve dock düzeni sürümü `config.ui.layout.version` artar (eski kayıt sessiz varsayılan; mevcut desen) (studio-dev).
- B3 `layout.js` + `panels/` yeniden: rail kalkar (Sahne/Kütüphane/Vision bölümü modeli yeni modele çevrilir: Kütüphane ve Vision ayrı bölüm olmaktan çıkar, F14c'ye kadar geçici erişim yolu: Kütüphane `⌘K` paletinde, Vision Maske sekmesinde) (studio-dev).
- B4 Önizleme sütunu: görünüm sekmeleri + düzen araçları çubuğu (40 px), katlanır sinyal şeridi (34 px / açık yükseklik config'te), `⌘\` sütunu gizler/gösterir, hazır düzen menüsü (studio-dev + designer).
- B5 Birim + W1 yeniden yazımı, `e2e.config.js` seçici güncellemesi, preview/dnd/trigger/vision/signals seçicileri; Chromium tam (e2e-verifier + test-engineer).

Kabul kriterleri (ölçülebilir, 1440×900): Dengeli'de önizleme ≥1068 px genişlik ve ≥600 px yükseklik; Odak'ta ≥1330×750; Geniş'te sütun 280, Ayar'da 460 (±2); sütun kenarı sürüklenince 260-480 aralığında kalır (260 altı ve 480 üstü denemesi kıstırılır); Sahne/Inspector sınırı sürüklenir ve yenilemede kalır; `⌘\` ile sütun gizlenir/geri gelir (önizleme genişliği buna göre ≥1430); panel sol/sağ değişimi yenilemede kalır; dört hazır düzen düğmeleri uygulanır; eski sürüm düzen kaydı (v1/v2) sessizce varsayılana döner; rail DOM'da yok; sinyal şeridi 34 px ↔ açık, kapalıyken sinyal akışı durmaz; çıktı siyahı ve yüz koruma değişmez (E68). Test: birim `panel-layout-model.test.js` + `workspace-model.test.js` + `layout.test.js`; e2e W1 (yeniden yazılır, ölçüler 1440×900), preview, dnd, trigger. **Electron e2e gerekmez** (faz sonunda paket + smoke zaten F14c'de koşar). Kullanıcı kontrolü: düzenin elde hissi, sürükleme akıcılığı, hazır düzenlerin işe yaraması.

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
**Faz sonu:** `npm run paketle` + sürüm etiketi (0.17.0 / 0.18.0 / 0.19.0 kapı başına minör; Emre .app'ten açıyor), ROADMAP işaretlenir.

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
Açık (F14a raporunda soruldu, yanıt gelmedi):
1. Mod eşlemesi teyidi: Kurulum = sihirbaz, Sahne = çalışma alanı, Canlı = Tab sahne modu.
2. Canlı modunda üst çubuk mod grubu gizli, çıkış yalnız Tab. Fareyle çıkış (Sahne düğmesi görünür kalsın) istenir mi?
3. ADR-0035 Sonuçlar'daki "sonraki tasarım turu" cümlesine "tur yok, dil uygulandı (2026-12-13)" eki düşülsün mü?
F14a'dan kalan not: kamera metninde cihaz adı yok (yalnız durum); W1 projektör popover'ının açıldığını doğrulamıyor.
