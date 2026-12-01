# Üçüncü taraf kaynaklar (studio/)

Yeni uygulamanın dağıtıma giren kütüphaneleri ve varlıkları. Eski prototipinki: `legacy/app/THIRD_PARTY.md`.
Eski koddan bir efekt ya da varlık taşındığında (F8) ilgili satır buraya da eklenir.

| Ne | Kaynak | Lisans | Not |
|---|---|---|---|
| three 0.181.2 | [mrdoob/three.js](https://github.com/mrdoob/three.js) | MIT | Vite `dist/` içine gömer (ADR-0005) |
| immer 11.2.14 | [immerjs/immer](https://github.com/immerjs/immer) | MIT | Graph durumu, yamalar (ADR-0017) |
| valibot 1.5.0 | [fabian-hiller/valibot](https://github.com/fabian-hiller/valibot) | MIT | Komut ve proje dosyası şeması (ADR-0017) |
| realtime-bpm-analyzer 6.3.1 | [dlepaux/realtime-bpm-analyzer](https://github.com/dlepaux/realtime-bpm-analyzer) | Apache-2.0 | Canlı BPM, AudioWorklet işlemcisi `?url` ile yerel (ADR-0019) |
| Electron 45.5.0 ve Chromium | [electron/electron](https://github.com/electron/electron) | MIT (Electron); Chromium bileşen lisansları | Paketli uygulamada `LICENSE.electron.txt`, `LICENSES.chromium.html` (electron-builder ekler) |

Geliştirme bağımlılıkları (dağıtıma girmez): vite, vitest, @playwright/test, pngjs, electron-builder (MIT / Apache-2.0).
