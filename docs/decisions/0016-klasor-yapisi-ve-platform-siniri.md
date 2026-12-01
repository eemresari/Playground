# 0016: Klasör yapısı, katman sınırları ve platform adaptörü

- **Durum:** Kabul (2026-12-01; kullanıcı teyit etti)
- **Tarih:** 2026-12-01
- **İlgili:** ADR-0002, ADR-0003, ADR-0004, ADR-0006, ADR-0009, ADR-0012, ADR-0013, ADR-0014, ADR-0015, ROADMAP F5,
  `docs/phases/F5-plan.md`

## Bağlam

ADR-0004: F5'te yeni iskelet kurulunca `app/` → `legacy/app/` taşınır ve salt okunur olur. ADR-0002: çekirdek web
kodudur, tarayıcıda da açılır; native yetenekler bir platform adaptörünün arkasındadır, çekirdek Electron'u bilmez.
F3 kabuğu (`app/electron/`) uygulamaya iki yerden yapışık: projektörü açmak için DOM düğmesini seçiciyle tıklıyor
(`openButtonSelector`) ve uygulama penceresine hiçbir native yetenek vermiyor (preload yok). F5'te otomatik kayıt ve
proje aç/kaydet ilk native yetenek olur.

Kısıtlar:
- Kullanıcı komutları basit kalmalı; Windows'ta tek komut (`npm run studio`), çift tıkla paket (ADR-0014).
- Eski uygulamanın F2/F3/F4 testleri (birim 268, e2e 82) taşımadan sonra da yeşil kalmalı: F8 taşıması bu baseline'a
  dayanır (ADR-0013). Eski kodun yolları kendi köküne görelidir; tek bilinen dış yol `test/unit/lab.test.js`'in
  `../docs/libraries/CATALOG.md` okumasıdır.
- Electron uygulama adı ve `userData` klasörü iki uygulamada aynı olursa tek örnek kilidi ve `localStorage` paylaşılır.
- `lab/` denemeleri (F4) eski uygulamanın `node_modules`'una ve Vite'ına bağlı.

## Seçenekler

