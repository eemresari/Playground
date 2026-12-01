# F5 planı: Yeni iskelet + graph veri modeli

- **Dal:** `faz/05-iskelet-graph` (main'den; F3 ve F4 birleşti)
- **Dayandığı kararlar:** ADR-0002 (web çekirdek + Electron), ADR-0003 (tek graph), ADR-0004 (taşıma), ADR-0005
  (three 0.181.x), ADR-0006 (yüz koruma, siyah zemin, çevrimdışı, config), ADR-0009 (Node script'leri), ADR-0012,
  ADR-0013 (Vitest + Playwright, iki proje), ADR-0014 (paketleme), ADR-0015 (arayüz yığını). Hepsi Kabul.
  **Yeni (Önerildi, kullanıcı onayı gerekli):** ADR-0016 klasör yapısı + platform adaptörü, ADR-0017 graph modeli +
  proje dosyası, ADR-0018 operatör sözleşmesi + köprü. **T1 sonrası tüm kod görevleri bu üç ADR'ye bloklu.** Gece
  özerk çalışmada ana oturum F3/F4 emsaliyle kabul edip sabah teyide bırakır.
- **Hedef (ROADMAP):** Çekirdek / ui / platform adaptörü / electron; undo/redo, otomatik kayıt; projektör penceresi,
  saf siyah çıktı; `app/` → `legacy/app/`. **Kabul:** graph birim testleri, kaydet→aç eşitliği, boş sahne saf siyah.
- **Yalın kapsam:** F6 (Sahne görünümü), F7 (sinyal + bağlama), F8 (beden efektleri) bu çekirdeğe oturacak; F5 onlar
  için yalnız modeli, sözleşmeyi ve kancayı kurar. Yok: arayüz (F6), sinyal değerlendirmesi (F7), kamera/segmentasyon
  (F8), telefon kumandası (sonraki faz, kod `legacy`'de kalır), `lab/` denemesi (F4'te yapıldı).
- **Tasarım (ADR-0011):** F5'te tasarlanmış ekran yok. Kontrol penceresi **tasarımsız teknik kabuktur** (F3 kanıt
  sayfası emsali): pencereyi dolduran önizleme canvas'ı, siyah. Menüler ve aç/kaydet diyalogları işletim sisteminin
  standart öğeleridir. F6 bu kabuğu seçilen Sahne görünümü A ile değiştirir (`docs/design/README.md`).

---

## 1. Görevler

```
T0 ADR-0016/17/18 kabulü (ana oturum)
T1 taşıma app/ → legacy/app/ (studio-dev) ──→ T10 legacy regresyonu, bir kez (e2e-verifier) ─────────────┐
T0, T1 → T2 studio/ iskeleti + npm install (studio-dev)                                                  │
T2 → paralel:  T3 graph + proje çekirdeği (studio-dev, opus)                                             │
               T4 render + güvenlik + projektör + köprü (studio-dev, opus)                               │
               T5 operatör sözleşmesi + shape + şablon (operator-author)                                 │
               T6 platform adaptörü + Electron kabuğu (studio-dev, opus; ilk 10 dk R1 denemesi)          │
               T8 birim testleri (test-engineer; ADR API'sine göre başlar, modüller geldikçe koşar)       │
               T9a e2e altyapısı: yardımcılar + playwright config (e2e-verifier)                         │
T3, T4, T5, T6 → T7 entegrasyon: main.js, window.studio, kısayollar, otomatik kayıt (studio-dev, T6 sahibi)
T7 → T9b e2e senaryoları (e2e-verifier)
T8, T9b, T10 → faz kapısı koşusu → T11 inceleme (reviewer) → ≤3 düzeltme turu → T12 belgeler (ana oturum)
```
Paralel studio-dev çağrıları farklı klasörlere yazar (T3 `core/graph`, `core/project` · T4 `core/render` · T6
`platform/`, `electron/`); `package.json`'a yalnız T2 dokunur (eksik paket ana oturuma bildirilir).

**Düşme sırası (süre yetmezse):** T6'daki `paketle` → Electron `fs` adaptörü (Electron'da da tarayıcı adaptörü,
`studio://app` `localStorage`'ı kalıcı) → E44 ölçümü. Düşmeyecekler: taşıma + legacy yeşil, graph/undo/şema/dosya,
güvenlik bileşimi, boş sahne siyah (iki proje), otomatik kayıt (en az tarayıcı adaptörüyle).

### T1 · Taşıma · `studio-dev` (sonnet) · ~10 dk
- `git mv app legacy/app`. Yok sayılan dosyalar (`node_modules`, `public/models`, `public/mediapipe`) taşınmadıysa
  dosya sistemiyle taşı (ya da `legacy/app`'te `npm install` + `npm run fetch-models`). Raporda hangisi olduğu.
- Aynı commit'te yalnız kırılan yollar: `legacy/app/test/unit/lab.test.js` CATALOG yolu (`../docs` → `../../docs`).
  Başka kırık çıkarsa listele, düzelt, raporla (ADR-0016 §5).
- `cd legacy/app && npm test` yeşil (268). e2e'yi T10 koşar.
- Ana oturum ardından `.claude/settings.json`'a `Edit(legacy/**)`, `Write(legacy/**)` yasağını ekler.

### T2 · `studio/` iskeleti · `studio-dev` (sonnet) · ~20 dk
- `studio/package.json` (ad `projeksiyon-studyosu`, `type: module`, `main: electron/main.js`, `engines` legacy ile aynı).
  Bağımlılıklar **tam sürüm**: `three 0.181.2`, `immer 11.2.14`, `valibot 1.5.0`, `ws`/`qrcode` YOK (kumanda sonraki
  faz). Dev: `vite 7.3.8`, `vitest 5.1.2`, `@playwright/test 1.65.1`, `pngjs 7.0.0`, `electron 45.5.0`,
  `electron-builder 26.18.0`. gsap, meyda, MediaPipe yok (F7/F8'de gerekince).
- Script'ler ADR-0016 §4 tablosu. `scripts/postinstall.mjs` (legacy'den, yalnız Electron ikilisi adımı).
- `vite.config.js`: `base './'`, build girdileri `index.html` + `projector.html`, test bloğu `test/unit/**/*.test.js`,
  `environment: 'node'`. `.gitignore` (legacy'dekinin karşılığı). `index.html`, `projector.html` (canvas `#out`,
  `background:#000`, kenar boşluğu 0).
- `src/config.js` ilk anahtarlar (sayılar burada, kodda değil):
  `render { clearColor: 0x000000, clearAlpha: 1, maxPixelRatio: 2 }` ·
  `output { page: 'projector.html', windowName: 'studio-projector', pollMs, connectTimeoutMs, windowed: 1280×720 }` ·
  `safety.face { dim: 0.85, dimMin: 0.7, soft: 0.35 }` (legacy değerleri) · `history { limit: 1000 }` ·
  `autosave { delayMs: 500, storageKey: 'studyo.otomatikKayit', fileName: 'otomatik-kayit.studyo' }` ·
  `project { format: 'projeksiyon-studyosu', version: 1, extension: 'studyo', maxBytes: 20_000_000, idPattern,
  idMaxLength: 64, nameMaxLength: 120, paramKeyPattern, defaultName: 'Adsız' }` ·
  `objectParams { opacity: { type: 'number', min: 0, max: 1, default: 1, label: 'Opaklık' } }` ·
  `test { query: 'test' }` (kancalar yalnız `?test=1` + paketsiz).
- Boş klasör iskeleti (ADR-0016 §1) ve `npm install`. Bitti: `npm run build`, `npm test` geçer.

### T3 · Graph + proje çekirdeği · `studio-dev` (opus) · ~45 dk
Kaynak: `legacy/app/lab/proje-durum/{durum,sema}.js` kopyalanır ve ADR-0017'ye evrilir (içe aktarma yok).
- `src/core/graph/`: `ids.js` (üretim, desen) · `spec.js` (ParamSpec → valibot şeması, `validateManifest`,
  `createRegistry(manifests)` saf) · `schema.js` (düğüm/bağlantı varlık şemaları, eksik operatör genel şeması, proje
  şeması) · `rules.js` (kural 1–8; döngü DFS, çift bağlama; tam graph ve artımlı) · `commands.js` (komut şemaları +
  tarifler, alan beyaz listesi) · `history.js` (yama geçmişi, birleştirme, sınır) · `store.js` (ADR-0017 §3 API).
- `src/core/project/`: `file.js` (`toFile` kanonik, `fromFile`, `serialize`/`parse` → `{ ok, state, warnings } |
  { ok:false, error }`) · `migrate.js` (sürüm tablosu; v1 tek sürüm, test için enjekte edilebilir) · `autosave.js`
  (store aboneliği, gecikmeli yazma, `flush`, açılışta geri yükleme, bozuk dosya yolu).
- Saf: `three`, DOM, `platform/`, `ui/` içe aktarmaz (U-BOUND).

### T4 · Render + güvenlik + projektör + köprü · `studio-dev` (opus) · ~40 dk
Kaynak: `legacy/app/src/engine/outputWindow.js` (popup bağlantısı), `engine.js` (tek renderer, iki `CanvasTarget`,
rt → canvas kopyası, yüz elipsi TSL'i) kopyalanıp sadeleştirilir.
- `src/core/render/renderer.js`: `WebGPURenderer` (önizleme canvas'ında), WebGPU yoksa açık hata (WebGL'e sessiz düşüş
  yok: `isWebGPUBackend` denetimi), her kare `clearColor 0x000000`.
- `program.js`: program sahnesi (projektör uzayı ortografik kamera, dikey [-1,1]) → render hedefi (projektör çözünürlüğü;
  projektör yokken config'teki varsayılan).
- `safety.js`: güvenlik bileşimi = program hedefi × yüz kısması (projektör uzayında elips; `dim` `dimMin` altına
  inemez, kıskaç işlevi saf ve testli) → projektör canvas'ı ve önizleme canvas'ı. Yüz kaynağı arayüzü:
  F5'te `none` (kısma 0) ve test kancası `setFace({cx, cy, rx, ry})`. Açma/kapama anahtarı yok.
- `output.js`: projektör popup'ı (`window.open(config.output.page, windowName)`), canvas bağlanması/kopması, yeniden
  bağlanma; `open()`, `close()`, `connected`. Döngü projektör açıkken de sürer (F3 anahtarları kabukta).
- `bridge.js`: ADR-0018 §5 (create/setParams/dispose, `order` → `renderOrder`, `enabled`, async yarış, hata yalıtımı,
  `load` tam kurulum). Kare: `bridge.update(frame)` → render → bileşim.
- Test kancası (yalnız `?test=1`, paketsiz): `readOutput()` → bileşim sonrası 8 bit pikseller (e2e için;
  ekran görüntüsü yolu da serbest, e2e-verifier seçer).

### T5 · Operatör sözleşmesi + `shape` + şablon · `operator-author` · ~25 dk
- `src/operators/types.js` (JSDoc: Manifest, ParamSpec, Instance, Context; ADR-0018), `README.md` (yazma rehberi:
  legacy `effects/README.md`'nin yeni hali; zorunlu kurallar: yüz koruma platformda, `ctx.opacity` çarpımı, siyah
  zemin, sayılar config'te, projektör uzayı, 8 vertex buffer, çevrimdışı, `dispose`).
- `registry.js` (`import.meta.glob`, `_` hariç, `createRegistry`'ye verir), `_template/{index,config}.js`.
- `shape/{index,config}.js`: `form` rect|ellipse, `x`, `y`, `width`, `height`, `rotation`, `color`; materyal opaklığı
  `ctx.opacity` ile çarpılır; `setParams` yalnız değişeni uygular; `dispose` tam.

### T6 · Platform adaptörü + Electron kabuğu · `studio-dev` (opus) · ~45 dk
- **İlk 10 dk R1 denemesi:** kontrol penceresine preload verilince projektör popup'ı aynı süreçte açılıyor ve
  canvas'a çizilebiliyor mu. Hayırsa düşme sırasına geç (Electron'da tarayıcı adaptörü), raporla.
- `src/platform/{index,browser,electron}.js` (ADR-0016 §3). Seçim: `window.studioHost` varsa electron.
- `electron/` legacy kabuğundan kopyalanıp sadeleştirilir: `main.js` (kumanda yok; projektör açma DOM seçicisi yerine
  `window.studio.projector.open()`; menü: **Dosya** Yeni · Aç… · Kaydet · Farklı kaydet… · **Düzen** Geri al ·
  Yinele (özel öğe, `studioHost.onCommand`; Kes/Kopyala/Yapıştır rolleri kalır) · **Stüdyo** Projektör aç/kapat ·
  Projektör ekranı), `preload.cjs` (`studioHost`), `lib/files.js` (atomik yazım, bozuk dosya saklama, `rename`
  yeniden denemesi config'te, IPC işleyicileri: yol almaz, boyut ve origin denetler), `lib/{appUrl,displays,switches,
  freshness}.js` (legacy'den), `run.mjs`, `config.js` (`src/config.js`'ten pencere/sayfa adları; dev port 5280, e2e
  5299; `userData/projeler/`).
- `electron-builder.config.mjs` + `scripts/paketle.mjs` (legacy'den, yollar `studio/`'ya; **düşebilir**).

### T7 · Entegrasyon · `studio-dev` (T6 sahibi) · ~25 dk
- `src/main.js`: platform → registry → store → otomatik kayıt geri yükleme → renderer + köprü + güvenlik → projektör
  → `ui/shell.js` (tasarımsız kabuk: canvas, pencere boyutu) → `dataset.studioReady = '1'`, `studioBackend`.
- `window.studio = { version, store, commands: { undo, redo, newProject, openProject, saveProject, saveProjectAs },
  projector: { open, close, connected }, platform: kind, test? }`. `test` yalnız config'te açıkken.
- Kısayollar (tarayıcıda; Electron'da menü hızlandırıcıları aynı komutları çağırır): Cmd/Ctrl+Z geri al,
  Shift+Cmd+Z / Ctrl+Y yinele, Cmd/Ctrl+S kaydet, Shift+Cmd/Ctrl+S farklı kaydet, Cmd/Ctrl+O aç. Odak düzenlenebilir
  alandaysa graph komutu çalışmaz.
- Pencere başlığı: `<proje adı> · Projeksiyon Stüdyosu`.

### T8 · Birim testleri · `test-engineer` · ~40 dk, T3–T7 ile paralel
§4.1. Legacy'den yeniden kullanılan testler (appUrl, displays, switches, run/freshness, postinstall, U-SCR, U-DEP)
kopyalanıp yeni yollara uyarlanır.

### T9 · e2e · `e2e-verifier` · T9a ~20 dk (T2 sonrası) · T9b ~40 dk (T7 sonrası)
- T9a: `studio/test/e2e/` yardımcıları legacy'den kopyalanıp uyarlanır (`console`, `gpu`, `pixels`, `seed`,
  `electron`, `studio` fixture), `e2e.config.js` (tüm eşikler burada), `playwright.config.js` (chromium + electron,
  port 5299, Electron dev modu, `--force-color-profile=srgb`, DPR 1), `global-setup.js`.
- T9b: §4.2 senaryoları, ölçümler `test-results/f5-metrics.json`.

### T10 · Legacy regresyonu · `e2e-verifier` · T1 sonrası, bir kez (~9 dk)
`cd legacy/app && npm test && npm run test:e2e:all`. Sonuç sayıları F4 ile aynı (birim 268, e2e 82). Legacy'ye sonradan
dokunulmazsa faz kapısında tekrarlanmaz.

### T11 · İnceleme · `reviewer` · T12 · Belgeler · ana oturum
T12: ARCHITECTURE.md (güncel durum F5, hedef yapı ADR-0016'dan), CLAUDE.md (komutlar `cd studio`, yollar, legacy salt
okunur), `/new-operator`, `/port-effect`, `/test-studio`, `/add-library` ve `operator-author` agent'ındaki yollar ve
sözleşme, ROADMAP notları, `docs/phases/F5-rapor.md`, `studio/THIRD_PARTY.md` (immer, valibot, three, Electron).

---

## 2. Kabul kriterleri

| # | Kriter (ölçülebilir) | Test |
|---|---|---|
| K1 | `app/` yok, `legacy/app/` var; legacy diff'i yeniden adlandırma + listelenen yol düzeltmeleri dışında boş (`git diff -M --stat main` ile) | U-MOVE, T1 raporu |
| K2 | Taşıma sonrası legacy birim 268/268 ve e2e (`test:e2e:all`) 82/82 yeşil | T10 |
| K3 | `studio/**` legacy'den içe aktarmaz; `core/graph`, `core/project` `three`/DOM/`platform`/`ui`/`electron` içe aktarmaz; `core/**` `platform`/`ui` içe aktarmaz; `electron/**` `src/`'den yalnız `config.js` | U-BOUND |
| K4 | `studio/package.json`'da `^`/`~` yok; `node_modules` altındaki tüm `three` sürümleri `0.181.x` ve tek kopya; gsap yok; script'lerde kabuk komutu yok | U-DEP, U-SCR |
| K5 | Her komut için olumlu test; geçersiz komut → `ok:false`, `store.state` aynı referans, geçmiş boyu aynı | U-GRAPH-OPS |
| K6 | Değişmez alanlar: `node.*` ve `connection.setMap` ile `id/type/kind/from/to` yazılamaz (≥ 6 olumsuz test) | U-GRAPH-IMM |
| K7 | Prototip güvenliği: `constructor`, `toString`, `hasOwnProperty` kimlikli düğüm/bağlantı eklenir, bulunur, silinir; olmayan `constructor` kimliği "yok" döner; `__proto__` kimliği ve parametre anahtarı reddedilir | U-GRAPH-PROTO |
| K8 | Kurallar: kendine bağlantı, sinyal olmayan kaynak, olmayan `output`, sayı olmayan/`bindable:false` hedef, aynı parametreye ikinci bağlantı, 2 ve 3 düğümlü sinyal döngüsü → reddedilir; düğüm silme bağlantılarını aynı geri al adımında siler | U-GRAPH-RULES |
| K9 | Undo/redo: tohumlu 1000 rastgele komut (200 düğüm): her geri al önceki anlık görüntüye, her yinele sonrakine `toStrictEqual`; aynı `coalesceKey` ile 100 `setParam` = 1 adım; sınır `history.limit`; yeni komut yinele yığınını boşaltır; `load` geçmişi sıfırlar | U-HIST |
| K10 | autoFreeze: `load` ve `dispatch`'e verilen nesneler çağrıdan sonra `Object.isFrozen === false`; `store.state` donmuş | U-HIST-FREEZE |
| K11 | Abonelik: her `dispatch/undo/redo/load`'da dinleyici bir kez, doğru `origin` ve yamalarla; atan dinleyici diğerlerini durdurmaz; abonelikten çıkış çalışır | U-STORE-SUB |
| K12 | Performans (Node, 1000 düğüm, 500 bağlantı): doğrulamalı komut p95 ≤ 2 ms, geri al/yinele p95 ≤ 2 ms, tam dosya doğrulaması p95 ≤ 50 ms (eşikler `test/unit/unit.config.js`) | U-PERF |
| K13 | **Kaydet→aç eşitliği:** tohumlu rastgele 50 graph (Türkçe/Unicode adlar, sınır değerleri, tüm parametre türleri, eksik operatörlü düğüm, bağlantılar) için `parse(serialize(s)).state` `toStrictEqual` `s`; iki kez `serialize` aynı bayt | U-FILE-RT |
| K14 | Şema: ≥ 12 geçersiz örneğin her biri tam bir hata ve doğru yol verir (`format`, `version` büyük, `nodes.N.id` yinelenen, bilinmeyen kök anahtar, aralık dışı, `NaN`, sayı yerine metin, olmayan uç, döngü, çift bağlama, `__proto__` anahtarı, boyut sınırı); mesajlar Türkçe | U-FILE-SCHEMA |
| K15 | Taşıma: enjekte edilen sahte v1→v2 taşıması uygulanır; dosyada eksik parametre varsayılanla dolar; fazla parametre atılır ve uyarı döner; eksik operatörlü düğüm korunur ve değişmeden yazılır | U-FILE-MIGRATE |
| K16 | Otomatik kayıt (birim): değişiklikten `delayMs` sonra tek yazım (art arda 10 değişiklik = 1 yazım); `flush` hemen yazar; açılış geri yüklemesi yazma tetiklemez; bozuk metin → `keepCorrupt` + boş proje + uyarı | U-AUTO |
| K17 | Operatör: registry `_` klasörlerini almaz; tüm manifestler `validateManifest`'ten geçer; `shape` varsayılanları aralıkta; köprü: ekle → create + setParams(tüm anahtarlar), parametre → setParams(yalnız değişen), sil → dispose; async create bitmeden silinen düğüm dispose edilir ve sahneye girmez; create atan düğüm diğerlerini bozmaz | U-OP, U-BRIDGE |
| K18 | Güvenlik kıskacı: `dim` `dimMin`'in altına inemez; config'te yüz koruma açma/kapama anahtarı yok; proje şeması `safety`/`face` gibi kök anahtarları reddeder | U-SAFETY |
| K19 | Açılış: konsol hatası 0, `pageerror` 0, dış ağ isteği 0 (yalnız localhost / `studio://`), `studioBackend === 'webgpu'`, `studioReady` (Chromium + Electron) | E36 |
| K20 | **Boş sahne saf siyah:** projektör canvas'ı ve önizleme canvas'ında tüm pikseller maks. kanal 0 (1280×720); Electron projektör penceresi zemini `#000000` | E37 |
| K21 | Graph → render: `shape` (beyaz, merkez, 0,5×0,5) eklenince ≤ 3 kare içinde kutu içi ortalama luma ≥ 230/255 ve 4 köşe 0; `opacity` 0 → kutu içi maks. kanal 0; geri al → önceki piksel değeri ±2; sil → tüm pikseller 0; silmeyi geri al → yine görünür | E38 |
| K22 | Yüz koruma: test elipsi + tam ekran beyaz `shape` → elips çekirdeği luma / elips dışı luma ≤ 0,20; elips dışı ≥ 230 | E39 |
| K23 | Otomatik kayıt (tarayıcı): değişiklik → `delayMs + 300 ms` bekle → yeniden yükle → `store.state` aynı; bozuk otomatik kayıtla açılış → boş proje, konsol hatası 0 | E40 |
| K24 | Electron dosya: graph kur → Kaydet (diyalog taklit, geçici yol) → Yeni → Aç → `store.state` eşit ve dosya baytları ikinci kayıtla aynı; değişiklikten hemen sonra pencereyi kapat → aynı `userData` ile aç → değişiklik var | E41 |
| K25 | Electron projektör: sahte iki ekranda açılışta projektör ekran 2'de çerçevesiz, ≤ 2 s bağlı; tek ekranda otomatik açılmaz; menüden açınca çerçeveli 1280×720; kontrol penceresi `contextIsolation/sandbox` açık, `nodeIntegration` kapalı, `studioHost` anahtarları yalnız belirlenen liste | E42, U-EL-IPC |
| K26 | `npm run studio -- --smoke` (üretim derlemesi) ≤ 30 s içinde 0 ile çıkar, `[studio] hazır <ms>` yazar | E43 |
| K27 | Ölçüm (eşik değil, rapora): Electron üretim `studioReady` ms (3 koşu), boş sahne + `shape` FPS / `displayFrequency`, güvenlik bileşimi kare maliyeti (1280×720 ve 1920×1080) | E44 |

## 3. Kullanıcı kontrolü (otomatik test edilemeyenler, F5 raporuna)
- **Windows + RTX 5070:** `cd studio` → `npm install` → `npm run studio`: siyah pencere açılır, tarayıcı açılmaz.
  Dosya › Kaydet… → Türkçe karakterli ve OneDrive altındaki bir klasöre kaydet → Yeni → Aç → aynı proje.
  Uygulamayı Görev Yöneticisi'nden sonlandır → yeniden aç → son durum (otomatik kayıt).
- **Gerçek ikinci ekran/projektör:** projektör penceresi orada çerçevesiz ve siyah.
- **Eski uygulama:** `cd legacy/app` → `npm install` → `npm run fetch-models` → `npm run studio`: eskisi gibi çalışır
  (yeni uygulamayla aynı anda açılamaz, ADR-0016 §5).
- Sabah teyidi: ADR-0016/0017/0018 kabulü; kullanıcı komutunun `cd app` → `cd studio` olması; `.studyo` uzantısı.
- Görsel: F5'te görsel beğeni konusu yok (tasarımsız kabuk).

## 4. Test planı

### 4.1 Birim (Vitest, `studio/test/unit/`, `test-engineer`)
| Kimlik | Dosya | Kriter |
|---|---|---|
| U-MOVE | `structure.test.js` | K1: `../app` yok, `../legacy/app/package.json` var |
| U-BOUND | `structure.test.js` | K3 (statik içe aktarma taraması) |
| U-DEP | `deps.test.js` | K4 (legacy'den uyarlanır) |
| U-SCR | `scripts.test.js` | K4 (legacy'den uyarlanır) |
| U-GRAPH-OPS · -IMM · -PROTO · -RULES | `graph.test.js` | K5–K8 |
| U-HIST · U-HIST-FREEZE | `history.test.js` | K9, K10 |
| U-STORE-SUB | `store.test.js` | K11 |
| U-PERF | `perf.test.js` | K12 (sonuç konsola, eşikler config'te) |
| U-FILE-RT · -SCHEMA · -MIGRATE | `project.test.js` | K13–K15 |
| U-AUTO | `autosave.test.js` | K16 (sahte zamanlayıcı + sahte platform) |
| U-OP · U-BRIDGE | `operators.test.js`, `bridge.test.js` | K17 (köprü sahte operatörlerle; `three` çekirdeği Node'da) |
| U-SAFETY | `safety.test.js` | K18 |
| U-EL-* | `electron/*.test.js` | appUrl, displays, switches, run (legacy'den); `files.test.js` atomik yazım, bozuk saklama, yeniden deneme; U-EL-IPC: IPC işleyicileri yol parametresi almaz, boyut sınırı, origin denetimi; preload yalnız belirlenen anahtarları açar (kaynak taraması) |

### 4.2 E2E (Playwright, `studio/test/e2e/`, `e2e-verifier`, chromium + electron)
| Kimlik | Dosya | Senaryo | Kriter |
|---|---|---|---|
| E36 | `boot.spec.js` | açılış, konsol, ağ, backend, hazır | K19 |
| E37 | `black.spec.js` | boş sahne: projektör (Chromium popup / Electron pencere) + önizleme tüm pikseller 0 | K20 |
| E38 | `graph-render.spec.js` | `shape` ekle / opacity / geri al / sil / geri al → pikseller | K21 |
| E39 | `face.spec.js` | `?test=1` elips + tam ekran beyaz → oran | K22 |
| E40 | `autosave.spec.js` | tarayıcı: yeniden yükleme sonrası durum; bozuk kayıt | K23 (chromium) |
| E41 | `electron/files.spec.js` | diyalog taklidi (`electronApp.evaluate` ile `dialog.showSaveDialog/showOpenDialog`), kaydet→aç baytları, kapat→aç | K24 |
| E42 | `electron/projector.spec.js` | sahte ekranlar, otomatik açılış, menü, webPreferences, `studioHost` anahtarları | K25 |
| E43 | `electron/smoke.spec.js` | `--smoke` süreç çıkışı | K26 |
| E44 | `electron/metrics.spec.js` | açılış, FPS, bileşim maliyeti → `test-results/f5-metrics.json` | K27 |

Süreler (M-serisi tahmini): yeni birim ~2 s; yeni e2e Chromium ~1 dk, Electron ~2–3 dk; legacy tam paket bir kez ~9 dk
(T10). Faz kapısında yeni paket (`test:e2e:all`) bir kez; legacy yalnız ona dokunulduysa yeniden.

## 5. Kütüphane adayları (ADR-0012)

| Yetenek | Sıfırdan mı? | Seçim | Deneme |
|---|---|---|---|
| Değişmez durum + undo | Hayır | immer 11.2.14 (F4 D8 seçildi) | yok, F4 ölçümü yeter; K12 doğrulamalı yeniden ölçer |
| Proje şeması | Hayır | valibot 1.5.0 (F4 D8 seçildi) | yok |
| Döngü denetimi, kimlik üretimi, olay aboneliği | **Evet** (her biri ≤ 30 satır; DFS, `crypto.getRandomValues`, dizi) | — | — |
| Atomik dosya yazımı | **Evet** (geçici dosya + `rename`, ≤ 30 satır) | Windows'ta `EPERM` sorun olursa `write-file-atomic` (`lib-scout` doğrular) | yok |
| Tarayıcı otomatik kaydı | **Evet** (`localStorage`) | boyut büyürse idb-keyval (F4 LS4 masa başı) | yok |
| Paneller, Inspector, nesne yükleyicileri | F6 | dockview-core, tweakpane, three dahili (F4) | F6 |

**F5'te `lab/` denemesi yok:** iki kütüphane F4'te denendi; diğerleri sıfırdan ve küçük.

## 6. Riskler

| Risk | Etki | Önlem |
|---|---|---|
| R1 Preload'lu kontrol penceresinde projektör popup'ı ayrı süreçte açılır (F3: `webPreferences` eşit olmalı) | Projektöre çizim kopar | T6 ilk 10 dk denemesi; olmazsa Electron'da tarayıcı adaptörü, `fs` sonraki faz (düşme sırası) |
| R2 Taşıma yolları kırar (bilinen: `lab.test.js` CATALOG) | Legacy kırmızı | T1 tek commit + `npm test`; T10 tam paket; düzeltme listesi raporda |
| R3 `git mv` yok sayılan `node_modules`/modelleri taşımaz | Legacy testleri koşmaz | Dosya sistemiyle taşı ya da yeniden kur (ağ gerekir: Electron ikilisi, modeller) |
| R4 Legacy ve yeni uygulama aynı Electron adı/`userData` | İkisi aynı anda açılamaz; `localStorage` karışır | Kabul; e2e geçici `userData`; yeni dosyalar `userData/projeler/` |
| R5 Komut başı artımlı doğrulama F4 ölçümünü (0,28 ms) aşar | Kaydırıcıda takılma | Yalnız dokunulan varlık + yalnız `connection.add`'de döngü; K12 eşiği |
| R6 valibot `variant` bilinmeyen türü reddeder (eksik operatör) | Yükleme düşer | Ön sınıflandırma (`registry.has`) ya da `v.lazy`; U-FILE-MIGRATE |
| R7 macOS Düzen menüsü rolleri Cmd+Z'yi metin alanına yönlendirir | Geri al çalışmaz | Özel menü öğesi + `onCommand`; düzenlenebilir alan kuralı (F6 Inspector'da yeniden bakılır) |
| R8 Kapanışta son değişiklik IPC yazımından önce kaybolur | Otomatik kayıt eksik | Ana süreç pencere `close`'unda renderer'dan `flush` bekler (zaman aşımı config'te); E41 |
| R9 Windows `rename` üstüne yazma `EPERM` | Kayıt düşer | Config'te 3 deneme / 50 ms; kullanıcı kontrolü |
| R10 `three` çekirdeği Node'da (köprü testi) WebGPU modülünü çeker | U-BRIDGE koşmaz | Köprü yalnız `three` çekirdeğini içe aktarır, operatörler sahte; olmazsa köprü testi e2e'ye |
| R11 Süre (2–3 saat hedef) | F6–F8 gecikir | Düşme sırası §1; paralel şeritler; legacy e2e yalnız bir kez |

## 7. ADR durumu ve bloklar
- ADR-0016, 0017, 0018: **Önerildi → kullanıcı onayı gerekli.** T2–T9 bunlara bloklu. Gece: ana oturum kabul eder,
  F5 raporunda "sabah teyit" altında listelenir.
- Yeni bir ADR gerekmiyor; Inspector/sinyal değerlendirme ayrıntıları F6/F7'de mevcut ADR'lerin uygulamasıdır.

## 8. Tahmini süre
Kritik yol: T1 10 dk → T2 20 dk → T3/T4/T6 paralel ~45 dk → T7 25 dk → T9b 40 dk → inceleme + düzeltme ~30 dk →
belgeler 15 dk ≈ **3 saat** (düşme sırası uygulanırsa ~2,5 saat). T10 (legacy, 9 dk) ve T8 bu yolun yanında koşar.
