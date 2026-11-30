# Kütüphane kataloğu

Projede kullanılan ya da aday olan açık kaynak kütüphaneler. Yeni kütüphane `/add-library` skill'iyle eklenir.
Doğrulama `lib-scout` agent'ıyla yapılır: sürüm, lisans, WebGPU/Electron uyumu, bakım durumu.

**Durum:** `kullanılıyor` · `seçildi` (ADR'li, henüz eklenmedi) · `aday` (doğrulanmadı) · `ret`

## Kullanılıyor (app/package.json)

| Ad | Sürüm | Lisans | Kullanım | Not |
|---|---|---|---|---|
| three | ^0.181.0 (0.181.2) | MIT | Render, TSL | ADR-0005, yükseltme yok |
| @mediapipe/tasks-vision | ^1.2.2 | Apache-2.0 | Segmentasyon, poz | wasm yerelde (`copy-wasm`) |
| gsap | ^3.14.2 | (doğrulanacak) | Animasyon zamanlaması | |
| three-msdf-text-utils | 1.2.1 | MIT | MSDF metin | 1.5.0 build kırıyor (PLAN-v1 Faz 0) |
| vite | ^7.3.1 | MIT | Build | dev |
| vitest | 5.1.2 | MIT | Birim testleri | dev, tam sürüm; Node ^22.12 / ^24 / >=26 (F2, ADR-0013) |
| @playwright/test | 1.65.1 | Apache-2.0 | E2E (headless Chromium, WebGPU, sahte kamera) | dev, tam sürüm; Chromium 159 (F2, ADR-0013) |
| pngjs | 7.0.0 | MIT | E2E piksel okuma (ekran görüntüsü PNG) | dev, tam sürüm (F2) |

Lisanslar `app/THIRD_PARTY.md` ile karşılaştırılıp F4'te doğrulanacak.

## Adaylar (F4'te doğrulanacak; hiçbiri henüz doğrulanmadı)

| Alan | Aday | Ne için |
|---|---|---|
| Ses | Meyda | Ses öznitelikleri (RMS, spektral, MFCC) |
| Ses | essentia.js | Beat/tempo, onset |
| Ses | Tone.js | Ses üretimi (sonification) |
| Ses / görsel | butterchurn | Milkdrop visualizer (WebGL → HTML Kaynak yolu) |
| Görüntü | MediaPipe Hand/Gesture Landmarker | El noktaları, jestler |
| Görüntü | OpenCV.js | Kalibrasyon v2, optik akış |
| Görüntü | ONNX Runtime Web | Derinlik tahmini vb. modeller (WebGPU EP) |
| Görsel | lygia | Shader fonksiyon kütüphanesi (lisansı doğrulanacak) |
| Görsel | ISF arşivi | Hazır shader efektleri |
| Görsel | Hydra | Canlı kodla görsel (fikir kaynağı) |
| Fizik | Rapier | 2D/3D fizik (wasm) |
| Animasyon | Theatre.js | Keyframe timeline editörü |
| Animasyon | lottie-web | 2D animasyon dosyaları |
| Arayüz | dockview | Yerleştirilebilir paneller |
| Arayüz | Rete.js / xyflow | Node editörü |
| Kayıt | WebCodecs + Mediabunny | Video/ses kaydı |
| Bağlantı | osc.js / node-osc | OSC |
| Bağlantı | Syphon / Spout / NDI eklentileri | Görüntü paylaşımı (ADR-0008) |
