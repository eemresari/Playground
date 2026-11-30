# F3 planı: Çalışma ortamı kanıtı → ADR-0002 kararı

- **Dal:** `faz/03-electron-kanit` (main'den)
- **Dayandığı kararlar:** ADR-0002 (**Önerildi**; F3 onun kanıt fazı, ROADMAP'te onaylı kapsam), ADR-0005 (three
  0.181.x), ADR-0006 (siyah zemin, yüz koruma, çevrimdışı, sayılar config'te), ADR-0007 (kumanda: stüdyonun sunduğu
  web sayfası + WebSocket), ADR-0009 (macOS + Windows, Node script'leri), ADR-0010 (faz kapısı), ADR-0011 (tasarım),
  ADR-0012 (kütüphane adayları), ADR-0013 (test altyapısı; F3'te `test:e2e:electron`), **ADR-0014 (Kabul, bu
  planla açıldı: paketleme)**.
- **Hedef (ROADMAP):** Electron kabuğu mevcut app'i açar (WebGPU, kamera, MediaPipe, ikinci ekranda projektör
  penceresi); yerel WebSocket sunucusu + telefonda "merhaba" sayfası (QR); HTML Kaynak denemesi (WebGL → WebGPU
  texture, kare başı kopyalama ms); bir Shadertoy shader'ı TSL'e çevrilir; aynı e2e testleri Electron'da koşar.
  **Kabul:** ölçümler raporda, kullanıcı Windows'ta tek komutla dener, ADR-0002 Kabul.

## Kullanıcının göreceği (özet)

F3 sonunda stüdyo **normal bir masaüstü uygulaması gibi** açılır:
- **Tek komut:** `cd app` → `npm run studio`. Tarayıcı açılmaz; "Projeksiyon Stüdyosu" penceresi açılır.
  İlk kurulumda bir kez: `npm install` ve `npm run fetch-models` (internet bir kez, sonra çevrimdışı).
- **Projektör ikinci ekranda:** İkinci ekran (projektör) bağlıysa projektör penceresi açılışta kendiliğinden o ekranda,
  çerçevesiz ve saf siyah zeminle açılır. Tek ekranda menüden ("Projektör penceresi") 1280×720 pencere olarak açılır.
- **Telefon:** Menüden "Telefon kumandası" → QR penceresi. Telefon kamerasıyla QR okunur, telefonda sayfa açılır,
  "Merhaba" düğmesi stüdyoda görünür, telefonda gidiş-dönüş süresi (ms) yazar.
- **Çift tıkla açılış** (Windows'ta exe) paketleme ister: ADR-0014 Kabul, T8 F3'te yapılır. F3'ün "tek komut"
  kabulü `npm run studio` ile karşılanır.
- Bilinen kanıt sınırları: paketlenmemiş Electron'da macOS menü çubuğunda ve Dock'ta uygulama adı/ikonu "Electron"
  görünebilir (paketleme düzeltir); kamera izni macOS'ta ilk açılışta "Electron" adına sorulur.

---

## 0. Mevcut durum (okunarak tespit edildi)

| Konu | Bulgu | Kaynak |
|---|---|---|
| Projektör penceresi | Kontrol penceresindeki "Çıktı penceresi" düğmesi (`title="Projektör penceresini aç"`) `window.open('./output.html', 'gommage-output', 'popup,…')` açar; motor **kontrol penceresinde** çalışır, popup'ın `#out` canvas'ına `CanvasTarget` ile çizer (aynı origin, doğrudan DOM erişimi). `getScreenDetails` varsa ekran seçimi UI'dan. | `engine/outputWindow.js`, `public/output.html`, `ui/app.js:91`, `config.output.windowName = 'gommage-output'` |
| Electron'da popup | Electron'da `window.open` kabuğun `webContents.setWindowOpenHandler`'ına düşer; `overrideBrowserWindowOptions` ile konum/çerçeve/zemin rengi verilebilir. Aynı origin popup'ın opener'la DOM paylaşması ve popup canvas'ına WebGPU ile çizim Electron'da **doğrulanacak** (R1). | Electron API (T1 spike) |
| Arka plan kısıtlaması | Motor kontrol penceresinin `requestAnimationFrame`'inde döner. Kontrol penceresi küçültülür/örtülürse Chromium rAF'ı durdurabilir → projektör donar. Playwright Electron'a `--disable-backgrounding-occluded-windows`, `--disable-renderer-backgrounding` ekliyor, yani e2e bu riski **gizleyebilir** (K9 kullanıcı kontrolü de). | `node_modules/playwright-core/lib/server/electron/loader.js` |
| Test API | `window.gommage` yalnız `import.meta.env.DEV` (Vite dev server). Üretim (build) modunda e2e motoru göremez → üretim modu için iki satırlık durum işareti gerekiyor (T1, §6). | `src/main.js` |
| testmask | `?testmask=1` segmentasyonu ve yüz takibini **hiç çalıştırmaz**. MediaPipe'ın Electron'da çalıştığını kanıtlamak için testmask'siz, sahte kameralı koşu gerekir (`stats.segFps`, `stats.segMs`). | `engine.js` `#segmentFrame` |
| Playwright Electron | `_electron.launch` deneysel; Electron **v21+** destekli; `EnableNodeCliInspectArguments` fuse'u kapalıysa başlatamaz. Loader Chromium anahtarlarını `app.commandLine.appendSwitch` ile ekler (`--force-color-profile=srgb`, `--enable-unsafe-swiftshader` dahil). | Playwright 1.65.1 `types.d.ts` ("Supported Electron versions", "Known issues"), `loader.js` |
| e2e fixture | `helpers/studio.js` `browser` fixture'ına bağlı, `browser.newContext({ permissions })` + `addInitScript` (seed, sahne) + `page.goto`. Yorum: "F3'te Electron'a takılırken yalnız `open()` değişir". | `test/e2e/helpers/studio.js` |
| Piksel ölçeği | F2 baseline'ları headless Chromium'da (DPR 1, popup 1280×720). Electron headed çalışır; Retina'da DPR 2 olur → e2e'de `--force-device-scale-factor=1` ve projektör penceresi 1280×720 (e2e config). | F2 notları |
| Efekt ışık yolu | Efekt `light` düğümü gövde quad'ına toplamsal eklenir; zemin siyah kalsın diye `ctx.nodes.mask` ile çarpılmalı. Yüz kısması platformda. `screenUV` `three/tsl`'te var (0.181.2). | `effects/_template`, `effects/types.js`, `three/src/Three.TSL.js:480` |
| Canvas → WebGPU | three 0.181 WebGPU backend `HTMLCanvasElement` kaynağını `device.queue.copyExternalImageToTexture` ile yükler (`CanvasTexture` + `needsUpdate`). GPU zaman damgası: backend `trackTimestamp` yalnız `timestamp-query` özelliği varsa açılır; `renderer.resolveTimestampsAsync()` var. | `three/src/renderers/webgpu/utils/WebGPUTextureUtils.js:773`, `WebGPUBackend.js:220`, `common/Renderer.js:2567` |
| Bağımlılık sabitleme | `package-lock.json` gitignore'da → yeni bağımlılıklar `--save-exact` ile tam sürüm. `"type": "module"`. | `app/.gitignore`, `app/package.json` |
| Başlatıcı | `app/baslat.bat` (yalnız Windows, dev server + tarayıcı). F3'te dokunulmaz; ADR-0009 gereği F5'te Node script'iyle değişir. | `app/baslat.bat` |
| npm sürümleri | 2026-12-01'de `npm view`: electron 45.5.0, ws 8.23.1, qrcode 1.5.4, jsqr 1.4.0, electron-builder 26.18.0, @electron-forge/cli 8.0.1. Lisanslar npm'e göre MIT (jsqr Apache-2.0). Bakım/yaygınlık/Chromium sürümü **`lib-scout` ile doğrulanacak**. | npm registry |

**Kabuk kodunun yeri: `app/electron/`.** Gerekçe: (1) tek npm projesi → Windows'ta tek `npm install` ve tek
`npm run studio`; (2) Playwright yapılandırması, `e2e.config.js` ve yardımcılar paylaşılır, Electron ikili yolu aynı
`node_modules`'tan; (3) `dist/`, `public/`, Vite dev server göreli yolla bulunur; (4) F5'in klasör ADR'sini önden
bağlamaz: ADR-0004 gereği `app/` → `legacy/app/` taşınırken kanıt kabuğu da onunla gider, F5 yeni kabuğun yerini
(ADR-0002 Sonuçlar'daki `electron/`) kendi ADR'sinde belirler. Kök `electron/` alternatifi: ikinci `package.json`,
iki kurulum, paketler arası göreli yollar ve F5 klasör kararını önceden vermiş olur → ret.

**Tasarım (ADR-0011):** F3'te yeni **ürün** ekranı yok. Telefon "merhaba" sayfası ve stüdyodaki QR penceresi
**kanıt sayfasıdır, tasarım dışıdır**: biçimsiz HTML (sistem fontu, siyah zemin, tek düğme), ürüne girmez, telefon
kumandası fazında silinir. Ürün kumandası seçilmiş **Telefon A · Kontrol listesi** tasarımıyla o fazda yazılır.
Stüdyo tarafındaki QR/bağlantı kartı için seçilmiş tasarım **yok** → kumanda fazında önce `/tasarim`. Uygulama menüsü
işletim sisteminin yerel menüsüdür (ekran değil). HTML Kaynak ve Shadertoy efektlerinin panel kontrolleri mevcut
efekt sözleşmesinden otomatik üretilir (yeni ekran değil).

---

## 1. Görevler

Paralellik:
```
T0 (lib-scout) ∥ T1 (studio-dev) ∥ T4 (operator-author)
T0 → T5 (operator-author, shader seçimi T0'dan)
T1 → T2 (studio-dev) ∥ T3 (studio-dev)        T1 → T7a (e2e-verifier)
T1,T2,T3 → T6 (test-engineer)                 T2,T3,T4,T5,T7a → T7b (e2e-verifier)
T6,T7b → T9 (ana oturum)                      T0,T1 → T8 (studio-dev)
```
Mimari ağırlıklı ve 3+ dosyalı olduğu için T1 `model: "opus"` ile çağrılır.

### T0 · Kütüphane ve shader doğrulaması · `lib-scout` · paralel (T1, T4 ile)
- **Amaç:** §4'teki adayların sürüm, lisans, bakım, yaygınlık bilgisini kaynakla doğrulamak; Shadertoy adayı bulmak.
- **Çıktı:**
  1. Electron: seçilecek kararlı sürüm (npm'de görülen 45.5.0), içindeki Chromium/Node sürümü, macOS ve Windows'ta
     WebGPU'nun varsayılan açık olup olmadığı, ESM ana süreç desteği, `protocol.handle` ve `setWindowOpenHandler`
     durumu (resmi sürüm notları/dokümanından, bağlantıyla).
  2. ws, qrcode, jsqr: son sürüm tarihi, haftalık indirme, açık issue durumu, bağımlılıkları (qrcode'un son sürümü
     eski olabilir; alternatif: `qrcode-generator`).
  3. electron-builder ↔ Electron Forge karşılaştırması (ADR-0014 için): yaygınlık, Electron 45 uyumu, `dir` hedefi.
  4. **Shadertoy adayları (2–3):** kaynağında açık lisans yazan (MIT, CC0 ya da yazarın yazılı izni; Shadertoy'un
     varsayılanı CC BY-NC-SA 3.0'dır, o **kabul edilmez**). Ölçüt: tek geçiş (Buffer A–D yok), `iChannel` yok ya da
     yalnız prosedürel, yalnız `iTime`/`iResolution`, ≤ ~150 satır, beden üzerinde anlamlı (soyut desen). Her aday
     için URL, yazar, lisans metninin kaynaktaki yeri. (Örnek arama alanı: Inigo Quilez'in MIT başlıklı
     shader'ları; somut seçim doğrulamayla.)
- **Dosyalar:** `docs/libraries/CATALOG.md` (aday satırları), rapor. Kod yok.

### T1 · Electron kabuğu iskeleti + ortam denemesi (spike) · `studio-dev` (opus) · paralel (T0, T4 ile)
- **Amaç:** Mevcut app'i Electron'da açmak ve ADR-0002'nin temel varsayımlarını ölçmek.
- **Dosyalar:**
  - `app/package.json`: devDependency `electron` (tam sürüm, T0 ile teyit), dependencies `ws`, `qrcode` (T3 için,
    tam sürüm). Script'ler: `"studio": "node electron/run.mjs"`, `"studio:dev": "node electron/run.mjs --dev"`.
    `postinstall` Electron ikilisini indirir (Electron paketinin kendi kurulumu); npm 11'de kurulum script'lerinin
    çalıştığı **doğrulanacak**, çalışmazsa `global-setup`/`run.mjs` anlaşılır mesaj verir.
  - `app/electron/config.js`: kabuğun tüm sayıları (pencere boyutları, dev port, zaman aşımları, MIME tablosu,
    Chromium anahtarları, projektör modu, kumanda portu). Projektör pencere adı `app/src/config.js`'ten okunur
    (tek kaynak; Node'da içe aktarılabildiği F2'de doğrulandı).
  - `app/electron/main.js` (ESM ana süreç; Electron 45'te ESM ana süreç **doğrulanacak**, olmazsa `main.cjs`):
    tek kontrol penceresi (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`,
    `backgroundThrottling: false`), izin işleyicisi (yalnız `media` video ve `fullscreen` izinli, gerekirse
    `window-management`), gezinme kısıtı (yalnız uygulama origin'i), `setWindowOpenHandler` (yalnız
    `output.html` + pencere adı izinli, gerisi `deny`). macOS'ta gerçek kamera için
    `systemPreferences.askForMediaAccess('camera')` (**doğrulanacak**).
  - `app/electron/lib/appUrl.js`: başlangıç URL'si. **Üretim:** `dist/` özel protokolle (`studio://app/…`,
    `protocol.registerSchemesAsPrivileged` `standard + secure + supportFetchAPI + stream`, `protocol.handle`),
    yol kaçışı (`..`) engelli, `.wasm` için `application/wasm` dahil MIME tablosu. Origin sabit olduğu için
    `localStorage` (sahne, kalibrasyon) açılışlar arasında korunur. **B planı:** `127.0.0.1`'e bağlı sabit portlu
    yerel HTTP sunucusu (özel protokol WebGPU/wasm/getUserMedia/popup'tan birini bozarsa). **Dev:** `STUDIO_URL`
    (Vite dev server). **e2e:** `STUDIO_URL=about:blank` → fixture init script'leri kurup kendisi gezinir.
  - `app/electron/run.mjs`: `--dev` yoksa `dist/` eksik ya da `src/`, `public/`, `index.html`'den eskiyse Vite'ın
    Node API'siyle derler, sonra Electron ikilisini (`import electronPath from 'electron'`) `spawn` eder. `--dev`:
    Vite dev server'ı Node API'siyle `localhost`'ta açar (`--host` yok, tarayıcı açmaz), Electron'u ona yönlendirir,
    Electron kapanınca sunucuyu kapatır. Modeller yoksa "önce `npm run fetch-models`" diye çıkar (indirme yok).
    `--smoke`: açılır, hazır olunca `[studio] hazır <ms>` yazar ve 0 ile çıkar (E25). Kabuk komutu yok.
  - `app/electron/preload.cjs`: yalnız kabuk sayfaları için (QR penceresi, T3), `contextBridge`. Uygulama
    penceresine preload verilmez.
  - `app/src/main.js` (§6): hazır olunca `document.documentElement.dataset.studioReady = '1'` ve
    `dataset.studioBackend = 'webgpu' | 'webgl'`. Tarayıcıda zararsız; üretim modunda e2e ve açılış süresi ölçümü için.
  - `app/vite.config.js`: gerekirse `optimizeDeps.entries: ['index.html']` (Vite'ın `electron/` ve test HTML'lerini
    bağımlılık taramasına katmaması için; **doğrulanacak**, gerekmezse dokunulmaz).
- **Spike kontrol listesi** (sonuçlar faz raporuna ve ADR-0002 "Doğrulananlar"a): Electron'da
  `navigator.gpu.requestAdapter()` gerçek adaptör (vendor/architecture), three `isWebGPUBackend === true`; sahte ve
  gerçek kamera; MediaPipe modeli yüklenir ve `segFps > 0`; popup açılır, `engine.output.connected`, popup'a çizim
  görünür; popup ekran görüntüsü canvas içeriğini gösterir; özel protokolde wasm ve modeller yüklenir; WebGPU için ek
  anahtar gerekti mi (`enable-unsafe-webgpu`, `ignore-gpu-blocklist`); `process.versions.chrome`.
- **Kabul:** `npm run studio:dev` ve `npm run studio` macOS'ta uygulamayı açar; spike listesindeki her madde
  "geçti/kaldı + not" ile raporlu.

### T2 · Projektör penceresi ikinci ekranda · `studio-dev` · T1'den sonra, T3 ile paralel
- **Amaç:** Projektör penceresini doğru ekrana, siyah zeminle, çerçevesiz açmak; kontrol penceresi arka plandayken
  çıktının akmasını sağlamak.
- **Dosyalar:**
  - `app/electron/lib/displays.js` (saf, Electron'suz): `chooseDisplay(displays, primaryId, pref)` → `{ displayId,
    bounds, mode }`. Kurallar: tercih (`config` ya da menüden seçilen ekran kimliği) varsa o; yoksa ana olmayan ilk
    ekran; tek ekranda ana ekranda `windowed` 1280×720 ortalı. `onDisplaysChanged(prev, next, current)` → eylem
    (projektör ekranı çıkarıldıysa ana ekrana pencere olarak taşı; yeni ekran eklendiyse dokunma, menüde göster).
  - `app/electron/main.js`: `setWindowOpenHandler` içinde pencere adı `gommage-output` ise
    `overrideBrowserWindowOptions`: `backgroundColor: '#000000'`, projektör ekranında `frame: false` ve ekran
    sınırları (varsayılan **çerçevesiz pencere**, `config.projector.mode: 'borderless' | 'fullscreen'`; macOS'ta
    gerçek tam ekran ayrı Space açar, seçim kullanıcı kontrolünde), tek ekranda çerçeveli 1280×720.
    `screen.on('display-added' | 'display-removed')`. İkinci ekran varsa ve `config.projector.autoOpen` açıksa,
    uygulama hazır olunca projektör penceresini açar: kontrol penceresinde `executeJavaScript` ile
    `button[title="Projektör penceresini aç"]` tıklanır (`userGesture: true`; uygulama kodu değişmez, seçici
    config'te; F5'te platform adaptörüne taşınır). Seçilen ekran ve istenen sınırlar test için ana süreçte okunur
    (`globalThis.studioShell.projector`).
  - Uygulama menüsü (Türkçe, yerel): Projektör penceresi (aç/kapat), Projektör ekranı ▸ (ekran listesi), Telefon
    kumandası… (T3), Tam ekran, Geliştirici araçları (yalnız dev), Çık.
  - Test için sahte ekran listesi: `STUDIO_E2E=1` iken `STUDIO_FAKE_DISPLAYS` (JSON) `chooseDisplay`'e girdi olur;
    gerçek ekran yerleşimine dokunmaz (işletim sistemi ekran dışı koordinatları kırpabilir).
- **Kabul:** U-EL-DISP, E20, E21; tek ekranlı Mac'te menüden açılan pencere bağlanır ve siyah köşeler 0.

### T3 · Yerel kumanda sunucusu + QR + telefon "merhaba" sayfası · `studio-dev` · T1'den sonra, T2 ile paralel
- **Amaç:** ADR-0007'nin kanıtı: stüdyo yerel ağda sayfa sunar, telefon QR ile açar, WebSocket ile konuşur.
  **Protokol kararı değildir**: mesaj biçimi (`{ type: 'merhaba' | 'ping' | 'pong', t }`) kanıt içindir; gerçek
  protokol kumanda fazında ayrı ADR'yle (ADR-0007 notu).
- **Dosyalar:**
  - `app/electron/lib/lan.js` (saf): `os.networkInterfaces()` çıktısından IPv4, iç olmayan, özel aralıktaki
    adresler; sıralı liste (ilk = QR'de). `STUDIO_REMOTE_HOST` ile geçersiz kılınabilir (e2e: `127.0.0.1`).
  - `app/electron/lib/remoteServer.js`: Node `http` + `ws`. Yalnız sabit dosyalar (`/` → `phone.html`), başka yol
    404, yalnız `GET`. WebSocket yükseltmesi URL'deki **token** ile (≥ 128 bit rastgele, `crypto.randomBytes`,
    base64url); token yoksa/yanlışsa reddedilir. `0.0.0.0`'a bağlanır (telefon için), port config'te. Sunucu
    **menüden açılınca** başlar, QR penceresi kapanınca durur (varsayılan kapalı).
  - `app/electron/lib/qr.js`: `qrcode` ile SVG (yerel, CDN yok).
  - `app/electron/pages/remote.html` (+ preload): QR, URL metni, diğer adaylar (birden fazla ağ arayüzü), bağlı
    istemci sayısı, son mesajlar ("Telefondan: merhaba"). Kanıt sayfası, biçimsiz.
  - `app/electron/remote/phone.html`: tek dosya, dış kaynak yok. Durum ("Bağlanıyor / Bağlandı / Koptu"),
    "Merhaba" düğmesi, gidiş-dönüş süresi (20 ping, p50/p95 ms). Kanıt sayfası, biçimsiz.
  - `app/electron/main.js`: menü öğesi bağlantısı (T2 menüyü kurduktan sonra tek satırlık entegrasyon; çakışmayı
    önlemek için T3 bunu en son yapar).
- **Kabul:** U-EL-LAN, U-EL-WS, U-EL-QR, E26, E27.

### T4 · HTML Kaynak denemesi: WebGL → WebGPU texture · `operator-author` · paralel (T0, T1 ile)
- **Amaç:** ADR-0002 "HTML Kaynak" yolunu ölçmek: izole bir HTML/WebGL sayfasının canvas'ı her kare WebGPU texture'a
  kopyalanır, beden üzerinde ışık olarak çizilir, yüz koruma ve siyah zemin geçerli kalır.
- **Dosyalar:**
  - `app/public/html-sources/split-plasma/index.html`: **kendi yazdığımız** küçük WebGL2 sayfası (lisans sorunu yok,
    deterministik). Modlar: `?mode=split` (sol yarı saf kırmızı, sağ yarı saf mavi: yön/renk testi),
    `?mode=white` (düz beyaz: yüz koruma testi), `?mode=plasma` (animasyonlu, maliyet ölçümü), `&w=&h=` çözünürlük.
    `preserveDrawingBuffer: true`.
  - `app/src/effects/htmlSource/{index.js, config.js, thumb.svg}`: kütüphanede "HTML Kaynak (deneme)". Aynı origin
    `iframe` (ekran dışı, gerçek boyutlu) içinde kaynak sayfa; her kare `CanvasTexture(iframe canvas)` +
    `needsUpdate`; ışık = `texture(projektör uv) × mask × yoğunluk`. Parametreler: mod, çözünürlük (960×540 /
    1920×1080), yoğunluk. `stats()`: kopya ms p50/p95, kaynak FPS (panelde görünür → Windows'ta kullanıcı okur).
  - Ölçüm: `config.measure.frames` (öneri 300) karelik pencerede (a) `needsUpdate` sonrası yükleme çağrısının CPU
    süresi, (b) `timestamp-query` varsa GPU süresi (`trackTimestamp`, **doğrulanacak**), (c) aynı sahnede HTML Kaynak
    açık/kapalı `frameMs` farkı. Sonuç `window.gommage.layer('htmlSource').measure()` ile okunur (yalnız DEV).
- **Doğrulanacaklar (görevin ilk adımı):** ekran dışı aynı origin iframe'de rAF kısılıyor mu (kısılıyorsa kaynak
  sayfa `studioRender(t)` kancasıyla efektin `update`'inden sürülür; yalnız kendi sayfamız için); başka belgedeki
  canvas'ın `copyExternalImageToTexture` kaynağı olabilmesi; `preserveDrawingBuffer` olmadan boş kopya riski
  (üçüncü taraf sayfalar için rapora not).
- **Kabul:** E14, E15, E16; U-HTML.

### T5 · Shadertoy çevirisi: GLSL → TSL efekt · `operator-author` · T0'dan sonra (shader seçimi), T1–T4 ile paralel
- **Amaç:** ADR-0002 "doğrudan çeviri" yolunun kanıtı. `/new-operator` skill'inin kuralları (mevcut efekt sözleşmesi).
- **Dosyalar:** `app/src/effects/<id>/` (id T0'daki shader'a göre):
  - `original.glsl`: Shadertoy kaynağı **değiştirilmeden**, lisans başlığı ve URL'si dahil (karşılaştırma testi bunu
    derler).
  - `shader.js`: saf TSL `Fn` — girdi `fragCoord` (piksel), `iResolution`, `iTime`; çıktı `vec3`. GLSL'in sol-alt
    orijini ile WebGPU'nun sol-üst orijini farkı burada çözülür.
  - `index.js`, `config.js`, `thumb.svg`: kütüphanede "<ad> (Shadertoy)". `fragCoord` projektör uzayından
    (`screenUV × çıkış çözünürlüğü`; **doğrulanacak**), ışık = `shader × mask × yoğunluk`. Parametreler: hız,
    yoğunluk, ölçek (sayılar config'te).
  - `app/THIRD_PARTY.md`: kaynak URL, yazar, lisans, ne alındı; lisans metni dosya sonunda.
  - `app/test/e2e/pages/shader-compare.html`: karşılaştırma sayfası. Aynı `iTime` ve 320×180 çözünürlükte
    (a) `original.glsl`'i WebGL2'de Shadertoy sarmalayıcısıyla çizer, `readPixels`; (b) `shader.js`'i `WebGPURenderer`
    ile RenderTarget'a çizer, `readRenderTargetPixelsAsync`. Ham değerler karşılaştırılır (renk dönüşümü yok; ikisi de
    çıkışı doğrudan ekran değeri sayar).
- **Kabul:** E17, E18, U-ST-LIC.

### T6 · Birim testleri · `test-engineer` · T1, T2, T3'ten sonra (T7b ile paralel)
- **Dosyalar:** `app/test/unit/electron/*.test.js`, `app/test/unit/scripts.test.js` (genişletme),
  `app/test/unit/deps.test.js`, `app/test/unit/effects-f3.test.js`. Ayrıntı §3.1. Electron modülü içe
  aktarılmaz; yalnız `electron/lib/*` saf modülleri ve `ws`/`qrcode` gerçek Node'da.

### T7a · e2e altyapısı: Electron projesi · `e2e-verifier` · T1'den sonra
- **Dosyalar:**
  - `app/playwright.config.js`: `projects`: `chromium` (mevcut `use` buraya taşınır, davranış aynı) ve `electron`
    (`testMatch` mevcut spec'ler + `electron/*.spec.js`; Chromium projesi `electron/` klasörünü almaz).
    `webServer` ikisi için ortak (dev modu testleri Vite'a, 5199).
  - `app/package.json`: `"test:e2e": "playwright test --project=chromium"`,
    `"test:e2e:electron": "playwright test --project=electron"`, `"test:e2e:all": "playwright test"`,
    `"test:e2e:update": "playwright test --project=chromium --update-snapshots=all"` (Electron baseline yazmaz).
  - `app/test/e2e/helpers/studio.js`: fixture `browser`'a doğrudan bağlı olmaktan çıkar; hedef
    (`testInfo.project.name`) `chromium` ise bugünkü yol, `electron` ise `_electron.launch({ executablePath:
    electron ikilisi, args: ['electron/main.js', …anahtarlar], env: { STUDIO_E2E: '1', STUDIO_URL: 'about:blank',
    STUDIO_USER_DATA: <test başı geçici klasör> } })` → `electronApp.context()`'e seed/sahne init script'i →
    `firstWindow()` → `goto(url)`. Popup: `page.waitForEvent('popup')`, olmazsa `electronApp.waitForEvent('window')`
    (**doğrulanacak**). Konsol toplayıcı ana süreç `stderr`'indeki `[studio:error]` satırlarını da sayar.
  - `app/test/e2e/helpers/electron.js`: başlatma, ana süreç sorguları (`electronApp.evaluate`), ölçüm toplama.
  - `app/test/e2e/e2e.config.js` `electron:` bloğu: anahtarlar (`--force-device-scale-factor=1`, sahte kamera
    anahtarları), pencere boyutları (1280×720), sahte ekran listesi, eşikler (§2), kumanda portu (kullanıcınınkiyle
    çakışmayan), zaman aşımları.
  - `app/test/e2e/global-setup.js`: `electron` projesi seçiliyse Electron ikilisi var mı ("`npm install`" mesajı) ve
    üretim testleri için `dist/` güncel mi (`run.mjs`'teki tazelik fonksiyonu yeniden kullanılır, gerekirse derler).
- Sahte kamera anahtarları Electron komut satırında Chromium'a geçmezse: kabuk `STUDIO_E2E_SWITCHES`'i
  `app.commandLine.appendSwitch` ile ekler (**doğrulanacak**).
- **Kabul:** E1–E12 `--project=electron` ile koşar (geçmesi T7b kabulü).

### T7b · e2e senaryoları + ölçümler · `e2e-verifier` · T2, T3, T4, T5, T7a'dan sonra
- **Dosyalar:** `app/test/e2e/mediapipe.spec.js`, `htmlsource.spec.js`, `shadertoy.spec.js` (iki projede),
  `app/test/e2e/electron/{app.spec.js, projector.spec.js, remote.spec.js, metrics.spec.js}` (yalnız Electron).
  Ölçümler `test-results/f3-metrics.json`'a ve test annotation'larına yazılır (§2 ölçüm tablosu).
- Baseline'lar **yeniden üretilmez.** Electron'da E9–E11 F2 baseline'larına aynı toleransla karşı koşar; tutmazsa
  bu bir bulgudur, rapora girer, kullanıcı onayı olmadan baseline yazılmaz.
- Koşu disiplini: geliştirirken her spec bir kez; yalnız düşen test `--repeat-each=5`. Tam paket yalnız faz
  kapısında bir kez (`npm run test:e2e:all`, tahmini **6–8 dk**: Chromium ~1,5 dk + Electron ~4–6 dk; Electron
  pencereleri ekranda açılır, koşu boyunca Mac'i kullanma).

### T8 · Paketleme: çift tıkla açılış · `studio-dev` · ADR-0014 Kabul (2026-12-01) · T0 ve T1'den sonra
- **Amaç:** `npm run paketle` → Windows'ta `Projeksiyon Studyosu.exe (dosya adı ASCII, görünen ad Türkçe)` içeren klasör, macOS'ta `.app` (zip). Her
  platform kendi makinesinde paketler. `dist/`, modeller, wasm pakette; macOS `NSCameraUsageDescription`.
- **Kabul (ADR Kabul olursa):** paketli uygulama `--smoke` ile açılıp `[studio] hazır` yazar (E25'in paket sürümü),
  boyut raporlanır. Windows'ta exe'ye çift tıklama kullanıcı kontrolü.
- Araç: T0 karşılaştırması electron-builder önerisini çürütmezse electron-builder; çürütürse kullanıcıya sorulur.

### T9 · Belgeler · ana oturum (küçük iş)
- `CLAUDE.md` "Komutlar": `npm run studio`, `npm run studio:dev`, `npm run test:e2e:electron`, `test:e2e:all`.
- `.claude/skills/test-studio/SKILL.md`: Electron bölümü (başlatma, anahtarlar, sahte ekranlar, ölçüm dosyası, süre).
- `docs/libraries/CATALOG.md`: electron, ws, qrcode → `kullanılıyor`; jsqr → `kullanılıyor (dev)`; sürüm, lisans.
- `app/THIRD_PARTY.md`: dağıtıma giren ws, qrcode (ve T8 olursa Electron/Chromium lisans dosyaları), Shadertoy kaynağı.
- `app/README.md`: "Masaüstü uygulaması" bölümü (Windows ve macOS'ta kurulum + `npm run studio`).
- `docs/decisions/0002-calisma-ortami.md`: "Doğrulananlar" (Electron sürümü, Chromium sürümü, ölçümler, B planına
  düşülen yerler); durum **kullanıcı onayıyla** Kabul. `docs/ARCHITECTURE.md` "(öneri)" işaretleri güncellenir.
- `docs/ROADMAP.md` F3 notları: ölçümler (onaydan sonra, ADR-0010 adım 6).

---

## 2. Kabul kriterleri

Her kriter §3'te en az bir teste bağlı. Bölgeler F2'deki gibi normalize (0..1, v aşağı), kalibrasyon yok, projektör
penceresi 1280×720, DPR 1, sahte kamera 640×360. Yeni sayılar `e2e.config.js` (test) ve `electron/config.js` (kabuk).

| # | Kriter | Ölçü | Test |
|---|---|---|---|
| K1 | `npm test` yeşil | çıkış 0, düşen 0, atlanan 0 (F2'nin 88 testi + yeniler) | tüm U-* |
| K2 | `npm run test:e2e` (Chromium) yeşil | E1–E12 + E13–E18, düşen 0 | E1–E18 |
| K3 | `npm run test:e2e:electron` yeşil | Aynı E1–E18 + E19–E27 Electron'da, düşen 0. E9–E11 **F2 baseline'larıyla aynı toleransla** (baseline güncellemesi yok) | E1–E27 |
| K4 | Electron'da gerçek WebGPU | Dev modda `assertRealWebGPU` (backend, adaptör ≠ swiftshader, fallback değil); üretim modunda `dataset.studioBackend === 'webgpu'` | E2@electron, E19 |
| K5 | Konsol temiz | Kontrol + projektör penceresinde `console.error` = 0, `pageerror` = 0; ana süreç `[studio:error]` = 0; izin listesi boş | E1@electron, E19 |
| K6 | Kamera Electron'da | testmask'siz, sahte kamera: 5 s içinde `stats.camera` `640×360` içerir | E13 |
| K7 | MediaPipe Electron'da | testmask'siz, sahte kamera: 10 s içinde `stats.model` ≠ `'…'`, `stats.segFps > 0`, `stats.segMs > 0` (her iki projede; değerler rapora). Gerçek kişi algısı kullanıcı kontrolü | E13 |
| K8 | Projektör penceresi doğru ekranda, siyah | Sahte 2 ekran (ana 1440×900 @0,0; dış 1920×1080 @1440,0): seçilen ekran = dış, istenen sınırlar `{x:1440,y:0,w:1920,h:1080}`, `frame: false`; pencere `getBackgroundColor() === '#000000'`; 2 s içinde `engine.output.connected`; o pencerede 4 köşe yaması maks. kanal = 0. Tek ekran: çerçeveli 1280×720 | E20, U-EL-DISP |
| K9 | Kontrol penceresi küçültülünce çıktı akar | Kontrol penceresi `minimize()` → 3 s içinde `engine.stats` en az 4 kez yenilenir ve `fps ≥ 0.5 ×` küçültme öncesi. (Playwright'ın arka plan anahtarları riski gizleyebilir → ayrıca kullanıcı kontrolü) | E21 |
| K10 | Çevrimdışı | Electron oturumunda uygulama origin'i (`studio://app` ya da `localhost:5199`) dışına giden istek = 0; telefon sayfasında sunucu origin'i dışına istek = 0 | E22, E27 |
| K11 | Telefon "merhaba" | QR penceresi ekran görüntüsü `jsqr` ile çözülür = kabuğun bildirdiği URL; token ≥ 22 karakter base64url; mobil öykünmeli sayfa (390×844) 2 s içinde "Bağlandı"; "Merhaba" 1 s içinde QR penceresinde görünür; 50 ping loopback RTT p50 ≤ 10 ms (değer rapora); menüden açılmadan önce porta bağlantı başarısız; yanlış/eksik token reddedilir; tanımsız yol 404 | E26, E27, U-EL-WS, U-EL-QR |
| K12 | HTML Kaynak beden üzerinde | (a) `split` modu, postfx kapalı: gövdenin sol yaması (merkez `(0.5 − 0.08, torsoY)`, 0.05×0.05) ortalama R ≥ 150/255, G ve B ≤ 10/255; sağ yama B ≥ 150/255, R ve G ≤ 10/255. (b) Bloom açık: 4 köşe maks. kanal = 0. (c) `white` modu, postfx kapalı: yüz çekirdeği/gövde lineer luma oranı ≤ 0.20, gövde yaması luma ≥ 64/255 | E14, E15 |
| K13 | HTML Kaynak kopyalama maliyeti ölçüldü | 960×540 ve 1920×1080'de 300 kare: CPU yükleme ms p50/p95, GPU ms (varsa), `frameMs` farkı; Chromium ve Electron'da `f3-metrics.json`'da. **Test düşürmez.** Karar eşiği önerisi (rapor için): 1080p p50 ≤ 2 ms ve Electron'da FPS kaybı ≤ %10 → "HTML Kaynak uygulanabilir" | E16 |
| K14 | Shadertoy çevirisi doğru | `shader-compare.html`, 320×180, 3 `iTime` (config'te, ör. 0, 1.5, 7.25): kanal başı ortalama mutlak fark ≤ 1/255, piksellerin ≥ %99'u ≤ 3/255, maks. ≤ 8/255 (eşikler config'te; GLSL/WGSL kayan nokta farkı payı) | E17 |
| K15 | Shadertoy efekti kurallara uyar | Efekt sahnesinde bloom açık: 4 köşe maks. kanal = 0; yüz/gövde lineer luma oranı ≤ 0.20; gövde yaması ortalama luma ≥ 32/255 (boş geçmesin). Lisans: `original.glsl` başlığında lisans adı ve URL, `THIRD_PARTY.md`'de satır; lisans MIT/CC0/yazar izni | E18, U-ST-LIC |
| K16 | Açılış süresi | Üretim modu, `dist/` hazır, sıcak: Electron başlatma → `dataset.studioReady` **≤ 10 s** (düşürme eşiği, kararsızlık koruması); gerçek değer ve başlatma → projektör bağlı süresi rapora. Hedef (rapor için): ≤ 3 s. Dev modu ayrıca ölçülür | E24 |
| K17 | Electron'da FPS | Varsayılan sahne (gommage) + projektör 1280×720, 5 s ortalama: `fps ≥ 0.8 × screen.getPrimaryDisplay().displayFrequency`; değer ve Chromium headless'taki değer rapora | E24 |
| K18 | Tek komut çalışıyor | `node electron/run.mjs --smoke` (= `npm run studio -- --smoke`) 30 s içinde 0 ile çıkar, çıktıda `[studio] hazır <ms>` | E25 |
| K19 | Electron güvenlik tabanı | Uygulama pencerelerinde `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`; dış URL'ye gezinme engellenir; izinsiz `window.open` (ör. `https://example.com`) yeni pencere açmaz | E23 |
| K20 | Platform bağımsız (ADR-0009) | `package.json` script'leri, `scripts/*.mjs`, `electron/**/*.{js,mjs,cjs}` kabuk komutu içermez; yollar `path` ile; `spawn` kabuksuz | U-SCR |
| K21 | Değişmezler | `three` kurulu sürüm 0.181.x; yeni bağımlılıklar tam sürümle sabit; Electron ikilisi `devDependencies`'te | U-DEP |

### Ölçüm tablosu (rapora girer, `test-results/f3-metrics.json`)

| Ölçüm | Nerede | Kaynak test |
|---|---|---|
| HTML Kaynak kopyalama: CPU ms p50/p95, GPU ms (varsa), `frameMs` farkı; 960×540 ve 1920×1080 | Chromium headless + Electron (macOS) | E16 |
| Electron FPS (5 s ort.), `frameMs`, ekran tazeleme hızı; Chromium headless karşılaştırması | Electron + Chromium | E24, E3 |
| Açılış: başlatma → ilk pencere, → `studioReady`, → projektör bağlı (üretim ve dev modu) | Electron | E24, E25 |
| MediaPipe `segFps`, `segMs` (sahte kamera) | Electron + Chromium | E13 |
| Shadertoy çeviri hatası (ort./%99/maks.), efektin `frameMs` maliyeti | Electron + Chromium | E17, E18 |
| WebSocket loopback RTT p50/p95 | Electron | E26 |
| Electron ikili boyutu (`node_modules/electron/dist`, bilgi amaçlı; ADR-0002 "büyük paket" eksisi) | macOS | T9 |
| Aynı ölçümler Windows + RTX 5070'te | **kullanıcı** (panel istatistikleri + `[studio]` satırları) | §3.3 |

---

## 3. Test planı

### 3.1 Birim (Vitest, `test-engineer`)

| Kimlik | Dosya | Senaryolar |
|---|---|---|
| U-EL-DISP | `electron/displays.test.js` | 1 tek ekran → ana, `windowed`, 1280×720 ortalı · 2 iki ekran → ana olmayan, sınırları birebir · 3 tercih kimliği varsa o · 4 tercih edilen ekran yoksa ana olmayana düşer · 5 ana ekran solda/sağda/üstte (negatif koordinat) · 6 `onDisplaysChanged`: projektör ekranı çıkarıldı → ana ekrana taşı; ekran eklendi → değişiklik yok |
| U-EL-LAN | `electron/lan.test.js` | 1 iç (127.x) ve IPv6 elenir · 2 özel aralıklar (10/8, 172.16/12, 192.168/16) önce · 3 hiç adres yok → boş liste · 4 `STUDIO_REMOTE_HOST` geçersiz kılar |
| U-EL-WS | `electron/remoteServer.test.js` (gerçek `ws` istemcisi, rastgele port) | 1 `/` → 200, `text/html` · 2 `/../package.json`, `/electron/main.js`, `POST /` → 404/405 · 3 token yok/yanlış → yükseltme reddedilir · 4 doğru token → `merhaba` olayı tetiklenir, `pong` döner · 5 `stop()` sonrası port kapalı · 6 token ≥ 128 bit, iki sunucuda farklı |
| U-EL-QR | `electron/qr.test.js` | `qrcode` → PNG (`toBuffer`) → `pngjs` → `jsqr` çözümü = URL; SVG çıktısı `<svg` ile başlar, dış bağlantı içermez |
| U-EL-PROTO | `electron/appUrl.test.js` | 1 `studio://app/index.html` → `dist/index.html` · 2 `..` ve kodlanmış `%2e%2e` kaçışı reddedilir · 3 MIME: `.wasm` → `application/wasm`, `.js`, `.html`, `.task`, `.tflite`, `.glb` · 4 `STUDIO_URL` varsa o kullanılır |
| U-EL-RUN | `electron/run.test.js` | `dist` tazelik fonksiyonu: `dist` yok → derle; `src` dosyası daha yeni → derle; değilse derleme; model eksik → anlaşılır hata |
| U-SCR | `scripts.test.js` (genişletme) | Mevcut kurallar + `electron/**/*.{js,mjs,cjs}` taranır; `spawn`/`exec` çağrılarında `shell: true` yok |
| U-DEP | `deps.test.js` | `node_modules/three/package.json` sürümü `0.181.`; `electron`, `ws`, `qrcode`, `jsqr` sürüm alanları tam sürüm (`^`/`~` yok); `electron` devDependencies'te |
| U-HTML | `effects-f3.test.js` | Yüzdelik yardımcısı (p50/p95) bilinen dizide doğru; `htmlSource/config.js` çözünürlük listesi ve ölçüm kare sayısı pozitif; kaynak URL yerel (`http`/`//` ile başlamaz) |
| U-ST-LIC | `effects-f3.test.js` | `effects/<id>/original.glsl` başlığında `MIT`/`CC0`/izin ifadesi ve kaynak URL'si (`shadertoy.com/view/` ya da yazarın `gist.github.com` adresi); `THIRD_PARTY.md`'de aynı URL. T0 seçimi: "Grid glow tracer" (Mårten Rånge, CC0, gist 653cc6c3…) |

### 3.2 E2E (Playwright, `e2e-verifier`)

Ortak: F2 kuralları (seed, `localStorage` sahnesi, konsol toplayıcı, pozitif kontrol, `assertRealWebGPU`). "İki proje"
= `chromium` ve `electron`; "Electron" = yalnız `electron` projesi.

| Kimlik | Dosya | Proje | Senaryo | Kriter |
|---|---|---|---|---|
| E1–E12 | mevcut | iki proje | F2 senaryoları değişmeden; Electron'da fixture `_electron` ile açar | K2, K3, K4, K5 |
| E13 | `mediapipe.spec.js` | iki proje | testmask'siz, sahte kamera; `stats.camera`, `model`, `segFps`, `segMs`; konsol temiz | K6, K7 |
| E14 | `htmlsource.spec.js` | iki proje | `split` modu, postfx kapalı: sol yama kırmızı, sağ yama mavi | K12a |
| E15 | `htmlsource.spec.js` | iki proje | `white` modu: bloom açık 4 köşe 0; postfx kapalı yüz/gövde oranı ≤ 0.20 | K12b, K12c |
| E16 | `htmlsource.spec.js` | iki proje | `plasma`, 960×540 ve 1920×1080, 300 kare ölçüm → `f3-metrics.json` | K13 |
| E17 | `shadertoy.spec.js` | iki proje | `test/e2e/pages/shader-compare.html` 3 `iTime`, fark istatistikleri | K14 |
| E18 | `shadertoy.spec.js` | iki proje | Efekt sahnesi: köşeler 0, yüz oranı, gövde ≥ 32/255; `frameMs` rapora | K15 |
| E19 | `electron/app.spec.js` | Electron | Üretim modu (`studio://`), `?testmask=1`: `studioReady`, `studioBackend === 'webgpu'`, menüden projektör, gövde yanıyor + köşeler 0, konsol temiz | K4, K5 |
| E20 | `electron/projector.spec.js` | Electron | `STUDIO_FAKE_DISPLAYS` 2 ekran: seçilen ekran, istenen sınırlar, `frame`, zemin rengi, `connected`, köşeler 0; tek ekran: 1280×720 | K8 |
| E21 | `electron/projector.spec.js` | Electron | Kontrol penceresi küçültülür → `stats` yenilenmeye devam eder | K9 |
| E22 | `electron/app.spec.js` | Electron | `context.on('request')` ile açılıştan +3 s'ye tüm istekler uygulama origin'inde | K10 |
| E23 | `electron/app.spec.js` | Electron | `webContents.getLastWebPreferences()` (**doğrulanacak**; yoksa `process`/`require` tanımsız kontrolü) ; dış URL'ye `location` ataması engellenir; izinsiz `window.open` pencere sayısını artırmaz | K19 |
| E24 | `electron/metrics.spec.js` | Electron | Üretim modu sıcak açılış süreleri; 5 s FPS ve `displayFrequency` | K16, K17 |
| E25 | `electron/metrics.spec.js` | Electron | `node electron/run.mjs --smoke` alt süreç (`process.execPath`, kabuksuz): çıkış 0, `[studio] hazır` | K18 |
| E26 | `electron/remote.spec.js` | Electron | `STUDIO_REMOTE_HOST=127.0.0.1`; menüden kumanda → QR penceresi ekran görüntüsü → `jsqr` → URL; ayrı Chromium (390×844 öykünme) URL'yi açar → "Bağlandı" → "Merhaba" → QR penceresinde görünür; 50 ping RTT | K11 |
| E27 | `electron/remote.spec.js` | Electron | Menüden önce porta bağlantı başarısız; telefon sayfasında dış istek 0; QR penceresi kapanınca port kapanır | K10, K11 |

**İkinci ekran olmadan doğrulama:** Gerçek ikinci ekran headless/tek ekranlı Mac'te yok. Seçim mantığı saf fonksiyonda
(`chooseDisplay`) birim testiyle; pencere tarafı E20'de sahte ekran listesiyle **istenen** sınırlar ve pencere
özellikleri (çerçeve, zemin rengi, bağlantı, siyah köşeler) üzerinden doğrulanır. Pencerenin fiziksel olarak
projektörde, tam ekran ve doğru tazeleme hızında açılması **kullanıcı kontrolüdür** (§3.3).

**Süreler (M-serisi tahmini):** birim ~1 s; Chromium e2e ~1,5 dk; Electron e2e ~4–6 dk (test başına Electron
başlatma ~2–3 s + 3 s bekleme); faz kapısında tam paket bir kez ~6–8 dk.

### 3.3 Otomatik test edilemeyenler (kullanıcı kontrolü, faz raporuna)

**Windows + RTX 5070 (tek komut):**
```
cd app
npm install            (ilk kez; Electron ikilisini indirir)
npm run fetch-models   (ilk kez; modeller)
npm run studio
```
Kontrol: (1) tarayıcı değil uygulama penceresi açılır; (2) projektör bağlıyken projektör penceresi kendiliğinden
projektörde, çerçevesiz, saf siyah zeminle açılır; tek ekranda menü › Projektör penceresi; (3) kamera izni ve
görüntü, gerçek kişide maske ve yüz koruma (yüzde ışık kısık); (4) panelde FPS, HTML Kaynak efektinde "kopya ms",
Shadertoy efekti; (5) kontrol penceresini küçült → projektör akmaya devam eder; (6) menü › Telefon kumandası → telefon
kamerasıyla QR → "Merhaba" stüdyoda görünür, telefonda RTT ms; Windows Güvenlik Duvarı sorarsa **Özel ağ**'a izin;
(7) projektör kablosunu çıkar/tak → pencere ana ekrana geçer, uygulama çökmez. Terminaldeki `[studio]` satırları
(açılış ms) rapora. İsteğe bağlı: `npm test` ve `npm run test:e2e:all` (~8 dk; Windows'ta baseline farkı varsa
ADR-0013 madde 5).

**macOS:** gerçek kamera ile `npm run studio` (kamera izni "Electron" adına sorulur), harici monitör projektör gibi.
macOS'ta çerçevesiz pencere ile gerçek tam ekran (ayrı Space) arasında tercih.

**Görsel beğeni:** Shadertoy çevirisinin orijinalle yan yana görünümü; HTML Kaynak plasma görünümü.

---

## 4. Kütüphane adayları (ADR-0012)

Sürümler 2026-12-01'de `npm view` ile görüldü; bakım, yaygınlık ve Electron ↔ Chromium sürüm eşleşmesi **`lib-scout`
ile doğrulanacak (T0)**, sonra `--save-exact`. F3'ün kendisi bu adayların **uygulama içi denemesidir** (ADR-0012
madde 3): `lab/` F4'te kurulur, Electron/ws/qrcode denemesi doğrudan kabukta yapılır.

| Yetenek | Seçim / aday | npm'de görülen | Lisans | Neden / alternatif / deneme |
|---|---|---|---|---|
| Masaüstü kabuk | **electron** | 45.5.0 | MIT | ADR-0002 B. Doğrulanacak: içindeki Chromium sürümü, macOS/Windows'ta WebGPU varsayılan açık mı, ESM ana süreç, `protocol.handle`. Deneme: T1 spike. Tauri (ADR-0002 C) sistem webview'i nedeniyle ret. |
| WebSocket sunucusu | **ws** | 8.23.1 | MIT | Saf JS, native yok. Node 22+'de yerleşik `WebSocket` yalnız istemci (sunucu yok, **doğrulanacak**). `socket.io`: kendi protokolü, native uygulama/OSC köprüsünü zorlaştırır → ret. `uWebSockets.js`: native ikili → ret. Deneme: T3 + U-EL-WS. |
| HTTP (telefon sayfası) | Node `http` (yerleşik) | — | — | Tek sabit dosya; Express gereksiz. |
| QR üretimi | **qrcode** | 1.5.4 | MIT | Yerel üretim (SVG/PNG), CDN yok. Son yayın tarihi eski olabilir → lib-scout bakım kontrolü; alternatif `qrcode-generator` (MIT, doğrulanacak). |
| QR çözme (yalnız test) | **jsqr** | 1.4.0 | Apache-2.0 | U-EL-QR ve E26'da QR'nin doğru URL'yi taşıdığını kanıtlar. devDependency, ürüne girmez. Bakım lib-scout ile. |
| Electron e2e | **@playwright/test** `_electron` | 1.65.1 (kurulu) | Apache-2.0 | Electron v21+ destekli (types.d.ts). Deneysel API; popup olayı, `context().addInitScript`, ekran görüntüsü T7a'da doğrulanacak. Alternatif WebdriverIO Electron servisi: ikinci test aracı → ret. |
| Paketleme | electron-builder ↔ Electron Forge | 26.18.0 ↔ 8.0.1 (cli) | MIT ↔ MIT | ADR-0014 Kabul, T8. Öneri electron-builder `dir` hedefi; karşılaştırma lib-scout. |
| HTML Kaynak demo | kendi WebGL2 sayfamız | — | — | Deterministik test ve lisans sorunu yok. Gerçek dünya HTML efekti (ör. butterchurn, MIT, CATALOG adayı) F4'te aynı efektle denenir. |
| HTML Kaynak kopyalama | three `CanvasTexture` (`copyExternalImageToTexture`) | three 0.181.2 (kurulu) | MIT | Yeni bağımlılık yok. Alternatifler (ölçüm sonucu kötüyse not): `VideoFrame` + harici doku, Electron offscreen paylaşımlı doku (native tutamaç; F3'te denenmez). |
| Shadertoy kaynağı | T0'da seçilecek shader | — | MIT / CC0 / yazar izni | CC BY-NC-SA (Shadertoy varsayılanı) ret. Çeviri elle TSL (ADR-0005); otomatik GLSL→TSL çevirici aranmaz (F3 kapsamı tek shader). |

---

## 5. Riskler

| Risk | Etki | Önlem / B planı |
|---|---|---|
| **R1 Popup canvas'ına çizim Electron'da çalışmaz** (popup ayrı süreçte açılır, opener DOM'a erişemez) | Projektör penceresi boş | T1 spike'ın ilk maddesi. B: `overrideBrowserWindowOptions`'ta popup'ın opener'la aynı süreçte kalmasını bozan ayarlar (ör. farklı `webPreferences`/`sandbox`) kaldırılarak denenir. O da olmazsa projektör çıktısı ayrı renderer + görüntü aktarımı gerektirir → **ADR-0002'yi etkiler, dur ve kullanıcıya sor**. |
| R2 Electron'da WebGPU kapalı / WebGL'e düşüş | K4 düşer | `enable-unsafe-webgpu` ve `ignore-gpu-blocklist` anahtarları kabuk config'inde denenir; seçilen anahtarlar ADR-0002 "Doğrulananlar"a. |
| R3 Özel protokolde wasm/model/kamera/popup | Üretim modu açılmaz | B planı: `127.0.0.1` sabit portlu yerel HTTP (origin sabit kalır). |
| R4 Kontrol penceresi arka plandayken rAF durur | Projektörde donma | `backgroundThrottling: false` + Chromium anahtarları (`disable-renderer-backgrounding`, `disable-backgrounding-occluded-windows`) kabuk config'inde; E21 + kullanıcı kontrolü. Kalıcı çözüm (motoru projektör penceresinde ya da worker'da sürmek) F5 ADR'sine not. |
| R5 Ekran dışı iframe'de rAF kısılır / boş kopya | HTML Kaynak ölçümü yanlış | T4 ilk adımda doğrular; `studioRender(t)` kancası ve `preserveDrawingBuffer`. |
| R6 Electron'da piksel değerleri F2 baseline'ından farklı | E9–E11 düşer | DPR 1, sRGB renk profili (Playwright zaten ekliyor), 1280×720. Yine farklıysa bulgu olarak raporlanır; kullanıcı onayı olmadan baseline yazılmaz. |
| R7 Sahte kamera anahtarları Electron'a geçmez | E13 ve testmask'li testler kamera hatası verir | Kabuk `STUDIO_E2E_SWITCHES`'i `appendSwitch` ile ekler. |
| R8 Windows Güvenlik Duvarı / ağ ayrımı | Telefon bağlanamaz | QR penceresinde tüm aday adresler; kullanıcıya "Özel ağ" izni talimatı. Misafir/izole Wi-Fi'de bağlanamaz (rapora not). |
| R9 Electron e2e süresi uzar | Kullanıcı bekler | Test başına başlatma yerine gerekirse worker başına tek Electron + `localStorage` temizleyip yeniden yükleme; süre raporda. |
| R10 npm kurulum script'leri Electron ikilisini indirmez | `npm run studio` açılmaz | `run.mjs` ve global-setup ikiliyi kontrol eder, anlaşılır mesaj (`node node_modules/electron/install.js`, **doğrulanacak**). |

---

## 6. Uygulama koduna dokunan değişiklikler (tam liste)

1. `app/src/main.js`: hazır olunca `dataset.studioReady = '1'` ve `dataset.studioBackend` (2 satır, T1).
2. `app/src/effects/htmlSource/` (yeni klasör, T4) ve `app/public/html-sources/split-plasma/index.html` (T4).
3. `app/src/effects/<shadertoy-id>/` (yeni klasör, T5), `app/THIRD_PARTY.md` (T5).
4. `app/package.json` (bağımlılıklar, script'ler), `app/playwright.config.js` (projeler), gerekirse
   `app/vite.config.js` (`optimizeDeps.entries`) ve `app/.gitignore` (T1, T7a).

Motor, girdi, kalibrasyon, mevcut efektler ve UI kodu **değişmez**. Kabuk kodu `app/electron/` altında; projektör
penceresini açmak için mevcut düğme kabuktan tıklanır (seçici config'te). Yeniden yapılandırma F5'in işi.

---

## 7. ADR kararları

- **ADR-0002 (Önerildi):** F3 kanıtlarıyla (K1–K21 + ölçümler) "Doğrulananlar" eklenir; **kullanıcı onayıyla Kabul**.
  R1 B planına düşülürse karar metni değişebilir: önce kullanıcıya sorulur.
- **ADR-0014 (Kabul, bu planla açıldı): Masaüstü paketleme.** Çift tıkla açılış beklentisi için araç kararı
  (öneri: electron-builder, paketlenmemiş klasör hedefi). 2026-12-01 Kabul, T8 F3'te. F3'ün kabulü ADR-0014'e bağlı değil
  (`npm run studio` tek komut). Kullanıcı onayı gerekli.
- Telefon protokolü için ADR açılmaz (ADR-0007: kumanda fazında). Kabuk klasörü için ADR açılmaz (kanıt; F5 klasör
  ADR'si belirler).
