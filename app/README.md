# Clair Obscur: Expedition 33 WebGPU Gommage Effect

Dissolve an MSDF Text and build a particle system that can handle textures and 3D shapes using Three.js new shader language TSL.

![Image Title](https://tympanus.net/codrops/wp-content/uploads/2026/01/gommage-1.webp)

[Article on Codrops](https://tympanus.net/codrops/?p=107900)

[Demo](https://tympanus.net/Tutorials/WebGPUGommage/)

## Installation

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build

# Preview production build locally
npm run preview
```

## Masaüstü uygulaması (Projeksiyon Stüdyosu, F3)

Stüdyo Electron kabuğuyla tarayıcısız, kendi penceresinde açılır. Aynı adımlar Windows ve macOS'ta geçerlidir.

```bash
npm install            # ilk kez: bağımlılıklar, MediaPipe wasm, Electron ikilisi
npm run fetch-models   # ilk kez: segmentasyon ve yüz modelleri (sonra çevrimdışı)
npm run studio         # uygulamayı açar (dist/ eskiyse önce derler)
```

- İkinci ekran (projektör) bağlıysa projektör penceresi açılışta orada, çerçevesiz ve saf siyah zeminle açılır.
  Tek ekranda menü › Stüdyo › Projektör penceresi.
- Telefon kumandası: menü › Stüdyo › Telefon kumandası… → telefonla QR'ı okut. Windows Güvenlik Duvarı sorarsa
  **Özel ağ**'a izin ver. Telefon ve bilgisayar aynı Wi-Fi'de olmalı.
- Çift tıkla açılan sürüm: `npm run paketle` → Windows `release/win-unpacked/Projeksiyon Studyosu.exe`, macOS
  `release/mac-arm64/Projeksiyon Studyosu.app`. İmzasızdır: ilk açılışta Windows SmartScreen'de "Ek bilgi › Yine de
  çalıştır", macOS'ta sağ tık › Aç.
- Geliştirme: `npm run studio:dev` (Vite dev server + Electron).

## Credits

- [three-msdf-text-utils](https://github.com/leochocolat/three-msdf-text-utils) by Léo Mouraire
- [msdf-bmfont-xml](https://github.com/soimy/msdf-bmfont-xml) by Shen Yiming
- Perlin Texture from [Screaming Brain Studios](https://screamingbrainstudios.com/downloads/)

## Misc

Thibault Introvigne: [X](https://x.com/Thibault_Intro), [LinkedIn](https://www.linkedin.com/in/thibault-introvigne/), [Portfolio](https://www.thibault-introvigne.com/)

Follow Codrops: [X](http://www.x.com/codrops), [Facebook](https://www.facebook.com/codrops), [Instagram](https://www.instagram.com/codropsss/), [LinkedIn](https://www.linkedin.com/company/codrops/), [GitHub](https://github.com/codrops)

## License

[MIT](LICENSE)