### A. `legacy/app/` + yeni uygulama `studio/`, iki bağımsız paket
Eski uygulama klasörüyle birlikte (kendi `package.json`, `node_modules`, testleri, `lab/`'ı) `legacy/app/`'e taşınır.
Yeni uygulama `studio/` altında kendi `package.json`'ı ile kurulur.
- Artı: Eski uygulama kendi içinde bütün kalır, testleri yol değişmeden koşar. Yeni yapıya eski bağımlılık (gsap,
  meyda, MediaPipe) taşınmaz. Eski belgelerdeki `app/...` yolları belirsizleşmez (hep eski kodu gösterir).
- Eksi: İki `npm install` (yalnız eski testleri koşan geliştirme makinesinde). Kullanıcı `cd app` yerine `cd studio`.

### B. npm workspaces (kök `package.json`, `legacy/app` + `studio` çalışma alanı)
- Artı: Tek `npm install`, ortak paketler bir kez.
- Eksi: Paketler köke kaldırılır (hoisting); eski script'ler (`copy-wasm`, postinstall, Electron ikili yolu)
  `node_modules`'u kendi kökünde varsayıyor → eski kod değişir. Salt okunur kuralıyla çelişir. Doğrulanmamış risk.

### C. Yeni uygulama yine `app/` adıyla
- Artı: Komutlar ve CLAUDE.md yolları aynı kalır.
- Eksi: ADR-0004 tablosu, `/port-effect`, F2–F4 belgelerindeki `app/src/...` yolları sessizce yeni kodu gösterir;
  F8 taşımasında karışıklık.

## Karar

**A.**

### 1. Kök düzeni
```
legacy/app/           eski prototip, olduğu gibi (kendi package.json, testler, baseline'lar, lab/). Salt okunur.
studio/               yeni uygulama (tek package.json)
  package.json        bağımlılıklar TAM sürüm (^/~ yok); three 0.181.x tek kopya (ADR-0005)
  index.html          kontrol penceresi          projector.html   projektör penceresi (canvas, saf siyah)
  vite.config.js      çok sayfalı build (index + projector), Vitest bloğu
  playwright.config.js  chromium + electron projeleri (ADR-0013)
  electron-builder.config.mjs   ADR-0014
  src/
    config.js         platform sayıları (tek kaynak; electron/config.js de buradan okur)
    main.js           giriş: platform seç → store → render → ui; window.studio
    core/             web çekirdek
      graph/          model, komutlar, kurallar, geçmiş, store (ADR-0017). SAF: three/DOM/platform yok
      project/        dosya biçimi, sürüm taşıma, otomatik kayıt zamanlayıcısı (ADR-0017). SAF
      render/         WebGPURenderer, program sahnesi, güvenlik bileşimi (yüz koruma), projektör bağlantısı,
                      graph → render köprüsü (ADR-0018)
    operators/        operatörler (ADR-0018): registry.js, types.js, README.md, _template/, <id>/
    platform/         adaptör: index.js (seçim), browser.js, electron.js
    ui/               arayüz (ADR-0015; F6'da Sahne görünümü). F5'te tasarımsız teknik kabuk
  electron/           masaüstü kabuğu (F3 kabuğundan evrilir): main.js, preload.cjs, run.mjs, config.js, lib/
  public/             yerel varlıklar (çevrimdışı)
  scripts/            Node script'leri (ADR-0009): postinstall, paketle, ...
  test/unit/  test/e2e/  test/baselines/
  lab/                kütüphane denemeleri (ADR-0012), ilk yeni deneme geldiğinde açılır (F4 sözleşmesi)
```

### 2. Katman sınırları (birim testiyle zorlanır)
- `studio/**` hiçbir şeyi `legacy/`'den içe aktarmaz. Eski koddan yararlanılacak dosya **kopyalanıp uyarlanır**
  (F4 `lab/proje-durum`, F3 kabuğu, F8 efektleri).
- `src/core/graph/` ve `src/core/project/`: `three`, DOM globalleri (`window`, `document`), `platform/`, `ui/`,
  `electron` içe aktarmaz. Node'da (Vitest) çalışır.
- `src/core/**` `platform/` ve `ui/`'ı içe aktarmaz; platform `main.js`'te enjekte edilir.
- `src/operators/**` yalnız `three`, `three/tsl`, `three/webgpu`, `core/render`'ın operatöre açtığı yardımcılar ve
  kendi klasörünü içe aktarır (ADR-0018).
- `electron/**` `src/`'den yalnız `src/config.js`'i okur (pencere adları, sayfa adları).

### 3. Platform adaptörü
Çekirdeğin dış dünyadan istediği her şey tek arayüzden geçer. F5 yüzü:
```
platform = {
  kind: 'browser' | 'electron',
  autosave: { read(): Promise<string|null>, write(text): Promise<void>, flush(text): void, keepCorrupt(text): Promise<void> },
  project:  { open(): Promise<{ name, text } | null>, save(text, { as, suggestedName }): Promise<{ name } | null> },
  notify(level: 'info'|'warn'|'error', message): void,
}
```
- **Tarayıcı:** otomatik kayıt `localStorage` (tek anahtar, config); aç = `<input type=file>`, kaydet = indirme (Blob);
  `notify` konsola. Boyut büyürse IndexedDB'ye geçiş adaptör içi iştir, ADR gerekmez.
- **Electron:** otomatik kayıt ve dosyalar ana süreçte `fs` ile: `userData/projeler/otomatik-kayit.studyo`, atomik
  yazım (geçici dosya + `rename`), bozuk dosya `*.bozuk-<zaman>.studyo` olarak saklanır. Aç/Kaydet/Farklı kaydet
  native diyaloglarla ana süreçte; **renderer hiçbir zaman dosya yolu göndermez**, yalnız metin alır/verir. Son
  kaydedilen yol pencere başına ana süreçte tutulur. `notify('error')` native mesaj kutusu.
- **Preload:** kontrol penceresine dar bir `preload.cjs` verilir: `contextBridge.exposeInMainWorld('studioHost', …)`
  yalnız yukarıdaki işlevler + menü olayları (`onCommand`). `contextIsolation: true`, `sandbox: true`,
  `nodeIntegration: false` (F3 tabanı) korunur. IPC kanalları sabit listedir; her işleyici gönderenin uygulama
  origin'inden geldiğini ve metin boyutunu (config `project.maxBytes`) denetler. Projektör popup'ı opener'ın
  `webPreferences`'ını (preload dahil) devralır; kabuk bunu ezmez (F3 kuralı).
- **Kabuk ↔ uygulama:** kabuk DOM seçicisi kullanmaz. Projektörü açmak/kapatmak, geri al/yinele, yeni/aç/kaydet için
  sayfadaki `window.studio` API'sini çağırır (menü → `studioHost.onCommand` ya da `executeJavaScript(..., true)`
  kullanıcı jesti). `window.studio` üretimde de vardır; test kancaları yalnız config'te açıkken ve paketli sürümde hiç.

