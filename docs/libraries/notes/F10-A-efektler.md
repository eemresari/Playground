# F10 Alan A: görsel efekt / shader koleksiyonları (araştırma notu)

Tarih: 2026-12-03. Yöntem: GitHub/npm sayfaları ve raw dosya başlıkları. Shadertoy.com 403 verdi (WebFetch), bu yüzden
Shadertoy shader başlıkları ORİJİNAL sayfadan doğrulanamadı. "doğrulanmadı" = kanıt yok. CATALOG.md'ye dokunulmadı.
Çevirme zorluğu: düşük = zaten TSL/JS; orta = kısa GLSL, elle TSL'e; yüksek = çok geçişli/ping-pong/WebGL durumlu.

## 1. TSL / WebGPU'ya özgü paketler

| Ad | Kaynak | Sürüm / son commit | Lisans + kanıt | Uyum | Zorluk | Öneri |
|---|---|---|---|---|---|---|
| tsl-textures (boytchev) | https://github.com/boytchev/tsl-textures , https://registry.npmjs.org/tsl-textures | npm 3.0.5 (2026-09-09); son commit 2026-09-09 "version 3.0.5"; 282 yıldız, 6 açık issue | MIT (GitHub lisans rozeti, npm `license: MIT`). Dosya başlıkları (caustics.js, turbulent-smoke.js) yalnız "TSL-Textures: ..." yazıyor, üçüncü taraf notu yok; kalan 50 dosyanın başlığı doğrulanmadı | Saf TSL, `three/webgpu` + `WebGPURenderer`; peerDependency yok (three ayrı kurulur, kendi sürümünü getirmez). 0.181 ile deneme gerekir: doğrulanmadı. `time` parametreli (caustics, turbulent-smoke vb.). ~50 doku: caustics, clouds, voronoi-cells, waves, water-drops, neon-lights, turbulent-smoke, halftone, isolines, marble, gas-giant, stars, static-noise, zebra-lines... (src/ listesi: https://api.github.com/repos/boytchev/tsl-textures/contents/src) | düşük | aday |
| tslfx (verekia) | https://github.com/verekia/tslfx | son commit 2026-11-19; 116 yıldız; npm `tslfx` | MIT (repo sayfası) | TSL, WebGPU + WebGL yedek; three sürümü belirtilmemiş (doğrulanmadı). "erken aşama": SDF (sdCircle, sdVesica, sdHeart), easing, pipe/blendAlpha, mx_noise suyu, dot noise | düşük | aday (küçük; SDF/yardımcı olarak) |
| @pipefold/lib3 (oneilltom) | https://github.com/pipefold/lib3 | 1 yıldız, 106 commit, tarih doğrulanmadı | MIT (repo sayfası) | three >=0.180 WebGPU. Hydra benzeri TSL patch dili ("Hydra" burada yalnız fikir, AGPL kod mu: doğrulanmadı, kopyalama), raymarch, metaball, thunder | orta | ret (1 yıldız, yaygın değil; Hydra kökenli kod riski doğrulanmadı) |
| shader-lab (basement.studio) | https://github.com/basementstudio/shader-lab | son commit 2026-11-06; 735 yıldız | Apache-2.0 (repo sayfası) | WebGPU zorunlu, `three` peer, 0.183.x'e değiniyor (0.181 uyumu doğrulanmadı). Katmanlar: ASCII, CRT, halftone, ink, pixel sorting, dithering, displacement, chromatic aberration, blob tracking | orta (tam editör+katman sistemi) | aday (post-işlem katman fikirleri/kodu; sürüm uyumu denemede) |

## 2. Vidvox ISF-Files

