# F6b planı: Varlıklı nesneler (görsel, video, 3D model)

- **Dal:** `faz/06b-varliklar` (main'den açık).
- **Dayandığı kararlar (Kabul):** ADR-0020 Varlıklar (tüm teknik ayrıntı orada; bu plan yeniden tartışmaz), ADR-0005,
  0006, 0009, 0010, 0011, 0012, 0013, 0015, 0016, 0017, 0018. **Yeni ADR yok.** ADR-0020'nin içinde kalan uygulama
  ayrıntıları (§0.3) faz raporunda teyide sunulur.
- **Hedef (ROADMAP F6):** temel nesneler görsel, video, 3D model + varlık deposu, `asset` parametre türü, proje dosyası
  v2. **Kabul:** e2e: nesne ekle → çıktıda piksel olarak görünür, Inspector değişikliği çıktıyı değiştirir, undo geri
  alır (üç nesne için).
- **Tasarım (ADR-0011):** yeni ekran yok. **Kütüphane 1 · Panel sekmesi** (`docs/design/kaynak/ekranlar/KutuphanePanel.dc.html`):
  sol panelin altındaki dosya bırakma alanı (yükleme ikonu, başlık, biçim satırı). **Sahne görünümü A** Inspector satır
  dili (`sahne/Main.dc.html`, F6a'da kurulan `controls/` ve `inspector.css`). Varlık satırı ve uyarı ışığı tasarımda
  yok: tasarım dilinin mevcut bileşenleriyle (Param satırı, Button, StatusLight `warn/danger`) kurulur, "kullanıcı
  kontrolü"ne yazılır. Bırakma alanında "bağlantı yapıştır" yok (ağ: ADR-0006), metin "Dosya bırak ya da seç".
- **Önceki faz notları (F6b-devir):** `hardening-electron.test.js` `/unsafe-eval/` denetimi `'unsafe-eval'` (tırnaklı)
  belirtecine daraltılır (T11b) · ilk görev spike (T10b) · Electron e2e'de geri al/yinele `ui.undo()/redo()` (menü IPC'si
  `e2e.ui.menuSettle`'ı bekler), doğrudan `clickMenu` yok.
- **Süre:** ~5,5 saat (§7).

---

## 0. Kapsam

### 0.1 Kapsam
- Varlık çekirdeği: içerik imzası, kimlik/ad doğrulaması, tür sınırları (`src/core/assets/`, saf).
- Depo: Electron `userData/varliklar/` (parçalı IPC içe aktarma, `varlik://depo/<sha256>` salt okunur protokol, 206
  aralık), tarayıcı IndexedDB + `blob:`.
- Graph: `asset` ParamSpec, `state.assets`, `asset.register` komutu, kural 9; proje dosyası v2 + `migrations[1]`.
- Render: `ctx.assets.texture/video/gltf/release/placeholder` (Draco + Meshopt yerel çözücü), yer tutucu, düğüm başına
  varlık durumu (`ok | loading | missing | error`).
- Operatörler: `image` (Görsel), `video` (Video: sessiz, döngü, hız), `model` (3D model: GLB, ışık, dönüş).
- UI: Inspector varlık satırı ("Dosya seç…", ad + boyut, "Eksik: <ad>", ilerleme), Kütüphane bırakma alanı, Outliner
  uyarısı, yükleme uyarısı (`notify('warn')` bir kez).
- CSP: `'wasm-unsafe-eval'`, `img/media/connect-src varlik:` (ADR-0020 §4). Çözücü kopyası (ADR-0020 §5).

### 0.2 Kapsam dışı
Varlıklarla dışa aktar/içe al (taşınabilir paket) · kullanılmayan varlıkları temizleme (çöp toplama) · içe aktarmayı
iptal düğmesi (pencere kapanışı ve hata iptal eder) · video sesi (her zaman sessiz) · model animasyonu (klip oynatma),
iskelet/morf denetimi · KTX2/Basis dokulu GLB, ayrı dosyalı `.gltf`, SVG, GIF, AVIF (ret) · URL'den/bağlantıdan içe
aktarma · Kütüphane'de "içe aktarılanlar" listesi, Kütüphane tarayıcısı ve içe aktarma raporu · Viewport'ta sürükleyerek
yerleştirme · görsel/video kırpma, maske, renk ayarı · varlık parametresini sinyale bağlama (`asset` bağlanamaz).

### 0.3 ADR-0020 içinde kalan uygulama ayrıntıları (yeni karar değil; raporda teyit)
1. `platform.assets.import(file, { accept, onProgress? })`: isteğe bağlı ilerleme geri çağrısı (0..1). 2 GB videoda
   kullanıcı ilerleme görür; imza ve dönüş değişmez.
2. ISO BMFF (`ftyp`) imzasında görsel markaları (`avif`, `avis`, `heic`, `heix`, `hevc`, `mif1`, `msf1`) video sayılmaz:
   ADR-0020 §1 AVIF'i reddeder, yalnız `ftyp` denetimi AVIF/HEIC'i `video/mp4` sanardı. Tablo config'te (veri).
3. Çözücü kopyası `scripts/copy-decoders.mjs` hem `predev`/`prebuild` hem bir Vite eklentisinden (`buildStart` +
   `configureServer`) çağrılır: e2e webServer `npx vite` ve global-setup `build()` npm yaşam döngüsü kancalarını
   çalıştırmaz.
4. `window.studio.assets = { import(file, { accept }), status(nodeId) }` genel API'si (ADR-0016 §3 yüzüne ek; F6a'daki
   `commands.resetLayout` emsali): üretim kipinde (test kancası yok) e2e ve ileride kumanda bunu kullanır.
5. Bırakma alanında tür, dosyanın ilk baytlarından renderer'da `core/assets/sniff.js` ile bulunur (accept bilinmez);
   ana süreç `end`'de yeniden denetler (ADR-0020 §2 akışı aynen).

---

## 1. Görevler

```
Dalga 0 (spike + hazırlık; paralel)
  T10b spike: protokol/Range/CORS/CSP/Draco/H.264/setInputFiles/IPC hızı (studio-dev, opus, 45 dk)  studio/lab/varlik/**
  T10c lib-scout: fikstür üretim araçları (gltf-transform CLI, three draco_encoder Node'da) (sonnet, 15 dk)
  T15a e2e altyapısı + fikstür script'i (e2e-verifier, sonnet, 40 dk; T10c'den sonra --regen adımı)
T10b geçti (ya da ADR yedeği seçildi) → dalga 1:
  T11a-0 sözleşme iskeleti: src/config.js assets + project.version 2 (studio-dev opus, 10 dk) — dalga 1'in ilk adımı
  T11a-0 → paralel:
     T11a çekirdek: core/assets, graph, proje v2, operator doğrulama (studio-dev, opus, 60 dk)
     T11b platform + Electron + CSP + çözücü kopyası (studio-dev, opus, 80 dk)
     T12a render yükleyicileri + yer tutucu + durum görünümü (operator-author, opus, 70 dk)
     T12b image / video / model operatörleri (operator-author, sonnet, 60 dk)
     T13a Inspector varlık satırı + bırakma alanı + Outliner uyarısı + içe aktarma akışı (studio-dev, sonnet, 70 dk)
     T13b varlık satırı, bırakma alanı, uyarı stilleri (designer, sonnet, 40 dk)
dalga 1 → T16 entegrasyon: main.js, testHooks, window.studio.assets, yükleme uyarısı (studio-dev, T11a sahibi, opus, 40 dk)
T16 → dalga 2: T14 birim (test-engineer, sonnet) ∥ T15b e2e senaryoları (e2e-verifier, sonnet)
→ faz kapısı koşusu (ana oturum) → T17 inceleme (reviewer, yalnız diff) → ≤ 3 düzeltme turu → T18 belgeler (ana oturum)
```

### 1.1 Dosya sahipliği (paralel agent'lar aynı dosyaya dokunmaz)

| Görev | Yalnız bu görevin dokunduğu dosyalar |
|---|---|
| T10b | `studio/lab/varlik/**` (uygulamaya içe aktarılmaz, build girdisi değil) |
| T15a | `scripts/make-asset-fixtures.mjs`, `test/fixtures/assets/**` (+ `KAYNAK.md`), `test/e2e/global-setup.js`, `test/e2e/e2e.config.js` (`assets` bölümü, `localSchemes` + `varlik:`), `test/e2e/helpers/assets.js` |
| T11a-0 + T11a | `src/config.js`, `src/core/assets/**`, `src/core/graph/{spec,schema,commands,rules,model,store,index}.js`, `src/core/project/{file,migrate,dirty}.js`, `src/operators/{validate,types}.js` |
| T11b | `src/platform/{index,browser,electron}.js`, `src/platform/assets-idb.js` (yeni), `electron/{main.js,preload.cjs,config.js}`, `electron/lib/{assets,assetProtocol,ipc,ipcRules}.js`, `vite.config.js`, `scripts/copy-decoders.mjs`, `package.json` (yalnız `scripts`), `.gitignore`, `test/unit/electron/hardening-electron.test.js` (yalnız CSP denetimi) |
| T12a | `src/core/render/{assets,index,bridge}.js`, `src/core/render/placeholder.js` (yeni) |
| T12b | `src/operators/{image,video,model}/**` |
| T13a | `src/ui/controls/{asset,index}.js`, `src/ui/panels/{inspector,library,scene}.js`, `src/ui/assets-model.js` (saf, yeni), `src/ui/import.js` (DOM, yeni) |
| T13b | `src/ui/styles/**` |
| T16 | `src/main.js`, `src/testHooks.js` |
| T14 | `test/unit/**` (yeni dosyalar + `structure.test.js`, `deps.test.js` ekleri) |
| T15b | `test/e2e/{assets.spec.js,electron/assets.spec.js}`, `test/e2e/helpers/**` ekleri, `studioHost` anahtar listesi beklentisi |
| T18 | `THIRD_PARTY.md`, `docs/**`, `src/operators/README.md`, `.claude/skills/{new-operator,test-studio}/SKILL.md` |

Kural: mevcut bir testi **kasıtlı sözleşme değişikliği** (sürüm 2, `assets` alanı, CSP belirteci) düşürürse onu yalnız
değişikliği yapan görev düzeltir, adlarıyla raporlar (K41). Yeni test dosyaları T14/T15b'nindir. `CATALOG.md`,
`THIRD_PARTY.md` yalnız T18 (görevler satırlarını raporda verir).

### 1.2 Ortak sözleşmeler (planda sabit; değişiklik yalnız ana oturum üzerinden)

**S1 · `src/config.js` (T11a-0 yazar, diğerleri okur).** `project.version: 2`. `assets` bölümü F6a anahtarlarını korur ve
şunları ekler:
```js
assets: {
  fontDir, fontIdPattern, preloadFonts,                    // F6a, değişmez
  idPattern: '^[0-9a-f]{64}$',
  kinds: ['image', 'video', 'model'],
  kindLabels: { image: 'Görsel', video: 'Video', model: '3D model' },
  sniffBytes: 32,                                          // imza için okunan ilk bayt
  signatures: [                                            // veri: iki eşleştirici de bunu okur (ADR-0020 §1)
    { kind: 'image', mime: 'image/png',  ext: 'png',  match: [{ offset: 0, hex: '89504e470d0a1a0a' }] },
    { kind: 'image', mime: 'image/jpeg', ext: 'jpg',  match: [{ offset: 0, hex: 'ffd8ff' }] },
    { kind: 'image', mime: 'image/webp', ext: 'webp', match: [{ offset: 0, hex: '52494646' }, { offset: 8, hex: '57454250' }] },
    { kind: 'video', mime: 'video/mp4',  ext: 'mp4',  match: [{ offset: 4, hex: '66747970' }],
      excludeBrands: { offset: 8, list: ['avif', 'avis', 'heic', 'heix', 'hevc', 'mif1', 'msf1'] } },
    { kind: 'video', mime: 'video/webm', ext: 'webm', match: [{ offset: 0, hex: '1a45dfa3' }] },
    { kind: 'model', mime: 'model/gltf-binary', ext: 'glb', match: [{ offset: 0, hex: '676c5446' }, { offset: 4, u32le: 2 }] },
  ],
  maxBytes: { image: 64_000_000, video: 2_000_000_000, model: 256_000_000 },
  maxBytesBrowser: { video: 256_000_000 },
  chunkBytes: 8_388_608, maxSessions: 2,
  image: { maxDimension: 8192 },
  nameMaxLength: 120,
  accept: { image: '.png,.jpg,.jpeg,.webp', video: '.mp4,.m4v,.mov,.webm', model: '.glb' },  // yalnız <input accept> ipucu
  idb: { name: 'playground-varliklar', store: 'varliklar', version: 1 },
  protocol: { scheme: 'varlik', host: 'depo' },
  decoders: { dracoDir: 'decoders/draco' },                // BASE_URL'e göreli (public/ kopyası, git'te yok)
  gltfUriSchemes: ['data:', 'blob:'],                      // GLB içinden izinli URI; gerisi yükleme hatası
  placeholder: { color: '#5b6474', lineWidth: 0.01, aspect: 16 / 9 },  // dünya birimi; opaklık × ctx.opacity
  video: { startTimeoutMs: 8000 },                         // muted/loop/playsInline sabit (ADR-0020 §9)
  messages: { /* Türkçe; {limit} {name} {size} {kind} yer tutucuları: too-large, unsupported.<kind>, gltf-separate,
                 dimension, busy, io, missing, decode, missing-load */ },
},
ui: { …F6a, assets: { maxDropFiles: 8, progressMinBytes: 16_000_000 } },
```
Electron'a özgü adlar `electron/config.js` `assets: { dir: 'varliklar', tempDir: '.gecici' }` (T11b); sınırlar ve şema
`appConfig.assets`'ten okunur (ADR-0016 §2).

**S2 · Graph (T11a; T12b/T13a/T16 kullanır).**
- ParamSpec `{ type: 'asset', accept: 'image'|'video'|'model', label, group? }`; `default` yazılmaz, `paramDefaults` `''`
  verir; `bindable` yok sayılır. Değer şeması: `''` ya da `assets.idPattern`.
- `state = { version, meta, nodes, order, connections, assets }`; `assets: { [id]: { kind, name, mime, bytes } }`;
  `createEmptyState` `assets: {}`.
- Komut `{ type: 'asset.register', id, kind, name, mime, bytes }`: aynı kimlik varsa boş işlem (yama yok → geçmişe
  girmez). İçe aktarma akışı `asset.register` + `node.setParam` (ya da `node.add`) aynı `coalesceKey`
  (`asset:<nodeId|drop>:<oturum>`) → tek geri al adımı.
- Kural 9 hata kodları: `asset-unknown` (tabloda yok), `asset-kind` (`kind !== accept`); yol `nodes.<id>.params.<key>`
  (komut) / `nodes.N.params.<key>` (dosya).

**S3 · `platform.assets` (T11b; T13a/T16 kullanır).** ADR-0020 §2 yüzü + §0.3/1:
```
import(file, { accept, onProgress? }) → Promise<{ id, kind, name, mime, bytes }>   // ret: AssetError { code, message }
has(ids) → Promise<string[]> · url(id) → Promise<string|null> · release(id) → void
```
İçe aktarma ret kodları: `unsupported` · `too-large` · `dimension` · `busy` (oturum sınırı) · `io`. `studioHost` ekleri
(preload): `assetImportBegin({ kind, name, bytes }) → { session }`, `assetImportChunk(session, Uint8Array)`,
`assetImportEnd(session) → künye`, `assetImportAbort(session)`, `assetHas(ids)`. Kanallar ADR-0020 §2 adlarıyla.
Görsel boyut ölçümü (`createImageBitmap`, `maxDimension`) iki adaptörde de import'tan önce, adaptörün içinde.

**S4 · `ctx.assets` (T12a; T12b kullanır).** ADR-0020 §9 + düğüme bağlı sarmalayıcı:
```
ctx.assets.texture(id) → Promise<{ texture, width, height }>     // paylaşımlı, başvuru sayımlı, colorSpace SRGB
ctx.assets.video(id)   → Promise<{ texture, video, width, height }> // düğüm başına <video> (muted, loop, playsInline,
                                                                     //  crossOrigin 'anonymous'), oynatma başlatılmış
ctx.assets.gltf(id)    → Promise<{ scene, animations }>           // ayrıştırma önbellekli; klonun materyalleri düğüme
                                                                     //  özel, opaklığı ctx.opacity ile çarpılmış
ctx.assets.release(id) → void   // söz çözülmeden çağrılırsa sonuç gelince hemen bırakılır (sızıntı yok)
ctx.assets.placeholder({ width, height }) → Object3D   // çerçeve + çapraz, config.assets.placeholder, × ctx.opacity
ctx.assets.font(id)    // F6a, değişmez
```
Ret: `AssetError { code: 'missing'|'decode'|'too-large'|'unsupported', message }`. Sarmalayıcı her istekte düğümün
durumunu yazar; düğüm silinince kalan başvuruları kendisi bırakır. Operatör hızlı `src` değişiminde eski sözün sonucunu
yok sayar (kendi belirteci) ve eskisini `release` eder.

**S5 · Varlık durum görünümü (T12a üretir; T13a okur, T16 bağlar).**
`assetsView = { status(nodeId) → { state: 'loading'|'ok'|'missing'|'error', id, code?, message? } | null, revision }`.
`revision` her durum değişiminde artar; paneller `ui.tick`'te (config `ui.liveHz`) `revision`'a bakıp yeniden çizer
(F6a `signals` görünümü emsali). Değeri `''` olan düğüm için `null`; UI "boş"u parametre değerinden çıkarır.

**S6 · UI ve seçici sözleşmesi (T13a ↔ T13b ↔ T15b).**
- Inspector varlık satırı: satır `data-param=<anahtar>` + `data-asset-state=empty|loading|ok|missing|error`; sınıflar
  `.asset-row`, `.asset-row__name`, `.asset-row__meta` (boyut, DM Mono), `.asset-row--missing`, `.asset-row--error`;
  düğme "Dosya seç…" (`aria-label="<etiket>: dosya seç"`); gizli `input[type=file][data-asset-input=<anahtar>]`
  (`accept` config'ten); durum metni `role=status` ("Eksik: kumsal.jpg", hata mesajı); ilerleme `role=progressbar`
  (`aria-valuenow` 0–100, `.asset-progress`) yalnız `ui.assets.progressMinBytes` üstünde.
- Bırakma alanı: Kütüphane sekmesinin altında `role=region` `aria-label="Dosya bırakma alanı"`, `.drop-zone`,
  `.drop-zone--over`, `.drop-zone--busy`; içinde "Dosya seç…" düğmesi + `input[type=file][data-asset-drop-input]`
  (`multiple`). Başlık "Dosya bırak ya da seç", biçim satırı ".png .jpg .webp · .mp4 .webm · .glb".
- Outliner satırı: `data-asset-state=missing|error` + `.outliner-warn` ışığı (`warn` eksik, `danger` hata),
  `title`/`aria-description` = durum mesajı.
- `window.studio.assets.import(file, { accept })` ve `.status(nodeId)` (S5 ile aynı biçim).

**Düşme sırası (süre yetmezse):** bırakma alanında çoklu dosya (tek dosyaya iner) → ilerleme çubuğu (metin "%N" kalır)
→ Meshopt (Draco kalır; K23 Meshopt satırı F6c'ye) → model `spin`. **Düşmeyecek:** K21–K34, K36, K39–K41.

---

### T10b · Spike · `studio-dev` (opus) · 45 dk zaman kutusu
Amaç: ADR-0020 "Doğrulanacaklar"ın otomatik doğrulanabilenleri. Kod `studio/lab/varlik/` (kendi Electron ana betiği
`main.mjs` + sayfa; ffmpeg ile kendi geçici dosyalarını üretir; uygulamaya girmez). Her madde **geçti / geçmedi + ölçüm**.
- **S1 Protokol + video:** `registerSchemesAsPrivileged` (`varlik`, `{ standard, secure, supportFetchAPI, stream,
  corsEnabled }`) + `protocol.handle`; tek aralık `206` + `Content-Range` + `Accept-Ranges`. `<video crossOrigin=anonymous>`
  WebM (2 s): oynar (`currentTime` artar), 1,0 s'ye arama → `seeked` ≤ 500 ms, `loop` geri sarar; işleyici günlüğünde
  aralık istekleri. Hem `studio://app` benzeri sayfadan hem `http://localhost` sayfasından (dev kipi origin'i).
- **S2 CORS-temiz doku:** `TextureLoader` (`<img crossOrigin>`) ve `fetch` ile `varlik://` görseli WebGPU dokusuna
  (`copyExternalImageToTexture`) güvenlik hatası olmadan; geri okunan piksel beklenen renk ± 2/255. Origin başlığı
  geliyor mu, `Access-Control-Allow-Origin` ne olmalı (kayıt).
- **S3 CSP:** üretim CSP'si + `'wasm-unsafe-eval'` altında `DRACOLoader` blob Worker'ı wasm derler ve Draco GLB çözer;
  `MeshoptDecoder` çözer; `securitypolicyviolation` 0. **Negatif kontrol:** `'wasm-unsafe-eval'` olmadan ihlal olayı
  gelir (test gerçekten yakalıyor).
- **S4 H.264:** Electron 45'te `canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"')` ve gerçek oynatma; Playwright
  Chromium'da aynı sorgunun sonucu (kayıt; Chromium'da yok beklenir → E82 yalnız Electron).
- **S5 Test yolu:** Playwright `setInputFiles` Electron penceresinde `<input type=file>`'a dosya verir; sentetik `drop`
  (`DataTransfer` + `File`) olayı işlenir.
- **S6 IPC hızı:** 256 MB sentetik veri `invoke` ile 8 MB parçalar: MB/s ve bu sırada `invoke` ping p95 (ms). Sonuç
  K38 eşiğini belirler (eşik = ölçülen sürenin 2 katı, config'e).
- **S7 Doku sınırı:** bu Mac'te `adapter.limits.maxTextureDimension2D` (kayıt; RTX 5070 kullanıcı kontrolünde).
- **Yedekler (ADR-0020):** S1 geçmezse aralık için `net.fetch(pathToFileURL(dosya))`'ya devretme denenir (aynı spike'ta,
  +15 dk); o da geçmezse yalnız video için IPC → blob (sınır düşer) ve ADR-0020'ye not → **ana oturuma bildir, dalga 1
  durur, kullanıcıya sorulur**. S3 geçmezse Draco devre dışı (yalnız Meshopt + düz GLB), K23 Draco satırı düşer, ADR
  notu. S4 geçmezse MP4 yalnız "deneysel" (yer tutucu + `decode`), WebM önerilir.
- Çıktı: ≤ 15 satır rapor, her madde sonucu ve ölçümü.

### T10c · Fikstür araçları · `lib-scout` (sonnet) · 15 dk (T10b ile paralel)
- `@gltf-transform/cli`: güncel sürüm, lisans (MIT), `draco` ve `meshopt` komutlarının bayrakları; kullandığı
  kodlayıcılar (`draco3dgltf` Apache-2.0, `meshoptimizer` MIT). `npx -y @gltf-transform/cli@<tam sürüm>` yalnız
  `--regen`'de (package.json'a girmez).
- Yedek: `three/examples/jsm/libs/draco/draco_encoder.js` Node'da yüklenip yüklenmediği (yalnız bilgi).
- ffmpeg: VP8/VP9 WebM, H.264 baseline + AAC MP4 (`+faststart`), JPEG, WebP üretim komutları; anahtar kare aralığı
  bayrağı (arama için).
- Çıktı: CATALOG için satırlar (T18 yazar), T15a için komutlar.

### T15a · E2E altyapısı + fikstürler · `e2e-verifier` (sonnet) · 40 dk
- `scripts/make-asset-fixtures.mjs` (Node, ADR-0009; kabuk komutu yok):
  - **Üretilen** (`test/fixtures/generated/assets/`, gitignore, global-setup yoksa üretir, deterministik):
    `dort-renk.png` 256×128 (dört çeyrek: kırmızı, yeşil, mavi, beyaz; pngjs), `beyaz.png` 512×512, `genis.png`
    8193×2, `kutu.glb` (elle yazılmış GLB: küp, `baseColorFactor` beyaz + `emissiveFactor` düşük; bağımlılıksız),
    `dis-uri.glb` (buffer `uri: "http://example.invalid/x.bin"`), `v1.glb` (sürüm alanı 1), `sahte-svg.png` (SVG metni),
    `sahte.gif` (`GIF89a`), `avif.mp4` (`ftypavif` başlığı), `kutu.gltf` (JSON), `bozuk.mp4` (`ftypisom` + rastgele),
    `bozuk.png` (PNG imzası + çöp), `bozuk.glb` (glTF v2 başlığı + çöp), `eski-v1.studyo` (F6a biçimi: şekil + metin +
    bağlantı), `eksik-varlik.studyo` (v2; `dort-renk.png` kimliğine "kumsal.png" adıyla başvuran Görsel).
  - **Depoda** (`test/fixtures/assets/`, `--regen` ile ffmpeg + gltf-transform; normal koşuda okunur, üretilmez):
    `hareket.webm` (VP8, 320×180, 2 s, 30 fps, kayan beyaz çubuk + renk değişimi, her 15 karede anahtar kare),
    `hareket-720p.webm` (1280×720, 4 s, düşük bit hızı; K38), `hareket.mp4` (H.264 baseline + sessiz AAC,
    `+faststart`), `kare.jpg`, `kare.webp` (`dort-renk.png`'den), `kutu-draco.glb`, `kutu-meshopt.glb` (`kutu.glb`'den).
    Hedef toplam ≤ 1,5 MB. `KAYNAK.md`: komutlar, araç sürümleri, her dosyanın sha256'sı.
- `test/e2e/global-setup.js`: üretilen fikstürler yoksa üretir; depodaki fikstürler yoksa anlaşılır hata.
- `test/e2e/e2e.config.js` `assets` bölümü (eşikler §2'deki sayılar; testte sabit sayı yok), `localSchemes` + `varlik:`.
- `test/e2e/helpers/assets.js`: `importViaInspector(s, label, file)` (`setInputFiles`), `dropFiles(s, files)` (sentetik
  `DataTransfer`), `waitAssetState(s, nodeId, state)` (`window.studio.assets.status`), `videoInfo(s, nodeId)` (test
  kancası), `depotFiles(userData)` (Node fs, Electron), `sha256File(path)`, `rangeFetch(page, url, range)`.

### T11a-0 + T11a · Varlık çekirdeği + graph + proje v2 · `studio-dev` (opus) · 10 + 60 dk
- **T11a-0 (ilk 10 dk, diğerlerini açar):** S1'deki `src/config.js` değişiklikleri, `messages` metinleriyle birlikte.
- `src/core/assets/{sniff,validate,index}.js` (saf; three/DOM/platform yok): `sniff(bytes, signatures) → { kind, mime,
  ext } | null`; `checkId`, `sanitizeName(fileName)` (yalnız son yol bileşeni, `/` ve `\` ayırıcı, denetim karakterleri
  atılır, `nameMaxLength` kod noktasıyla kırpma, boşsa "adsız"), `limitFor(kind, { browser })`, `assetError(code,
  { kind, limit, name, size })` (config mesajları), `formatBytes` (Türkçe: "482 KB", "1,2 MB", "2 GB").
- Graph: `spec.js` (`asset` türü ve değer şeması), `schema.js` (`assets` dizisi `strictObject`: id deseni, kind kümesi,
  mime `signatures`'taki MIME'lerden biri, `bytes` pozitif tamsayı ≤ tür sınırı, ad uzunluğu, yinelenen kimlik hatası),
  `commands.js` (`asset.register`, `COMMAND_TYPES`), `rules.js` (kural 9; komutlar ve dosya yükleme aynı işlev),
  `model.js` (`STATE_KEYS` + `assets`, `createEmptyState`, `toFileObject`: başvurulan küme ADR-0020 §8, kimliğe göre
  sıralı, alan sırası `id, kind, name, mime, bytes`; `fromFileObject`, `validateState`), `store.js` (yükleme).
- `src/core/project/migrate.js`: `migrations[1] = (f) => ({ ...f, version: 2, assets: [] })`; `file.js`: başvurulmayan
  tablo girdisi yüklemede sessizce atılır; `dirty.js` parmak izi `assets`'i kapsar (kanonik metin üzerinden).
- `src/operators/{validate,types}.js`: `asset` türü (`accept` geçerli, `default` yazılmamış), JSDoc `AssetParam`.
- Bitiş: `npm test` yeşil; sürüm/`assets` yüzünden düzeltilen mevcut testler adlarıyla raporda.

### T11b · Platform + Electron + CSP + çözücüler · `studio-dev` (opus) · 80 dk (T10b sonucuna göre)
- `electron/lib/assets.js` (yalnız `node:*` + `src/config.js`): ikinci sniff kopyası (aynı `signatures` verisi), depo
  dizini (`Map<sha256, { file, mime, bytes }>`, açılışta tarama: yalnız `^[0-9a-f]{64}\.(png|jpg|webp|mp4|webm|glb)$`),
  `.gecici/` açılışta boşaltma, içe aktarma oturumları (`begin`/`chunk`/`end`/`abort`, artımlı sha256, beyan ve sayılan
  bayt denetimi, `rename` + `renameRetry`, tekilleştirme, `maxSessions`, pencere kapanışında `abort`). Fs ve saat
  enjekte edilebilir (Vitest).
- `electron/lib/assetProtocol.js`: `createAssetHandler({ index, originRules, mime })` → `async (request) => Response`
  (yalnız `GET`/`HEAD`, 405; host `depo` + 64 hex yol, değilse 404; tek aralık `bytes=a-b | a- | -n` → 206; geçersiz/
  karşılanamaz → 416 + `Content-Range: bytes */N`; çok aralık → 200 tam; `Accept-Ranges: bytes`; gövde
  `Readable.toWeb(createReadStream)`; `Access-Control-Allow-Origin` yalnız `isAppOrigin(Origin)` ise o origin +
  `Vary: Origin`). İstek nesnesinden yalnız `method`, `url`, `headers` okunur (Node'da düz nesneyle test edilir).
- `electron/main.js`: tek `registerSchemesAsPrivileged` çağrısında `studio` + `varlik` (`corsEnabled`, `stream`);
  `ses.protocol.handle('varlik', …)`; açılışta depo taraması; kapanışta oturumların iptali.
- `electron/lib/{ipc,ipcRules}.js` + `electron/config.js` + `preload.cjs`: beş kanal (sabit liste), origin denetimi,
  preload'da parça boyu (`chunkBytes`) ve kimlik deseni (`^[0-9a-f]{64}$`) denetimi; `webUtils` yok.
- `src/platform/electron.js` `assets`: parçalama (`file.slice().arrayBuffer()`), `onProgress`, hata → `abort`,
  `url(id)` → `varlik://depo/<id>` (yalnız `has` doğruysa; değilse `null`). `src/platform/assets-idb.js` +
  `browser.js` `assets`: IndexedDB (enjekte edilebilir), `crypto.subtle.digest`, `url` önbellekli `createObjectURL`,
  `release` → `revokeObjectURL`, proje yüklemesinde toplu bırakma (`releaseAll`, T16 çağırır). İki adaptör de
  `core/assets/sniff.js` ile tür denetler (Electron'da ana süreç yeniden denetler) ve görsel boyutunu ölçer.
- `vite.config.js`: ADR-0020 §4 CSP; çözücü kopyası eklentisi (§0.3/3). `scripts/copy-decoders.mjs`
  (`three/examples/jsm/libs/draco/gltf/{draco_wasm_wrapper.js,draco_decoder.wasm}` → `public/decoders/draco/`;
  `export function copyDecoders(root)`); `package.json` `predev`/`prebuild`; `.gitignore` `public/decoders/`.
- `test/unit/electron/hardening-electron.test.js`: `/unsafe-eval/` → `'unsafe-eval'` belirteci (tırnaklı) yasak.

### T12a · Render yükleyicileri · `operator-author` (opus) · 70 dk
- `src/core/render/assets.js`: S4 yükleyicileri; URL çözücü `resolveUrl(id)` ve `releaseUrl(id)` enjekte edilir
  (`createRenderer({ …, assets: { resolveUrl, releaseUrl } })`; çekirdek platformu içe aktarmaz). `TextureLoader`
  (`crossOrigin = 'anonymous'`, `SRGBColorSpace`), `VideoTexture` (SRGB; `<video>` `muted`, `loop`, `playsInline`,
  `crossOrigin`; `startTimeoutMs`), `GLTFLoader` + `DRACOLoader` (`setDecoderPath(<BASE_URL>/decoders/draco/)`,
  `setDecoderConfig({ type: 'wasm' })`) + `MeshoptDecoder`; `LoadingManager.setURLModifier` yalnız `gltfUriSchemes`.
  Başvuru sayımı (doku paylaşımlı, video düğüm başına, gltf ayrıştırma paylaşımlı + klon), `stats()` (`textures`,
  `videos`, `gltf`, `refs`), `videoInfo(nodeId)` (test kancası için). Hata eşleme: `url` null → `missing`, çözme/yükleme
  hatası → `decode`.
- **İlk 15 dk doğrulanacak:** GLTFLoader'ın ürettiği `MeshStandardMaterial` klonunda opaklığın `ctx.opacity` ile
  çarpılması (NodeMaterial'a çevirme gerekir mi: `node_modules/three` `.d.ts` ve `StandardNodeLibrary`); sonuç rapora.
- `src/core/render/placeholder.js`: çerçeve + çapraz (şerit geometri, `MeshBasicNodeMaterial`, `opacityNode =
  ctx.opacity`), `config.assets.placeholder`.
- `src/core/render/bridge.js`: düğüm başına `ctx.assets` sarmalayıcısı (durum kaydı S5, düğüm dispose'unda kalan
  başvuruların bırakılması); `index.js`: `assets` alanı + `assetsView` (S5) + `assets.stats/videoInfo` test kancası
  dalına (`__STUDIO_TEST_HOOKS__` korumalı).

### T12b · `image`, `video`, `model` operatörleri · `operator-author` (sonnet) · 60 dk
Sayılar `operators/<id>/config.js`; `thumb.svg`; `validateManifest` geçer; `dispose` tam; `order` text'ten sonra
(Kütüphane "Nesneler": Şekil, Çizgi, Metin, Görsel, Video, 3D model).
- **image (Görsel):** `src` (asset image, "Dosya", temel), `x` [-2, 2], `y` [-1, 1], `height` [0,05, 2] varsayılan 1
  (dünya birimi; genişlik = height × en-boy), `rotation` [-180, 180] °. Düzlem + `MeshBasicNodeMaterial` (`map`,
  `opacityNode = ctx.opacity.mul(texel.a)`, şeffaf). `src === ''` ya da hata → `placeholder({ width: height × aspect,
  height })`.
- **video (Video):** image'ın parametreleri + `speed` [0, 4] varsayılan 1 (`playbackRate`; 0 → duraklat, 0'dan çıkınca
  sürer; bağlanabilir). Her zaman sessiz ve döngüde.
- **model (3D model):** `src` (asset model), `x`, `y`, `size` [0,05, 2] (sınırlayıcı kutu yüksekliği → dünya; merkez
  düğüm konumunda), `rotX`, `rotY` [-180, 180] °, `spin` [-180, 180] °/s (`rotY`'ye eklenen birikim, `dt` ile),
  `light` [0, 4] varsayılan 1,5. Işık: düğüm grubunda `DirectionalLight` + `HemisphereLight` (zemine ışık yok).
  **İlk 15 dk doğrulanacak:** ışıkların yalnız bu modele kapsanması (`material.lightsNode`); olmazsa ışıklar sahne
  geneli kalır (diğer nesneler ışıksız materyal kullanır), R4.
- Ortak: `src` değişince yeni istek + eskisini `release`; geç gelen eski söz uygulanmaz (belirteç); `x/y/height`
  değişimi yeniden yükleme yapmaz.

### T13a · Inspector satırı + bırakma alanı + Outliner uyarısı · `studio-dev` (sonnet) · 70 dk
- `src/ui/assets-model.js` (saf): dosya → tür (ilk `sniffBytes` → `core/assets/sniff.js`), tür → operatör
  (`image|video|model`), coalesce anahtarı, satır metni (`Eksik: <ad>`, `<ad> · <boyut>`), ret mesajları, bırakma
  listesi kırpma (`maxDropFiles`).
- `src/ui/import.js` (DOM): `importInto({ nodeId, key, accept })` ve `importDrop(files)` →
  `platform.assets.import` → `asset.register` + `node.setParam` / `node.add` (aynı `coalesceKey`; bırakmada tüm dosyalar
  tek adım, sonuncusu seçilir; reddedilen dosya mesajla atlanır). `createImportController({ store, platform, selection,
  config })` T16'da bağlanır.
- `src/ui/controls/asset.js` + `controls/index.js` (`case 'asset'`): S6 satırı; `inspector.js` satırı kurar ve
  `assetsView`'u `ui.tick`'te okur. `library.js`: bırakma alanı (S6). `scene.js`: Outliner uyarı ışığı.

### T13b · Stiller · `designer` (sonnet) · 40 dk
`src/ui/styles/**`: `.asset-row*` (Param satırı ölçüleri, 40 px kontrol, ad Manrope, boyut DM Mono `muted`), eksik/hata
renkleri (`--warn`, `--danger` token), `.asset-progress` (8 px yol, `accent`), `.drop-zone*` (tasarımdaki kesik kenarlı
kutu, `over` hâlinde `accent-soft`, `busy`), `.outliner-warn` (StatusLight 8 px). Token dışı renk 0 (U-UI-6). Kontrol:
1440×900 ekran görüntüsü (Kütüphane sekmesi + Inspector'da eksik varlıklı Görsel), rapora yol.

### T16 · Entegrasyon · `studio-dev` (T11a sahibi, opus) · 40 dk
- `src/main.js`: `createRenderer` assets çözücüsü (`platform.assets.url/release`), `assetsView` → paneller, içe
  aktarma denetleyicisi, `window.studio.assets` (§0.3/4). **Yükleme uyarısı:** proje açma, Yeni sonrası değil, otomatik
  kayıt geri yükleme: başvurulan kimlikler → `platform.assets.has` → eksikler için tek `notify('warn', …)` (çok eksikte
  ilk ad + "ve N varlık daha"). Proje yüklemesinde tarayıcı `releaseAll`.
- `src/testHooks.js`: `test.assets = { stats(), video(nodeId) }`.

### T14 · Birim · `test-engineer` (sonnet) · 60 dk
§3 birim listesi. Dosyalar: `test/unit/core/assets-core.test.js`, `test/unit/core/project-v2.test.js`,
`test/unit/electron/assets-electron.test.js`, `test/unit/platform/assets-platform.test.js`,
`test/unit/render/assets-render.test.js`, `test/unit/operators-asset.test.js`, `test/unit/ui/assets-ui.test.js`,
`structure.test.js` / `deps.test.js` ekleri. Sahte IndexedDB ve sahte `studioHost` `test/unit/support/`'ta (yeni
bağımlılık yok).

### T15b · E2E senaryoları · `e2e-verifier` (sonnet) · 70 dk
§3 E72–E85. `test/e2e/assets.spec.js` (iki proje), `test/e2e/electron/assets.spec.js` (yalnız Electron). DOM üzerinden
kullanıcı yolu (`setInputFiles`, sentetik bırakma); okuma `window.studio.test` / `window.studio.assets`. Electron geri al
`ui.undo()`. `studioHost` anahtar listesi beklentisi güncellenir. Tam koşu bir kez; süre raporda.

### T17 · İnceleme · `reviewer` · yalnız diff. Odak: protokol işleyicisi (yol, aralık, origin), IPC oturumları, CSP, sızıntı.

### T18 · Belgeler · ana oturum · 15 dk
THIRD_PARTY (Draco Apache-2.0, meshoptimizer MIT, fikstür araçları yalnız üretimde), CATALOG (T10c, T10b sonuçları),
ARCHITECTURE "Güncel durum" (`core/assets`, `varlik://`), `operators/README.md` (`asset` türü, `ctx.assets`), `/new-operator`
(varlıklı operatör kalıbı), `/test-studio` (fikstürler, `--regen`), ROADMAP, F6b raporu, `F6b-devir.md` silinir.

---

## 2. Kabul kriterleri (F6b; F6a K1–K20'nin devamı)

Piksel ölçümleri projektör çıktısında (sanal 1920×1080), Chromium + Electron, aksi yazılmadıkça. Eşikler
`e2e.config.js` `assets`'te.

| # | Kriter (ölçülebilir) | Test |
|---|---|---|
| K21 | **ROADMAP ekle → görünür (Görsel):** Kütüphane'den Görsel ekle → ≤ 2 karede yer tutucu (çerçeve + çapraz) düğüm kutusunda lit (luma > 32) ≥ 1 piksel/kenar, kutunun içi (çerçeveden 10 px içerisi, çapraz hariç) 0; "Dosya seç…" ile `dort-renk.png` → içe aktarma çözüldükten sonra ≤ 3 karede dört çeyreğin merkez pikselleri beklenen renk ± 8/255 (sRGB); düğüm kutusu dışında 4 köşe yaması 0 | E72 |
| K22 | **Video görünür ve oynar:** `hareket.webm` → ≤ `assets.video.visibleMs` (1500) içinde kutuda lit ≥ %20; 200 ms arayla iki kare ortalama mutlak fark ≥ 2/255; 3 s boyunca `currentTime` en az bir kez azalır (döngü) ve kare sayacı artar; Hız 2 → `currentTime` ilerleme hızı 2,0 ± 0,2; Hız 0 → 500 ms'de iki kare farkı ≤ 1/255 | E74 |
| K23 | **3D model görünür:** `kutu.glb`, `kutu-draco.glb`, `kutu-meshopt.glb` her biri → `ok` ≤ 3 s, beklenen kutuda lit oranı ≥ %30, ortalama luma ≥ 0,05 (ışıklı); fikstürlerin `extensionsUsed`'ı `KHR_draco_mesh_compression` / `EXT_meshopt_compression` içerir (gerçekten sıkıştırılmış) | E75 |
| K24 | **ROADMAP Inspector → çıktı:** üç türde "Konum X" ArrowRight ×50 → lit ağırlık merkezi +270 ± 3 px; Görsel "Yükseklik" 1 → 0,5 → lit kutu yüksekliği × 0,5 ± %3; Model "Dönüş Y" +90° → kutu içi piksel farkı ortalaması ≥ 4/255; Video Hız (K22) | E73, E74, E75 |
| K25 | **ROADMAP undo:** içe aktarma (register + setParam) **tek** geri al adımı: geri al → yer tutucu geri gelir, `state.assets`'te girdi yok, `history` 1 adım geri; yinele → görsel geri ve pikseller önceki kareyle fark ≤ 2/255; Inspector değişiklikleri geri alınınca kare farkı ≤ 2/255; Kütüphane'den eklemenin geri alınması nesneyi çıktıdan kaldırır | E73, E74, E75, U-ASSET-6 |
| K26 | **Kaydet → aç başvuru eşitliği:** Görsel + Video + Model + Şekil kaydet → Yeni → Aç: kanonik bayt eşit, `assets` 3 girdi kimliğe göre sıralı ve alanları eşit; yeniden içe aktarmadan üç düğüm `ok`, Görsel pikselleri kayıt öncesiyle fark ≤ 2/255. Electron'da uygulama kapatılıp aynı `userData` ile açılınca otomatik kayıttan aynı sonuç | E76, E81, U-FILE-v2-1, -5 |
| K27 | **v1 → v2:** `eski-v1.studyo` açılır, uyarı 0, `migratedFrom === 1`, düğümler ve bağlantı aynı; kaydedilen metinde `"version": 2` ve `"assets": []`; `version: 3` dosyası "daha yeni bir sürümle kaydedilmiş" ile reddedilir; F5/F6a birim fikstürlerinin tümü açılır | E77, U-FILE-v2-4 |
| K28 | **Eksik varlık:** `eksik-varlik.studyo` → proje yüklenir, `notify('warn')` **tam bir kez**, metin `Eksik varlık: kumsal.png (<boyut>)`; düğümde yer tutucu (K21 ölçütü); Outliner satırı `data-asset-state="missing"`; Inspector "Eksik: kumsal.png" + "Dosya seç…"; aynı içerikli dosya içe aktarılınca ≤ 3 karede görsel pikselleri, `history` uzunluğu değişmez (register boş işlem, değer aynı); kaydedilen dosyada künye korunur | E78 |
| K29 | **Ret:** `sahte-svg.png`, `sahte.gif`, `avif.mp4` (Video'ya), `kutu.gltf`, `v1.glb`, `genis.png` (8193 px), tür sınırını aşan boyut (Görsel'e 65 MB sentetik PNG başlıklı `File`), yanlış tür (Görsel satırına GLB) → her biri config'teki Türkçe, türe özgü mesaj (`kutu.gltf` → "GLB olarak dışa aktarın"); store durumu ve `history` değişmez; Electron'da depoya dosya eklenmez, `.gecici/` boş | E79, U-ASSET-1, -2, U-EL-ASSET-1 |
| K30 | **Bozuk içerik:** imzası geçerli ama çözülemeyen `bozuk.png`, `bozuk.mp4`, `bozuk.glb`, `dis-uri.glb` → içe aktarılır, durum `error` (`decode`), yer tutucu çizilir, Outliner `data-asset-state="error"`, konsol hatası 0 (`warn` izinli), sahnedeki Şekil'in pikselleri değişmez (fark ≤ 2/255); `dis-uri.glb` için dış istek 0 | E79, U-ASSET-RENDER-1 |
| K31 | **Çevrimdışı:** K21–K28 akışlarında dış origin isteği 0 (izinli: `studio:`, `varlik:`, `localhost`, `blob:`, `data:`); Draco çözücüsü `decoders/draco/` altından yerel; `dist/decoders/draco/` derlemede var | E80, U-DEP-12 |
| K32 | **CSP (Electron üretim kipi, `studio://app`):** `dort-renk.png`, `hareket.webm`, `kutu-draco.glb`, `kutu-meshopt.glb` DOM'dan içe aktarılır, `window.studio.assets.status` dördünde `ok`; `securitypolicyviolation` olayı 0, konsol hatası 0. CSP metni: `'wasm-unsafe-eval'` var, `'unsafe-eval'` belirteci yok, `img-src`/`media-src`/`connect-src` `varlik:` içerir, `https?:` ve `*` yok | E80, U-EL-ASSET-5 |
| K33 | **Depo + protokol (Electron):** içe aktarma sonrası `userData/varliklar/<sha256>.<ext>` var, adı dosyanın sha256'sı; aynı dosya ikinci kez → depo dosya sayısı ve `history` değişmez; `.gecici/` boş; `Range: bytes=100-199` → 206, `Content-Range: bytes 100-199/<N>`, 100 bayt ve dosyayla eşit; `HEAD` gövdesiz; `POST` → 405; 63 hane, büyük harf, `..` içeren yol → 404; `Access-Control-Allow-Origin` = sayfa origin'i | E81, U-EL-ASSET-1..3 |
| K34 | **IPC güvenliği:** beş yeni kanal sabit listede, preload ile birebir; her işleyici uygulama dışı göndereni reddeder; `assetImportBegin` beyan > tür sınırı → `too-large`; parça > `chunkBytes` → preload reddi; 3. eşzamanlı oturum → `busy`; yanıtlarda yol yok (`/` ya da `\` içeren alan yok), preload `webUtils` kullanmaz | E81, U-EL-ASSET-4 |
| K35 | **H.264 (Electron):** `hareket.mp4` oynar (K22 hareket ve döngü ölçütleri), 1,0 s'ye arama → `seeked` ≤ 500 ms. Chromium projesinde `canPlayType` boşsa düğüm `error` (`decode`) + yer tutucu (beklenen) | E82 |
| K36 | **Yüz koruma + siyah zemin:** yüz elipsini örten `beyaz.png` Görsel, parlak video karesi ve Model → yüz/gövde oranı ≤ 0,20; varlıklı düğümler silinince projektör + önizleme tüm pikseller 0; yer tutucu kutu dışına taşmaz (4 köşe 0) | E83 |
| K37 | **Bırakma alanı:** PNG + WebM + GLB birlikte bırakılınca sırayla Görsel, Video, 3D model düğümleri eklenir, sonuncusu seçili, üçü ≤ 3 s'de `ok`; **tek** geri al üç düğümü ve üç tablo girdisini kaldırır; desteklenmeyen dosya (GIF) mesajla atlanır, diğerleri eklenir; `maxDropFiles` üstü kırpılır + mesaj | E84, U-UI-ASSET-1..2 |
| K38 | **Bütçe:** F6a 20 nesne sahnesi + `hareket-720p.webm` Video + `kutu-draco.glb` Model + Görsel: Electron FPS ≥ 0,9 × tazeleme, UI saati p95 ≤ 1,5 ms; Electron'da 128 MB içe aktarma ≤ `assets.import128Ms` (T10b ölçümü × 2) ve bu sırada `studioHost.notify` gidiş-dönüş p95 ≤ 100 ms | E85 |
| K39 | **Kaynak yönetimi:** aynı görsel iki düğümde tek doku (`stats().textures === 1`, `refs === 2`); düğümler silinince / `src` `''` yapılınca / proje yüklenince `textures`, `videos`, `gltf`, `refs` 0'a iner ve video öğeleri durur; hızlı `src` A → B değişiminde geç çözülen A uygulanmaz ve bırakılır; tarayıcıda proje yüklemesinde blob URL'ler bırakılır | U-ASSET-RENDER-2..3, U-OBJ-8, U-ASSET-PLAT-1, E76 |
| K40 | **Katmanlar ve sözleşme:** `core/assets/**` saf (three, DOM, `platform/`, `ui/`, `node:*` yok); `GLTFLoader`, `DRACOLoader`, `MeshoptDecoder`, `VideoTexture` yalnız `core/render/assets.js`'te; `image/video/model` operatörleri URL üretmez ve `platform/` içe aktarmaz; `electron/lib/{assets,assetProtocol}.js` yalnız `node:*` + `src/config.js`; iki sniff eşleştiricisi aynı fikstür kümesinde (≥ 20 örnek) aynı sonucu verir; `asset` ParamSpec `validateManifest`'te; yeni çalışma zamanı bağımlılığı 0, `three` tek kopya | U-STR-7..9, U-ASSET-3, U-OBJ-7, U-DEP-12 |
| K41 | **Regresyon:** mevcut birim (605 + perf 1) ve e2e (98) yeşil; sözleşme değişikliğiyle düzeltilen ya da taşınan testler **adlarıyla** raporda; kasıtlı atlananlar F6a ile aynı | tüm koşu |

**Kullanıcı kontrolü (otomatik test edilemez):** Windows Electron'da H.264/AAC MP4 oynatımı; RTX 5070'te
`maxTextureDimension2D` (8192'den büyükse config yükseltilebilir) ve video + model bütçesi; Windows'ta
`userData/varliklar/` `rename` (antivirüs `EPERM`) ve gerçek 1–2 GB video içe aktarma süresi; Finder/Explorer'dan gerçek
sürükle-bırak (e2e sentetik olay kullanır); gerçek projektörde görsel/video netliği ve renk; model ışığının beğenisi;
varlık satırı ve bırakma alanının tasarım dili uyumu; Mac'te hazırlanıp Windows'ta açılan projede eksik varlık uyarısı
ve yeniden içe aktarınca kendiliğinden çözülme.

## 3. Test planı

**Birim (`test-engineer`, Vitest, Node):**
- U-ASSET-1 `sniff`: altı biçimin olumlu örnekleri; SVG, GIF, AVIF/HEIC `ftyp` markaları, RIFF WAVE/AVI, GLB sürüm 1,
  `.gltf` JSON, boş ve 3 baytlık girdi → `null`.
- U-ASSET-2 `validate`: kimlik deseni; `sanitizeName` (yol bileşenleri, denetim karakterleri, 120 kod noktası, emoji
  kırpma, boş ad); tür sınırları (tarayıcı video 256 MB); `formatBytes` Türkçe; mesaj metinleri config'ten.
- U-ASSET-3 iki eşleştirici eşitliği: `core/assets/sniff.js` ve `electron/lib/assets.js` aynı ≥ 20 örnekte aynı sonuç;
  ikisi de `config.assets.signatures`'ı okur (kopya tablo yok, statik tarama).
- U-ASSET-4 ParamSpec `asset`: değer şeması (`''`, 64 hex, büyük harf/63 hane ret), varsayılan `''`, `validateManifest`
  (`accept` kümesi, `default` yazılmışsa hata), `bindable` yok sayılır.
- U-ASSET-5 `asset.register`: ekler; aynı kimlik boş işlem (`history` uzunluğu ve ad değişmez); alan doğrulaması.
- U-ASSET-6 kural 9: tabloda olmayan kimlik / yanlış tür → `asset-unknown` / `asset-kind`; `''` geçerli; `node.add`
  params'ta da; register + setParam aynı `coalesceKey` → tek geçmiş adımı, geri al ikisini de kaldırır.
- U-ASSET-7 `connection.add` → `asset` parametresine ret.
- U-FILE-v2-1 yazım: `assets` hep yazılır (boşsa `[]`), kimliğe göre sıralı, alan sırası sabit, yalnız başvurulanlar;
  aynı durum aynı bayt.
- U-FILE-v2-2 başvurulan küme eksik operatörlü düğümün metin değerlerini kapsar.
- U-FILE-v2-3 okuma: şema hataları (id, kind, mime, `bytes` tamsayı/sınır, ad, yinelenen kimlik); bilinen operatörün
  tabloda olmayan değeri → hata yolu `nodes.N.params.src`; başvurulmayan girdi sessizce atılır.
- U-FILE-v2-4 taşıma: `migrations[1]` saf (girdi değişmez), `migratedFrom 1`, sürüm 3 ret; F5/F6a fikstürleri açılır.
- U-FILE-v2-5 gidiş-dönüş: v2 → parse → serialize bayt eşit; `dirty` parmak izi.
- U-FILE-v2-6 `store.load`/`validateState`: `assets` anahtarı zorunlu, bilinmeyen kök anahtar hâlâ ret.
- U-EL-ASSET-1 oturumlar (geçici dizin, gerçek fs): begin beyan sınırı; chunk sayılan > beyan → iptal + geçici silinir;
  end imza/`accept` uyuşmazlığı → hata + geçici silinir; başarı → `<sha>.<ext>`, sha256 `node:crypto` tüm dosyayla eşit;
  tekilleştirme; `abort`; açılışta `.gecici/` boşalır; `rename` iki kez `EPERM` sonra başarı (sahte fs); `maxSessions`.
- U-EL-ASSET-2 dizin taraması: yalnız `<64 hex>.<izinli uzantı>`; diğer dosyalar yok sayılır.
- U-EL-ASSET-3 protokol işleyicisi: 200 tam + başlıklar; `a-b`, `a-`, `-n` → 206; karşılanamaz → 416; çok aralık →
  200; `HEAD`; `POST` → 405; yol geçişi / host ≠ `depo` / bilinmeyen kimlik → 404; ACAO yalnız uygulama origin'inde.
- U-EL-ASSET-4 IPC: kanal sabitleri `electron/config.js` = `preload.cjs` (statik); yabancı gönderen reddi; preload parça
  ve kimlik denetimi (statik tarama); `webUtils` yok.
- U-EL-ASSET-5 CSP: `'wasm-unsafe-eval'` var, `'unsafe-eval'` belirteci yok, `varlik:` üç yönergede, `https?:`/`*` yok;
  `registerSchemesAsPrivileged` `varlik`'i `corsEnabled` + `stream` ile kaydeder (statik).
- U-ASSET-PLAT-1 tarayıcı adaptörü (sahte IDB, sahte `subtle`, sahte `URL`): içe aktar → kayıt; `has`; `url` önbellek;
  `release`/`releaseAll` → `revokeObjectURL`; tarayıcı video sınırı; boyut ölçümü reddi.
- U-ASSET-PLAT-2 Electron adaptörü (sahte `studioHost`): parça sayısı = ⌈boyut / chunkBytes⌉, `onProgress` artan,
  hata → `abort`; `url` → `varlik://depo/<id>`; eksikse `null`.
- U-ASSET-RENDER-1 `render/assets.js` (enjekte yükleyiciler): `missing`/`decode` eşlemesi; URL değiştirici `http:`/
  `file:` reddi; Draco yolu göreli.
- U-ASSET-RENDER-2 başvuru sayımı: paylaşımlı doku, son `release` dispose eder; çözülmeden `release` → sonuç bırakılır.
- U-ASSET-RENDER-3 düğüm sarmalayıcısı: durum geçişleri (`loading → ok|missing|error`), `revision` artışı, düğüm
  dispose'unda kalan başvurular bırakılır.
- U-OBJ-7 `image/video/model` manifestleri geçerli; config aralıkları; `order`.
- U-OBJ-8 `src` değişimi (sahte `ctx.assets`): eski `release`, geç gelen söz yok sayılır, `''` → yer tutucu; `dispose`.
- U-OBJ-9 video `speed` 0 → duraklat / geri al → sürer; model `spin` birikimi `dt` ile.
- U-UI-ASSET-1 `assets-model`: tür → operatör, coalesce anahtarı, satır metinleri, `maxDropFiles` kırpma.
- U-UI-ASSET-2 içe aktarma akışı (sahte store + platform): başarı tek adım; ret durumu değiştirmez; bırakmada karışık
  başarı/ret.
- U-UI-ASSET-3 Inspector `asset` kontrolü `controls/index.js`'te; `data-asset-state` eşlemesi.
- U-STR-7..9: `core/assets` saflığı; yükleyici sınıflarının yalnız `core/render/assets.js`'te olması; `electron/lib`
  yeni dosyalarının içe aktarma sınırı.
- U-DEP-12: yeni `dependencies` yok; `three` tek kopya; `public/decoders/` gitignore'da; `copy-decoders` kaynak
  dosyaları kurulu three'de var.
- U-ASSET-FIX-1: üretilen fikstürler deterministik (iki üretimde aynı sha256); depodaki fikstürlerin sha256'sı
  `KAYNAK.md`'dekiyle eşit.

**E2E (`e2e-verifier`; Chromium + Electron, aksi belirtilmedikçe):**
E72 Görsel ekle → yer tutucu → dosya seç → görünür · E73 Görsel Inspector (konum, yükseklik) + geri al/yinele ·
E74 Video (görünür, hareket, döngü, hız, geri al) · E75 Model (düz, Draco, Meshopt; dönüş; geri al) · E76 kaydet → aç
başvuru eşitliği + kaynak sayaçları · E77 v1 → v2 · E78 eksik varlık (uyarı, yer tutucu, Outliner, Inspector, yeniden
içe aktarınca çözülme) · E79 ret ve bozuk içerik · E80 ağ isteği 0 (iki proje) + üretim kipi CSP (yalnız Electron,
`mode: 'production'`, yalnız `window.studio.assets`) · E81 Electron depo, protokol (aralık, 405, 404, ACAO), IPC
reddi, yeniden başlatmada kalıcılık · E82 H.264 MP4 (yalnız Electron) · E83 yüz koruma + siyah zemin varlıklarla ·
E84 bırakma alanı · E85 bütçe + 128 MB içe aktarma (yalnız Electron).
Zorunlu kontroller her koşuda: konsol hatası 0, gerçek WebGPU (`assertRealWebGPU`). Electron geri al `ui.undo()`.

**Fikstürler:** PNG, düz GLB, sahte ve bozuk dosyalar, proje dosyaları script'le üretilir (gitignore). WebM, MP4, JPEG,
WebP, Draco/Meshopt GLB Node'da bağımlılıksız üretilemez (kodlayıcı gerekir); ffmpeg ve gltf-transform ile **bir kez**
üretilip `test/fixtures/assets/` altında git'e konur (≤ 1,5 MB, `KAYNAK.md`'de komut + sha256). Emsal: MSDF atlas PNG'leri
ve TTF dosyaları zaten depoda. MediaRecorder WebM'i (F4 lab yolu) süre/indeks taşımadığı için arama ve döngü testine
uygun değil; tarayıcıda H.264 kodlayıcı yok. Windows'ta e2e koşusu ffmpeg gerektirmez.

**Otomatik test edilemeyenler:** §2 "Kullanıcı kontrolü" listesi; paketli `.app`/exe'de `varlik://` ve Draco (yalnız
elle: `npm run paketle` → aç → GLB içe aktar).

## 4. Kütüphane kararları (ADR-0012)

| Yetenek | Karar | Gerekçe / deneme |
|---|---|---|
| Görsel, video, GLB yükleme | three 0.181 dahili `TextureLoader`, `VideoTexture`, `GLTFLoader` | F4 `lab/nesneler`'de WebGPU'da çalıştı (CATALOG); yeni bağımlılık yok |
| Draco, Meshopt çözme | three paketindeki `libs/draco/gltf/` + `libs/meshopt_decoder.module.js` | ADR-0020 §5; sürüm eşleşmesi kendiliğinden; T10b S3 CSP altında dener |
| İçerik imzası, sha256 | sıfırdan (≈ 40 satır tablo eşleştirici), `node:crypto` / `crypto.subtle` | `file-type` vb. paketler gereğinden geniş ve ESM/Node ayrımı getirir; tablo config'te veri (ADR-0020 §1) |
| IndexedDB | sıfırdan ince sarmalayıcı (`idb` paketi değil) | tek depo, dört işlem; yeni bağımlılık değmez |
| Aralıklı yanıt | sıfırdan (`node:fs` akışı) | tek aralık yeterli; T10b S1 doğrular |
| Fikstür üretimi | dev araç: ffmpeg (sistem), `@gltf-transform/cli` (`npx`, yalnız `--regen`), `pngjs` 7.0.0 (zaten dev) | package.json'a ekleme yok; T10c sürüm ve lisansı doğrular, CATALOG'a T18 |
| Sahte IndexedDB (birim) | test destek dosyası (`fake-indexeddb` değil) | adaptör IDB'yi enjekte alır; gerçek IDB e2e'de |

`lab/` denemesi: T10b spike'ı (`studio/lab/varlik/`). Ayrı kütüphane denemesi yok.

## 5. Riskler

- **R1 Özel şemada video aralığı / CORS** (ADR-0020 yedekleri T10b'de); en kötü durumda video IPC → blob ve video sınırı
  düşer: kullanıcı onayı gerekir (dalga 1 durur).
- **R2 Draco blob Worker CSP'yi devralmazsa** `worker-src`/`script-src` ayarı ya da Draco'suz devam (K23 Draco satırı).
- **R3 GLTF materyal opaklığı:** `MeshStandardMaterial` klonunda `opacityNode` yoksa NodeMaterial'a çevirme gerekir
  (T12a ilk 15 dk); çevirmede doku/normal haritası kaybı olursa yalnız `opacity` uniform'u × `ctx.opacity` değeri her
  karede yazılır (yedek).
- **R4 Model ışığı kapsamı:** `lightsNode` ile düğüme kapsanamazsa ışıklar sahne geneli; birden çok modelde ışık toplanır
  (config'te düşük varsayılan; kullanıcı kontrolü).
- **R5 IndexedDB kotası** (tarayıcı, büyük video): yalnız geliştirme; 256 MB sınırı ve anlaşılır `io` mesajı.
- **R6 Paralel dört agent ve sözleşme kayması:** §1.2 S1–S6 sabit; değişiklik ana oturumdan.
- **R7 Electron e2e'de `setInputFiles`/sentetik bırakma** çalışmazsa (T10b S5) e2e `window.studio.assets.import` +
  `node.setParam` ile yürür, DOM yolu kullanıcı kontrolüne kalır.
- **R8 Sürüm 2 geçişi mevcut testleri düşürür** (sabit `version: 1` beklentileri: `project-core`, `autosave-platform`,
  `layout`, `safety` testleri); T11a düzeltir ve adlarıyla raporlar.

## 6. Kullanıcıya açık sorular

1. **İkili fikstürlerin git'e konması:** `test/fixtures/assets/` altında ≤ 1,5 MB (WebM, MP4, JPEG, WebP, Draco/Meshopt
   GLB), `--regen` yalnız ffmpeg + `npx @gltf-transform/cli` ile. Öneri: evet (atlas PNG/TTF emsali; Windows'ta e2e
   araç gerektirmez). Hayır denirse bu dosyalar global-setup'ta ffmpeg ile üretilir ve ffmpeg yoksa ilgili testler
   atlanır (E74, E75 Draco/Meshopt, E82, E85).

## 7. Süre tahmini

Dalga 0 ~45 dk (spike, paralel fikstür) · dalga 1 ~90 dk (T11b en uzun) · T16 ~40 dk · dalga 2 ~70 dk · kapı koşusu
(birim + e2e ikisi, ~10 dk) + düzeltme ~60 dk · inceleme + belgeler ~30 dk. **Toplam ~5,5 saat.** T10b yedeğe düşerse
+30–60 dk (ve olası kullanıcı sorusu).
