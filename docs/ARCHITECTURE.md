# Mimari

Yalnız **kabul edilmiş** ADR'lerden türetilir. Önerilen kararlar "(öneri)" diye işaretlenir.

## Güncel durum (F6b)

İki uygulama yan yana (ADR-0016). Yeni uygulama `studio/`, eski prototip `legacy/app/` (salt okunur; F8 taşımasının
kaynağı, F2 baseline'ları, F4 `lab/`; ayrıntısı `docs/archive/PLAN-v1.md` §11).

```
studio/
  src/config.js          platform sayıları (tek kaynak)
  src/main.js            platform seç → store → otomatik kayıt → renderer + köprü → arayüz → window.studio
  src/core/graph/        graph modeli, kurallar, komutlar, şema, geçmiş, store (ADR-0017; saf, Node'da test edilir)
  src/core/project/      proje dosyası (.studyo, kanonik JSON, sürüm 3: `assets` tablosu + `surfaces` listesi, ADR-0046), sürüm taşıma, otomatik kayıt (saf)
  src/core/assets/       varlık imzası, kimlik/ad/boyut doğrulaması, Türkçe iletiler (saf; ADR-0020)
  src/core/render/       WebGPURenderer, program sahnesi, güvenlik bileşimi (yüz koruma), projektör, köprü (ADR-0018),
                         varlık yükleyicileri (doku/video/glTF + Draco/Meshopt, başvuru sayımı, yer tutucu; ADR-0020 §9)
  src/operators/         registry, sözleşme (README, types), _template, _legacy köprüsü; shape, line, text, image, video,
                         model (nesne), lfo, audio, lirik (sinyal)
  src/platform/          adaptör: browser (localStorage, indirme, IndexedDB varlık deposu) · electron (studioHost, fs)
  src/ui/                Sahne görünümü A (dockview paneller, Outliner, Inspector, + Bağla, Kütüphane + dosya bırakma; ADR-0015)
  electron/              kabuk: main.js, preload.cjs (studioHost), run.mjs, config.js, lib/ (appUrl, displays, files, ipc,
                         assets: içerik adresli depo, assetProtocol: varlik://depo/<sha256> + Range…)
  test/unit/ test/e2e/   Vitest, Playwright (chromium + electron)
```

- Render: three.js 0.181 `WebGPURenderer` + TSL (ADR-0005). Program sahnesi → render hedefi → hedefli fx katmanları (ADR-0042: hedef nesneler katman sahnesine çizilir, katmanın fx
  zinciri, screen bileşimle tabana eklenir; en çok `fx.maxLayers`) → beden son işlemi (`postfx`) → yüzeyler (ADR-0046: her yüzeyin kendi sahnesi/hedefi/fx zinciri, köşe homografisiyle bükülüp
  screen bileşimle eklenir; yüzey yokken hiçbir şey kurulmaz) → sıralı tüm-çıktı
  efektleri (`kind:'fx'`, ADR-0030) → güvenlik bileşimi (yüz
  elipsinde kısma, `dimMin` alt sınırı, kapatılamaz) → projektör ve önizleme canvas'ları; her kare `clearColor` siyah.
- Kopyala/yapıştır/çoğalt (ADR-0043): pano renderer belleğinde düz JSON (`core/graph/clipboard.js` + `ui/clipboard-session.js`, proje değişiminde yaşar), atomik `nodes.paste`; Electron'da ⌘C/⌘V/⌘D Düzen menüsünün (odak metin alanındaysa yerel).
- Graph: `store.dispatch(komut)` → doğrulama (şema + kurallar) → immer yamaları → geçmiş → abonelik → köprü
  operatör örneklerini kurar/günceller. Undo/redo yama tabanlı.
- Masaüstü: Electron 45, `studio://app` (dev'de Vite), dar `studioHost` preload'u; dosya yolları renderer'a gitmez.
  Projektör popup'ı aynı süreçte, ekran seçimi kabukta.
- Varlıklar (ADR-0020): kullanıcı dosyası renderer'da `File` olarak alınır, içerik imzasıyla denetlenir, sha256 adıyla
  uygulama deposuna yazılır (Electron `userData/varliklar/` IPC parçalarıyla; tarayıcı IndexedDB). Proje yalnız kimlik +
  künye taşır. Electron'da renderer dosyayı `varlik://depo/<sha256>` (salt okunur, Range, yol yok) ile okur, tarayıcıda
  `blob:`. Eksik varlık → yükleme uyarısı + yer tutucu; proje reddedilmez. CSP'de yalnız `'wasm-unsafe-eval'` (çözücüler).

## Hedef (ADR-0002 + ADR-0003; F6–F8 ve sonrası)

```
çekirdek (web, tarayıcıda da çalışır)
  graph modeli ─ proje dosyası (JSON) ─ undo/redo
  operatörler: nesne · davranış · sinyal · görüntü · beden efekti      (Claude yazar)
  render: three.js WebGPU, projektör uzayı, saf siyah çıktı, yüz koruma
  girdi: kamera · segmentasyon · el/poz · ses analizi
ui
  çatısız vanilla ESM, paneller dockview-core, kontroller tasarıma göre (ADR-0015)
  Sahne görünümü (Outliner · Viewport · Inspector · "bağla")   → önce
  Node görünümü                                                → sonra
  pencereler: Program · Preview · Simülasyon · Vision katmanları · projektör çıktısı
platform adaptörü (ADR-0002)
  tarayıcı: kısıtlı   |   Electron: dosya, yerel sunucu, OSC, Syphon/Spout/NDI, kayıt
kumanda (ADR-0007)
  stüdyonun sunduğu web sayfası ⇄ WebSocket
```

Klasör yapısı ve operatör sözleşmesi F5'te ayrı ADR'lerle kesinleşir. `app/` o zaman `legacy/app/`'e taşınır (ADR-0004).

Dağıtım: electron-builder ile paketlenmemiş klasör (Windows exe, macOS .app), her platform kendi makinesinde paketlenir;
yükleyici, imza ve otomatik güncelleme sonraki ADR'lerde (ADR-0014).

## Değişmez kurallar

| Kural | ADR |
|---|---|
| three.js 0.181.x, yükseltme yok | 0005 |
| Yüz koruma platformda, hiçbir operatör kapatamaz | 0006 |
| Çıktı zemini saf siyah | 0006 |
| Çevrimdışı varlıklar, CDN yok (istisna: isteğe bağlı lirik girdisi, yalnız ana süreçten LRCLIB, diske önbellek; renderer ağ kullanmaz) | 0006, 0041 |
| Sayılar config'te | 0006 |
| macOS + Windows ikisi de çalışır | 0009 |
| `WebGPU-clair-obscur-gommage-codrops/` salt okunur | `.claude/settings.json` |
