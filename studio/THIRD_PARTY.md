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
| Manrope (değişken woff2, @fontsource-variable/manrope 5.3.0) | [googlefonts/manrope](https://github.com/googlefonts/manrope) · [fontsource](https://github.com/fontsource/fontsource) | OFL-1.1 | Arayüz fontu, Vite `dist/assets`'e gömer. Lisans metni `public/fonts/OFL.txt` → `dist/fonts/OFL.txt` |
| DM Mono 400/500 (@fontsource/dm-mono 5.3.0) | [googlefonts/dm-mono](https://github.com/googlefonts/dm-mono) · fontsource | OFL-1.1 | Arayüz değer fontu; lisans aynı dosyada |
| MSDF atlasları `public/fonts/msdf/manrope-700`, `dmmono-400` | Manrope Bold TTF ([googlefonts/manrope](https://github.com/googlefonts/manrope/tree/master/fonts/ttf)), DM Mono Regular TTF ([google/fonts](https://github.com/google/fonts/tree/main/ofl/dmmono)) | OFL-1.1 | Fonttan türetilmiş atlas (OFL "Modified Version" değil, yeniden adlandırma yok); üretim `scripts/make-font-atlas.mjs`, kaynak `assets-src/fonts/` |
| Draco çözücüsü (`draco_wasm_wrapper.js`, `draco_decoder.wasm`) | three 0.181.2 paketi `examples/jsm/libs/draco/gltf/` ([google/draco](https://github.com/google/draco)) | Apache-2.0 | `scripts/copy-decoders.mjs` → `public/decoders/draco/` (git dışı) → `dist/decoders/draco/`; `model` operatörü (ADR-0020 §5) |
| meshoptimizer çözücüsü (`meshopt_decoder.module.js`) | three 0.181.2 paketi `examples/jsm/libs/` ([zeux/meshoptimizer](https://github.com/zeux/meshoptimizer)) | MIT | ES modülü, wasm gömülü; `model` operatörü (ADR-0020 §5) |
| Electron 45.5.0 ve Chromium | [electron/electron](https://github.com/electron/electron) | MIT (Electron); Chromium bileşen lisansları | Paketli uygulamada `LICENSE.electron.txt`, `LICENSES.chromium.html` (electron-builder ekler) |

Geliştirme bağımlılıkları (dağıtıma girmez): vite, vitest, @playwright/test, pngjs, electron-builder, msdf-bmfont-xml 2.8.0 (atlas üretimi) (MIT / Apache-2.0).

Test fikstürü üretim araçları (yalnız `node scripts/make-asset-fixtures.mjs --regen`; dağıtıma ve `package.json`'a girmez): ffmpeg (yerel kurulum; LGPL/GPL, yalnız çalıştırılır), `@gltf-transform/cli` 4.5.1 (MIT; `npx`, draco3dgltf Apache-2.0 ve meshoptimizer MIT kodlayıcılarıyla). Üretilen fikstürler ve komutları: `test/fixtures/assets/KAYNAK.md`.
