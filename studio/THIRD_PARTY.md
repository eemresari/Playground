# Üçüncü taraf kaynaklar (studio/)

Yeni uygulamanın dağıtıma giren kütüphaneleri ve varlıkları. Eski prototipinki: `legacy/app/THIRD_PARTY.md`.
Eski koddan bir efekt ya da varlık taşındığında (F8) ilgili satır buraya da eklenir.

| Ne | Kaynak | Lisans | Not |
|---|---|---|---|
| three 0.181.2 | [mrdoob/three.js](https://github.com/mrdoob/three.js) | MIT | Vite `dist/` içine gömer (ADR-0005) |
| immer 11.2.14 | [immerjs/immer](https://github.com/immerjs/immer) | MIT | Graph durumu, yamalar (ADR-0017) |
| valibot 1.5.0 | [fabian-hiller/valibot](https://github.com/fabian-hiller/valibot) | MIT | Komut ve proje dosyası şeması (ADR-0017) |
| realtime-bpm-analyzer 6.3.1 | [dlepaux/realtime-bpm-analyzer](https://github.com/dlepaux/realtime-bpm-analyzer) | Apache-2.0 | Canlı BPM, AudioWorklet işlemcisi `?url` ile yerel (ADR-0019) |
| dockview-core 8.11.0 | [mathuo/dockview](https://github.com/mathuo/dockview) | MIT | Yerleştirilebilir paneller (ADR-0015, F6) |
| three-msdf-text-utils 1.2.1 | [leochocolat/three-msdf-text-utils](https://github.com/leochocolat/three-msdf-text-utils) | ISC (yalnız `package.json`) | MSDF metin; yalnız ESM alt modülleri (F6 `text` operatörü) |
| Atkinson Hyperlegible Next (değişken woff2, @fontsource-variable/atkinson-hyperlegible-next 5.3.1) | [googlefonts/atkinson-hyperlegible-next](https://github.com/googlefonts/atkinson-hyperlegible-next) · [fontsource](https://github.com/fontsource/fontsource) | OFL-1.1 | Arayüz fontu (ADR-0035, F14a), `unicode-range` alt kümeli, Vite `dist/assets`'e gömer. Lisans metni `public/fonts/OFL.txt` → `dist/fonts/OFL.txt` |
| Atkinson Hyperlegible Mono 400/500 (@fontsource/atkinson-hyperlegible-mono 5.3.1) | [googlefonts/atkinson-hyperlegible-next-mono](https://github.com/googlefonts/atkinson-hyperlegible-next-mono) · fontsource | OFL-1.1 | Arayüz değer fontu; lisans aynı dosyada |
| DM Mono 400 (@fontsource/dm-mono 5.3.0) | [googlefonts/dm-mono](https://github.com/googlefonts/dm-mono) · fontsource | OFL-1.1 | asciiFx glif atlası (`operators/asciiFx`); arayüz fontu değil; lisans aynı dosyada |
| MSDF atlasları `public/fonts/msdf/manrope-700`, `dmmono-400` | Manrope Bold TTF ([googlefonts/manrope](https://github.com/googlefonts/manrope/tree/master/fonts/ttf)), DM Mono Regular TTF ([google/fonts](https://github.com/google/fonts/tree/main/ofl/dmmono)) | OFL-1.1 | Fonttan türetilmiş atlas (`text` operatörü; arayüz fontu artık Atkinson, Manrope/DM Mono yalnız bu atlaslar ve `assets-src/fonts/` TTF kaynağıdır, npm paketi kaldırıldı) (OFL "Modified Version" değil, yeniden adlandırma yok); üretim `scripts/make-font-atlas.mjs`, kaynak `assets-src/fonts/` |
| Retro MSDF atlasları `public/fonts/msdf/` (vt323, ibmplexmono-500, spacemono-700, novamono, majormono, pressstart2p, pixelify, jersey10, micro5, doto, courierprime, monoton, audiowide, righteous, rubikglitch) | VT323, IBM Plex Mono Medium, Space Mono Bold, Nova Mono, Major Mono Display, Press Start 2P, Pixelify Sans (VF), Jersey 10, Micro 5, Doto (VF), Courier Prime, Monoton, Audiowide, Righteous, Rubik Glitch TTF ([google/fonts](https://github.com/google/fonts/tree/main/ofl)) | OFL-1.1 | `text` operatörü yazı tipleri; atlas Manrope/DM Mono ile aynı biçimde fonttan türetilmiş, yeniden adlandırma yok (Press Start 2P, Audiowide, Righteous Ayrılmış Font Adı taşır; font değiştirilmedi). Telif satırları `assets-src/fonts/OFL.txt` ve `public/fonts/OFL.txt` |
| Draco çözücüsü (`draco_wasm_wrapper.js`, `draco_decoder.wasm`) | three 0.181.2 paketi `examples/jsm/libs/draco/gltf/` ([google/draco](https://github.com/google/draco)) | Apache-2.0 | `scripts/copy-decoders.mjs` → `public/decoders/draco/` (git dışı) → `dist/decoders/draco/`; `model` operatörü (ADR-0020 §5) |
| meshoptimizer çözücüsü (`meshopt_decoder.module.js`) | three 0.181.2 paketi `examples/jsm/libs/` ([zeux/meshoptimizer](https://github.com/zeux/meshoptimizer)) | MIT | ES modülü, wasm gömülü; `model` operatörü (ADR-0020 §5) |
| @mediapipe/tasks-vision 1.2.3 ve wasm | [google-ai-edge/mediapipe](https://github.com/google-ai-edge/mediapipe) | Apache-2.0 | Vision worker'da (ADR-0024); wasm `scripts/copy-wasm.mjs` → `public/mediapipe/wasm` (git dışı) → `dist/` (F8) |
| MediaPipe modelleri `selfie_segmenter`, `pose_landmarker_lite`, `hand_landmarker` | Google (storage.googleapis.com/mediapipe-models), yedek Hugging Face `litert-community` | Apache-2.0 (model kartları) | `scripts/fetch-models.mjs`, SHA-256 doğrulamalı, `public/models/` (git dışı). Eğitim verisi lisansı belgesiz; model kartı kimlik tanıma/gözetimi kapsam dışı bırakır |
| `public/textures/perlin.webp` | [Screaming Brain Studios](https://screamingbrainstudios.com/downloads/) | CC0 | legacy'den kopya (gommage, F8) |
| `public/models/petal.glb`, `public/textures/dustParticle.png` | Codrops demosu (varsayım), legacy'den kopya | **doğrulanmadı** | gommage (F8); kaynak legacy THIRD_PARTY'deki gibi kontrol edilecek |
| aniso `ascii-effect/fragment.glsl` | [darkroomengineering/aniso](https://github.com/darkroomengineering/aniso) | MIT, Copyright (c) darkroom.engineering ([LICENSE](https://github.com/darkroomengineering/aniso)) | Yalnız shader mantığı TSL'e çevrildi (`src/operators/asciiFx/`, F13a); kod kopyalanmadı, three/postprocessing bağımlılığı alınmadı |
| Kuwahara yöntemi (`kuwaharaFx`) | Kyprianidis vd. 2009; kadranlı biçim [GarrettGunnell/Post-Processing](https://github.com/GarrettGunnell/Post-Processing) (Acerola) esinli | MIT | Kod kopyalanmadı, TSL'de yeniden yazıldı (F13a, ADR-0033) |
| LUT örnekleme yöntemi (`lutFx`) | three.js `examples/jsm/tsl/display/Lut3DNode.js` | MIT | Yöntem (yarım-texel ölçek/kaydırma) izlendi, kod kopyalanmadı; tablolar prosedürel (F13a) |
| Dijital/analog glitch yöntemi (`glitchFx`) | [keijiro/KinoGlitch](https://github.com/keijiro/KinoGlitch) (Copyright (C) 2015 Keijiro Takahashi) | MIT | Blok kayması, analog titreme, renk ayrımı fikri; kod kopyalanmadı, TSL'de yeniden yazıldı (F13b, ADR-0033) |
| Bad TV görünümü (`kotuTvFx`) | Felix Turner BadTVShader; [Vidvox/ISF-Files](https://github.com/Vidvox/ISF-Files) "Bad TV.fs" | MIT | Yalnız ilham; kendi gürültüsüyle yazıldı, Ashima webgl-noise kullanılmadı (F13b) |
| Akışkan simülasyonu (`sivi`) | [PavelDoGreat/WebGL-Fluid-Simulation](https://github.com/PavelDoGreat/WebGL-Fluid-Simulation) | MIT, Copyright (c) 2017 Pavel Dobryakov | Algoritma portu (advect, girdap, diverjans, basınç Jacobi, gradyan çıkarma, splat) TSL compute'a yeniden yazıldı; MIT bildirimi `src/operators/sivi/solver.js` başında, tam metin aşağıda "Lisans metinleri" (F13d) |
| Boids / compute kalıbı (`suru`, `parcacikAlani`) | three.js r181 `examples/webgpu_compute_birds.html`, `webgpu_compute_particles.html` | MIT | Tarif; kod kopyalanmadı, kendi TSL (F13d) |
| Eski efektler (gommage, silhouetteGlow, neonGlitch, hologram, cyberScan) | `legacy/app/src/effects/` (bu proje) | proje kodu | `src/operators/<id>/effect.js` kopya + uyarlama; legacy satırlarındaki üçüncü taraf notları geçerli |
| Electron 45.5.0 ve Chromium | [electron/electron](https://github.com/electron/electron) | MIT (Electron); Chromium bileşen lisansları | Paketli uygulamada `LICENSE.electron.txt`, `LICENSES.chromium.html` (electron-builder ekler) |

Geliştirme bağımlılıkları (dağıtıma girmez): vite, vitest, @playwright/test, pngjs, electron-builder, msdf-bmfont-xml 2.8.0 (atlas üretimi) (MIT / Apache-2.0).

Test fikstürü üretim araçları (yalnız `node scripts/make-asset-fixtures.mjs --regen`; dağıtıma ve `package.json`'a girmez): ffmpeg (yerel kurulum; LGPL/GPL, yalnız çalıştırılır), `@gltf-transform/cli` 4.5.1 (MIT; `npx`, draco3dgltf Apache-2.0 ve meshoptimizer MIT kodlayıcılarıyla). Üretilen fikstürler ve komutları: `test/fixtures/assets/KAYNAK.md`.

## Lisans metinleri

### WebGL-Fluid-Simulation (`src/operators/sivi/solver.js`, algoritma portu)

```
MIT License

Copyright (c) 2017 Pavel Dobryakov

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
