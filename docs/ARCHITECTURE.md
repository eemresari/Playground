# Mimari

Yalnız **kabul edilmiş** ADR'lerden türetilir. Önerilen kararlar "(öneri)" diye işaretlenir.

## Güncel durum (F3)

Çalışan kod `app/` içinde: tek amaçlı projeksiyon platformu (eski mimari: `docs/archive/PLAN-v1.md` §11).

```
app/src/
  main.js                giriş
  config.js              platform sayıları
  engine/                engine (döngü, segmentasyon, yüz koruma), layers, scene, outputWindow, postfx,
                         distanceField, assets, params
  input/                 camera, segmenter, maskStore, faceTracker
  calib/                 homography, calibration, calibrationUI, camProbe
  effects/               registry, types (sözleşme), README (rehber), _template, _cyber,
                         gommage, silhouetteGlow, neonGlitch, hologram, cyberScan
  ui/                    app, controls, icons
app/electron/            masaüstü kabuğu (F3 kanıtı, ADR-0002): main.js, run.mjs, config.js, remote.js,
                         lib/ (appUrl, displays, lan, remoteServer, qr, ...), pages/, remote/
```

- Render: three.js 0.181 `WebGPURenderer` + TSL (ADR-0005). Segmentasyon: MediaPipe tasks-vision.
- İki pencere: kontrol + projektör, tek renderer, iki `CanvasTarget`.
- Efektler projektör uzayında çizer, ışıklar toplamsal birleşir, yüz koruma platformda (ADR-0006).
- Efekt sözleşmesi: `app/src/effects/types.js` + `app/src/effects/README.md`.
- Masaüstü: Electron 45 kabuğu `app/`'i `studio://app` özel protokolüyle (dev'de Vite) açar; projektör penceresi
  popup olarak aynı süreçte, ekran seçimi kabukta; telefon kumandası `ws` sunucusu + QR (kanıt sayfası).
  Kabuk F5'te kendi klasörüne taşınır.

## Hedef (F5 sonrası, ADR-0002 + ADR-0003)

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
