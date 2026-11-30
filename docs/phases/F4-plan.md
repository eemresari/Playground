# F4 planı: Kütüphane keşfi + uygulama içi deneme

- **Dal:** `faz/04-kutuphane-kesfi` (main'den, F3 birleşti)
- **Dayandığı kararlar:** ADR-0012 (açık kaynak öncelikli, `lab/`), ADR-0005 (three 0.181.x), ADR-0006 (siyah zemin,
  çevrimdışı, sayılar config'te), ADR-0002 (HTML Kaynak yolu, Electron), ADR-0009 (Node script'leri, macOS + Windows),
  ADR-0010 (faz kapısı), ADR-0011 (tasarım), ADR-0013 (Vitest + Playwright, iki proje). Hepsi Kabul. **Yeni ADR
  gerekmiyor** (gerekçe §7).
- **Hedef (ROADMAP):** Her alanda en yaygın ve uygun kütüphaneyi bul, seçilenleri `lab/` altında uygulama içinde dene
  (çevrimdışı, three 0.181 çakışması, WebGPU hattı ya da HTML Kaynak, kare maliyeti), sonuçları CATALOG'a yaz.
  **Kabul:** her denenen aday için sürüm, lisans, uyum, ölçüm ve sonuç kayıtlı; duman testleri yeşil.
- **Gece özerk çalışma:** Kullanıcı uyuyor, karar yetkisini ana oturuma verdi. ROADMAP'teki "kullanıcıyla aday listesi
  gözden geçirilir" adımı bu fazda **ana oturumun §3 ölçütleriyle gerekçeli seçimi** olur (T2); seçim kaydı §8'e
  yazılır, sabah kullanıcı teyit eder.

## Kapsam: MVP'ye hizmet edene göre

| Öncelik | Alan | Hizmet ettiği faz | F4'te |
|---|---|---|---|
| 1 | Ses analizi (öznitelik + vuruş), el/poz, yumuşatma/eğri, LFO | F7 | **deneme** |
| 1 | Panel düzeni, Inspector kontrolleri, sahne nesneleri (çizgi, şekil, metin, görsel, video, 3D) | F6 | **deneme** |
| 1 | Graph durumu + undo/redo, proje dosyası şeması | F5 | **deneme** (mantık, Vitest) |
| 2 | Visualizer (butterchurn, HTML Kaynak yolu) | F7 vitrini | **deneme** (zaman kalırsa ilk düşen) |
| 3 | Node editörü, kayıt, OSC, NDI/Syphon/Spout, fizik, timeline, lottie, OpenCV.js, ONNX, ses üretimi, lygia/ISF/Hydra | MVP sonrası | **yalnız masa başı** (CATALOG satırı, deneme yok) |

Elde **sıfırdan** kalacaklar (kütüphane aranır ama küçüklüğü yüzünden beklenti sıfırdan): LFO, aralık/ters çevirme
(map/clamp), Outliner listesi (seçilen tasarımda düz liste). three'nin kendi yükleyicileri (GLTF, Draco, KTX2,
Meshopt, SVG, Font/TTF, `VideoTexture`, `Line2NodeMaterial`) yeni bağımlılık değildir; `node_modules/three`'de var
(0.181.2'de doğrulandı), F4 bunların **WebGPU'da** çalıştığını dener.

---

## 1. Görevler

```
T0 lib-scout ×4 (LS1 ∥ LS2 ∥ LS3 ∥ LS4)   ∥   T1 lab altyapısı (studio-dev)
T0 → T2 seçim (ana oturum)                  T1 → T1b lab e2e yardımcısı + E28 (e2e-verifier)
T1, T2 → T3 tek seferde kurulum (studio-dev; package.json çakışmasın diye yalnız burada)
T3 → T4 denemeler, 4 şerit paralel:
     A operator-author: D1 ses → D4 visualizer        B operator-author: D3 el-poz → D5 nesneler
     C studio-dev:      D6 paneller → D7 inspector    D studio-dev:      D8 proje-durum → D9 sinyal-işleme
T4 şeritleri bittikçe → T5 duman testleri (e2e-verifier)      T3 → T6 koruma birim testleri (test-engineer)
T5, T6 → faz kapısı koşusu → T7 sonuç kaydı + belgeler (ana oturum)
```
Zaman yetmezse düşme sırası: D9 (sıfırdan kalır) → D7 (Inspector tasarıma göre elle) → D4 (visualizer F7'ye kalır).
D1, D3, D5, D6, D8 MVP için zorunlu.

**Gece kararı (2026-12-01, ana oturum, özerk yetkiyle):** Süre F5–F8'e kalsın diye D4, D7, D9 baştan düşürüldü;
kullanıldıkları fazda (F6 Inspector, F7 sinyal işleme ve visualizer) uygulama içinde denenir (ADR-0012 izin veriyor).
LS2/LS3'te bu alanlar yine aday olarak araştırılır. T4 şeritleri: A D1 · B D3 → D5 · C D6 · D D8.

### T0 · Kütüphane keşfi · `lib-scout` · 4 paralel çağrı · T1 ile paralel
Her çağrı `lib-scout` kurallarıyla: alan başına en yaygın 3–5 aday, npm registry + downloads API + GitHub API
kaynaklı, CATALOG'a `aday`/`ret` satırı. Deneme adayları için ayrıntılı satır; **masa başı** alanlar için kısa satır
(ad, sürüm/tarih, lisans, yıldız/indirme, tek cümle uyum, kaynak). Ek: her çağrı alanındaki "sıfırdan mı?" sorusuna
tek cümle yanıt verir.

| Çağrı | Alanlar (deneme) | Alanlar (masa başı) | Bulunacak lisanslı fikstür |
|---|---|---|---|
| **LS1 Sinyaller (F7)** | Ses öznitelik (Meyda, Web Audio `AnalyserNode` taban), vuruş/tempo (realtime-bpm-analyzer, web-audio-beat-detector, essentia.js: lisans AGPL mi **doğrulanacak**), MediaPipe Hand/Gesture/Pose Landmarker (aynı `@mediapipe/tasks-vision`; model URL'leri, boyut, model lisansı), 1€ filtresi, kübik bezier eğri (bezier-easing; gsap `CustomEase` lisansı), LFO için kütüphane var mı | Ses üretimi (Tone.js), Meyda'nın ScriptProcessor/AudioWorklet durumu | El ve tam beden görünen **sabit görüntü** (Apache-2.0/CC0; aday: MediaPipe deposu test verisi, **doğrulanacak**) |
| **LS2 Arayüz (F6)** | Yerleştirilebilir paneller (dockview-core vanilla, golden-layout, lumino, flexlayout/rc-dock React'li), Inspector/parametre kontrolleri (tweakpane v4 + eklentileri, lil-gui: three'de `examples/jsm/libs` içinde zaten var), ağaç/Outliner (gerekirse) | UI çatısı gerçekleri (vanilla, Lit, Preact, Svelte, Solid, React: boyut, yaygınlık; karar F5/F6 ADR'sinde), node editörü (Rete.js, xyflow, litegraph.js) | — |
| **LS3 Görsel + nesneler (F6/F7)** | three 0.181 yükleyicilerinin WebGPURenderer durumu (GLTF + Draco/KTX2/Meshopt çözücüleri yerel, SVGLoader, `VideoTexture`, `Line2NodeMaterial`), metin (three-msdf-text-utils mevcut, troika-three-text WebGPU mu **doğrulanacak**, MSDF atlas üreticisi: msdf-bmfont-xml / msdfgen; Türkçe glif), butterchurn + butterchurn-presets (bakım, preset lisansları) | lygia (lisans), ISF arşivi (lisanslar), Hydra, Rapier, Theatre.js (studio paketinin lisansı), lottie-web (three'de `lottie_canvas` var), OpenCV.js, ONNX Runtime Web | CC0 glTF modeli (Draco'lu varyantıyla; aday: Khronos glTF-Sample-Assets, model başı lisans **doğrulanacak**), Türkçe glifli OFL font (Manrope/DM Mono tasarım fontları OFL mi **doğrulanacak**), gerekirse CC0 kısa WebM |
| **LS4 Çekirdek + bağlantı (F5, MVP sonrası)** | Değişmez durum + undo (Immer patch'leri, mutative, Yjs UndoManager), proje şeması (valibot, zod, ajv) | Otomatik kayıt (IndexedDB: idb-keyval; Electron'da `fs`), kayıt (Mediabunny, WebCodecs, MediaRecorder), OSC (osc.js, node-osc), NDI (grandiose vb.), Syphon (macOS), Spout (Windows): native mi, prebuilt var mı, Electron 45 ABI | — |
| (dördüne de ek) | Mevcut bağımlılık lisans denetimi: gsap (CATALOG'da "doğrulanacak"), three-msdf-text-utils, @mediapipe/tasks-vision ve modelleri; `app/THIRD_PARTY.md` ile karşılaştırma. **LS3 yapar.** | | |

Çıktı: `docs/libraries/CATALOG.md` "F4 adayları" bölümü (F3 bölümü biçiminde, dipnotlu). Kod yok, kurulum yok.

### T1 · `lab/` altyapısı · `studio-dev` · T0 ile paralel
- **Yer:** `app/lab/`. Gerekçe: aynı `node_modules` ve Vite (tek `npm install`), Playwright fixture'ı (`studio.openPage`)
  ve Electron dev modu olduğu gibi kullanılır. Kök `lab/` ikinci `package.json` ve ikinci kurulum ister → ret.
  F5'te `app/` → `legacy/app/` taşınırken `lab/`'ın yeni yeri F5 klasör ADR'sinin konusudur (not düşülür).
- **Biçim:** Vite dev sunucusunun sunduğu düz HTML sayfaları (`/lab/<ad>/index.html`). **Build'e girmez**
  (`vite.config.js` `build.input` değişmez, yalnız `index.html`), pakete girmez. Mantık denemeleri tarayıcısız:
  `app/lab/<ad>/<ad>.lab.test.js` (Vitest).
- **Dosyalar:**
  - `app/lab/README.md`: sözleşme, nasıl açılır, sonuçların CATALOG'da olduğu.
  - `app/lab/config.js`: ortak sayılar: ölçüm kare sayısı (300), çözünürlük (1280×720), köşe yaması boyutu, sentetik
    maske (elips), izinli lisanslar (`MIT, Apache-2.0, BSD-2/3-Clause, ISC, Zlib, CC0-1.0, 0BSD, Unlicense, OFL-1.1`),
    gerekçeli istisnalar, §3 seçim eşikleri.
  - `app/lab/_shared/harness.js`: `WebGPURenderer` (`clearColor 0x000000`), adaptör bilgisi, `THREE.REVISION`,
    `measureFrames(n)` (CPU ms p50/p95; `timestamp-query` varsa GPU ms), **sözleşme**:
    `window.lab = { id, ready: Promise<{ ok, error?, threeRevision, backend, adapter, metrics, values }>, api }`.
    `values` ham ölçümlerdir; eşik kararı testte verilir (sayfa kendini onaylamaz).
  - `app/lab/_shared/mask.js` (sentetik maske dokusu: ışık × maske → zemin siyah kalır), `_shared/audio.js` (WAV
    yükle, `AudioBufferSourceNode` ile çal ya da `OfflineAudioContext`; `?kaynak=mikrofon` ile `getUserMedia`),
    `_shared/stats.js` (yüzdelik).
  - `app/lab/index.html`: deneme listesi (bağlantılar). `app/lab/bos/index.html`: boş sahne, kare maliyeti tabanı.
  - `app/scripts/make-test-audio.mjs`: `test/fixtures/generated/bas-2hz.wav` (48 kHz mono 16 bit, 10 s, 2 Hz'de
    60 Hz bas darbesi = 120 BPM, darbe süresi/zarf config'te) — Node, kabuk yok. `global-setup.js` yoksa üretir.
  - `app/vite.config.js`: Vitest `include`'a `lab/**/*.lab.test.js`.
  - `app/package.json` script'leri: `"lab": "vite --open /lab/"` (`--open <yol>` **doğrulanacak**),
    `"test:lab": "vitest run lab && playwright test test/e2e/lab"`.
- **Kural:** Deneme bağımlılıkları yalnız `devDependencies`'te ve tam sürümle (electron-builder devDependencies'i
  paketlemez); `src/` `lab/`'dan içe aktarmaz. Seçilen kütüphane ürüne, kullanan fazda `dependencies`'e taşınır.
- **Tasarım (ADR-0011):** `lab/` sayfaları deneme sayfasıdır, ürün ekranı değildir: biçimsiz, sistem fontu, siyah zemin.

### T1b · Lab e2e yardımcısı + E28 · `e2e-verifier` · T1'den sonra
- `app/test/e2e/helpers/lab.js`: `openLab(studio, ad, query)` → `studio.openPage('/lab/<ad>/index.html?…')` →
  `window.lab.ready` (zaman aşımı config'te) → `ok` kontrolü; `context.on('request')` ile uygulama origin'i
  (`localhost:<port>`) dışına istek sayacı; `REVISION === '181'`; render denemelerinde `assertRealWebGPU` eşdeğeri;
  ölçümleri `test-results/f4-lab.json`'a ve annotation'a yazar. Konsol toplayıcı fixture'dan gelir.
- `app/test/e2e/e2e.config.js`: `lab:` bloğu (zaman aşımları, köşe yaması, eşikler).
- **Electron kararı:** Lab duman testleri **iki projede** koşar (`chromium` + `electron`). Ürün Electron'da çalışır
  (Chromium 156 ≠ Playwright Chromium 159); ses (autoplay), video kodekleri ve wasm farkları orada görülür. Electron'da
  dev modu (Vite), `studio.openPage` zaten iki projede çalışıyor. Maliyet: test başına ~2–3 s Electron açılışı,
  toplam ~+1,5 dk.
- **E28:** `lab/index.html` ve `lab/bos/` açılır: çevrimdışı, konsol temiz, gerçek WebGPU, tüm pikseller 0, taban
  kare maliyeti raporu.

### T2 · Seçim · ana oturum · T0'dan sonra
§3 ölçütleriyle her yetenek için **bir aday + bir yedek** (ya da "sıfırdan") seçilir. Deneme sayısı en fazla 9 klasör.
Seçim §8 tablosuna (gerekçe, elenen ve neden) ve CATALOG'a `deneniyor` olarak yazılır. Fikstürler seçilir (lisans
satırıyla).

### T3 · Tek seferde kurulum · `studio-dev` · T1 ve T2'den sonra
- Seçilen deneme paketleri tek komutla `npm install --save-dev --save-exact …`. `npm ls three` tek 0.181.x göstermeli;
  kendi `three`'sini getiren paket **ret** (kurulmaz).
- `app/scripts/fetch-models.mjs`: `hand_landmarker.task` (+ seçilirse `gesture_recognizer.task`) eklenir (URL LS1'den).
- `app/scripts/fetch-lab-fixtures.mjs` **yok**: fikstürler küçük ve lisanslı → `app/test/fixtures/lab/` altına repoya,
  her birinin yanında `LICENSE`/kaynak satırı (çevrimdışı test). Büyükse (> 5 MB) indirme script'i + gitignore.
- Draco/Basis çözücüleri: lab'da `three/examples/jsm/libs/{draco,basis}` Vite üzerinden yerel yol (`?url` ya da
  `/node_modules/...`, **doğrulanacak**); ürüne kopya script'i F6'nın işi.

### T4 · Denemeler · 4 şerit paralel · T3'ten sonra
Her deneme: `app/lab/<ad>/index.html` (+ `config.js`; sayılar orada), `window.lab` sözleşmesi, render denemelerinde
ışık × sentetik maske (zemin siyah). Elle deneme için `?kaynak=mikrofon|kamera` (kullanıcı kontrolü). Tahmini adaylar
(kesin liste T2'de):

| Kimlik | Şerit / agent | Klasör | Denenen (tahmini) | Ölçülen |
|---|---|---|---|---|
| D1 | A `operator-author` | `lab/ses/` | Meyda (RMS, spektral centroid/flux, bant enerjileri) + `AnalyserNode` tabanı; vuruş kütüphanesi (realtime-bpm-analyzer ya da web-audio-beat-detector) | `bas-2hz.wav`: RMS tepe frekansı, tepe sayısı, BPM; analiz ms/blok (ana iş parçacığı) |
| D4 | A `operator-author` | `lab/visualizer/` (+ `kaynak.html`) | butterchurn + 1–2 preset, F3 HTML Kaynak deseniyle (aynı origin iframe → `CanvasTexture`) | butterchurn kare ms, kopya ms, FPS, maske içi luma, köşeler |
| D3 | B `operator-author` | `lab/el-poz/` | MediaPipe HandLandmarker + PoseLandmarker (+ GestureRecognizer) IMAGE ve VIDEO (fikstürü her kare canvas'a çizerek) modu | landmark sayısı, skor, ms/kare: el, poz, segmentasyon+el+poz birlikte |
| D5 | B `operator-author` | `lab/nesneler/?tur=` | three dahili: `gltf` (Draco'lu), `cizgi` (`Line2NodeMaterial`), `sekil` (SVGLoader), `gorsel` (TextureLoader), `video` (`VideoTexture`, WebM VP8/VP9), `metin` (three-msdf-text-utils; Türkçe glif kapsamı) | yükleme ms, kare farkı ms (taban `bos`), maske içi luma, köşeler, video karesi değişiyor mu, eksik glif sayısı |
| D6 | C `studio-dev` | `lab/paneller/` | dockview-core (vanilla; yedek golden-layout). Düzen: seçilen **Sahne görünümü A · Üç panel** iskeleti (Outliner · Viewport · Inspector; `docs/design/README.md`) | canvas boyutu panel boyutunu izliyor mu, `toJSON`→`fromJSON` eşitliği, yeniden boyutlandırırken render döngüsü, FPS kaybı |
| D7 | C `studio-dev` | `lab/inspector/` | tweakpane v4 (yedek lil-gui) → TSL `uniform` bağlama; Stüdyo tasarım dili token'larıyla temalama (Manrope/DM Mono, 40 px kontrol) | API ile değer → uniform → piksel; temalanan satır yüksekliği/fontu (rapor) |
| D8 | D `studio-dev` | `lab/proje-durum/` (Vitest) | Immer `produceWithPatches` (yedek mutative) ile graph durumu + undo/redo; valibot (yedek zod) ile proje dosyası şeması | geri al/yinele eşitliği, patch JSON'u, işlem ms p95; şema doğrulama ms, hata yolu |
| D9 | D `studio-dev` | `lab/sinyal-isleme/` (Vitest) | 1€ filtresi paketi ↔ ~40 satırlık kendi uygulamamız; bezier-easing ↔ kendi çözücümüz | gürültü azalması %, basamak gecikmesi ms, eğri farkı |

### T5 · Duman testleri · `e2e-verifier` · şeritler bittikçe
`app/test/e2e/lab/{ses,visualizer,el-poz,nesneler,paneller,inspector}.spec.js` (E29–E35, iki proje). Ayrıntı §4.2.
Koşu disiplini: her spec geliştirirken bir kez; düşen test `--repeat-each=5`; tam paket yalnız faz kapısında bir kez.

### T6 · Koruma birim testleri · `test-engineer` · T3'ten sonra, T4/T5 ile paralel
`app/test/unit/lab.test.js`, `app/test/unit/deps.test.js` (genişletme), `app/test/unit/scripts.test.js` (genişletme,
yeni script'ler). Ayrıntı §4.1.

### T7 · Sonuç kaydı ve belgeler · ana oturum
- `docs/libraries/CATALOG.md`: "F4 sonuçları" tablosu: her deneme adayı için sürüm, lisans, yaygınlık, uyum (three,
  WebGPU/HTML Kaynak, Electron, çevrimdışı), ölçüm (f4-lab.json'dan), sonuç `seçildi` / `ret` (gerekçe). Masa başı
  satırları `aday`. **"Efekt kütüphanesine eklenecekler"** alt bölümü: butterchurn presetleri, ISF, lygia vb. kaynak
  başına lisans durumu (izinli / belirsiz / ret); uygulama sonraki fazda `/new-operator`.
- `app/THIRD_PARTY.md`: fikstürler ve deneme kütüphaneleri ("geliştirme/deneme, dağıtıma girmez" alt başlığı).
- Mimariyi etkileyen seçimler için ADR taslağı (§7): beklenen **ADR-0015 Arayüz yığını** (panel kütüphanesi,
  Inspector kontrolleri, UI çatısı). Graph durumu/undo ve şema seçimi F5'in "graph modeli" ve "proje dosyası" ADR'lerine
  girdi olur (ayrı ADR açılmaz).
- `.claude/skills/test-studio/SKILL.md` "Lab" bölümü, `CLAUDE.md` komutlar (`npm run lab`, `npm run test:lab`),
  `docs/ROADMAP.md` F4 notları (onaydan sonra), faz raporu `docs/phases/F4-rapor.md`.

---

## 2. Kabul kriterleri

Bölgeler normalize (0..1), DPR 1, 1280×720. Eşikler `app/lab/config.js`, `app/lab/<ad>/config.js` ve
`app/test/e2e/e2e.config.js` `lab:` bloğunda. "Test düşürmez" denenler ölçüm/seçim içindir.

| # | Kriter | Ölçü | Test |
|---|---|---|---|
| K1 | `npm test` yeşil | çıkış 0, düşen 0, atlanan 0 (F3'ün 190'ı + yeniler + `*.lab.test.js`) | tüm U-* |
| K2 | `npm run test:e2e` yeşil | E1–E18 + E28–E35, düşen 0 | — |
| K3 | `npm run test:e2e:electron` yeşil | E1–E27 + E28–E35, düşen 0 | — |
| K4 | Çevrimdışı | Her lab sayfasında açılıştan `ready` + 2 s'ye kadar uygulama origin'i dışına istek = 0 | E28–E35 |
| K5 | Konsol temiz | `console.error` = 0, `pageerror` = 0 (izin listesi boş) | E28–E35 |
| K6 | three tek sürüm | Sayfada `REVISION === '181'`; `node_modules` altında 0.181.x dışında `three/package.json` yok | E28–E35, U-LAB-DEP |
| K7 | Gerçek WebGPU | Render denemelerinde backend `webgpu`, adaptör `swiftshader` değil, fallback değil | E28, E32–E35 |
| K8 | Zemin siyah | Render denemelerinde 4 köşe yaması maks. kanal = 0; pozitif kontrol: maske içi ortalama luma ≥ 16/255 | E28, E32–E35 |
| K9 | Kare maliyeti ölçüldü | Render denemelerinde 300 kare CPU ms p50/p95, GPU ms (varsa), `bos`'a göre fark; `f4-lab.json`'da. **Test düşürmez** | E28, E32–E35 |
| K10 | Ses öznitelik | `bas-2hz.wav`: RMS dizisinin baskın frekansı 2,0 ± 0,1 Hz, 10 s'de tepe sayısı 20 ± 1; analiz ms/blok p95 rapora | E29 |
| K11 | Vuruş | Aynı dosyada BPM 120 ± 2 (yarım/çift katı ret); ilk vuruş ≤ 3 s içinde | E30 |
| K12 | El/poz | Fikstürde el ≥ 1 (21 nokta, skor ≥ 0,5), poz = 1 (33 nokta); ms/kare el, poz, seg+el+poz rapora | E31 |
| K13 | Visualizer | butterchurn ≥ 2 s'de kaynak kare sayısı artıyor, art arda iki çıktı karesi farklı, maske içi luma ≥ 16/255, köşeler 0; kopya ms rapora | E32 |
| K14 | Nesneler | 6 tür (`gltf, cizgi, sekil, gorsel, video, metin`): beklenen kutu içinde luma ≥ 16/255, köşeler 0; video: `readyState ≥ 2` ve 0,5 s arayla iki kare farklı; metin: `ğüşıöçİĞÜŞÖÇ` için eksik glif sayısı rapora (≠ 0 ise F6 bulgusu, test düşürmez) | E33 |
| K15 | Paneller | Üç panel API ile kurulur; viewport canvas çizim boyutu iki farklı panel boyutunda panel içeriği ± 1 px; `toJSON`→`fromJSON`→`toJSON` derin eşit; 1 s yeniden boyutlandırma boyunca render döngüsü ≥ 0,8 × boştaki kare sayısı | E34 |
| K16 | Inspector | API ile sayı → uniform değeri birebir; renk (1,0,0) → maske içi R ≥ 200/255, G/B ≤ 10/255; temalama ölçümü (satır yüksekliği px, font ailesi) rapora, test düşürmez | E35 |
| K17 | Durum + undo | 200 düğümlü graph, tohumlu 1000 işlem → tümü geri al = başlangıç (derin eşit), tümü yinele = son; patch'ler `JSON.stringify`/`parse` sonrası aynı sonucu verir; işlem ms p95 rapora | U-LAB-DURUM |
| K18 | Proje şeması | Geçerli örnek proje geçer; 6 geçersiz örnek düşer ve hata yolu (`path`) doğru: eksik `version`, sayı türünde düğüm `id`'si, bilinmeyen operatör türü, var olmayan düğüme bağlantı, aralık dışı parametre (opaklık 1,5), yinelenen düğüm `id`'si; 1000 düğüm doğrulama ms rapora | U-LAB-SEMA |
| K19 | Sinyal işleme | 60 Hz sentetik sinyal + σ 0,02 gürültü: 1€ çıkışında gürültü std'si ≥ %60 azalır; basamakta %90'a varış ≤ 100 ms; bezier-easing ↔ kendi çözücü maks. fark ≤ 1e-4 (5 eğri × 101 nokta) | U-LAB-SINYAL |
| K20 | İzolasyon | `src/**` `lab/`'dan içe aktarmaz; `npm run build` sonrası `dist/`'te `lab` yolu yok; deneme paketleri `devDependencies`'te ve tam sürüm | U-LAB-ISO, U-LAB-DEP |
| K21 | Lisans | `dependencies` + `devDependencies` her paketin `license` alanı izin listesinde ya da `lab/config.js` istisnasında (gerekçeli; ör. gsap) | U-LIC |
| K22 | Kayıt tam | Her `app/lab/<ad>/` için CATALOG "F4 sonuçları"nda satır: sürüm, lisans, uyum, ölçüm, sonuç ∈ {seçildi, ret}; "Efekt kütüphanesine eklenecekler" bölümü var, her kaynakta lisans durumu | U-LAB-CAT |
| K23 | Platform | Yeni script'ler (`make-test-audio.mjs`, `fetch-models` eki) kabuk komutu içermez | U-SCR |

## 3. Seçim ölçütleri (T2, ana oturum)

**Eleyiciler** (biri tutmazsa denenmez):
1. Lisans izin listesinde (MIT, Apache-2.0, BSD, ISC, zlib, CC0, OFL fontlar için). **GPL/LGPL/AGPL:** varsayılan ret;
   eşdeğer izinli alternatif yoksa gerekçeyle denenebilir ve sabah kullanıcıya sorulacaklar listesine girer
   (Electron paketine gömülen AGPL tüm uygulamayı bağlar).
2. Çevrimdışı paketlenebilir: çalışma anında CDN, lisans sunucusu, hesap yok; wasm/model yerel kopyalanabilir.
3. Kendi `three` kopyasını getirmez ya da three 0.181 ile çalışır (peer aralığı 0.181'i kapsar).
4. Tarayıcıda (Electron 45 / Chromium 156) çalışır; native ise macOS arm64 + Windows x64 prebuilt'i var.
5. Bakım: son sürüm ya da commit ≤ 24 ay, arşivli değil. (Algoritması sabit küçük paketlerde ≤ 36 ay kabul, not düşülür.)

**Sıralama** (eleyicileri geçenler arasında, sırayla):
1. MVP'ye katkı (F5–F8'de doğrudan kullanılacak mı).
2. Yaygınlık: npm haftalık indirme ve GitHub yıldızı (alan içinde göreli).
3. Entegrasyon: çatıdan bağımsız (vanilla) ESM API, tipler, kurulu boyut; WebGPU'ya doğrudan girer > HTML Kaynak > port.
4. Kare maliyeti (deneme sonrası karar eşikleri, M-serisi, 1280×720): sürekli açık sinyal analizi ana iş parçacığında
   p95 ≤ 1 ms/kare; nesne türü başına kare farkı p50 ≤ 1 ms (3D model ≤ 2 ms); seg+el+poz toplam p50 ≤ 25 ms
   (30 fps kamera bütçesi); visualizer toplam ≤ 4 ms; paneller boşta FPS kaybı ≤ %5.
5. **Sıfırdan** tercih edilir: kütüphanenin yaptığı iş ≤ ~100 satır ve deneme ölçümleri eşitse (bağımlılık eklememe).

**Sonuç:** deneme fonksiyonel kriterleri (K10–K19) geçti + karar eşikleri tuttu → `seçildi` (mimariyi etkiliyorsa ADR
taslağıyla). Fonksiyonel geçti, eşik tutmadı → `ret` ya da `aday (koşullu)` gerekçeyle. Düştü → `ret`.

## 4. Test planı

### 4.1 Birim (Vitest)

| Kimlik | Dosya | Yazan | Senaryolar |
|---|---|---|---|
| U-LAB-ISO | `test/unit/lab.test.js` | `test-engineer` | `src/**/*.js` içinde `lab/` içe aktarması yok; `vite.config.js` build girdisinde `lab` yok; `dist/` varsa içinde `lab` yolu yok |
| U-LAB-DEP | `test/unit/deps.test.js` (genişletme) | `test-engineer` | `node_modules` altındaki tüm `three/package.json` sürümleri `0.181.`; `lab/` içinde içe aktarılan ve `dependencies`'te olmayan her paket `devDependencies`'te ve tam sürüm (`^`/`~` yok) |
| U-LIC | `test/unit/lab.test.js` | `test-engineer` | doğrudan bağımlılıkların `license` alanı izin listesinde ya da istisnada; istisnanın gerekçe metni boş değil |
| U-LAB-CAT | `test/unit/lab.test.js` | `test-engineer` | her `lab/<ad>/` (`_shared` hariç) için CATALOG "F4 sonuçları"nda satır, dolu sütunlar, sonuç ∈ {seçildi, ret}; "Efekt kütüphanesine eklenecekler" başlığı var |
| U-AUDIO-FIX | `test/unit/lab.test.js` | `test-engineer` | `make-test-audio.mjs` çıktısı: WAV başlığı (48 kHz, mono, 16 bit), süre 10 s, zarf tepeleri 2 Hz'de |
| U-SCR | `test/unit/scripts.test.js` (genişletme) | `test-engineer` | yeni script'lerde kabuk komutu yok |
| U-LAB-DURUM | `lab/proje-durum/proje-durum.lab.test.js` | `studio-dev` (D8) | K17 |
| U-LAB-SEMA | aynı dosya | `studio-dev` (D8) | K18 |
| U-LAB-SINYAL | `lab/sinyal-isleme/sinyal-isleme.lab.test.js` | `studio-dev` (D9) | K19 |

### 4.2 E2E (Playwright, `e2e-verifier`, iki proje)

Her lab testi ortak olarak K4 (dış istek 0), K5 (konsol), K6 (`REVISION`) kontrol eder; render denemeleri ayrıca K7, K8,
K9. Ölçümler `test-results/f4-lab.json`.

| Kimlik | Dosya | Senaryo | Kriter |
|---|---|---|---|
| E28 | `lab/altyapi.spec.js` | `lab/index.html` bağlantıları sayfa listesiyle eşleşir; `lab/bos/`: tüm pikseller 0, taban kare maliyeti | K4–K9 |
| E29 | `lab/ses.spec.js` | `?kaynak=dosya` öznitelik: RMS frekansı, tepe sayısı, ms/blok | K10 |
| E30 | `lab/ses.spec.js` | vuruş: BPM, ilk vuruş süresi | K11 |
| E31 | `lab/el-poz.spec.js` | IMAGE + VIDEO modu: el/poz nokta sayıları, skor, ms/kare | K12 |
| E32 | `lab/visualizer.spec.js` | butterchurn → `CanvasTexture`: kare ilerliyor, iki kare farklı, maske içi luma, köşeler, kopya ms | K13 |
| E33 | `lab/nesneler.spec.js` | 6 alt test (`?tur=`): kutu içi luma, köşeler, yükleme ms, kare farkı; video kare değişimi; Türkçe glif raporu | K14 |
| E34 | `lab/paneller.spec.js` | API ile düzen, iki boyutta canvas eşleşmesi, JSON gidiş-dönüş, yeniden boyutlandırmada döngü | K15 |
| E35 | `lab/inspector.spec.js` | sayı ve renk bağlama → uniform → piksel; temalama ölçümü | K16 |

Süreler (M-serisi tahmini): birim +~1 s; lab e2e Chromium ~1 dk, Electron ~1,5–2 dk; faz kapısında tam paket
(`test:e2e:all`) bir kez ~7–8 dk (F3: 5,1 dk + lab). Electron pencereleri ekranda açılır.

### 4.3 Otomatik test edilemeyenler (kullanıcı kontrolü, faz raporuna)
- **Gerçek mikrofon:** `npm run lab` → Ses › `?kaynak=mikrofon`: müzikle RMS/bant/BPM göstergeleri oynuyor mu.
- **Gerçek kamera + el:** El/poz › `?kaynak=kamera`: el noktaları elin üstünde mi, gecikme hissi.
- **Panel hissi:** sürükle-bırak, sekme, ayırma; Sahne görünümü A iskeletine uygun mu.
- **Görsel beğeni:** butterchurn presetleri, Inspector temalaması, metin görünümü.
- **Windows + RTX 5070:** `npm install` → `npm run fetch-models` → `npm run test:lab` (ve isteğe bağlı `npm run lab`);
  Windows'ta kodek/ses farkları.
- Sabah teyidi: §8 seçimleri ve varsa copyleft istisnaları.

## 5. Kütüphane adayları özeti (ADR-0012)

| Yetenek | Sıfırdan mı? | Adaylar (T0 doğrular) | F4'te |
|---|---|---|---|
| Ses öznitelik | Hayır (FFT `AnalyserNode` taban olarak) | Meyda | D1 |
| Vuruş/tempo | Hayır | realtime-bpm-analyzer, web-audio-beat-detector, essentia.js (AGPL olabilir) | D1 |
| El/poz/jest | Hayır | MediaPipe Hand/Pose/Gesture (mevcut paket) | D3 |
| LFO, aralık, ters | **Evet** | — | yok (F7) |
| Yumuşatma, eğri | Belki | 1€ filtresi paketleri, bezier-easing, gsap CustomEase | D9 |
| Paneller | Hayır | dockview-core, golden-layout, lumino | D6 |
| Inspector | Belki (tasarıma özel) | tweakpane, lil-gui | D7 |
| Outliner | **Evet** (düz liste) | LS2 ağaç adayı bulursa not | yok |
| Nesneler | Hayır (three dahili) | GLTF/Draco/KTX2/Meshopt, SVGLoader, VideoTexture, Line2NodeMaterial, three-msdf-text-utils, troika | D5 |
| Graph durumu/undo | Belki | Immer, mutative, Yjs | D8 |
| Proje şeması | Hayır | valibot, zod, ajv | D8 |
| Visualizer | Hayır | butterchurn (+presetler) | D4 |
| Node editörü, kayıt, OSC, NDI/Syphon/Spout, fizik, timeline, lottie, OpenCV.js, ONNX, ses üretimi, lygia/ISF/Hydra | — | LS2–LS4 | masa başı |

## 6. Riskler

| Risk | Etki | Önlem |
|---|---|---|
| R1 lib-scout bazı kaynaklara erişemez (F3'te Shadertoy 403) | Eksik veri | npm registry/downloads ve GitHub API birincil; erişilemeyen "doğrulanmadı" |
| R2 Headless/Electron'da `AudioContext` askıda (autoplay) | E29–E32 düşer | `--autoplay-policy=no-user-gesture-required` (Chromium'da var; Electron'a `STUDIO_E2E_SWITCHES` ile geçiyor mu **doğrulanacak**); analiz için `OfflineAudioContext` yedeği |
| R3 Meyda ScriptProcessorNode kullanır (ana iş parçacığı, kullanımdan kalkmış) | Kare maliyeti | Ölç; eşiği aşarsa `AnalyserNode` + kendi öznitelikler ya da AudioWorklet (F7 kararı) |
| R4 Lisanslı el/poz fikstürü bulunamaz | E31 eksik | MediaPipe test verisi (Apache-2.0, doğrulanacak); yoksa yalnız poz (mevcut sahte kamera silüeti el içermez) ve el = kullanıcı kontrolü, raporda açıkça |
| R5 Playwright Chromium'da H.264/AAC yok, Electron'da durum **doğrulanacak** | Video testi | Fikstür WebM (VP8/VP9); kodek farkı F6 bulgusu olarak raporlanır |
| R6 butterchurn bakımı eski, preset lisansları belirsiz | Efekt listesi | Motor MIT ise deneme sürer; lisansı belirsiz preset efekt kütüphanesi listesine "belirsiz" girer, eklenmez |
| R7 Mevcut MSDF fontu (Cinzel) Türkçe glif içermez | Metin nesnesi | E33 eksik glifi sayar; OFL font + atlas üretici (LS3) F6'ya girdi |
| R8 Paralel şeritler `package.json`'ı aynı anda değiştirir | Çakışma | Kurulum yalnız T3'te; şeritler paket eklemez (eksik varsa ana oturuma bildirir) |
| R9 Paket kendi `three`'sini getirir | Çift three | T3'te `npm ls three`; U-LAB-DEP; ret |
| R10 Deneme kodu ürüne sızar | Mimari kirlenme | U-LAB-ISO; devDependencies kuralı |
| R11 Copyleft lisans (essentia.js, Hydra, Theatre studio) | Dağıtım | Eleyici 1; istisna sabah kullanıcıya |
| R12 Süre (9 deneme) | Gece biter mi | Düşme sırası D9 → D7 → D4; zorunlu çekirdek D1, D3, D5, D6, D8 |

## 7. ADR kararları

- **F4 için yeni ADR yok.** `lab/` ADR-0012'nin uygulamasıdır (yer ve biçim §T1'de); duman testinin iki projede koşması
  ADR-0013'ün F3 kapsamının devamıdır. Deneme bağımlılıklarının `devDependencies`'te kalması mimari değil, ürüne
  girmeme kuralıdır.
- **F4 sonunda beklenen (T7):** **ADR-0015 Arayüz yığını** (panel kütüphanesi + Inspector kontrolleri + UI çatısı;
  vanilla mı, bir çatı mı) `Önerildi` olarak D6/D7 ve LS2 verisiyle yazılır. F6 UI görevleri buna bağlı (**F6 bloklu**
  bu ADR Kabul olana kadar). ADR'yi kullanıcı kabul eder (ADR-0001); gece F3 emsaliyle ana oturum karar verip sabah
  teyide bırakabilir. Graph/undo ve şema seçimleri F5'in graph modeli ve proje dosyası ADR'lerine girdi olur.
  Ses/el/visualizer seçimleri operatör düzeyindedir, CATALOG kaydı yeter (`/add-library` madde 2).

## 8. Seçim kaydı (T2'de ana oturum doldurur)

Seçim 2026-12-01 gece, ana oturum (özerk yetkiyle; sabah teyit). Kaynaklar: CATALOG "F4 adayları" LS1–LS4.

| Yetenek | Seçilen (sürüm) | Yedek | Elenenler ve neden | Deneme |
|---|---|---|---|---|
| Ses öznitelik | meyda 5.6.3 (MIT; koşullu: 31 ay, ScriptProcessor) | `AnalyserNode` + kendi öznitelikler | — | D1 |
| Vuruş/tempo | realtime-bpm-analyzer 6.3.1 (Apache-2.0, canlı, AudioWorklet) | web-audio-beat-detector 8.2.39 (MIT, dosya) | essentia.js (AGPL-3.0), bpm-detective (bakım 2021) | D1 |
| El/poz/jest | @mediapipe/tasks-vision (mevcut) + hand_landmarker, gesture_recognizer modelleri (Apache-2.0) | — | TF.js modelleri, @mediapipe/holistic (eski) | D3 |
| Sahne nesneleri | three 0.181 dahili: GLTF+Draco, SVGLoader, TextureLoader, VideoTexture, `lines/webgpu/Line2` | — | LottieLoader (r186'da kalkıyor) | D5 |
| Metin | three-msdf-text-utils 1.2.1 (mevcut) + msdf-bmfont-xml 2.8.0 (Türkçe atlas, dev) | TTFLoader + TextGeometry | troika-three-text (WebGPU yok), msdf-atlas-gen (yalnız Windows ikilisi) | D5 |
| Paneller | dockview-core 8.11.0 (MIT, sıfır bağımlılık) | golden-layout 2.6.0 | flexlayout-react, rc-dock (React), lumino (Jupyter modeli) | D6 |
| Inspector | tweakpane 4.0.5 (MIT) — F6'da denenir | lil-gui 0.21.0 | — | (F6) |
| Durum + undo | immer 11.2.14 (MIT) | mutative 2.0.2 | Yjs (Y tiplerine bağlar) | D8 |
| Proje şeması | valibot 1.5.0 (MIT) | zod 4.6.7 | ajv (`unsafe-eval`, büyük) | D8 |
| 1€ filtre, LFO, bezier | sıfırdan (F7'de); bezier-easing 3.2.0 yedek | 1eurofilter 1.3.0 | @webarkit/oneeurofilter-ts (LGPL), gsap CustomEase (lisans) | (F7) |
| UI çatısı | çatısız vanilla ESM (öneri, ADR-0015) | Lit / Preact | React, Svelte, Solid (derleme adımı, gerekçesiz) | — |

Fikstürler (lisans gereği repoya girmez, `scripts/fetch-lab-fixtures.mjs` ile `test/fixtures/generated/lab/`):
MediaPipe test görselleri `male_full_height_hands.jpg`, `victory.jpg` (mediapipe-assets, depo Apache-2.0, görsel
kökeni belgesiz → sabah teyit), Khronos Lantern glTF-Draco (CC0-1.0), DM Mono Regular (OFL-1.1). SVG ve WebM bizim
üretimimiz.

**Lisans uyarısı (sabah kullanıcı kararı):** gsap (mevcut, Webflow "Standard no-charge", tescilli; kodsuz görsel
animasyon araçlarında rakip kullanım yasağı). Gece kararı: yeni kodda gsap kullanılmaz; eski uygulamada F8 taşımasına
kadar kalır. Masa başı: mediabunny MPL-2.0 (kayıt fazında sorulacak).
