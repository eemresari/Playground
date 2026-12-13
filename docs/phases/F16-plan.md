# F16 · Her proje dosyalı (proje klasörü) + giriş ekranında Projeler

**Dal:** `faz/16-proje-klasoru` · **Dayanak:** ADR-0039 (Kabul), ADR-0036 (dosyaya otomatik yazma), ADR-0034 §6 (son projeler), ADR-0016 §3 (renderer'a yol gitmez),
ADR-0031 (test bütçesi), ADR-0035 (Grafit), ADR-0026 (Emre'nin açık şikâyeti, çekirdek: "Kaydet?" canlı gösteri öncesi akışı kesiyor).
**Alt kapılar** (arada `/clear`, her kapıda rapor + DUR; her kapı sonunda `npm run paketle` + sürüm etiketi):
- **F16a** çekirdek + Electron (T1-T7, v0.28.0): proje klasörü, yeni proje = dosya, "Kaydet?" kalkar, geçiş, ad değişince dosya adı. Electron e2e koşar.
- **F16b** giriş ekranı (T8-T12, v0.29.0): Projeler solda + Yeni proje sağda, "Kaldığın yerden devam" kalkar. Electron'a dokunmaz (yalnız Chromium + giriş ekranı Electron adımı).
Tahmin: F16a ≈ 3 saat, F16b ≈ 2 saat. F16b F16a'ya bağlıdır (recent `current` bayrağı).

## Doğrulanan kod gerçekleri
- `electron/lib/ipc.js`: `lastPath` (webContents başına yol), `remember()` (son projeler), `syncLink()` (yuva + bağ), `queuedWrite` (yol başına yazım zinciri),
  `projectReset` bağı siler; `paths.documentsDir` hazır ama proje klasörü yok. Kanal adları `electron/config.js` `ipc.channels` (sabit liste, E42 sınar).
- Son projeler girdisi renderer'a `path` ile gidiyor (`openRecent(path)` listedeki yolu doğruluyor; ADR-0034 mevcut sözleşmesi). **Değişmiyor**; opak kimliğe geçiş "Sonra".
- `recentMax: 8` (`electron/config.js`); her proje dosyalı olunca yetmez.
- `buildStarterState({ store, tur, items, now })` adı `emptyState` varsayılanından ('Adsız') alır; ad parametresi yok.
- `main.js`: `confirmDiscard` önce `fileAutosave.flush()` çağırır, sonra `tracker.check()` kirliyse sorar. Dosyasız proje sürekli kirli olduğu için soru çıkıyor (kök neden).
  `fileAutosave.write` bağsız projede `nofile` döner (sessiz atlanır). Ayar kapalı (`playground.autosave.toFile`) ya da Canlı (paused) iken flush yazmaz.
- Üst çubukta proje adı salt metin (`.app-project`, `ui/app.js:187`); `project.rename` komutu var (`core/graph/commands.js:370`) ama **kullanıcıya dönük yeniden adlandırma arayüzü yok**.
- E2E: `launchElectron` (`test/e2e/helpers/electron.js`) `STUDIO_USER_DATA` geçici dizin veriyor; Belgeler için eşdeğeri yok → gerçek `~/Documents`'a yazılırdı. `devEnv` (`electron/config.js:156`) paketlide yok sayılır.

## Kararlar (mimar; ADR değişmez, yalnız ayrıntı)
1. **Kanallar:** üç yeni `invoke` kanalı: `projectNextName(base)` → `{ name }` (salt okunur, ilk boş "`<base> N`"), `projectCreate(text, { suggestedName })` → `{ name }`
   (dosyayı yaratır + `lastPath` + `remember` + `syncLink`; ad çakışırsa sıra eki), `projectRename(name)` → `{ renamed, name }`. İki adım (nextName → create) çünkü dosya adı = `meta.name`
   olmalı ve metin adı içerir. Platform: `project.nextName(base)` · `project.create(text, { suggestedName })` · `project.rename(name)`; tarayıcıda üçü de no-op (`null`/`{ name }`), davranış değişmez.
   `projectRecent` yanıtına `current: boolean` eklenir (girdi yolu = gönderenin `lastPath`'i). Yol renderer'a yeni bir yerden çıkmaz.
2. **Proje klasörü:** `Belgeler/Stüdyo Projeleri/` (`config.files.projectsFolder`, `paths.libraryDir = join(documentsDir, projectsFolder)`). E2E için `STUDIO_DOCUMENTS_DIR`
   `devEnv`'e eklenir (`main.js`: `documentsDir = env.STUDIO_DOCUMENTS_DIR || app.getPath('documents')`); `launchElectron` varsayılan olarak geçici dizin verir ve siler.
3. **Ad kuralı:** yeni proje adı = tür başlığı + boşluk + en küçük boş sıra (`Beden projeksiyonu 3`; `bos` türü için config'te `files.newBlankName: 'Boş proje'`). Dosya adı `sanitizeFileName` ile
   (Windows ayrılmış adlar, uzunluk sıra eki payıyla). Çakışma kontrolü büyük/küçük harf duyarsız (Windows/macOS). `uniqueName(existsFn, base, { numbered })` saf ve test edilir.
4. **Boş proje: dosya ilk değişiklikte yaratılır (tembel).** Artı: `bos` türü ve ilk açılış denemeleri klasörü şişirmez, liste temiz; boş proje kaybedilecek veri taşımaz. Eksi: bir durum daha
   (`lazyCreate` bayrağı) ve ilk yazımda ad `meta.name` tabanından türer (çakışırsa dosya adı `meta.name`'den sıra ekiyle ayrışabilir; kabul). `order` dolu her yeni proje (üç tür) **hemen** yaratılır.
   Seçilen: tembel. Gerekçe ADR-0039 §1'e uyar (her proje dosyalı olur, yalnız ilk düzenlemede). `lazyCreate` yalnız `newProject('bos')`, açılışta yuvasız/boş proje ve boş yuva geçişinde kurulur;
   `lost` sonrası kurulmaz (silinen dosya sessizce yeniden yaratılmaz, ADR-0036).
5. **"Kaydet?" davranışı:** `confirmDiscard` aynen (flush → `tracker.check()`). `newProject`/geçiş dosyayı yazıp `tracker.markClean(state)` çağırdığı için temiz çıkar. Soru yalnız: yazım hatası, dosya yok
   (`lost`), Ayarlar'da dosyaya yazma kapalı, ya da Canlı modda bekleyen yazım. Tarayıcıda değişmez.
6. **Yeni proje akışı (`newProject`):** `confirmDiscard` → `nextName(başlık)` → `buildStarterState({ ..., name })` → `store.load` → `create(serialize(state), { suggestedName: name })` → `tracker.markClean()`.
   `create` hata verirse eski bağ düşmüş olur (`reset`), proje dosyasız sürer (kurtarma yuvası), `notify('warn')`; sorun yok sayılmaz. Dosya = yuva metni (syncLink), fileAutosave ilk yazımı yapmaz:
   `store.load` zamanlayıcıyı tetikler ama `needed()=tracker.check()` false olduğundan bırakılır.
7. **Geçiş (v0.27 dosyasız iş):** `boot()`'ta yuva geri yüklendi + bağ yok (`link()` null) + `order.length>0` → `create(serialize(store.state), { suggestedName: meta.name })`; `linkBaseline = store.state`.
   Yuva boş (order boş) ise dosya yaratılmaz (karar 4). Hata → eski davranış (dosyasız, uyarı). Yeni yuva yazımı `syncLink` içinde.
8. **Ad değişince:** **yalnız proje klasöründeki dosyalar** yeniden adlandırılır (kullanıcının kendi seçtiği yerdeki dosyanın adı kullanıcıya aittir; dosya `Farklı kaydet` ile başka yere taşınmışsa dokunulmaz).
   Renderer `store.state.meta.name` değişince `config.autosave.renameDelayMs` (700 ms) debounce → `fileAutosave.flush()` → `project.rename(name)`. Ana süreç pencere başına **tek işlem zinciri** (create/autoWrite/rename sıralı)
   kullanır; yoksa yeniden adlandırma sırasında gelen `autoWrite` eski yolu görüp `lost` döner ve bağı düşürürdü. Çakışmada sıra eki; yalnız büyük/küçük harf değişiyorsa doğrudan `rename`.
   Bağ + son projeler (`renameRecent` saf yardımcı: eski yol çıkar, yenisi aynı `at` ile) güncellenir. Dönen ad yalnız bilgi (meta.name'e geri yazılmaz).
9. **Giriş ekranında açık projeyi işaretleme:** platform `recent()` girdisine `current: true`. Açık proje listede yoksa (tarayıcı, tembel boş proje değilken `order>0` ise) `main.js` listenin başına yolsuz sanal
   bir girdi koyar: `{ name, tur, current: true, at }`. Giriş, `current` girdiyi en üste alır ("açık" etiketi, tıklayınca yalnız kapanır; `onOpenRecent` çağrılmaz). Tembel boş projede satır yok.
10. **Rename arayüzü:** kullanıcıya dönük yeniden adlandırma yok (bkz. gerçekler). T11 üst çubuk adına çift tık + Enter/Esc satır içi düzenleme ekler. Yeni ekran değil ama tasarımsız yeni etkileşim:
   **kullanıcıya sorulacak** (T11 bloklu). Onay yoksa ad değişimi yalnız komut/API/Ayarlar dışı yoldan çalışır; T3 arayüzden bağımsız test edilir.

## Görevler (her biri ≤ 40 araç çağrısı)
### F16a · çekirdek + Electron (v0.28.0)
| # | Görev | Agent | Dosyalar | Sıra |
|---|---|---|---|---|
| T1 | Config + saf yardımcılar: `files.projectsFolder`, `newBlankName`, `recentMax 8→24`, `devEnv` `STUDIO_DOCUMENTS_DIR`, kanal adları; `electron/lib/library.js` (`uniqueName`, `inLibrary(file, dir)`), `recent.js` `renameRecent`; `main.js` `paths.libraryDir`; `launchElectron` varsayılan geçici Belgeler dizini | studio-dev | `electron/config.js`, `electron/main.js`, `electron/lib/library.js` (yeni), `electron/lib/recent.js`, `test/e2e/helpers/electron.js` | ilk |
| T2 | IPC: `projectNextName`, `projectCreate` (dizin yarat, benzersiz ad, atomik yaz, `lastPath`/`remember`/`syncLink`), pencere başına işlem zinciri (autoWrite/create/rename), `projectRecent` `current`; preload + `platform/electron.js` + `platform/browser.js` (no-op) | studio-dev | `electron/lib/ipc.js`, `electron/preload.cjs`, `src/platform/electron.js`, `src/platform/browser.js` | T1'den sonra |
| T3 | `projectRename` kanalı (yalnız `libraryDir` içindeki dosya; sıra eki; bağ + recent güncelle) + `platform.project.rename`; `main.js` ad değişim izleyicisi (debounce → flush → rename), `config.autosave.renameDelayMs` | studio-dev | `electron/lib/ipc.js`, `src/platform/electron.js`, `src/main.js`, `src/config.js` | T2'den sonra |
| T4 | `newProject` akışı (nextName → starter state `name` → load → create → markClean), `buildStarterState` `name` parametresi, `lazyCreate` bayrağı + `fileAutosave.write` `nofile` → create, `create` hatasında uyarı | studio-dev | `src/main.js`, `src/core/project/templates.js`, `src/core/project/library-flow.js` (yeni, saf karar: `needsLazyCreate`, `shouldAdopt`) | T2'den sonra (T3 ile paralel; `main.js` çakışması için T3'ten sonra sıralı önerilir) |
| T5 | Açılış geçişi (`boot()`: yuva + bağsız + `order>0` → create; boş → `lazyCreate`), `linkBaseline` | studio-dev | `src/main.js`, `src/core/project/library-flow.js` | T4'ten sonra |
| T6 | Birim testler (aşağıda) | test-engineer | `test/unit/electron/library.test.js` (yeni), `ipc-library.test.js` (yeni), `recent` mevcut, `test/unit/core/library-flow.test.js` (yeni), `autosave-platform`/`browser.test.js` | T5'ten sonra |
| T7 | Electron e2e güncelle (E41 ikinci test genişler, ui.spec onay testi ayar-kapalı yoluna, projector.spec STUDIO_HOST_KEYS/E42) + 3 tur düzeltme; Electron paketi koşar | e2e-verifier | `test/e2e/electron/files.spec.js`, `ui.spec.js`, `projector.spec.js` | T6'dan sonra |

### F16b · giriş ekranı (v0.29.0)
| # | Görev | Agent | Dosyalar | Sıra |
|---|---|---|---|---|
| T8 | `giris-model.js`: `keyAction` `devam` ve `hasAutosave` kalkar (⌘↵ yok, Esc `kapat`); saf `orderRecent(list)` (`current` ilk, kalanı `at` azalan); `giris.js`: iki bölümlü DOM (sol `Projeler`: liste + "açık" etiketi + `Dosyadan aç…` + sürükleme ipucu; sağ `Yeni proje`: tür + önizleme + kutular + Başlat), `onContinue`→`onClose`, `gr-devam` kalkar | studio-dev | `src/ui/giris/giris-model.js`, `src/ui/giris/giris.js` | T-F16a'dan sonra |
| T9 | `main.js` `openStart`: `autosave` seçeneği kalkar, sanal açık girdi (karar 9), `onClose`; Projeler başlığı boş durum metni güncelle (`emptyRecentText`) | studio-dev | `src/main.js`, `src/ui/giris/giris-model.js` | T8 ile aynı dosya çifti: T8'den sonra |
| T10 | CSS: sol sütun 340-380 px liste (kendi kaydırması), sağ sütun mevcut iki kolon (tür + önizleme); `gr-devam` kuralları silinir; ≤900 px tek sütun (Projeler üstte, liste ≤ 40 dvh); "açık" etiketi `--accent` değil `--selected`/`--muted` metin (kehribar yalnız seçim/birincil); Grafit tokenları, hex yok | designer | `src/ui/styles/giris.css` | T8'den sonra |
| T11 | **Emre onayladı (2026-12-13).** Üst çubuk proje adına çift tık satır içi düzenleme (`project.rename`, Enter onay, Esc vazgeç, ≤ `nameMaxLength`); Canlı'da kapalı | studio-dev + designer | `src/ui/app.js`, `src/ui/styles/app.css` | T10'dan sonra |
| T12 | Birim + Chromium/Electron e2e güncelle, görünüm ölçümü (1280×720, 900, 480) | test-engineer + e2e-verifier | `test/unit/ui/giris-model.test.js`, `test/e2e/boot.spec.js`, `test/e2e/electron/files.spec.js`, `ui.spec.js` | son |

## Kabul kriterleri ve testler
| Kriter | Test |
|---|---|
| K1 Electron'da giriş → "Beden projeksiyonu" → Başlat: `libraryDir` içinde `Beden projeksiyonu 1.studyo` var, içerik `serialize(state)` ile bayt eşit, `meta.name === 'Beden projeksiyonu 1'`; ikinci başlatma `… 2.studyo`; üçüncüde `1` silinmişse `1` yeniden (en küçük boş) | birim `uniqueName` (boş/dolu/aralıklı/Windows büyük-küçük harf), `ipc-library` create+nextName; e2e E41-ikinci (dosya + son projeler girdisi) |
| K2 Yeni/Aç/kapanışta onay yok: dosyalı proje düzenlendi (<2 sn) → `newProject` → `showMessageBox` çağrısı 0, dosya düzenlemeyi içerir; onay yalnız ayar kapalı / dosya silinmiş / yazım hatası | birim `library-flow`; e2e `ui.spec` onay testi `toFile=false` ile (soru çıkar) + yeni E41 adımı (soru çıkmaz) |
| K3 Boş proje: `bos` türü Başlat → klasörde 0 yeni dosya, `commands.checkDirty()` false; ilk düzenleme + ≤ `fileDelayMs+1 s` → 1 dosya, bağ kurulu, son projelerde | birim `needsLazyCreate`; e2e E41-ikinci |
| K4 Geçiş: userData'da v0.27 yuvası (dosyasız, order dolu) → açılışta `libraryDir`'de dosya, son projelerde `current`, `checkDirty` false, bağ yazıldı; yuva boş → dosya yok | birim `shouldAdopt`; e2e (`autosave` seed + `STUDIO_DOCUMENTS_DIR`) E41-ikinci |
| K5 Ad değişince: `project.rename` → ≤ `renameDelayMs + 1 s` içinde eski dosya yok, yeni ad var, bayt eşit, son projeler tek girdi (yeni yol), ⌘S diyalog açmaz; çakışmada `Ad 2`; klasör dışı dosya yeniden adlandırılmaz; rename sırasında gelen `autoWrite` `lost` döndürmez | birim `ipc-library` (zincir, çakışma, klasör dışı, `renameRecent`, büyük/küçük harf); e2e E41-ikinci |
| K6 Giriş (Electron + Chromium): `giris-devam` yok (sayım 0), ⌘↵ hiçbir şey yapmaz; açık proje listenin ilk satırı ve `data-current="true"`, tıklayınca giriş kapanır ve `openRecent` çağrılmaz, durum aynı; diğer satır tıklayınca açılır; Esc kapatır ve durum aynı; "Dosyadan aç…" ve sürükleme ipucu Projeler'de | birim `giris-model` (`orderRecent`, `keyAction` Esc/⌘↵/⌘O); e2e boot.spec (Chromium), E41 K7 adımı (Electron) |
| K7 Yerleşim: 1280×720'de `.gr-dialog` `scrollHeight ≤ clientHeight`, `scrollWidth ≤ clientWidth`; sol liste kendi içinde kaydırır (24 girdide dikey taşma yok); 900 px'te tek sütun (Projeler üstte); 480 px'te yatay taşma yok | e2e boot.spec ölçüm; ekran görüntüsü 3 genişlik (görsel beğeni kullanıcı kontrolü) |
| K8 Yüz koruma / siyah zemin / çevrimdışı etkilenmedi; renderer'a yeni yol çıkmadı (yeni kanallar yanıtında `path` yok) | mevcut e2e E42 kanal listesi (3 yeni ad) + birim: `projectCreate/Rename/NextName` yanıtında `path` anahtarı yok |
| K9 Tarayıcı: davranış aynı (indirme, kurtarma yuvası); `nextName/create/rename` null/no-op; giriş açık projeyi sanal girdiyle gösterir | birim `browser.test.js` arayüz anahtarları; boot.spec |
**Bütçe (ADR-0031):** birim 858 → ≈ 885-890; e2e Chromium 45 (yeni spec yok, boot.spec güncellenir); Electron ≤ 13 (yeni test yok, files/ui/projector spec güncellenir). Test çıktısı sessiz (`test:q`, `test:e2e:q`).
Otomatik test edilemeyen (kullanıcı kontrolü): gerçek `~/Documents` izin istemi (macOS TCC, paketli uygulama ilk yazımı), Finder'da klasör görünümü, Windows OneDrive-yönlendirilmiş Belgeler, görsel düzen beğenisi, ad değişince Finder'da ad.

## Kütüphane adayları (ADR-0012)
Yeni kütüphane gerekmiyor: dosya/klasör işlemleri Node `fs`/`path` (platformdan bağımsız), ad üretimi küçük saf fonksiyon. `lab/` denemesi yok.

## Tasarım (ADR-0011)
Yeni ekran yok; mevcut giriş ekranı yeniden düzenlenir. Emre kararı: bu ekran için `/tasarim` yok, Grafit tokenları (`docs/design/README.md` giriş ekranı F12d "C · Seç, önizle, karıştır" + ADR-0035). T11 (satır içi ad düzenleme) tasarımsız yeni etkileşim: onay bekliyor.

## Riskler
- **macOS Belgeler izni (TCC):** paketli/imzasız uygulama ilk yazımda izin ister; reddedilirse `create` hatası → dosyasız fallback + uyarı. Kullanıcı kontrolü, raporda belirt.
- **Yarış:** rename ↔ autoWrite ↔ create → tek işlem zinciri (karar 8); birim testi zorunlu (rename uçuştayken autoWrite `written` döner).
- **Klasör şişmesi:** silme "Sonra" (ADR-0039 §7); tembel boş proje etkisini azaltır. `recentMax 24` aşan projeler listeden düşer (dosya kalır; "Dosyadan aç…" ile).
- **Büyük/küçük harf duyarsız dosya sistemi:** yalnız harf değişen ad → `existsSync(yeni)` true döner; aynı dosyaya eşitlik kontrolü (`statSync().ino` ya da `pathKey`) gerekir (T3 doğrular).
- **E2E kirlenmesi:** `STUDIO_DOCUMENTS_DIR` varsayılanı verilmeden Electron spec'leri gerçek Belgeler'e yazar → T1 kapsamında zorunlu.
- **Canlı modda "Kaydet?" sorusu** (paused flush yazmaz): bilinen sınır; Canlı'da Yeni/Aç zaten kısıtlı. İzleme: kullanıcı yaşarsa `flush({ force })` Sonra.
- **`main.js` çakışması:** T3/T4/T5 aynı dosya; sıralı koş.
- **Doğrulanacak:** `fs.rename` hedef var iken Windows davranışı (kendi `exists` kontrolümüzle önlenir); Esc ve ⌘N ile giriş açılış odağı (`turBtns.focus()`) yeni düzende hâlâ ilk tür düğmesi mi, yoksa açık proje mi (T8 karar; öneri: Yeni proje tür düğmesi).

## Kullanıcıya sorulanlar (2026-12-13, Emre yanıtladı: T11 evet, recentMax 24)
1. T11: üst çubuktaki proje adını çift tıkla düzenlemek (yeni, tasarımsız etkileşim) onaylı mı? Onaysızsa K5 yalnız API ile sınanır ve ad değişimi kullanıcıya erişilemez kalır.
2. `recentMax` 24 uygun mu (daha çok proje listeden düşer, dosya klasörde kalır)?