### 4. Komutlar (`studio/` içinde; hepsi Node script'i, ADR-0009)
| Komut | İş |
|---|---|
| `npm install` | bağımlılıklar + Electron ikilisi (postinstall, ağ yoksa uyarıyla geçer) |
| `npm run studio` | masaüstü uygulaması (dist/ eskiyse derler); `-- --smoke` açılıp çıkar |
| `npm run studio:dev` | Vite dev + Electron |
| `npm run dev` | yalnız tarayıcı (geliştirme/test) |
| `npm run build` · `npm run paketle` | Vite build · çift tıkla paket (ADR-0014) |
| `npm test` · `npm run test:e2e` · `test:e2e:electron` · `test:e2e:all` | Vitest · Playwright |

Eski uygulama: `cd legacy/app` → aynı eski komutlar. Portlar çakışmasın diye yeni uygulamanın dev/e2e portları farklıdır
(config). Kullanıcı: `cd studio` → `npm install` → `npm run studio`.

### 5. Taşıma kuralları
- Taşıma tek commit: `app/` → `legacy/app/` (git rename). Aynı commit'te yalnız taşımanın kırdığı yollar düzeltilir
  (bilinen: `test/unit/lab.test.js` CATALOG yolu `../../docs/...`). Bundan sonra `legacy/` salt okunur:
  `.claude/settings.json`'a `Edit(legacy/**)` ve `Write(legacy/**)` yasağı eklenir.
- `legacy/app/test/baselines/*.json` F8 regresyonunun referansıdır; yeni testler bu dosyaları **okuyabilir**, kopyalamaz.
- `legacy/` F8 bitip kullanıcı onaylayınca silinir ya da arşivlenir (ayrı karar).
- Yeni uygulamanın adı **"Playground"** (depo klasörünün adı; 2026-12-01 kullanıcı kararı). Paket dosya adı ve görünen
  ad aynıdır (ASCII). Eski kabuk "Projeksiyon Stüdyosu" adıyla kalır; adlar ayrıştığı için ikisi aynı anda açılabilir. Yeni uygulamanın dosyaları `userData/projeler/` altındadır,
  eskisininkine dokunmaz.

## Sonuçlar

- Kolaylaşan: Eski uygulama ve testleri dokunulmadan çalışır; yeni yapı temiz bağımlılık listesiyle başlar; native
  yetenekler tek arayüzde, tarayıcıda e2e ile denenebilir.
- Zorlaşan: Geliştirme makinesinde iki kurulum; eski testleri koşmak için `legacy/app`'te `npm install` +
  `npm run fetch-models`. Kullanıcının alışkın olduğu `cd app` → `cd studio`.
- Etkilenen: CLAUDE.md (komutlar, yollar), `.claude/settings.json`, `/new-operator`, `/port-effect`, `/test-studio`,
  `/add-library` skill'leri ve `operator-author` agent'ındaki yollar (ana oturum günceller), ARCHITECTURE.md.
- Doğrulanacaklar:
  - `git mv app legacy/app` yok sayılan dosyaları (`node_modules`, modeller, MediaPipe wasm) da taşıyor mu; taşımıyorsa
    `legacy/app`'te yeniden kurulum.
  - Preload'lu kontrol penceresinde projektör popup'ı hâlâ aynı süreçte açılıyor ve canvas'a çizilebiliyor mu (F3 R1
    koşulu). Değilse yedek: Electron'da da tarayıcı adaptörü (`studio://app` origin'inde `localStorage` kalıcı), `fs`
    sonraki faza.
  - Windows'ta `fs.rename` mevcut dosyanın üstüne yazarken `EPERM` (antivirüs) → config'te sınırlı yeniden deneme.
