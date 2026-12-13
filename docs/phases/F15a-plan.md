# F15a · Kayıt + düzen (dosya bağı, dosyaya otomatik yazma, Projeler bölümü, Delete)

**Dal:** `faz/15a-kayit-duzen` · **Dayanak:** ADR-0036 (Kabul), ADR-0016 §3 (renderer'a yol gitmez), ADR-0017 §5 (son cümle ADR-0036 ile değişti),
ADR-0034 §6 (son projeler), ADR-0035 (Grafit), ADR-0031 (test bütçesi), ADR-0026 (çekirdek: veri kaybı + temel akış).
**Yeni ADR yok.** Tek kapı, tahmin ~3 saat. `/tasarim` yok (Emre kararı); giriş ekranı mevcut Grafit diliyle genişler.
**Sürüm:** 0.22.0 (kapı raporundan önce `npm run paketle`). Electron e2e koşar (`electron/` değişir).

## Doğrulanan kod gerçekleri
- `lastPath` yalnız bellekte (`electron/lib/ipc.js`); `projectSave` dosya yoksa diyalog açar. `autosave.restore()` dosya bağını bilmez.
- `main.js` ~713: tracker `baseline: store.emptyState()`; `createDirtyTracker` zaten `baseline` (durum) ve `markClean(state)` alıyor: **dirty.js değişmez**.
- Kapanış: ana süreç `commands.checkDirty`'i `executeJavaScript` ile sorar; `studioQueryScript` işlevi `await` eder, yani asenkron olabilir (zaman aşımı `close.dirtyCheckTimeoutMs` 400 ms).
- Canlı durumu: `app.workspace.sceneMode` (getter) + `app.workspace.subscribe(fn)` (ui/workspace-model.js).
- Delete: `shortcuts.js` satır ~200 `deleteSelection` + `ACTION_SHORTCUTS` için `inDeleteScope` (yalnız BODY/HTML/CANVAS). Metin alanı zaten `EDIT_SHORTCUTS`+`isEditable` ile ayrı elenir. Outliner satırı (`panels/scene.js` ~345) Delete'i kendisi işler ve `preventDefault` eder (çift işlem yok).
- Bildirim: görünür toast yok; `status(msg, level)` üst çubukta `.app-message` (aria-live), `ui.statusMs` 4000 ms. "Silindi · Geri al" bu kanaldan verilir (yeni bileşen yok).
- Önizlemede tıklayıp seçme **yalnız Düzenle görünümünde** var (`edit-controller.js` `onDown` → `selection.set`, ADR-0029). Diğer görünümlerde eklenmez (kapsam dışı).
- Ayarlar penceresi (`settings-dialog.js`) bugün yalnız Vision düzeni radyoları taşır; bir onay kutusu eklenir.
- Giriş: `gr-son` alt şeridi liste boşsa `hidden`; "Aç ⌘O" düğmesi (`acBtn`, testid `giris-ac`) tür sütununda; `relativeWhen(at)` var.

## Tasarım kararları (bu planda)
1. **Bağ dosyası:** `userData/projeler/otomatik-kayit.bag.json` = `{ version: 1, path }` (`electron/config.js` `files.linkName`). Yazma/silme ana süreçte, saf `electron/lib/link.js` (okuma, yazma, silme; Electron'suz test).
2. **Yuva ve bağ tutarlı kalsın:** `projectSave` ve `projectOpened` başarılı olunca ana süreç bağı yazar **ve yuvayı aynı metinle eşzamanlı yazar** (yoksa "aç, dokunma, kapat" sonrası yuva eski projeden kalır). `projectReset` bağı siler. Pencere kapanışında (`forget`) bağ SİLİNMEZ (kalıcılığın amacı).
3. **Yeni kanallar (2):** `projectLink` (invoke) → `{ name, text } | null`: bağdaki yol varsa ve dosya okunabiliyorsa `lastPath` kurulur, **metin** döner (yol dönmez); yol yok/okunamaz → bağ silinir, `null`. `projectAutoWrite` (invoke, metin) → `{ status: 'written' | 'nofile' | 'lost' }`: `lastPath` yoksa `nofile` (diyalog ASLA açılmaz); dosya `existsSync` değilse `lastPath` + bağ düşer, `lost` (sessizce yeni dosya yaratılmaz); aksi halde atomik yazar, `remember(file,text)` ile son projeler güncellenir. Kanal adları `electron/config.js` + `preload.cjs` (iki listenin eşliği mevcut testle denetlenir), metin boyutu `checkText`/`maxBytes`.
4. **Açılış (main.js):** `autosave.restore()` → `restored` ise `platform.project.link?.()`; link varsa `parse(link.text)` durumu tracker `baseline`'ı olur (yuva = dosya ise temiz; farklıysa kirli ve dosya yazımı bir kez tetiklenir). link yok ya da dosya ayrıştırılamıyorsa `baseline: store.emptyState()` (bugünkü davranış) ve ayrıştırılamıyorsa `project.reset()` ile bağ düşer + uyarı. `restored` değilse bağ yok sayılıp `reset()`.
5. **Dosyaya yazma modülü:** yeni saf `core/project/file-autosave.js` (`createFileAutosave({ store, tracker, platform, settings, isLive, config, timers })`): store değişince `fileDelayMs` debounce; zamanı gelince koşullar: `platform.project.autoWrite` var · `settings.get(config.autosave.toFileKey) !== false` · `!isLive()` · `tracker.check()` kirli. Yazım metni tek `serialize`; sonuç `written` ise `tracker.markClean(yazılanDurum)` (yazım sırasında yeni değişiklik olduysa kirli kalır). `lost` → bağ düştü, `status('Dosya bulunamadı: otomatik yazma durdu, Farklı kaydet ile konumlandır', 'warn')` + `platform.notify('warn',…)` bir kez. Canlı'da `pending` bekler; `app.workspace.subscribe` Canlı'dan çıkışı görünce `kick()` ile yazar. `flushNow()` (Promise): bekleyen yazımı hemen yapar (kapanış). Aynı anda tek yazım uçuşta; ikinci istek bitince yeniden değerlendirilir. Tarayıcıda (`autoWrite` yok) hiç kurulmaz (ADR-0036 §6).
6. **Kapanış:** `commands.checkDirty` önce `await fileAutosave.flushNow()` (yalnız Canlı değilse), sonra `tracker.check()`: dosyası olan projede son ≤`fileDelayMs` değişiklik "kaydet?" sorusu çıkarmaz. Canlı'da flush yok, bugünkü onay diyaloğu sürer. `dirtyCheckTimeoutMs` 400 yetmezse 800'e çıkarılır (T5 ölçer; **doğrulanacak**).
7. **Silme:** `deleteSelection` kapsamı: metin alanı/select/contenteditable dışında her odakta çalışır (`isEditable` zaten ayrı eler); `triggerSelection`/`resetSelection` eski kapsamda kalır. **Canlı'da silme yok** (sahneModu → yok sayılır; ADR-0026 gösteri güvenliği, yeni kural). Açık diyalog varken yok (`SELECTION_SHORTCUTS` zaten). Başarıda `status("Silindi: <ad> · Geri al ⌘Z")` (Mac dışı `Ctrl+Z`), outliner satırı Delete'i de aynı iletiyi verir. Bildirim düğmesi (tıkla geri al) yapılmaz: ⌘Z mevcut.
8. **Giriş "Projeler":** `gr-son` alt şeridi her zaman görünen "Projeler" bölümü olur. Sol: başlık "Projeler"; sağ: "Dosyadan aç…  ⌘O" (`acBtn` taşınır, testid `giris-ac` korunur). Satır (32 px, `giris-son-N` korunur): ad · tür etiketi (türün adı, metin; sinyal rengi yalnız nokta) · tarih (`relativeWhen`, `title` mutlak tarih). En çok `recentMax` (8) satır. Boş durum: Electron "Henüz kaydedilmiş proje yok. Kaydettiğin projeler burada görünür."; tarayıcı "Tarayıcı sürümünde son projeler tutulmaz. Dosyadan aç… ile bir proje seç." Token'lar ADR-0035 (`--muted` ≥4,5:1 field üstünde), köşe 6/7 px, büyük harf yok.
9. **Ayarlar:** Ayarlar penceresine "Dosyası olan projeyi otomatik kaydet" onay kutusu (`playground.autosave.toFile`, varsayılan açık = anahtar yok ya da `true`). Açıklama satırı: "Kapalıyken yalnız kurtarma kaydı tutulur; ⌘S ile elle kaydedersin." Electron dışında (tarayıcı) kutu gizli.

## Config (tek kaynak)
- `src/config.js` `autosave.fileDelayMs: 2000` (kurtarma yuvası `delayMs` 500 kalır; sürükleme/kaydırıcı boyunca her değişim zamanlayıcıyı sıfırlar), `autosave.toFileKey: 'playground.autosave.toFile'`.
- `electron/config.js`: kanallar `projectLink`, `projectAutoWrite`; `files.linkName: 'otomatik-kayit.bag.json'`. (`recentMax` 8 mevcut.)

## Görevler
| # | Görev | Dosyalar | Agent | Bağımlılık |
|---|---|---|---|---|
| T1 | Config sayıları + iki kanal adı (+ `preload.cjs` listesi, `ipcRules` metin denetimi) | `src/config.js`, `electron/config.js`, `electron/preload.cjs` | studio-dev | yok (önce, küçük) |
| T2 | Ana süreç bağı: `electron/lib/link.js` (saf), `ipc.js` (`projectLink`, `projectAutoWrite`, save/opened/reset'te bağ+yuva yazımı), `lost` yolu | `electron/lib/link.js`, `electron/lib/ipc.js` | studio-dev | T1 |
| T3 | Platform: `electron.js` `project.link()` ve `project.autoWrite(text)` (preload sarmalayıcıları dahil); `browser.js` değişmez (işlev yok) | `src/platform/electron.js`, `electron/preload.cjs` | studio-dev | T1 (∥ T2) |
| T4 | `core/project/file-autosave.js` (saf) | `src/core/project/file-autosave.js` | studio-dev | T1 (∥ T2, T3) |
| T5 | `main.js` bağlama: açılışta link → baseline, fileAutosave kurulumu (tracker sonrası), Canlı çıkışında kick, `checkDirty` flush, `lost` iletisi; `dirtyCheckTimeoutMs` ölçümü | `src/main.js`, `electron/config.js` (gerekirse) | studio-dev | T2, T3, T4 |
| T6 | Delete kapsamı + Canlı'da yok + "Silindi · Geri al" iletisi (komut + outliner satırı) | `src/ui/shortcuts.js`, `src/main.js` (deleteSelection), `src/ui/panels/scene.js` | studio-dev | yok (∥ T2-T4; `main.js` T5 ile aynı dosya: T5'ten sonra ya da aynı agent sırayla) |
| T7 | Ayarlar: otomatik kayıt onay kutusu (+ stil) | `src/ui/settings-dialog.js`, `src/ui/styles/*.css` | designer | T1 |
| T8 | Giriş "Projeler" bölümü (düzen, boş durum, "Dosyadan aç…" taşıma, stil); `giris-model.js`'e tür etiketi/boş durum metni saf işlevi | `src/ui/giris/giris.js`, `src/ui/giris/giris-model.js`, `src/ui/styles/giris.css`, `src/main.js` (`platform.kind` geçişi: ~3 satır) | designer | T1 (∥ diğerleri) |
| T9 | Birim testleri (aşağıda) | `test/unit/...` | test-engineer | T2-T8 |
| T10 | e2e: Electron `files.spec.js` + Chromium `ui.spec.js` dilimleri; E67/E119 için `toFile` kapatma yardımcısı | `test/e2e/...`, `test/e2e/helpers/electron.js` | e2e-verifier | T9 |
| T11 | İnceleme (`reviewer`), düzeltme (≤3 tur), `npm run paketle`, sürüm 0.22.0, ROADMAP + ADR-0036 durum notu, faz raporu | ana oturum | ana oturum | T10 |

Paralellik: T1 → (T2 ∥ T3 ∥ T4 ∥ T6 ∥ T7 ∥ T8) → T5 → T9 → T10 → T11. `main.js` T5/T6/T8'de ortak: T5 sonunda, T6 ve T8'in `main.js` kısımları T5'ten sonra tek agent turunda uygulanır (çakışma önlemi). Her görev ≤40 araç çağrısı.

## Kabul kriterleri
| K | Ölçüt | Test |
|---|---|---|
| K1 | Kaydet → pencereyi kapat → aynı userData ile aç: `showSaveDialog` çağrısı 0 olarak ⌘S (`saveProject`) dosyayı yazar, `checkDirty()` false | E41 (Electron) |
| K2 | Dosyalı projede değişiklik → ≤ `fileDelayMs` + 1500 ms içinde dosya içeriği `store.state` serileştirmesine eşit, `checkDirty()` false; 500 ms içinde 5 art arda değişimde dosya yazım sayısı 1 | E41 + birim `file-autosave` |
| K3 | Yuva dosyadan farklıyken açılış: tracker kirli, ilk otomatik yazımda dosya güncellenir ve temiz; yuva = dosya iken açılış temiz | birim `file-autosave`/`dirty` + E41 |
| K4 | Canlı'da değişiklik → dosya baytları değişmez (`fileDelayMs` × 2 bekledikten sonra), yuva güncel; Canlı'dan çıkış → ≤1500 ms içinde dosya güncel | birim (sahte `isLive`) + E41 |
| K5 | Bağ dosyasındaki yol silinmişse açılışta bağ düşer (`link` → null), ⌘S diyalog açar; dışarıdan silinen dosya için `autoWrite` `lost` döner ve diskte dosya YENİDEN YARATILMAZ | birim `link` + E41 |
| K6 | `toFile=false` iken değişiklik sonrası dosya baytları değişmez, ⌘S çalışır; kutu Ayarlar'da görünür ve değer `platform.settings`'e yazılır | birim `file-autosave` + `ui.spec.js` (Ayarlar dilimi) |
| K7 | Giriş ekranı: Electron'da kaydedilen proje `giris-son-0` satırında ad+tür+tarih ile listelenir, tıklayınca açılır ve proje temiz; "Dosyadan aç…" (`giris-ac`) görünür | E41 (Electron) + `giris-model` birim |
| K8 | Liste boşken bölüm DOM'da ve görünür, boş durum metni içerir (Chromium'da tarayıcı metni); 1280×720'de giriş dialog'unda `scrollHeight ≤ clientHeight` | `ui.spec.js` giriş testi |
| K9 | Inspector'daki bir düğmeye/slider'a tıkla (odak `BUTTON`/`INPUT[range]`) → Delete → seçili düğüm silinir, durum metni "Silindi" + "Geri al" içerir; ⌘Z düğümü geri getirir (kimlik + parametreler eşit) | `ui.spec.js` (Chromium) + `shortcuts` birim |
| K10 | Metin alanı/`select`/`contenteditable` odaklıyken Delete/Backspace düğümü silmez; Canlı'da Delete silmez; açık diyalogda silmez | `shortcuts` birim (mevcut K6 genişler) |
| K11 | Düzenle görünümünde önizlemede düğüm üstüne tıkla → seçilir → Delete → silinir (mevcut yetenek doğrulanır, kod gerekirse düzeltilir) | `edit.spec.js` dilimi |
| K12 | Kapanış: dosyalı + dirty (≤`fileDelayMs` içinde değişiklik) → pencere kapatılınca "Kaydet?" diyaloğu çıkmaz, dosya güncel; Canlı'da dirty → diyalog çıkar | E119 yanına dilim (`blackout-closing.spec.js`) |
| K13 | Mevcut davranış bozulmaz: birim ≥728 hepsi yeşil, Chromium e2e 45/45, Electron 12-13/12-13, FPS ölçümü ≥55 (headless 60) | tam koşu |

## Test planı
**Birim (test-engineer; yeni dosya 2, toplam ≈ +25, ≈ 755):**
- `test/unit/core/file-autosave.test.js` (yeni): debounce (5 değişim → 1 yazım), `toFile=false`, `isLive` true iken bekler + `kick`, `nofile`/`lost` sonuçları, yazım sırasında yeni değişiklik → markClean sonrası kirli kalır, `flushNow`, eşzamanlı tek uçuş, tarayıcıda (`autoWrite` yok) kurulmaz.
- `test/unit/electron/link.test.js` (yeni): bağ yaz/oku/sil, bozuk JSON → null, yol yok → bağ silinir, `lost` yolunda dosya yaratılmaz (sahte fs).
- `test/unit/core/dirty.test.js`: verilen `baseline` durumuyla temiz/kirli (diskteki dosya parmak izi, `meta.created` yok sayılır).
- `test/unit/platform/autosave-platform.test.js`: `link()`/`autoWrite()` sarmalayıcıları, tarayıcıda yok.
- `test/unit/ui/shortcuts.test.js`: K9/K10 (BUTTON/INPUT range odağında Delete çağırır; metin alanı, Canlı, diyalog çağırmaz); `triggerSelection` eski kapsamda.
- `test/unit/ui/giris-model.test.js`: tür etiketi, boş durum metni (Electron/tarayıcı), tarih biçimi.
- Mevcut Electron kanal/preload eşlik testi yeni iki kanalı kapsar (`hardening-electron.test.js`/`shell-t6.test.js`: hangisi kanal listesini sınıyorsa genişler).

**e2e (e2e-verifier; yeni spec dosyası YOK, test sayısı artmaz):**
- Electron `files.spec.js` E41 ikinci testi (kapanış flush) genişler: kaydet → değiştir → dosya güncel (K2) → Canlı'ya gir, değiştir, dosya sabit (K4) → çık, güncel → kapat/aç (aynı userData): `showSaveDialog` 0, temiz (K1, K3) → giriş ekranında `giris-son-0` (K7) → dışarıdan dosyayı sil → bir değişiklik → `lost` iletisi, dosya yaratılmadı, sonraki ⌘S diyalog açar (K5). Dosya bağı için başlatma `launchElectron({ userData })` tekrar kullanımı (mevcut).
- Electron `blackout-closing.spec.js` E119'a dilim: K12. E67/E119'un mevcut adımları "kaydet → değiştir → kapat" izlediği için bu iki teste `settings` ile `playground.autosave.toFile=false` yazan yardımcı eklenir (aksi halde yeni davranış eski beklentiyi bozar; bu bir test uyarlamasıdır, ürün hatası değil).
- Chromium `ui.spec.js`: giriş testine K8; Inspector tıkla + Delete + ⌘Z (K9) (`helpers/ui.js` ~344'teki Delete yardımcısı yeniden kullanılır); Ayarlar kutusu (K6).
- Chromium `edit.spec.js`: K11 dilimi.
- Koşu bütçesi (ADR-0025/0031): önce birim `test:q`; sonra yalnız ilgili spec'ler; tam Chromium bir kez (kapıda, ~6,5 dk), Electron `test:e2e:electron` bir kez (~1 dk). Düşen testi tek başına yeniden koş.

**Otomatik sınanamayanlar (kullanıcı kontrolü):** gerçek `.app`'ten kaydet → Cmd+Q → yeniden aç → ⌘S ve "değişmiş" noktası; gerçek projeksiyon sırasında (Canlı) dosya yazılmadığı hissi; macOS pencere "belge değişti" noktası; giriş ekranı görsel beğeni (satır yoğunluğu, boş durum metni); Windows yol/atomik yazım (ertelendi: Mac öncelik).

## Kütüphane adayları (ADR-0012)
Yok. Dosya bağı, atomik yazım ve zamanlayıcı mevcut modüllerle (`files.js` `writeAtomic`, `recent.js`) çözülür; yeni bağımlılık gerekçesiz. `lib-scout`/`lab` görevi yok.

## Riskler
1. **E67/E119 ve eski e2e'ler:** yeni varsayılan davranış (dosyalı projede otomatik yazma) "kaydet → değiştir → kapat → soruyu bekle" akışlarını değiştirir. Azaltma: T10 `toFile=false` yardımcısı; yalnız bu iki test.
2. **Kapanışta flush süresi:** `checkDirty` 400 ms'lik zaman aşımı; dosya yazımı aşarsa `undefined` → "kirli" sayılıp diyalog çıkar (güvenli yön, veri kaybı yok). T5'te ölçülür.
3. **Yuva/bağ tutarsızlığı:** çökme anında bağ var ama yuva başka proje ise açılışta yanlış proje dosyaya bağlanır. Azaltma: save/open'da yuva + bağ aynı turda yazılır, reset önce bağı siler; K3 yuva≠dosya yolunu kirli açar (dosya otomatik yazımı yuvanın içeriğini dosyaya yazar, bu ADR-0036 §2 gereği kabul edilen davranıştır).
4. **Dışarıdan değişen dosya:** dosya başka bir araçla değiştirilirse bizim yazım ezer (sürüm/değişiklik zamanı denetimi yok). Kapsam dışı; kullanıcı kontrolüne not.
5. **Sürekli sürükleme:** debounce yüzünden uzun kesintisiz düzenlemede yazım gecikir (en uzun bekleme sınırı yok). Yuva (500 ms) güvencede; gerekirse `fileMaxWaitMs` sonra eklenir.
6. **Delete'i genişletmek yanlışlıkla silme riskini artırır:** Canlı'da kapalı, ⌘Z + durum iletisi var, açık diyalogda kapalı; slider odağında Backspace düğümü silebilir (K9/K10 bu sınırı sabitler; istenmezse `INPUT[range]` çıkarılır → kullanıcıya sorulacak).
7. `main.js` üç görevle (T5, T6, T8) değişir: sıralı uygulama, çakışma riski.

## Kullanıcıya sorulacak (kapı raporunda)
- Slider/aralık alanı odaklıyken Backspace/Delete düğümü silsin mi? (Planda silsin; yanlışlıkla silme istenmezse dışarıda bırakılır.)
- `fileDelayMs` 2000 ms uygun mu? (Daha kısa = daha sık diske yazım.)
- Canlı'da Delete'in kapatılması (planda yeni kural) kabul mü?
