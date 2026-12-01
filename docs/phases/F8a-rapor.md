# F8a raporu: Beden efektleri + kamera hattı (arayüzsüz çekirdek) · F7b el/poz

- **Tarih:** 2026-12-01 · **Dal:** `faz/08-beden-efektleri` · **Durum:** onaylandı
- **Plan:** `docs/phases/F8-plan.md` · **ADR:** 0021 (§1 yerini aldı), 0022, 0023, 0024 (Kabul)

## Yapılanlar
- Kamera sağlayıcı + Electron video izni; MediaPipe (selfie seg + pose-lite + el) **worker'da** (ADR-0024); modeller
  SHA-256 doğrulamalı indirme, wasm yerel kopya.
- Maske, kenar alanı, gövde quad'ı, `ctx.body`/`ctx.builtin`, postfx (yalnız beden düğümü varken; yüz bölgesinde
  bloom kaynağı legacy `faceK` ile kısılır).
- Yüz koruma kameradan (`faceSource.js`): yedek elips (gövde kutusu), bayat vision → beden ışığı 0 ve beden nesneleri
  gizli; kamera düşünce maske boşalır, yüz koruma tutma → yedek → sönme. Kapatma yolu yok.
- 5 eski efekt `fromLegacyEffect` köprüsüyle operatör; config birebir (K21, `test/fixtures/legacy-defaults.json`).
- `hand`, `pose` sinyal operatörleri (F7b).
- Kalibrasyon çekirdeği (otomatik 5×4, gecikme, kurulum kaydı `studyo.kurulum`, proje dosyası dışı) + teknik kabuk
  düğmeleri (F8b'de kalkar).

## Testler
- Birim 1405/1406. Düşen: `perf-core.test.js` U-PERF (K12) `addNode` p95 3,10 / 2 ms yalnız tam paralel koşuda;
  tek başına 3/3 geçti (p95 0,36 ms). Graph çekirdeği değişmedi.
- E2E son koşu: Chromium 19/19 (`vision`, `vision-hand`, `body-effects`), Electron 6/6 (`electron/vision`,
  `electron/signals`). Önceki tam koşularda eski spec'lerde gerileme yok; konsol hatası ve dış ağ 0.
- İnceleme: 1 kritik (kamera düşünce ışık yanık kalıyordu), 3 orta, 7 düşük; hepsi düzeltildi (1 tur).

## Ölçümler
| Ölçüt | Değer |
|---|---|
| T1 spike, vision ana iş parçacığında | Electron 120 Hz FPS oranı 0,61 (eşik 0,85) → ADR-0024 |
| FPS oranı vision açık/kapalı (worker) | 1,00 (Chromium 60/60, Electron 120/120) |
| Worker p50 seg / poz / el, rtt | 9 / 9 / 7 ms, ~18 ms |
| Yüz koruma gerçek hat oranı | 0,087 (eşik 0,25) |
| Kamera durunca ışık 0 | 655 ms (staleMs 500) |
| Gommage F2 gövde RGB | 204,196,200 = baseline |
| K6 verifyNoise | 2,59e-4 (aynı ortamda legacy 2,6e-4; eşik 3e-4, kullanıcı kararı) |
| K2 hologram / cyberScan A/B kısma | %84,7–87,6 (kabul ≥ %80, kullanıcı kararı) |
| K7 el present (Electron) | 924 ms, σ 0 |
| Paket boyutu | +~43 MB (wasm 29, model 14) |

## Kasıtlı değişen testler (K22)
E54 (Electron kamera izni verilir), `safety.test.js` K18 (`config.safety` = face + vision), U-BOUND-6 (köprü yalnız
5 efekte), U-STR-5 (`legacy/` deseni), U-STR-2b (`camera.js` → `calib/setup.js`, `vision.worker.js` →
tasks-vision), U-EL-PROTO-13, U-EL-MIC-3, U-DEP-5, U-DEP-12, U-EL-POST-1/4/5, kamera zaman aşımı testi.

## Kullanıcı kontrolü
Gerçek webcam + macOS izin istemi; projektörde gerçek yüzde göz güvenliği ve yedek elips boyutu; kamera çıkarılınca
ışığın sönmesi; hologram/cyberScan kısmasının gözle kontrolü; el/poz eşikleri; Windows + RTX 5070 FPS ve paketli
sürümde model/wasm.

## Açık kalanlar
Fikstür fotoğraf lisansı belgesiz (repoya girmez); yanıtsız izin isteminde `start` zaman aşımına uğramaz; gommage
Inspector alt grup başlıkları yok (~100 parametre); cyber efektlerinin ortak kodu 3 kopya; Electron'da bloom'suz K1
baseline'ı yapılamadı; `petal.glb`/`dustParticle.png` kaynağı doğrulanmadı (legacy'den taşınan not).
