# F19b1 E1: nesneye özel efekt katmanı lab sonucu (ADR-0042 "Doğrulanacaklar")

Kaynak: `lab/fx/layers.js` + `layers.html` + `layers-run.mjs` (`node lab/fx/layers-run.mjs [--only=abcd]`, ham sonuç `lab/fx/.tmp/layers.json`),
`lab/fx/fx-pool.js` (üretilir: `node lab/fx/make-pool.mjs`, `src/core/render/fx.js` + 3 satır). Ortam: headless Chromium WebGPU, **Apple Metal (macOS)**;
RTX 5070 ölçülmedi. `src/` dosyalarına dokunulmadı.

## (a) Toplamsal bileşim: OLUMLU (bir ek şartla)
- `renderer.autoClear = false` (try/finally ile geri yükle) + `QuadMesh` (`NodeMaterial`, `fragmentNode = texture(layerRT.texture)`, `depthTest/Write false`,
  `transparent true`, `CustomBlending`, `AddEquation`, `blendSrc One`, `blendSrcAlpha Zero`, `blendDstAlpha One` (taban alfası korunur)) program hedefini silmeden üstüne çizer.
  Ölçüm (HalfFloat 640x360): taban-yalnız (0.8,0,0) korundu; katman-yalnız (0,0.8,0); örtüşme (0.8,0.8,0) = toplam; boş alan (0,0,0).
- Negatif kontrol: `autoClear` açık bırakılırsa taban SİLİNİR (taban piksel 0). Yani bayrak şart; `pattern.js` bu sorunu yaşamaz çünkü sahne render eder (hedefi zaten onun öncesinde bırakır).
- **Kıskaç sorunu:** HalfFloat'ta blend sonucu kıskaçlanmaz. Aynı kanalda 0.8 + 0.8 → **1.6** (One,One). `safety.js` `light × faceK` yapar, kıskaç yok (E161 sorunu): yüz elipsinde >1 değer kısmayı aşar.
  Çözüm ölçüldü: `blendDst = OneMinusSrcColorFactor` (screen: `src + dst·(1−src)`) → 0.959, `[0,1]` girdide sonuç ≤ max(dst,1); küçük değerde toplamsalla aynı, siyah tabanda katmanı aynen verir. **Öneri: screen.**

## (b) createFx katman hedefi + paylaşımlı ara hedef çifti: OLUMLU, en küçük değişiklik 3 satır
- `createFx` zaten `program = { target, width, height }` ile çalışır (yalnız bu üçünü okur): katman için sahte program nesnesi yeter, kod değişikliği gerekmez.
- Paylaşım için tek değişiklik: `createFx({ ..., pingpong })` isteğe bağlı `[rt0, rt1]` (`let pingpong = sharedPingpong;` + `releasePingpong` paylaşımlıysa `return`). Diff: `diff src/core/render/fx.js lab/fx/fx-pool.js`.
- Ölçüm: L1 = bloomFx + bulaniklikFx (2 halka), L2 = zoomGeriBeslemeFx (tek halka, feedback + blit yolu), 4 kare: stok `createFx` (kendi ping-pong) ile paylaşımlı çift **piksel farkı 0** (iki katman); siyah girdide katman çıktısı max 0; fx dispose sonrası paylaşımlı çift kullanılabilir (sahibi havuz). `stats()` aynı.
- Katmanlar sıralı çizildiği için tek çift tüm katmanlara yeter (bir katmanın zinciri bitmeden sonrakine geçilmez). Tüm-çıktı zinciri de aynı çifti kullanabilir.

## (c) Group'u sahneler arası taşımak: OLUMLU
- Gerçek operatörler (suru, sivi, reaksiyonDifuzyon, model) tabandan `layerScene.add(group)` ile katmana, geri `program.scene.add(group)` ile taşındı (60+60+30 kare). Hata/uyarı 0.
  Compute `update` içinde `renderer.compute` ile koşar (sahneye bağlı değil); sürü/sıvı/RD katmanda da ilerler (kare farkı >0 piksel), geri dönüşte devam eder. Model ışığı `material.lightsNode` ile (sahnede ışık yok): taban ve katmanda piksel farkı **0**.
- Taşıma maliyeti: ilk kare ≈ 1-1.6 ms (boru hattı aynı hedef biçimi: katman hedefi program hedefiyle AYNI seçenekler: HalfFloat + depthBuffer). Model'in ilk çizimi 157 ms ama bu ilk derleme, taşıma değil.
- Şartlar (E3): katman hedefi `depthBuffer: true` (model materyali depth test eder, +8 MB/1080p); aynı kamera (`program.camera`); `renderer.render(layerScene, camera)` hedefi siyaha temizler (autoClear açık, istenen).
  Opaklık (`ctx.opacity`) ve yüz kısması (`ctx.face`) uniform/materyal içinde: sahneden bağımsız. Boş katman sahnesi bırakılırsa (nesne başka yere dönerse) hiçbir çizim kalmaz.
