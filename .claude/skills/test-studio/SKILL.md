---
name: test-studio
description: Stüdyo projesinin test tarifi - birim (Vitest) ve e2e (Playwright, headless Chromium/Electron, WebGPU, sahte kamera/ses) komutları, her fazda koşan zorunlu kontroller (siyah zemin, yüz koruma, konsol), piksel yardımcıları ve baseline kuralları. test-engineer ve e2e-verifier bunu kullanır; testleri çalıştırmak ya da yeni test yazmak gerektiğinde kullan.
---

# /test-studio

> F2'de kuruldu (ADR-0013). Yapılandırma: `studio/vite.config.js` (test bloğu), `studio/playwright.config.js`,
> tüm eşik/tolerans/süreler `studio/test/e2e/e2e.config.js`. Eski uygulamanınki `legacy/app/` altında aynı düzende. Testte sabit sayı yazma, config'e ekle.

## Komutlar (`cd studio`; eski uygulama `cd legacy/app`)
| Ne | Komut | Süre (M-serisi) |
|---|---|---|
| Build | `npm run build` | |
| Birim, sessiz (agent'lar bunu kullanır) | `npm run test:q 2>&1 \| tail -30` (dot + silent, perf hariç) | ~3 s |
| E2E Chromium, sessiz | `npm run test:e2e:q 2>&1 \| tail -40` (dot reporter) | ~1,2 dk |
| Birim testleri | `npm test` (Vitest 5, `test/unit/**/*.test.js`, Node ortamı) | ~3 s |
| Perf testi | `npm run test:perf` (`npm test` sonunda ayrı koşar: `perf-core` paralel koşuda gürültülü, eşik aynı; tek başına tekrar için bunu kullan) | |
| E2E Chromium | `npm run test:e2e` (Playwright 1.65, `--project=chromium`) | ~1,2 dk |
| Baseline güncelle | `npm run test:e2e:update` (`--update-snapshots=all`) | |
| Tek test tekrar | `npx playwright test -g "E3" --repeat-each=10` | |
| E2E Electron | `npm run test:e2e:electron` (`--project=electron`, yalnız `test/e2e/electron/*`, ADR-0031) | ~1 dk |
| E2E ikisi | `npm run test:e2e:all` (faz kapısında bir kez, yalnız Electron'a dokunan fazda) | ~2 dk |

İlk kurulum: `npx playwright install chromium`, `npm run fetch-models` (modeller gitignore'da). `global-setup.js`
eksik model/Chromium'da anlaşılır hatayla düşer, sahte kamera videosunu yoksa üretir.

Koşu disiplini (ADR-0025): geliştirirken bir kez koş, yalnız düşen testi `--repeat-each` ile tekrarla. Tam e2e
paketi agent çağrısı başına en fazla bir kez; Electron projesi yalnız faz Electron'a dokunduysa. Çıktı her zaman
sessiz reporter + `tail`; ham log bağlama dökülmez (gerekirse `> test-results/log.txt` ve `grep`).

## Test bütçesi (ADR-0031)
Birim ≈ 500 vaka, e2e Chromium ≤ 45, Electron ≤ 12. Yeni operatör/fx **kendi test dosyasını açmaz**: parametrik
`operators-contract.test.js` (manifestlerden okur) ve tek "tüm fx" e2e döngüsü kapsar. Yeni test yazmadan önce mevcut
dosyaya tablo satırı ekle; bütçe aşılıyorsa eskisini birleştir. Test yardımcıları, CSS, metin içerikleri test edilmez.
Dokunulmaz: yüz koruma, siyah zemin, karartma, graph/kalıcılık, sinyal bağlama, sözleşme, paket içeriği, Electron sertleştirme.

## Zorunlu kontroller (her faz, her e2e koşusu)
1. **Konsol:** `console.error` ve `pageerror` yok (`helpers/console.js`; `warning` sayılmaz, Chromium her açılışta
   GL uyarısı basar). İzin listesi `e2e.config.js`'te, boş tutulur.
2. **Gerçek WebGPU:** `assertRealWebGPU` (`helpers/gpu.js`): `isWebGPUBackend === true` **ve** adaptör
   `swiftshader` değil **ve** `isFallbackAdapter === false`. Yalnız `isWebGPUBackend` yetmez (headless shell'de
   SwiftShader'da da true döner).
3. **Siyah zemin** (`black.spec.js`): boş sahnede tüm pikseller 0; efektli sahnede 4 köşe yaması 0. Her siyah testi
   pozitif kontrol taşır (WebGPU + döngü canlı + gövde yanıyor), yoksa çizmeyen ekran yanlış-geçer.
4. **Yüz koruma** (`face.spec.js`, `?testmask=1`): yüz/gövde oranı **lineer ışıkta** ≤ 0.20 (bloom açık ≤ 0.25).
5. **Regresyon** (`signatures.spec.js`): baseline piksel imzaları tolerans içinde.

## Headless Chromium (F2'de doğrulandı, macOS Metal)
- `headless: true`, **`channel: 'chromium'` zorunlu** (kanalsız headless shell SwiftShader verir → device lost).
  Bayraklar: `--enable-unsafe-webgpu --ignore-gpu-blocklist`. Yedek: `channel: 'chrome'` (sistem Chrome).
- Sahte kamera: `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream
  --use-file-for-fake-video-capture=<y4m>`. Video `scripts/make-fake-video.mjs` ile üretilir (Y4M I420 640×360,
  silüet `config.mask.testShape`'ten), `test/fixtures/generated/` (gitignore).
- `?testmask=1`: sentetik silüet + `config.mask.testShape.face` ile yüz elipsi (`faceTracker.setTest`).
- Ortam denemesi: `node test/e2e/spike.mjs <new-headless|chrome|shell|headed|swiftshader>` (dev server 5199'da açık).

## Electron (F3'te doğrulandı, macOS, Electron 45.5.0 / Chromium 156)
- Fixture (`helpers/studio.js`) projeye göre açar: `electron` projesinde `helpers/electron.js` `_electron.launch`
  (ana süreç `electron/main.js`), env `STUDIO_E2E=1`, `STUDIO_URL=about:blank`, test başı geçici `STUDIO_USER_DATA`;
  `ELECTRON_RUN_AS_NODE` silinir (Playwright #44272).
- Chromium anahtarları `STUDIO_E2E_SWITCHES` ile kabuğa geçer (`app.commandLine.appendSwitch`). Playwright'ın kendi
  `--force-color-profile=srgb`'si Electron'a **geçmez**; `e2e.electron.args`'ta açıkça verilir, yoksa P3 ekranlı Mac'te
  renkler kayar (E11/E14 düşer). `--force-device-scale-factor=1`.
- Sahte ekranlar: `STUDIO_FAKE_DISPLAYS=[{id,bounds,primary?}]`. OS pencereyi gerçek ekrana kırpar; testler
  `studioShell.projector.bounds` (istenen sınırlar) ile karşılaştırır.
- Kabuk durumu: `electronApp.evaluate(() => globalThis.studioShell)` → `projector`, `remote`, menü id'leri
  (`projector-toggle`, `remote`, ...). Üretim modu (`studio://app`): `dataset.studioReady/studioBackend`; `window.gommage`
  yalnız Vite dev'de.
- Kumanda: `STUDIO_REMOTE_HOST=127.0.0.1`, `STUDIO_REMOTE_PORT=0`.
- Electron pencereleri headless değildir, ekranda açılır: koşu sırasında Mac'i kullanma. `minimize()` bazı
  oturumlarda OS tarafından uygulanmaz (E21 `hide()` yedeğine düşer).
- Ölçümler `test-results/f3-metrics.json` ve test annotation'larında.
- Paralel e2e koşuları `test-results/`'u ve 5199 portunu paylaşır: aynı anda tek koşu ya da `STUDIO_E2E_PORT`.

## Piksel okuma
- Birincil: popup (Çıktı penceresi) ekran görüntüsü → `pngjs` (`helpers/pixels.js`). Satır 0 = üst.
- Yedek: `renderer.readRenderTargetPixelsAsync(engine.rt, …)` → `Uint16Array` (HalfFloat, lineer), satır 0 = üst.
- Toleranslar `e2e.config.js`'te: renk ±2/255, konum ±1 px.
- Determinizm: `helpers/seed.js` `Math.random`'ı tohumlar (seed config'te). Sahne `localStorage[config.scene.storageKey]`
  ile kurulur.

## Varlık fikstürleri (F6b)
- Depoda (`studio/test/fixtures/assets/`, ≤1,5 MB): WebM/MP4 video, JPEG, WebP, Draco/Meshopt GLB. Komutlar, araç
  sürümleri, sha256: `KAYNAK.md`. Yeniden üretim yalnız bilinçli olarak: `node scripts/make-asset-fixtures.mjs --regen`
  (ffmpeg + `npx @gltf-transform/cli`; ağ gerekir).
- Üretilen (`test/fixtures/generated/assets/`, git dışı): global-setup yoksa üretir (pngjs, elle GLB, sahte/bozuk dosyalar,
  v1 ve eksik varlıklı `.studyo`).
- Yardımcılar `test/e2e/helpers/assets.js`: `importViaInspector` (`setInputFiles`), `dropFiles` (sentetik `DataTransfer`),
  `waitAssetState`, `videoInfo`, `depotFiles`. Okuma `window.studio.assets.status` ve `window.studio.test.assets`.
- `window.studio.assets.import` yalnız depoya alır; graph'a yazmak için aynı `coalesceKey` ile `asset.register` +
  `node.setParam`. Electron protokolünde yol geçişi testi kodlanmış `%2e%2e`/`%2F` ile (çözümlenmemiş `..` normalize olur).

## Baseline kuralları
- `legacy/app/test/baselines/<ad>.json` (ortak) ve `legacy/app/test/baselines/<platform>/<ad>.json` (platforma özel, önce bu okunur).
  Her dosyada commit, `dirty`, platform, adaptör, tarayıcı sürümü, seed ve tekrar sayısı yazılı.
- Platform/adaptör uyuşmazlığında test düşmez, `baseline-uyari` annotation'ı + uyarı verir. Başka platformda
  `test:e2e:update` platform klasörüne yazar, ortak dosyayı ezmez.
- Normal koşuda baseline yoksa test düşer. Güncelleme yalnız bilinçli davranış değişikliğinde, gerekçe ve kullanıcı
  onayıyla; faz commit'inden sonra `dirty: false` için yeniden üretilir.
- `gommage-particles` toleransı geniştir (±%50): "parçacık var mı" kontrolüdür, ince regresyon referansı değildir.

## Kullanıcı kontrolüne kalanlar
Gerçek webcam + kişi, gerçek projektör hizası, Windows/RTX 5070 performansı, ikinci ekran seçimi, görsel beğeni.
Faz raporunda bunlar için tek komutluk deneme talimatı ver.
