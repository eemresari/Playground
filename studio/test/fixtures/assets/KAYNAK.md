# Depodaki ikili varlık fikstürleri (F6b T15a)

Bu dosya `node scripts/make-asset-fixtures.mjs --regen` tarafından yazılır; elle düzenleme. Dosyalar git'e konur
(ikili, toplam 102932 bayt, sınır 1500000); normal e2e koşusu bunları ÜRETMEZ, yalnız okur ve yoksa
`--regen` önerir. Windows'ta e2e koşusu ffmpeg gerektirmez. Doğrulama: `node scripts/make-asset-fixtures.mjs --check`.

## Araç sürümleri
- ffmpeg version 9.0.1 Copyright (c) 2000-2026 the FFmpeg developers
- @gltf-transform/cli 4.5.1 (MIT; `npx -y @gltf-transform/cli@4.5.1`; package.json'a girmez)
- WebP kodlayıcı: Chromium 159.0.8154.6 (ffmpeg bu makinede libwebp'siz)
- Node v26.13.1, pngjs 7.0.0

## Dosyalar
| dosya | bayt | sha256 |
|---|---|---|
| `hareket.webm` | 8367 | `eb35fd47797f024cdc2726fb02502f6f7e3536701c61482f7f05692681100eb1` |
| `hareket-720p.webm` | 68961 | `8730ecb6519e00b4c47e82a928ed74792be07f261c0ad4795de3d2c0b2c38282` |
| `hareket.mp4` | 21388 | `969ee0f0d08a372bc25f0bf5fc0d64f2a6ae0d33f8ca6bdb46ffc599d879669b` |
| `kare.jpg` | 626 | `00f2f38a759c06d93fe46d53d9e85afd110db0a65eb1bc2f635f4c40a568bf9d` |
| `kare.webp` | 578 | `11f1f948bcbd259503f3bbbc1a1fa1713c1a44bc3f4e1dfce7d7a9217603eae3` |
| `kutu-draco.glb` | 1116 | `eba5b9c30cc60011052931d1e6c07ff2e067767e181b43b5655a97ec2266e484` |
| `kutu-meshopt.glb` | 1896 | `2f1454633d483128295bc96a1df817ccf5cba2be1ed1a4edf03a341f730448cf` |

## Üretim komutları
Kaynaklar `scripts/make-asset-fixtures.mjs`'in ürettiği `dort-renk.png` (256×128: sol-üst kırmızı, sağ-üst yeşil,
sol-alt mavi, sağ-alt beyaz) ve `kutu.glb` (1 × 0,6 × 0,4 kutu, beyaz taban + düşük yayılım). Video içeriği: kayan
beyaz çubuk + 360° dönen zemin tonu (`motionGraph`, ffmpeg `filter_complex`; 15 karede anahtar kare).
Sayılar `test/e2e/e2e.config.js` `assets.fixtures`.
```
# hareket.webm
ffmpeg -y -hide_banner -loglevel error -filter_complex color=c=0xc03030:s=320x180:r=30:d=2,hue=h='360*t/2'[bg];color=c=white:s=40x180:r=30:d=2[bar];[bg][bar]overlay=x='mod(t*160,W)':y=0:eval=frame,format=yuv420p[v] -map [v] -t 2 -c:v libvpx -b:v 300k -g 15 -keyint_min 15 -auto-alt-ref 0 -lag-in-frames 0 -an -fflags +bitexact -flags +bitexact -map_metadata -1 -threads 1 test/fixtures/assets/hareket.webm
# hareket-720p.webm
ffmpeg -y -hide_banner -loglevel error -filter_complex color=c=0xc03030:s=1280x720:r=30:d=4,hue=h='360*t/4'[bg];color=c=white:s=160x720:r=30:d=4[bar];[bg][bar]overlay=x='mod(t*640,W)':y=0:eval=frame,format=yuv420p[v] -map [v] -t 4 -c:v libvpx -b:v 150k -g 15 -keyint_min 15 -auto-alt-ref 0 -lag-in-frames 0 -an -fflags +bitexact -flags +bitexact -map_metadata -1 -threads 1 test/fixtures/assets/hareket-720p.webm
# hareket.mp4
ffmpeg -y -hide_banner -loglevel error -filter_complex color=c=0xc03030:s=320x180:r=30:d=2,hue=h='360*t/2'[bg];color=c=white:s=40x180:r=30:d=2[bar];[bg][bar]overlay=x='mod(t*160,W)':y=0:eval=frame,format=yuv420p[v] -f lavfi -i anullsrc=r=44100:cl=mono -map [v] -map 0:a -t 2 -c:v libx264 -profile:v baseline -pix_fmt yuv420p -g 15 -keyint_min 15 -sc_threshold 0 -bf 0 -c:a aac -b:a 32k -ac 1 -movflags +faststart -fflags +bitexact -flags +bitexact -map_metadata -1 -threads 1 test/fixtures/assets/hareket.mp4
# kare.jpg
ffmpeg -y -hide_banner -loglevel error -i test/fixtures/generated/assets/dort-renk.png -frames:v 1 -q:v 2 -fflags +bitexact -flags +bitexact -map_metadata -1 -threads 1 test/fixtures/assets/kare.jpg
# kare.webp
Playwright Chromium 159.0.8154.6: canvas.toDataURL('image/webp', 1) (dort-renk.png çizilir)
# kutu-draco.glb
npx -y @gltf-transform/cli@4.5.1 draco test/fixtures/generated/assets/kutu.glb test/fixtures/assets/kutu-draco.glb --method edgebreaker
# kutu-meshopt.glb
npx -y @gltf-transform/cli@4.5.1 meshopt test/fixtures/generated/assets/kutu.glb test/fixtures/assets/kutu-meshopt.glb --level high
```

## Doğrulama notları
- `kutu-draco.glb` extensionsUsed: KHR_draco_mesh_compression
- `kutu-meshopt.glb` extensionsUsed: EXT_meshopt_compression, KHR_mesh_quantization
- `hareket.webm`: 60 kare, anahtar: 4 · `hareket-720p.webm`: 120 kare, anahtar: 8 · `hareket.mp4`: 60 kare, anahtar: 4
- ffmpeg bayt-özdeşliği garanti değildir (`-fflags +bitexact -threads 1` kullanılır); dosyalar depoda olduğu için sorun
  değil, sha256 bu dosyalarındır. Yeniden üretince sha256 değişirse bu dosya yeniden yazılır ve fark commit'e girer.