- Doğrulanmadı: gerçek GLB (taslak `BoxGeometry` + `MeshStandardNodeMaterial` ve `ctx.assets` taslağıyla denendi), `needs: body/hand` bağlı (ctx.body yoktu), bridge'in gerçek `attach/remove` yolu (entegre yalnız E3'te).

## (d) Kare süresi ve bellek (3 canlı sim nesnesi dahil taban; halkalar = bloomFx + bulaniklikFx; ms = GPU tam kare, medyan, 90 kare, Apple Metal)
| Senaryo | 1080p ms (p95) | 1080p MB | 4K ms (p95) | 4K MB |
|---|---|---|---|---|
| taban, fx yok | 2.1 (2.8) | 24 | 2.5 (3.1) | 95 |
| tüm-çıktı 6 halka (bugünkü maxActive) | 10.4 (11.0) | 57 | 48.5 (49.9) | 223 |
| 1 katman × 2 halka | 4.9 (5.9) | 64 | 18.1 (19.1) | 254 |
| **3 katman × 2 halka** | **11.4 (12.2)** | **112** | **49.5 (50.3)** | **444** |
| 3 katman × 2 + tüm-çıktı 6 (en kötü) | 19.0 (19.7) | 129 | 95.6 (97.4) | 509 |
- Halka başı ≈ 1.5 ms (1080p), ≈ 8 ms (4K) (bloom + blur gibi ağır halkalar); katman başı sabit maliyet küçük (≈ +0.2 ms). Kare başı CPU kaydı ≤ 1.8 ms. Bellek = render edilen tüm hedefler (HalfFloat 8 B/px, derinlik 4 B/px; bloom/blur iç hedefleri dahil, sürücü ek yükü hariç, hesaplanmış).
- 4K'da bugünkü 6 halkalı tüm-çıktı zaten 48 ms (Mac): sorun katmandan değil halka sayısından; çıktı 1080p ise katmanlar sığar.

## Öneri
- `maxLayers: 3`, `maxLayerRings: 6` (ADR değeri) korunur: 1080p'de 11.4 ms (60 fps içinde), tüm-çıktı 6 ile birlikte en kötü durum 19 ms (Mac; hafif halkalarda daha az). Toplam tavan sorusu Emre'ye açık not: katman 6 + tüm-çıktı 6 = 12 halka 1080p'de 60 fps'i aşabilir (aşımda `stats().layers.skipped` yeterli, ek sayı gerekmez).
- Bellek bütçesi: 3 katman 1080p +88 MB, 4K +349 MB.

## E3 uygulama tarifi
1. `fx.js`: `createFx({ config, program, pingpong, now })`; `pingpong` verilirse yaratılmaz/bırakılmaz (`make-pool.mjs` diff'i aynen). Katman için `program = { target: layerRT, width, height }` (getter'lı nesne; boyut `program.width/height` her kare okunur).
2. Yeni `fxLayers.js`: kümeyi anahtar (sıralı kimlikler) → `{ rt (HalfFloat + depthBuffer, program.target ile aynı seçenekler), scene, fx, comp }` tutar; ortak `pingpong` çifti (program boyutu, `setSize` ile izlenir) ve bileşim quad'ı (a'daki materyal, `blendDst = OneMinusSrcColor`).
3. `drawProgram` sırası: `render(program.scene → program.target)`; her katman için `setRenderTarget(layer.rt); render(layer.scene)` → `layer.fx.render(renderer)` (halkalar katman hedefinde biter) → `drawComposite(program.target)` (autoClear try/finally); sonra postfx → tüm-çıktı fx (aynı `pingpong`) → desen → güvenlik.
4. Bileşim: `renderer.autoClear = false` yalnız quad çizimi süresince, `finally` ile geri; hedef `program.target`.
5. Bridge: `scene.add(group)` aynen kalır; `fxLayers.sync(map nodeId → küme)` ilgili `Group`'u `layer.scene.add(group)` ile taşır, katman kalkınca/atlanınca/hata olunca `program.scene.add(group)` (renderOrder korunur). Gövde quad'ı ve bodyLight nesneleri hiç taşınmaz.
6. Hedefli fx yoksa `fxLayers` hiçbir hedef/geçiş kurmaz (null, `fx` emsali: ilk boş olmayan listede kurulur).
7. Katman hedefi/pingpong boyutu `program.width/height` değişince `setSize`; `maxLayers`/`maxLayerRings` aşımı `skipped++`, nesneler tabanda kalır (taşınmaz).
8. Katman sırası: ilk fx'lerinin `state.order` sırası; bileşim sırası bu.
9. Test kancası: `stats().layers = { active, rings, skipped }` + (E2/E3 birim) `fxLayers` saf kümeleme işlevi GPU'suz.
10. ADR-0042 metin düzeltmesi (anlam değil ifade): madde 3/4'teki "toplamsal ... `clamp(0,1)`" blend ile kıskaçlanamaz; bileşim `src + dst·(1−src)` (screen) olarak yazılmalı.
