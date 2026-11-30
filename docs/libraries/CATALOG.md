# Kütüphane kataloğu

Projede kullanılan ya da aday olan açık kaynak kütüphaneler. Yeni kütüphane `/add-library` skill'iyle eklenir.
Doğrulama `lib-scout` agent'ıyla yapılır: sürüm, lisans, WebGPU/Electron uyumu, bakım durumu.

**Durum:** `kullanılıyor` · `seçildi` (ADR'li, henüz eklenmedi) · `deneniyor` (kaynakla doğrulandı, uygulama içi denemede) · `aday` (kaynakla doğrulandı, denenmedi; aşağıdaki F3 bölümünde "doğrulanmadı" diye işaretlenen alanlar hariç) · `ret`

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

## F3 adayları (lib-scout T0, 2026-12-01; kaynaklı doğrulama)

Yaygınlık: GitHub yıldızı ve açık issue GitHub API'den, haftalık indirme npm downloads API'den (2026-11-23..29), sürüm
ve bağımlılıklar npm registry'den. Sayılar 2026-12-01'de okundu. Kimse paket kurmadı; sürüm tam sabitlemesi
(`--save-exact`) T1'de.

### Çalışma ortamı ve bağlantı

| Ad | Sürüm (tarih) | Lisans | Yaygınlık | Uyum ve çevrimdışı | Bakım | Durum |
|---|---|---|---|---|---|---|
| electron | **45.5.0** (2026-11-24). Chromium 156.0.8078.109, Node 24.22.3, V8 15.6; `engines` Node >= 22.12 [E1][E2] | MIT [E1][E3] | 124.218 yıldız; 12,05 M indirme/hafta [E3][E4] | **ESM ana süreç:** 28.0.0'dan beri; `"type":"module"` ya da `.mjs`; preload `"type"`ı yok sayar (ESM preload `.mjs`), sandbox'lı preload ESM import edemez (preload için `.cjs` doğru) [E5]. **`protocol.handle`:** deprecated değil, 25'ten beri; `registerSchemesAsPrivileged` yalnız `ready` öncesi ve bir kez; `standard` olmayan şemada localStorage/IndexedDB kapalı [E6]. **`setWindowOpenHandler`:** güncel, `overrideBrowserWindowOptions` ve `outlivesOpener` var [E7][E8]. **WebGPU varsayılan açık mı:** Electron dokümanında **doğrulanmadı** (komut satırı anahtarı sayfasında ve sürüm notlarında WebGPU yok) [E9]. Chromium'da WebGPU Windows/macOS'ta Chrome 113'ten beri varsayılan [E10]; Electron bakımcısı 2024'te "varsayılan açık görünüyor" dedi, denemeden söylemedi, Linux'ta itiraz edildi [E11]. T1 spike ölçer. **Çevrimdışı:** ikili `npm install` sırasında bir kez indirilir. **Playwright 1.65 `_electron`:** dokümanda "v21+" [E12]; Electron 45.4.1 + Playwright 1.65.1'de yalnız ortamda `ELECTRON_RUN_AS_NODE=1` varsa "Process failed to launch!" (Windows raporu) [E13] | Son push 2026-11-30; 817 açık issue; arşivli değil. 45 kararlı (Ekim 2026, EOL 2027-04-27 tahmini), 46 ön sürüm (beta 2026-12-03 tahmini) [E2][E3] | **kullanılıyor** (F3: kabuk; WebGPU ek anahtarsız, Metal adaptör, açılış ~1,1–1,3 s) |
| ws | **8.23.1** (2026-11-27) [W1][W2] | MIT [W1][W3] | 22.837 yıldız; 397,6 M indirme/hafta [W3][W4] | Saf JS, bağımlılık yok; isteğe bağlı eş (peer) `bufferutil`, `utf-8-validate` (ikisi de `optional`, native, kurulmaz) [W1]. `engines` Node >= 10. Node'un yerleşik `WebSocket`'inin yalnız istemci olduğu **doğrulanmadı** | Son push 2026-11-28; 7 açık issue; 8.23.0, 7.5.14 ve 6.2.7 aynı gün (2026-11-12) yayımlandı, yani eski dallar da bakımda (içerik okunmadı) [W2][W3] | **kullanılıyor** (F3: kumanda sunucusu) |
| qrcode | **1.5.4** (2024-08-05) [Q1][Q2] | MIT [Q1][Q3] | 8.196 yıldız; 40,6 M indirme/hafta [Q3][Q4] | Bağımlılıklar: `pngjs ^5`, `yargs ^15`, `dijkstrajs` (yargs yalnız CLI için; pngjs 5, projedeki pngjs 7 ile ikinci kopya); `browser` alanı var; SVG ve PNG (`toBuffer`) üretir [Q1] | **Son sürüm ve son commit 2024-08-05 (16 ay)**; 128 açık issue; arşivli değil [Q2][Q3] | **kullanılıyor** (F3: QR SVG); bakım riski düşük (algoritma sabit) |
| qrcode-generator | 2.0.4 (2025-08-07) [G1][G2] | MIT [G1][G3] | 2.394 yıldız; 9,2 M indirme/hafta [G3][G4] | **Sıfır bağımlılık**, `exports` ile ESM+CJS+tipler [G5]; SVG etiketi/dizi üretir, PNG üretmez (testte matris doğrudan jsqr'ye verilir) | Son push 2026-02-14; 65 açık issue; arşivli değil [G3] | aday (qrcode sorun çıkarırsa yedek) |
| jsqr | **1.4.0** (2021-04-24) [J1] | Apache-2.0 [J1][J2] | 4.051 yıldız; 7,3 M indirme/hafta [J2][J3] | Bağımlılık yok (yalnız devDependencies); tarayıcı ve Node; yalnız test (QR ekran görüntüsünü çözer) | **Terk edilmiş**: master'daki son commit 2021-08-24; 98 açık issue; arşivli değil [J2][J4] | **kullanılıyor (dev)** (F3 testleri); riski ürüne girmediği için kabul |

Dipnotlar:
- [E1] https://registry.npmjs.org/electron/latest · [E2] https://releases.electronjs.org/release/v45.5.0 ve https://releases.electronjs.org/schedule · [E3] https://api.github.com/repos/electron/electron · [E4] https://api.npmjs.org/downloads/point/last-week/electron · [E5] https://www.electronjs.org/docs/latest/tutorial/esm · [E6] https://www.electronjs.org/docs/latest/api/protocol · [E7] https://www.electronjs.org/docs/latest/api/web-contents · [E8] https://raw.githubusercontent.com/electron/electron/main/docs/api/structures/window-open-handler-response.md · [E9] https://www.electronjs.org/docs/latest/api/command-line-switches · [E10] https://developer.chrome.com/blog/new-in-webgpu-113.md.txt · [E11] https://github.com/electron/electron/issues/41763 · [E12] https://playwright.dev/docs/api/class-electron · [E13] https://github.com/microsoft/playwright/issues/44272
- [W1] https://registry.npmjs.org/ws/8.23.1 · [W2] https://api.github.com/repos/websockets/ws/releases?per_page=4 · [W3] https://api.github.com/repos/websockets/ws · [W4] https://api.npmjs.org/downloads/point/last-week/ws
- [Q1] https://registry.npmjs.org/qrcode/1.5.4 · [Q2] https://api.github.com/repos/soldair/node-qrcode/commits?per_page=3 · [Q3] https://api.github.com/repos/soldair/node-qrcode · [Q4] https://api.npmjs.org/downloads/point/last-week/qrcode
- [G1] https://registry.npmjs.org/qrcode-generator (dist-tags 2.0.4, yayın zamanı) · [G2] aynı kayıt · [G3] https://api.github.com/repos/kazuhikoarase/qrcode-generator · [G4] https://api.npmjs.org/downloads/point/last-week/qrcode-generator · [G5] https://registry.npmjs.org/qrcode-generator/2.0.4
- [J1] https://registry.npmjs.org/jsqr · [J2] https://api.github.com/repos/cozmo/jsQR · [J3] https://api.npmjs.org/downloads/point/last-week/jsqr · [J4] https://api.github.com/repos/cozmo/jsQR/commits?per_page=3

**Electron 45'te plana dokunan davranış değişiklikleri** (https://raw.githubusercontent.com/electron/electron/main/docs/breaking-changes.md, https://www.electronjs.org/blog/electron-45-0, https://www.electronjs.org/docs/latest/api/window-open):
- `window.open()` çocuğunun sandbox/`nodeIntegration` durumu opener'ınkinden farklıysa çocuk ayrı süreçte açılır; opener'da `window.open()` `null` döner, çocukta `window.opener` `null`. Çocuklar varsayılan sandbox'lıdır. Bizim kontrol penceremiz `sandbox: true` olduğundan eşleşme beklenir (belgede açıkça yazmıyor, kuraldan çıkarım); `setWindowOpenHandler`'daki `overrideBrowserWindowOptions` `webPreferences.sandbox`/`nodeIntegration` değerini **değiştirmemeli**. Plan R1 ile doğrudan ilgili, T1 spike'ın ilk maddesi.
- `contents.getLastWebPreferences()` web-contents API sayfasında **yok** (breaking-changes metni onu anıyor); E23'teki "doğrulanacak" geçerli.
- Sandbox'lı preload'da `events`, `timers`, `url` shim'leri ve `Buffer`/`setImmediate` kalktı: `preload.cjs` yalnız `contextBridge`/`ipcRenderer` kullanmalı.
- `setPermissionRequestHandler`: `media` artık yalnız kamera/mikrofon; ekran yakalama `display-capture`.
- `protocol.registerSource()` (45'te deneysel) MIME'ı uzantıdan alır; `protocol.handle` ile elle MIME tablosu hâlâ geçerli yol.
- ASAR dosya tanıtıcıları yalnız `fs` ile çalışır (native eklenti/`child_process` `EBADF`): T8'de asar içindeki wasm/model servisinde not.
- Playwright #44272: test ve `run.mjs` ortamından `ELECTRON_RUN_AS_NODE` silinmeli (Electron tabanlı editörden koşunca ayarlı olabilir).

### Paketleme (ADR-0014 için)

| Ad | Sürüm (tarih) | Lisans | Yaygınlık | Uyum | Bakım | Durum |
|---|---|---|---|---|---|---|
| electron-builder | **26.18.0** npm `latest` (2026-10-20); `v26` etiketi 26.18.1; 27.0.0-alpha.15 (2026-11-21) [B1][B2][B3] | MIT [B1][B4] | 14.730 yıldız; 8,67 M indirme/hafta [B4][B5] | Bildirimsel (`package.json` `build` ya da ayrı dosya), proje düzenini dayatmaz; `--dir` bayrağı "Build unpacked dir. Useful to test." [B6]; `--publish never`. Electron 45 ile uyum **doğrulanmadı** (sürüm notları Electron 45'i anmıyor); T8'de denenir. `extendInfo`/`NSCameraUsageDescription` **doğrulanmadı** (belge sayfası alınamadı) | Son push 2026-11-30; 40 açık issue; arşivli değil; v26 bakım hattı + v27 alfa | **kullanılıyor** (F3 T8: `npm run paketle`, `--dir`; Electron 45 ile çalıştı, asarUnpack gerekmedi; macOS'ta paket adı ASCII olmalı) |
| Electron Forge (`@electron-forge/cli`) | **8.0.1** (2026-09-29); `engines` Node >= 22.13 [F1][F2] | MIT [F1][F3] | 7.175 yıldız; 1,09 M indirme/hafta [F3][F4] | Resmi paketleme kılavuzu bunu önerir [F5]. Vite eklentisi deneysel (7.5.0'dan beri); iki ayrı Vite yapılandırması (`vite.main.config`, `vite.renderer.config`) ve `forge.config`, `package.json` `main` = `.vite/build/main.js`, renderer `base` `./` ister [F6] → mevcut Vite yapısını yeniden düzenletir. Paketlenmemiş klasör hedefi: `package` komutu (belgeden doğrulanmadı). Electron 45 ile uyum **doğrulanmadı** | Son push 2026-11-30; 266 açık issue; arşivli değil | ret (F3: Vite yapısını yeniden düzenletir; electron-builder çalıştı) |
| @electron/packager | 1,67 M indirme/hafta [P1] | (doğrulanmadı) | — | Yalnız Electron + klasör → çalıştırılabilir klasör; yükleyici/imza yok (ADR-0014 seçenek D) | — | aday (yalnız en küçük çözüm gerekirse) |

Dipnotlar: [B1] https://registry.npmjs.org/electron-builder/26.18.0 · [B2] https://registry.npmjs.org/-/package/electron-builder/dist-tags · [B3] https://api.github.com/repos/electron-userland/electron-builder/releases?per_page=3 ve https://github.com/electron-userland/electron-builder/releases/tag/electron-builder%4026.18.0 · [B4] https://api.github.com/repos/electron-userland/electron-builder · [B5] https://api.npmjs.org/downloads/point/last-week/electron-builder · [B6] https://raw.githubusercontent.com/electron-userland/electron-builder/master/packages/electron-builder/src/builder.ts · [F1] https://registry.npmjs.org/@electron-forge/cli/8.0.1 · [F2] https://api.github.com/repos/electron/forge/releases?per_page=3 · [F3] https://api.github.com/repos/electron/forge · [F4] https://api.npmjs.org/downloads/point/last-week/@electron-forge/cli · [F5] https://www.electronjs.org/docs/latest/tutorial/tutorial-packaging · [F6] https://www.electronforge.io/config/plugins/vite · [P1] https://api.npmjs.org/downloads/point/last-week/@electron/packager

### Shadertoy shader adayları (F3 T5; ADR-0002 "doğrudan çeviri" kanıtı)

Ölçüt: kaynağın kendisinde açık lisans (MIT/CC0), tek geçiş, `iChannel` yok, ≤ ~150 satır. **Shadertoy sayfaları
(`shadertoy.com/view/…` ve API) bu araştırmada HTTP 403 verdi; Shadertoy'daki sayfa sürümleri doğrudan doğrulanamadı.**
Kod ve lisans metni aşağıdaki kopyalardan okundu; T5 başlamadan önce ana oturum/kullanıcı Shadertoy sayfasında lisans
başlığını bir kez gözle teyit etmeli.

| # | Shader | Yazar | URL | Lisans (kaynaktaki yer) | Boyut / girdi | Not | Durum |
|---|---|---|---|---|---|---|---|
| 1 | **Grid glow tracer** | Mårten Rånge (mrange) | https://gist.github.com/mrange/653cc6c31598d4a776911b956e5b037c (ham: https://gist.githubusercontent.com/mrange/653cc6c31598d4a776911b956e5b037c/raw/bcf824c8a3ee50bc6c48f29bed3321cbf6e16e9c/shadertoy.glsl) | **CC0**: dosyanın 1. satırı `// CC0: Grid glow tracer`, 2. satır `// Shadertoy compatible`. Yazar kendi gist'inde yayımlıyor (Shadertoy kullanım şartlarından bağımsız). Gist 2025-09-03 | ~70-81 satır, tek `mainImage`; yalnız `iResolution`, `iTime`; `iChannel`/`iMouse` yok. 120 adımlık döngü, 3 oktav gürültü, `tanh` | Siyah zemin üstünde neon ızgara çizgileri: yalnız ışık, maske ile çarpılınca zemin siyah kalır (en uygun). **Shadertoy `view` URL'si kaynakta yok** → plan U-ST-LIC'in "shadertoy.com/view/" koşulu gist URL'sini kabul edecek şekilde gevşetilmeli. TSL notu: `Z[j]` dinamik bileşen indeksi ve `j^=2` iki ayrı değişkene açılmalı | **kullanılıyor** (F3 T5: efekt `gridGlow`; TSL çevirisi maks. fark 1/255; ağır: Apple GPU'da 1080p ~42 ms) |
| 2 | **Star Nest** | Pablo Román Andrioli ("Kali") | https://www.shadertoy.com/view/XlfGRj (erişilemedi); kod kopyası: https://arcade3.readthedocs.io/en/latest/tutorials/shader_toy_glow/star_nest.html | **MIT**: başlık satırları "Star Nest by Pablo Roman Andrioli" / "This content is under the MIT License." (kopyada 1-3. satır; Defold örneği aynı başlığı gösteriyor: https://defold.com/tutorials/shadertoy/). Orijinal Shadertoy sayfası doğrulanamadı. Bir yorumcu Shadertoy şartlarıyla MIT iddiasının çeliştiğini savunuyor (görüş, yazar yanıtlamamış); yazarın kodda yazdığı lisans esas alınıyor | 63 satır, tek geçiş; `iResolution`, `iTime`, `iMouse` (fare dönüşü; TSL'de sabit 0 verilir); `iChannel` yok. 20×17 iç içe döngü | Hacimsel yıldız alanı; tüm kare dolu parlak, maske ile beden içinde ışık olur. Shadertoy `view` URL'si var (U-ST-LIC koşulunu karşılar). Lisans kanıtı kopya metnine dayanıyor | aday (yedek; F3'te Grid glow seçildi) |

Reddedilenler (kısa): iq `4ssSRl` ve `4dBXz3` (MIT başlıklı, https://datasets-server.huggingface.co/rows?dataset=Vipitis/Shadereval-inputs&config=default&split=test&offset=1&length=1 ve `offset=3`; eğitim diyagramı, beden ışığı olarak anlamsız; `iMouse` kullanıyor) · mrange `FieldFx` (`iChannel0` ses dokusu; lisans yalnız Shadertoy açıklamasında) · otaviogood CC0 raymarch'ları `ld2SzK`, `4dSXDd`, `Mlf3R4` (~230-250 satır, `iMouse`; kaynak aynı HF veri kümesi) · dao "Truchet + Kaleidoscope FTW" `7lKSWW` (Godot portu CC0 diyor, orijinal doğrulanamadı; Godot'a özgü, uzun) · NoMercy mirror'ındaki shader'lar (yıldızsız üçüncü taraf, ses uniform'ları, Apache-2.0 kendi yazdıkları).

Öneri sırası: **1. Grid glow tracer** (lisans kaynakta ve yazarın kendi yayın yerinde CC0, yalnız `iTime`/`iResolution`, ışık-siyah zemin uyumu), **2. Star Nest** (Shadertoy URL'si var, 63 satır; lisans kanıtı kopyaya dayanıyor ve `iMouse` var).
