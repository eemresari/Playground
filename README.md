# Playground

> **English summary**
>
> Playground is an open-source desktop studio (Electron + Three.js/WebGPU) for live visuals driven by projection,
> camera, sound and movement. You start from an empty scene, add lines, text, video, 3D models, particles, fluid
> simulations or post effects, bind any parameter to a live signal (audio bands, hand or body tracking via MediaPipe,
> LFOs) and send the result to a projector, with surface projection mapping built in.
>
> - 50+ operators and effects (visual, audio-reactive, tracking-driven, post-processing)
> - Camera pipeline (hand, pose, person segmentation) runs fully on-device; frames are never recorded or uploaded
> - 49 architecture decision records in [`docs/decisions`](docs/decisions/README.md), ~150 unit/e2e test files
> - Prebuilt macOS (Apple Silicon) app on the [Releases](https://github.com/eemresari/Playground/releases) page;
>   Windows runs from source
>
> Quick start from source: `git clone https://github.com/eemresari/Playground.git && cd Playground/studio && npm install && npm run studio`
> (Node.js 22.12+). The rest of this README and the docs are in Turkish; issues in English are welcome.
>
> License: [MIT](LICENSE). Third-party libraries and assets: [studio/THIRD_PARTY.md](studio/THIRD_PARTY.md).

Projeksiyon, kamera, ses ve hareketle çalışan canlı görseller için masaüstü stüdyo. Boş bir sahneye çizgi, yazı, video,
3D model, parçacık ya da efekt eklersin; parametrelerini sese, eline ya da bedenine bağlarsın; sonucu projektöre
yansıtırsın.

## Hangi yol bana uygun?

| Bilgisayarın | Yol |
|---|---|
| Mac, Apple Silicon (M1 ve sonrası), macOS 13+ | [Hazır uygulamayı indir](#1-hazır-uygulama-mac) |
| Windows | [Kaynak koddan çalıştır](#2-kaynak-koddan-çalıştırma) (Windows'ta henüz az denendi) |
| Intel Mac | [Kaynak koddan çalıştır](#2-kaynak-koddan-çalıştırma) (denenmedi) |
| Kodu değiştirmek istiyorsan | [Kaynak koddan çalıştır](#2-kaynak-koddan-çalıştırma) |

Mac'inin türünü sol üstteki Apple menüsü › **Bu Mac Hakkında** penceresinde görürsün: "Çip: Apple M…" yazıyorsa Apple Silicon'dur.

## 1. Hazır uygulama (Mac)

1. [Son sürüm sayfasından](https://github.com/eemresari/Playground/releases/latest) `Playground-mac-arm64.zip` dosyasını
   indir (yaklaşık 140 MB).
2. Zip'e çift tıkla, çıkan **Playground** uygulamasını **Uygulamalar** klasörüne sürükle.
3. Uygulamaya çift tıkla. macOS ilk seferde engeller, çünkü uygulama Apple'a onaylatılmadı. Uyarıyı **Bitti** ile kapat
   (Çöp Sepeti'ne taşıma).
4. **Sistem Ayarları › Gizlilik ve Güvenlik** bölümünü aç, aşağıdaki **Güvenlik** başlığına in, Playground satırındaki
   **Yine de Aç** düğmesine bas ve Mac parolanı gir. Bu düğme, açmayı denedikten sonra yaklaşık bir saat görünür.

Bu adımlar bir kez yapılır; sonra uygulama normal şekilde açılır. Yeni sürüm için aynı sayfadan yeni zip'i indirip eskisinin
üzerine taşı. Projelerin ayrı bir klasörde durduğu için silinmez.

## 2. Kaynak koddan çalıştırma

**Gerekenler**

- [Node.js](https://nodejs.org/) 22.12+, 24 ya da 26+ (emin değilsen sitedeki LTS sürümünü kur)
- [Git](https://git-scm.com/downloads)
- İlk kurulumda internet bağlantısı (Electron ve el/beden algılama modelleri iner)

**Kurulum.** Terminal'i (Windows'ta PowerShell) aç, komutları sırayla çalıştır:

```bash
git clone https://github.com/eemresari/Playground.git
cd Playground/studio
npm install
npm run studio
```

`npm install` bağlantına göre bir ya da birkaç dakika sürer. `npm run studio` ilk seferde uygulamayı derler, sonra
pencereyi açar. Sonraki açılışlarda yalnız `Playground/studio` klasöründe `npm run studio` yeterlidir.

**Güncelleme** (`Playground/studio` klasöründe):

```bash
git pull
npm install
npm run studio
```

**Çift tıkla açılan uygulama üretmek** istersen `npm run paketle` çalıştır. Sonuç `studio/release/` altındadır: Mac'te
`Playground.app`, Windows'ta `win-unpacked/Playground.exe`. Her paket yalnız üretildiği işletim sistemi içindir.

## İlk kullanım

1. Giriş ekranında **Yeni proje** altından bir tür seçip başlat. Tür yalnız başlangıçta neyin açılacağını belirler,
   sonra her şeyi ekleyebilirsin.
2. Nesne ve efektleri **Kütüphane** panelinden ya da `⌘K` (Windows'ta `Ctrl+K`) ile ekle.
3. Üst çubuktaki **Kamera** ve **Ses** düğmeleriyle girdileri aç. İlk seferde çıkan izin isteğine **İzin Ver** de.
   Kamera görüntüsü kaydedilmez ve dışarı gönderilmez.
4. Projektörü bağla, **Projektör** menüsünden ekranı seç ve **Projektör penceresini aç**.

| Kısayol | İşlev |
|---|---|
| `⌘K` / `Ctrl+K` | Ekle ve komutlar |
| `B` | Karartma: projektör çıktısını karartır |
| `Tab` | Sahne modu |
| `1`–`5` | Önizleme görünümleri |
| `?` | Tüm kısayollar |

Projeler `Belgeler/Stüdyo Projeleri` klasörüne kaydedilir.

> **Göz güvenliği:** Uygulamada yüz koruma vardır, yine de kimse projektör ışığına doğrudan bakmamalı.

## Sorun giderme

| Sorun | Çözüm |
|---|---|
| Mac "Playground açılmadı" diyor | Yukarıdaki 4. adım: Gizlilik ve Güvenlik › **Yine de Aç** |
| **Yine de Aç** düğmesi yok | Uygulamayı bir kez daha açmayı dene, sonra ayarlara dön |
| Kamera ya da mikrofon çalışmıyor | Mac'te Sistem Ayarları › Gizlilik ve Güvenlik › **Kamera** / **Mikrofon** altında izni aç, uygulamayı kapatıp yeniden aç. Kaynak koddan çalıştırıyorsan listede Terminal ya da Electron adıyla görünebilir |
| El/beden algılama çalışmıyor (kaynak kod) | Modeller inmemiş olabilir: `npm run fetch-models`, sonra uygulamayı yeniden aç |
| `npm install` "Unsupported engine" uyarısı veriyor | Node sürümün uygun değil: `node -v` ile bak, yukarıdaki sürümlerden birini kur |
| `npm: command not found` | Node.js kurulu değil ya da kurulumdan sonra terminal yeniden açılmadı |
| Şarkı sözü (lirik) gelmiyor | Yalnız Mac'te, Spotify masaüstü uygulaması açıkken ve internet varken çalışır |

Çözülmezse [issue aç](https://github.com/eemresari/Playground/issues): işletim sistemini, uygulama sürümünü ve hata
metnini yaz.

## Geliştiriciler için

- [Vizyon](docs/VISION.md) · [Mimari](docs/ARCHITECTURE.md) · [Kararlar](docs/decisions/README.md) · [Yol haritası](docs/ROADMAP.md)
- `studio/` güncel uygulama, `legacy/` eski prototip (salt okunur)
- Testler: `cd studio`, sonra `npm test`
- Kullanılan kütüphaneler ve lisansları: [studio/THIRD_PARTY.md](studio/THIRD_PARTY.md)

## Lisans

[MIT](LICENSE) © 2026 Emre Sarı. Üçüncü taraf kütüphane ve varlıkların lisansları
[studio/THIRD_PARTY.md](studio/THIRD_PARTY.md) içindedir. `WebGPU-clair-obscur-gommage-codrops/` klasörü Codrops'un
kendi [MIT lisansı](WebGPU-clair-obscur-gommage-codrops/LICENSE) altındadır.
