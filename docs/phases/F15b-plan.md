# F15b · Sürükle-bırak (doğrula + kırığı düzelt + görünür yap)

**Dal:** `faz/15b-surukle-birak` · **Dayanak:** ADR-0017 (komut yolu), ADR-0020 §2 (varlık baytları IPC ile, yol renderer'a gitmez; `webUtils`
kullanılmaz), ADR-0026 (çekirdek: temel ekleme akışı + Canlı güvenliği), ADR-0031 (test bütçesi), ADR-0035 (Grafit).
**Yeni ADR yok** (yeni mimari karar yok; bırakma yolu mevcut `ui/dnd.js` yönlendiricisi). `/tasarim` yok (Emre kararı); ipuçları Grafit diliyle.
**Sürüm:** 0.23.0 (kapı raporundan önce `npm run paketle`). Electron e2e koşar (Electron'da gerçek doğrulama istendi). Tek kapı, tahmin ~2,5 saat.

## Doğrulanan kod gerçekleri (okunarak; hiçbiri Electron'da gerçek sürüklemeyle denenmedi)
- Bırakma yönlendiricisi `src/ui/dnd.js` (`createDropRouter` + `attachDropTarget`); hedefler: önizleme `.vp-stage` (`panels/viewport.js:290`), Outliner
  listesi + fx bölümü (`panels/scene.js:144-146`), Ekle katmanındaki Kütüphane bırakma alanı (`panels/library.js:157-183`, **yönlendiriciyi kullanmaz**).
- Pencere düzeyinde yedek (`src/main.js:641-653`): dosya sürüklemesinde `preventDefault` (sayfa dosyaya gitmesin; `electron/main.js:117` `will-navigate`
  koruması zaten var), yalnız `.studyo` açar; diğer dosyalar **sessizce** yok sayılır.
- Dosya baytı `File.arrayBuffer` → IPC parçaları (`preload.cjs`); `File.path`/`webUtils` gerekmiyor (ADR-0020 §2). Tür tanıma içerik imzasıyla
  (`config.assets.signatures`: png, jpg, webp, mp4/mov (`ftyp`), webm, glb); uzantı yalnız `.gltf` ret iletisi için.
- Ekle katmanı **non-modal** `<dialog>` (`show()`); sürüklemede `data-dragging` → `opacity:0; pointer-events:none` (`ekle-layer.js:204-209`, `palette.css:71`).
- Mevcut testler: Chromium `dnd.spec.js` E124 (sentetik + **gerçek fare** sürüklemesi, katman kapanır), E126 (`.studyo` bırakma adımları); Chromium
  `assets.spec.js` (dosya bırakma); Electron `files.spec.js` E41 (sentetik `.studyo` bırakma, `files.spec.js:96-105`). **Electron'da operatör/görsel/model
  bırakması ve gerçek fare sürüklemesi yok.**

## Olası kırıklar (kod okunarak; T0 sonda doğrular)
| # | Kırık | Yer | Etki |
|---|---|---|---|
| B1 | **Boş sahnede Outliner'a bırakılamaz:** hedef `.outliner-list` satır yokken yüksekliği 0; "Sahne boş" metni listenin kardeşi, hedef dışı | `panels/scene.js:88,144`, `styles/panels.css:25` | boş sahnede Outliner hedefi çalışmaz, yeni kullanıcı ilk eklemede takılır |
| B2 | **Ekle katmanı açıkken önizlemenin altta kalan kısmına dosya bırakılırsa** katman hedef olur; yalnız alt `.drop-zone` işler, katmanın başlık/gövdesine düşen dosya sessizce yok sayılır | `ekle-layer.js` (dosya hedefi yok), `main.js:641` | Finder'dan katman üstüne bırakma "hiçbir şey olmuyor" |
| B3 | **Kütüphane bırakma alanına `.studyo`** → `importer.importDrop` doğrudan: "Desteklenmeyen dosya" (router'daki proje ayrımı atlanır) | `panels/library.js:176-183`, `dnd.js:55-67` | katmandaki alana bırakılan proje açılmaz |
| B4 | **Hedef dışına bırakılan görsel/video/model sessiz** (üst çubuk, giriş ekranı, ayar kenarları): kullanıcı geri bildirim görmez | `main.js:648-651` | "çalışmıyor" algısı; B2 ile birleşir |
| B5 | **Canlı'da bırakma korumasız:** `.studyo` Canlı'da reddediliyor (`main.js:272`) ama operatör/dosya bırakması `node.add` yapar (gösterim sırasında kazara düğüm) | `dnd.js` `handle` (Canlı denetimi yok) | gösteri güvenliği (ADR-0026); **doğrulanacak:** Canlı'da `.vp-stage` bırakma hedefi görünür mü |
| B6 | Electron'da gerçek sürükleme: `data-dragging` gizlemesi `setTimeout 0` sonrası; macOS sürükleme görüntüsü + `dropEffect` gerçek Electron'da denenmedi | `ekle-layer.js:204-217` | **doğrulanacak** (T0); Chromium e2e'de gerçek fare geçiyor |
| B7 | Giriş ekranı (modal `<dialog>`): arkadaki hedefler inert; sürükleme olayları pencere yedeğine ulaşıyor mu **doğrulanacak** (görsel bırakılırsa sessiz, `.studyo` açar) | `giris/giris.js`, `main.js:641` | giriş ekranına `.studyo` bırakma güvence altına alınır |
Çalıştığı kodla görünenler (kırık değil): `dragover`'da `preventDefault` + `dropEffect='copy'` var; `will-navigate` koruması var; `File.path` kullanılmıyor.

## Görevler
| # | Görev | Dosyalar | Agent | Bağımlılık |
|---|---|---|---|---|
| T0 | **Doğrulama (kod yok):** Electron'da mevcut e2e düzeneğiyle yoklama: (a) gerçek fare ile Ekle katmanından önizlemeye/Outliner'a operatör sürükle (`page.mouse`, B6), (b) sentetik DragEvent ile png/webm/glb bırak (Finder'ın `types:['Files']` + `File` biçimi), (c) giriş ekranı açıkken `.studyo` bırak (B7), (d) Canlı'da bırak (B5). Sonucu T1-T3 kapsamını keser/büyütür. Geçici betik scratchpad'de, repoya girmez | (yok; scratch) | e2e-verifier | yok (ilk) |
| T1 | Bırakmayı tek yola topla: Ekle katmanı `element`'i dosya+operatör hedefi (`attachDropTarget(element, { router })`; başarıda `returnToScene` ile katman kapanır; `dragging` iken hedef değil), Kütüphane bırakma alanı `dropRouter` üzerinden (B2+B3), `libraryDeps`'e `dropRouter` | `src/ui/ekle-layer.js`, `src/ui/panels/library.js`, `src/main.js` (`libraryDeps`) | studio-dev | T0 |
| T2 | Pencere yedeği geri bildirimi: hedef dışına bırakılan, `.studyo` olmayan dosya için `status('Buraya bırakılamaz: dosyayı önizlemeye ya da Outliner\'a bırak', 'warn')` (aynı bırakma için tek ileti); Canlı'da `createDropRouter`'a `isLive` denetimi: operatör ve dosya bırakması `status('Canlı modda nesne eklenmez: önce Sahne moduna dön', 'warn')` ile yok sayılır (B4+B5; `.studyo` kuralıyla aynı) | `src/ui/dnd.js`, `src/main.js` (~641 ve `createDropRouter` çağrısı) | studio-dev | T0 (∥ T1; `main.js` ortak: sıralı) |
| T3 | Boş Outliner hedefi (B1): hedef `sceneBox` gövdesine (liste + boş durum metni) genişler ya da listeye `min-height` verilir, vurgu aynı `is-drop-over`; boş durum metni T4'te değişir | `src/ui/panels/scene.js`, `src/ui/styles/panels.css` | studio-dev | T0 (∥ T1) |
| T4 | **İpuçları (görünürlük):** boş sahne önizleme ipucu, Outliner boş metni, Ekle katmanı alt ipucu, giriş ekranı ipucu (metinler aşağıda). Mevcut Grafit tokenları (`--muted` ≥4,5:1, `--type-body`), büyük harf yok, `pointer-events:none` (bırakmayı engellemez), Canlı ve Çıktı görünümünde gizli; projektör penceresine hiçbir şey girmez | `src/ui/panels/viewport.js` (+ `styles/preview.css`), `src/ui/panels/scene.js` (metin), `src/ui/ekle-layer.js` + `styles/palette.css`, `src/ui/giris/giris.js` + `styles/giris.css` | designer | T1-T3 |
| T5 | Birim testleri (aşağıda) | `test/unit/ui/dnd-router.test.js`, `.../ekle-layer.test.js`, `.../library*.test.js`, `.../scene*.test.js` | test-engineer | T1-T4 |
| T6 | e2e: var olan testlere adım (yeni spec/test yok); Electron'a operatör + görsel bırakma | `test/e2e/dnd.spec.js`, `test/e2e/electron/assets.spec.js`, `test/e2e/electron/files.spec.js` | e2e-verifier | T5 |
| T7 | İnceleme (`reviewer`), düzeltme (≤3 tur), `npm run paketle`, sürüm 0.23.0, ROADMAP işaretle, faz raporu | ana oturum | ana oturum | T6 |
Paralellik: T0 → (T1 ∥ T2 ∥ T3; `main.js` ortak: T1'den sonra T2 ya da tek agent sırayla) → T4 → T5 → T6 → T7. Her görev ≤40 araç çağrısı.

## İpucu metinleri (Türkçe, mevcut dil: kısa, sonu noktalı)
- Önizleme, sahne boşken, ortada soluk iki satır: "Sahne boş." / "⌘K ile nesne ekle ya da görsel, video, model, .studyo dosyasını buraya sürükle." (Mac dışı "Ctrl+K").
  Sahnede düğüm olunca ya da Canlı/Çıktı görünümünde gizli.
- Outliner boş metni (`scene.js:88` yerine): "Sahne boş. Ekle düğmesine bas ya da bir dosyayı buraya sürükle."
- Ekle katmanı (Kütüphane listesi altı, bırakma alanı üstü, tek satır): "Bir nesneyi sürükleyip önizlemeye bırakabilirsin. Dosyalar da olur."
  (Bırakma alanının mevcut başlığı "Dosya bırak ya da seç" kalır.)
- Giriş ekranı, Projeler başlığının altı ya da boş durum satırı: "Bir .studyo dosyasını buraya sürükleyip açabilirsin."
- Reddedilen bırakma (T2): "Buraya bırakılamaz: dosyayı önizlemeye ya da Outliner'a bırak."; Canlı: "Canlı modda nesne eklenmez: önce Sahne moduna dön."

## Config (tek kaynak)
Yeni sayı yok: ipucu metinleri ve durum süresi mevcut (`ui.statusMs` 4000). Mevcut `ui.dnd` (`operatorMime`, `overClass`, `maxIdLength`) ve
`ui.assets.maxDropFiles` 8 değişmez. İpucu soluklaşması gerekirse `ui.dnd.hintFadeMs` (öneri 200; designer isterse ekler).

## Kabul kriterleri
| K | Ölçüt | Test |
|---|---|---|
| K1 | **Electron:** sentetik `DragEvent` ile `png` (gerçek baytlar) önizlemeye bırakılınca `image` düğümü +1, varlık tablosunda kayıt, seçili; operatör MIME'ı önizlemeye bırakılınca +1 düğüm, tek ⌘Z geri alır | Electron `assets.spec.js` E80 (adım) |
| K2 | **Electron gerçek fare** (`page.mouse`) Ekle katmanından önizlemeye sürükleme: +1 düğüm, katman kapanır, `data-dragging` temizlenir (T0'da çalışmazsa sentetik + "kullanıcı kontrolü"ne taşınır) | Electron `files.spec.js` E41 yanına adım ya da `assets.spec.js` |
| K3 | Boş sahnede Outliner'a operatör bırakılır (+1 düğüm); boş sahnede önizleme ipucu görünür (metin "sürükle" içerir), ilk düğümde gizlenir; ipucu `pointer-events:none` (altına bırakma çalışır) | Chromium `dnd.spec.js` E124 adımı + birim |
| K4 | Ekle katmanının gövdesine bırakılan `png` içe aktarılır ve katman kapanır; katmandaki bırakma alanına `.studyo` bırakılırsa proje açılır (Chromium'da; B2+B3) | Chromium `dnd.spec.js` E126 adımı |
| K5 | Hedef dışına (`body`/üst çubuk) bırakılan `png`: düğüm eklenmez, ≤1 uyarı ("Buraya bırakılamaz…"), konsol hatası 0; `.studyo` hâlâ açılır | Chromium `dnd.spec.js` E126 (mevcut `body` adımına eklenir) |
| K6 | Canlı'da operatör ve `png` bırakma: düğüm sayısı değişmez, "Canlı modda nesne eklenmez" uyarısı; Sahne'ye dönünce bırakma çalışır | Chromium `dnd.spec.js` E124/E126 adımı + birim |
| K7 | Giriş ekranı açıkken `.studyo` bırakma projeyi açar ve giriş kapanır; ipucu satırı görünür, 1280×720'de `scrollHeight ≤ clientHeight` | Electron `files.spec.js` E41 adımı + Chromium `ui.spec.js` giriş testi |
| K8 | İpuçları: dört metin DOM'da (boş sahne önizleme, Outliner, Ekle katmanı, giriş), `--muted` kontrastı ≥4,5:1 (mevcut token), projektör sayfasında ipucu DOM'u 0 | birim (metin/gizlilik) + Chromium `dnd.spec.js` |
| K9 | Mevcut davranış bozulmaz: birim ≥764, Chromium 45/45, Electron 13/13 (bütçe 12 zaten aşık; **artmaz**), FPS ≥55 | tam koşu |

## Test planı
**Birim (test-engineer, ≈ +10, yeni dosya yok):** `dnd-router.test.js`: `isLive` iken operatör/dosya yok sayılır + uyarı, proje kuralı değişmez; yedek kalkan: `.studyo` dışı dosya → tek uyarı
(`main.js` mantığı saf bir yardımcıya `ui/dnd-model.js` `strayDropVerdict(files, ext)` alınırsa orada); `ekle-layer.test.js`: gövdeye dosya bırakma yönlendiriciyi çağırır, `dragging` iken hedef
değil, başarıda kapanır; Kütüphane bırakma alanı `.studyo`'yu yönlendiriciye verir; `scene` testi: boş durumda hedef gövdeyi kapsar, boş metin güncel; ipucu görünürlüğü (düğüm 0 → görünür, ≥1 → gizli, Canlı/Çıktı → gizli).
**e2e (e2e-verifier; yeni test yok, adım eklenir):**
- Chromium `dnd.spec.js` E124: boş sahnede ipucu + Outliner bırakma (K3), Canlı'da bırakma (K6); E126: katman gövdesine png, katman alanına `.studyo` (K4), `body`'ye png uyarısı (K5).
- Electron `assets.spec.js` E80: aynı `.png`/`.webm`/`.glb` bayt fixture'ları `studio://app` içinde `File` + `DataTransfer` + `DragEvent` ile `.vp-stage`'e bırakılır (gerçek dosya yolu yok: bayt `fs.readFileSync` → base64 → sayfa içi `File`, E41 emsali; ADR-0020 §2 gereği `File.path` kullanılmaz, IPC parçaları yolu sınar) → K1. Gerçek fare adımı K2.
- Electron `files.spec.js` E41: giriş ekranı açıkken `.studyo` bırakma + ipucu (K7).
- Koşu: önce birim `test:q`; sonra yalnız `dnd.spec.js` + ilgili Electron spec; tam Chromium kapıda bir kez (~6,5 dk), `test:e2e:electron` bir kez (~1 dk).
**Otomatik sınanamayanlar (Emre kontrolü, ilk giriş sırasında):** gerçek **Finder'dan** png/mp4/mov/glb/`.studyo` sürükleme (macOS sürükleme görüntüsü, imleç `copy` işareti, `File` boyutu büyük videoda ilerleme); ⌘K katmanından
operatörü gerçek fareyle önizlemeye/Outliner'a sürükleme (katman kaybolup geri gelmeme); ipucu metinlerinin görünümü/yoğunluğu; Canlı'da yanlış bırakmanın engellendiği his; Windows (ertelendi: Mac öncelik).

## Kütüphane adayları (ADR-0012)
Yok. Sürükle-bırak yerel HTML5 DnD; `webUtils.getPathForFile` bilerek kullanılmaz (ADR-0020 §2: yol renderer'a gitmez, bayt IPC). `lib-scout`/`lab` görevi yok.

## Riskler
1. **T0 sonucu kapsamı değiştirir:** gerçek Electron sürüklemesinde yeni bir kırık çıkarsa (B6/B7) T1-T3'e ek görev; bütçe aşılırsa kullanıcıya bildirilir. Playwright `page.mouse` HTML5 sürüklemeyi Electron'da taşımayabilir (Chromium'da geçiyor): **doğrulanacak**; geçmezse K2 sentetik + Emre kontrolü.
2. **Canlı'da bırakmayı kapatmak yeni kural** (F15a'daki Delete emsali, gösteri güvenliği); istenmezse T2'nin Canlı kısmı çıkar.
3. `main.js` T1 ve T2'de değişir: sıralı uygulama. Electron e2e bütçesi (12) zaten aşık (13); yeni test açılmaz, adımlar var olanlara girer.
4. Katman gövdesini hedef yapmak sürükleme sırasındaki `data-dragging` (opacity 0, pointer-events none) ile çakışmamalı: `dragging` iken hedef devre dışı (T1 birim testi).

## Kullanıcıya sorulacak (kapı raporunda)
- Canlı modda nesne/dosya bırakma yok sayılsın mı? (Planda evet, `.studyo` kuralıyla tutarlı.)
- `.mov` (macOS ekran kaydı) yalnız H.264/AAC ise oynar; desteklenmeyen codec'te ret iletisi yeterli mi?
