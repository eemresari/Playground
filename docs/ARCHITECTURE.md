# Mimari

Yalnız **kabul edilmiş** ADR'lerden türetilir. Önerilen kararlar "(öneri)" diye işaretlenir.

## Güncel durum (F5)

İki uygulama yan yana (ADR-0016). Yeni uygulama `studio/`, eski prototip `legacy/app/` (salt okunur; F8 taşımasının
kaynağı, F2 baseline'ları, F4 `lab/`; ayrıntısı `docs/archive/PLAN-v1.md` §11).

```
studio/
  src/config.js          platform sayıları (tek kaynak)
  src/main.js            platform seç → store → otomatik kayıt → renderer + köprü → arayüz → window.studio
  src/core/graph/        graph modeli, kurallar, komutlar, şema, geçmiş, store (ADR-0017; saf, Node'da test edilir)
  src/core/project/      proje dosyası (.studyo, kanonik JSON), sürüm taşıma, otomatik kayıt (saf)
  src/core/render/       WebGPURenderer, program sahnesi, güvenlik bileşimi (yüz koruma), projektör, köprü (ADR-0018)
  src/operators/         registry, sözleşme (README, types), _template, _legacy köprüsü, shape
  src/platform/          adaptör: browser (localStorage, indirme) · electron (studioHost, fs)
  src/ui/                F5 teknik kabuk (F6'da Sahne görünümü, ADR-0015)
  electron/              kabuk: main.js, preload.cjs (studioHost), run.mjs, config.js, lib/ (appUrl, displays, files, ipc…)
  test/unit/ test/e2e/   Vitest, Playwright (chromium + electron)
```

- Render: three.js 0.181 `WebGPURenderer` + TSL (ADR-0005). Program sahnesi → render hedefi → güvenlik bileşimi (yüz
  elipsinde kısma, `dimMin` alt sınırı, kapatılamaz) → projektör ve önizleme canvas'ları; her kare `clearColor` siyah.
- Graph: `store.dispatch(komut)` → doğrulama (şema + kurallar) → immer yamaları → geçmiş → abonelik → köprü
  operatör örneklerini kurar/günceller. Undo/redo yama tabanlı.
- Masaüstü: Electron 45, `studio://app` (dev'de Vite), dar `studioHost` preload'u; dosya yolları renderer'a gitmez.
  Projektör popup'ı aynı süreçte, ekran seçimi kabukta.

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
| Çevrimdışı varlıklar, CDN yok | 0006 |
| Sayılar config'te | 0006 |
| macOS + Windows ikisi de çalışır | 0009 |
| `WebGPU-clair-obscur-gommage-codrops/` salt okunur | `.claude/settings.json` |