Kaynak: https://github.com/Vidvox/ISF-Files (105 yıldız, son commit 2026-06-04 "New ISFs", repo ~150+ `.fs` dosyası: tam sayı doğrulanmadı).
Repo LICENSE: MIT, "Copyright (c) 2018", sahip adı boş (https://raw.githubusercontent.com/Vidvox/ISF-Files/master/LICENSE). README lisans notu yok.
Dosya başına kanıt ÖNEMLİ: başlıklar farklı kökenleri gösteriyor.
- `"CREDIT": "by VIDVOX"` / "VIDVOX": Vidvox yazarlı, repo MIT'i geçerli (Worley Cells, Kaleidoscope, Hyperspace, Comet Tails, City Lights, Bloom, Circular Feedback Mask doğrulandı).
- "Automatically converted from gl-transitions": dosyada `// License: MIT` var (Dreamy: mikolalysenko; Glitch Memories: Gunnar Roth, natewave tabanlı). Alt küme = gl-transitions MIT.
- Bad TV.fs: gömülü MIT, "Copyright (c) 2014 Felix Turner".
- Shadertoy kökenli ISF olabilir: tek tek tarandı mı? Hayır. Tüm 150 dosya doğrulanmadı; kullanmadan önce dosya başlığı okunmalı.
Uyum: ISF = GLSL (WebGL). WebGPU hattına doğrudan girmez; GLSL gövdesi elle TSL/WGSL'ye çevrilir (veya `isf-to-tsl` hazır aracı yok, doğrulanmadı). Çevrimdışı: dosyalar yerel.

| ISF (alt küme) | Lisans kanıtı | Projeksiyon değeri | Zorluk | Öneri |
|---|---|---|---|---|
| Worley Cells (gen.) | CREDIT by VIDVOX | voronoi/hücresel generatör | düşük | aday |
| Simplex Noise, Ridgelines (gen.) | commit mesajı (2026-06-04) "three generators"; başlık doğrulanmadı | noise/çizgi manzara | düşük | aday (başlık doğrulanmadı) |
| Kaleidoscope, Kaleidoscope Tile | CREDIT by VIDVOX (Kaleidoscope doğrulandı) | kaleydoskop filtresi | düşük | aday |
| Hyperspace | CREDIT VIDVOX | yıldız tüneli | orta | aday |
| Comet Tails | CREDIT VIDVOX | feedback/iz | orta (önceki kare) | aday |
| Circular Feedback Mask, RGB Trails 3.0, Echo Trace | Circular doğrulandı; diğer ikisi doğrulanmadı | feedback | orta | aday |
| City Lights, Bloom | CREDIT by VIDVOX | | orta | aday (Bloom three'de var, ikincil) |
| Glitch Displace, Poly Glitch, Pattern Glitch, JPEG Block Corruption, Pixel Shifter | doğrulanmadı | glitch | düşük | doğrulanmadı |
| Bad TV | MIT Felix Turner | CRT/VHS glitch | düşük | aday |
| Optical Flow Distort/Generator | doğrulanmadı | kamera hareketi | yüksek | doğrulanmadı |

Projeksiyon için en iyi ~10 (başlık doğrulananlar): Worley Cells, Kaleidoscope, Hyperspace, Comet Tails, Circular Feedback Mask, City Lights, Bad TV, Dreamy (MIT), Glitch Memories (MIT), Bloom. Ek: Simplex Noise, Ridgelines (başlık bakılacak).

## 3. gl-transitions

Kaynak: https://github.com/gl-transitions/gl-transitions (2.3k yıldız, son commit 2026-12-03 "Add Oscilloscope transition", repo LICENSE MIT). npm `gl-transitions` 3.5.0 (npm kaydı kesildi: yayın tarihi doğrulanmadı; ayrıca 1.76.1 katalogu 125 geçiş listeliyor).
- README: "Each transition states its license in its header... all are MIT except two under BSD licenses"; `License` başlığı zorunlu, yoksa MIT sayılır; yeni geçişler tercihen MIT. Kaynak: https://raw.githubusercontent.com/gl-transitions/gl-transitions/master/README.md
- Güncel `transitions/` dizini 125'ten fazla (API listesi 107+ dosya gösterdi, Accordion, AccretionDisk, Anaglyph, Ascii, CodeRain, CrossZoom, Cube, Cymatics, Disintegrate, Wormhole, ... son sayı doğrulanmadı).
- Hangi iki geçiş BSD: doğrulanmadı (npm `gl-transitions.json` `license` alanıyla süzülmeli).
- Örnek doğrulanan başlıklar: CrossZoom "License: MIT, Author: rectalogic"; Dreamy MIT (mikolalysenko); Glitch Memories MIT (Gunnar Roth).
- Not: BSD olanlar izinli listede (BSD) zaten geçer; yine de atıf metni saklanmalı.
Uyum: GLSL, `getFromColor/getToColor/progress` arayüzü; TSL'e çeviri kısa (çoğu <40 satır). Three'de `TransitionNode` var (zaten bilinen), buradakiler ek geçiş kütüphanesi.
Zorluk: düşük-orta. Öneri: aday (seçili ~20-30 geçiş, `License` başlığı doğrulanarak).

## 4. Shadertoy / GitHub, açıkça MIT/CC0 shader'lar

Shadertoy varsayılanı CC BY-NC-SA 3.0 → ret. Shadertoy sayfaları 403 verdi, orijinal başlık satırı doğrulanamadı. Elde edilenler:

| Ad | URL | Lisans kanıtı | Uyum / zorluk | Öneri |
|---|---|---|---|---|
| Star Nest (Kali / Pablo Román Andrioli), yıldız tüneli | https://www.shadertoy.com/view/XlfGRj | Portlar "This content is under the MIT License" (Godot/Unity/Arcade gist'leri); ORİJİNAL Shadertoy başlığı doğrulanmadı | düşük (raymarch döngüsü) | aday (görev girdisinde MIT biliniyor; orijinal doğrulama bekler) |
| WebGL-Fluid-Simulation (Pavel Dobryakov), sıvı | https://github.com/PavelDoGreat/WebGL-Fluid-Simulation | MIT, repo sayfası ("The code is available under the MIT license"), 17k yıldız; son commit tarihi doğrulanmadı | WebGL ping-pong FBO; WebGPU'ya port yüksek | aday |
| shader-skills (gokayfem), GLSL modülleri: noise, sdf2d/3d, raymarch, water, volume, atmosphere, post (21 modül) | https://github.com/gokayfem/shader-skills | Repo MIT; teknik kaynakları CREDITS.md'de; iki WebGPU dünyası kendi MIT'ini taşıyor (Dive, Landscape engine); 725 yıldız | GLSL fonksiyon kütüphanesi, TSL'e el ile; WGSL dünyaları doğrudan ilginç | aday |
| iq SDF/raymarch fonksiyonları | https://iquilezles.org/articles/distfunctions | Site: algoritma kodu MIT, "sanat eseri" kodu telif; her shader'ın başlığına bakılmalı, doğrulanmadı | düşük | aday (yalnız fonksiyon düzeyi, başlık şart) |
| pixi-filters (Glitch, Twist, Shockwave, CRT, ZoomBlur ...) | https://github.com/pixijs/filters | MIT (Kandi/Trendshift listesi; LICENSE dosyası doğrulanmadı) | PixiJS GLSL filtre; dosya başı atıf | aday (referans/çeviri) |
| nmbr73/Shaderfuse | https://github.com/nmbr73/Shaderfuse | Lisans "various-critical" rozet; shader başına değişken, Shadertoy kökenli | | ret (karışık, NC riski) |
| douglasgoodwin/shader-playground | https://github.com/douglasgoodwin/shader-playground | LICENSE yok görünüyor; lygia kullanıyor | | ret (lisanssız + lygia) |
| lostjared/shaders (2000+ GLSL) | https://github.com/lostjared/shaders | LICENSE var, türü doğrulanmadı | | doğrulanmadı |
| SourceForge GPU Fragment Shader Repository | https://sourceforge.net/p/shadersrepository/ | CC BY-NC-SA 3.0 | | ret |

Sıvı/plazma/voronoi/tünel/glitch/kaleydoskop/feedback için başlığı doğrulanmış tek tek MIT/CC0 Shadertoy shader'ı bulunamadı; en sağlam karşılıklar ISF-Vidvox (Worley, Kaleidoscope, Hyperspace, Comet Tails) ve tsl-textures (voronoi-cells, caustics, turbulent-smoke).

## 5. WebGPU / WGSL koleksiyonları

| Ad | URL | Lisans | Not | Öneri |
|---|---|---|---|---|
| s-macke/webgpu-lab | https://github.com/s-macke/webgpu-lab | MIT (ecosyste.ms metaverisi; LICENSE dosyası doğrulanmadı) | compute örnekleri | doğrulanmadı |
| cedric-chedaleux/compute-shader-samples | https://github.com/cedric-chedaleux/compute-shader-samples | MIT (arama özeti) | OpenGL+WebGPU compute örnekleri | doğrulanmadı |
| compiling-org/WGSL-Shader-Studio | https://github.com/compiling-org/WGSL-Shader-Studio | MIT (arama özeti) | araç; 15+ şablon | ret (koleksiyon değil) |
| shader-skills WebGPU worlds | yukarıda | MIT, ayrı LICENSE | Dive, Landscape engine | aday (denemede) |
| Triadica WebGPU.art | https://www.github.com/Triadica | doğrulanmadı | | doğrulanmadı |
Efekt odaklı, izinli, geniş bir WGSL koleksiyonu bulunamadı.

## Özet öneri
Aday: tsl-textures, tslfx, shader-lab (Apache-2.0), ISF-Vidvox alt kümesi, gl-transitions (MIT/BSD süzülmüş), Star Nest, WebGL-Fluid-Simulation, shader-skills, iq fonksiyonları, pixi-filters.
Ret: @pipefold/lib3 (yaygın değil), Shaderfuse, shader-playground, SourceForge repo, WGSL-Shader-Studio.
