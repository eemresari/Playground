# F10 Alan C: Hazır varlıklar / nesne kütüphaneleri (araştırma notu, 2026-12-03)

Durum: hiçbiri `seçildi` değil. Hiçbir şey indirilmedi, CATALOG.md'ye dokunulmadı. "Doğrulanmadı" = bu turda kaynaktan teyit edilemedi.
Lisans eleyicisi: CC0, MIT, Apache-2.0, OFL, CC-BY (atıf kaydıyla) geçer.

## 1. 3D modeller

### Kaynak düzeyi lisans
| Kaynak | Lisans + kanıt | Karar |
|---|---|---|
| Poly Haven modeller | Tümü CC0, ticari serbest, atıf gerekmez ([license](https://polyhaven.com/license)). Sitenin ToS'u izinsiz scraping yasaklar; resmi API (`api.polyhaven.com`) ayrı API şartlarına tabidir, toplu indirme için API kullan, siteyi tarama | aday |
| Khronos glTF-Sample-Assets | Lisans model başına değişir ([Models.md](https://github.com/KhronosGroup/glTF-Sample-Assets/blob/main/Models/Models.md)): CC0, CC-BY 4.0, ayrıca BrainStem (Poser EULA), Duck (SCEA), PlaysetLightTest (CC BY-NC-SA), Sponza (Cryengine), Environment Test (Adobe Stock). Yalnız tablo'da CC0 yazanlar alınır | aday (yalnız CC0 satırları) |
| Kenney | CC0, ticari serbest, atıf gerekmez ([support](https://kenney.nl/support)). 3D paket listesi: [kategori](https://kenney.nl/assets/category:3D) (Platformer Kit, Cube Pets, Modular Space Kit, Mini Forest, Modular Cave Kit, City Kit vb.). Paket boyutları sayfada yok: doğrulanmadı | aday |
| Quaternius | Yeni paketler özel "Quaternius Asset License v1.0" ([license](https://quaternius.com/license.html)): ticari serbest, atıf yok, ama varlıkları tek başına/paket olarak yeniden dağıtmak yasak. CC0 değil, özel metin. Eski paketlerin CC0 olduğu iddiası bu turda doğrulanmadı | ret (özel lisans, eleyiciye uymaz; kullanıcı isterse ayrıca değerlendirilir) |

### Önerilen ~15 model
Boyutlar: Poly Haven `api.polyhaven.com/files/<id>` (1k glTF toplamı), Khronos GitHub contents API (.glb). "~" = doğrulanmadı, tahmin.
| # | Ad | Kaynak URL | Lisans + kanıt | Boyut | İndirme | Not |
|---|---|---|---|---|---|---|
| 1 | IridescenceSuzanne | [Khronos](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/IridescenceSuzanne) | CC0 (Models.md tablosu) | 0.51 MB | tek .glb (raw GitHub) | soyut, irizasyon malzemesi |
| 2 | Suzanne | [Khronos](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Suzanne) | CC0 (Models.md) | ~1 MB (doğrulanmadı) | .glb | |
| 3 | GlassVaseFlowers | [Khronos](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/GlassVaseFlowers) | CC0 (Models.md) | 1.82 MB | .glb | cam/transmission, WebGPU'da dene |
| 4 | ScatteringSkull | [Khronos](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/ScatteringSkull) | CC0 (Models.md) | 8.96 MB | .glb | büyük, Draco/Meshopt ile küçülebilir |
| 5 | bronze_whale_statue | [Poly Haven](https://polyhaven.com/a/bronze_whale_statue) | CC0 | 2.19 MB | API `files/` -> gltf 1k | |
| 6 | bronze_shark_statue | [Poly Haven](https://polyhaven.com/a/bronze_shark_statue) | CC0 | ~2 MB | aynı | |
| 7 | bronze_ray_statue | [Poly Haven](https://polyhaven.com/a/bronze_ray_statue) | CC0 | ~2 MB | aynı | |
| 8 | horse_head | [Poly Haven](https://polyhaven.com/a/horse_head) | CC0 | 1.77 MB | aynı | beden/heykel projeksiyonu |
| 9 | bull_head | [Poly Haven](https://polyhaven.com/a/bull_head) | CC0 | ~2 MB | aynı | |
| 10 | gothic_statue | [Poly Haven](https://polyhaven.com/a/gothic_statue) | CC0 | 3.98 MB | aynı | mimari öğe |
| 11 | ceramic_vase_01 | [Poly Haven](https://polyhaven.com/a/ceramic_vase_01) | CC0 | 0.42 MB | aynı | |
| 12 | boulder_01 | [Poly Haven](https://polyhaven.com/a/boulder_01) | CC0 | ~3 MB | aynı | doğa |
| 13 | moon_rock_01 | [Poly Haven](https://polyhaven.com/a/moon_rock_01) | CC0 | ~2 MB | aynı | doğa/ay yüzeyi |
| 14 | Kenney Platformer Kit | [Kenney](https://kenney.nl/assets/category:3D) | CC0 | ~doğrulanmadı | paket zip | geometrik bloklar |
| 15 | Kenney Cube Pets / Modular Space Kit | [Kenney](https://kenney.nl/assets/category:3D) | CC0 | ~doğrulanmadı | paket zip | geometrik |

Toplam: doğrulanan 7 kalem 19.65 MB; kalanlarla tahmini ~30-40 MB (hedef sınırında, Kenney yalnız seçilen .glb'ler alınırsa). Poly Haven modelleri çoğunlukla ev/prop; "soyut" az, soyut ihtiyacı Khronos + Kenney + prosedürel geometri ile karşılanır.
Elenenler: Fox (model CC0 ama rig/dönüşüm CC BY, karışık), Damaged Helmet (CC BY-NC sürümü var), Duck, BrainStem, Sponza, PlaysetLightTest. Lantern (9.56 MB) ve WaterBottle (8.97 MB) CC0 ama büyük/prop: bütçe için dışarıda.
Poly Haven notu: 1k glTF'te `.bin` dosyası 4k yolundan gelebiliyor (Lantern_01 örneğinde gözlendi), indirmeden önce `size_bytes` kontrol et.

## 2. Doku ve HDRI
| Ad | Kaynak | Lisans + kanıt | Boyut | İndirme |
|---|---|---|---|---|
| Poly Haven HDRI 1k | [polyhaven](https://polyhaven.com/hdris) | CC0 ([license](https://polyhaven.com/license)) | .hdr 1k örnek: 1.44 MB (kloofendal_48d_partly_cloudy_puresky); .exr 5.5 MB (.hdr tercih) | API `files/<id>` -> `hdri.hdr.1k.url` |
| ambientCG malzeme 1K-JPG | [ambientcg](https://ambientcg.com) | CC0, ticari + oyuna ham dosya serbest ([docs](https://docs.ambientcg.com/license/)) | zip başına 2.9-10.4 MB (Wood099 2.9, Metal064 6.9, Fabric087 10.1, Concrete049 10.4) | `ambientcg.com/api/v2/full_json?...` + `get?file=<ID>_1K-JPG.zip` |
Öneri: 5-6 HDRI (1k .hdr, ~8 MB) + 6-8 malzeme (1K-JPG ~45 MB; yalnız Color+Normal+Roughness kanalları alınırsa ~1/3'ü). Belirli asset kimlikleri seçilmedi (doğrulanmadı).

## 3. Video döngüleri / VJ
| Kaynak | Lisans | Karar |
|---|---|---|
| [Mantissa VJ loops (Wobbe F. Koning)](https://mantissa.xyz/vj.html) | Sayfada "licensed CC0 (Public Domain) so you can use them for anything", atıf gerekmez ([monmouth](https://animation.monmouth.edu/instruct/resources/mantissa-vj-loops/)). 2K/3K render + Blender dosyaları. Döngü sayısı, codec, dosya boyutu, doğrudan indirme bağlantısı sayfada yok: doğrulanmadı | aday (varlık düzeyi bağlantı ve boyut ayrıca doğrulanmalı) |
| Mixkit | Mixkit License (özel, CC0 değil) | ret |
| Pixabay | Özel "Content License"; bağımsız dağıtım yasak, CC0 değil ([özet](https://pixabay.com/service/license-summary/)) | ret |
| Gumroad ücretsiz paketler (Futuristic VJ Loops vb.) | kişisel kullanım / özel lisans | ret |
| Visual 3xplosiv3 | özel, non-exclusive lisans | ret |
Başka gerçek CC0 VJ kaynağı bu turda bulunamadı. Alternatif: prosedürel shader/operatörlerle üret (uygulamanın zaten güçlü yanı).

## 4. Lottie
| Ad | Kaynak | Lisans + kanıt | Not |
|---|---|---|---|
| lottie-web | [airbnb/lottie-web](https://github.com/airbnb/lottie-web) | MIT; 32.8k yıldız, 792 açık issue; arşivli değil. Son sürüm 5.12.2 (Haziran 2023, Snyk özeti; npm sayfası doğrulanmadı) | Renderer: svg/canvas/html; canvas yalnız 2D bağlam. WebGPU hattı: Canvas2D -> `CanvasTexture`/`ExternalTexture`, kare başı yükleme, temizlemeyi uygulama yapar. Bakım yavaş |
| @lottiefiles/dotlottie-web | [LottieFiles/dotlottie-web](https://github.com/LottieFiles/dotlottie-web) | MIT (repo LICENSE bağlantısı); 968 yıldız; ThorVG (Rust+WASM) çekirdeği, Software/WebGL2/WebGPU (deneysel) arka uçları ([blog](https://lottiefiles.com/blog/working-with-lottie-animations/hardware-accelerated-lottie-on-the-web-dotlottie-web-now-ships-webgl-webgpu)). Son sürüm/commit tarihi doğrulanmadı | Daha yeni, WASM yerel paketlenebilir (CDN varsayılanı kapatılmalı: doğrulanmadı), önerilen |
| LottieFiles içerik | [Lottie Simple License](https://lottiefiles.com/page/license) | Ticari serbest, atıf gerekmez, ama dağıtım/yayında AYNI şartlar zorunlu, türevler de aynı lisansla, LottieFiles'a rakip derleme yasak, ek şart yasak | Eleyicideki listede yok, özel lisans: ret (kullanıcı karar verirse tek tek dosya alınır). Hazır CC0/MIT lottie koleksiyonu bu turda doğrulanmadı |
Öneri: oynatıcı olarak dotlottie-web (WebGPU/WebGL2 arka ucu dene) ya da lottie-web canvas; içerik kendimiz üretilir ya da lisansı tek tek doğrulanır.

## 5. SVG şekil/ikon/desen
| Ad | Kaynak | Lisans + kanıt | Boyut/sayı | Karar |
|---|---|---|---|---|
| Tabler Icons | [tabler/tabler-icons](https://github.com/tabler/tabler-icons) | MIT; 22.9k yıldız; son sürüm v3.55.0 (1 Aralık, yıl sayfada yok) | 6.898 ikon (5.525 outline, 1.373 filled) | aday (en geniş) |
| Lucide | [lucide-icons/lucide](https://github.com/lucide-icons/lucide) | ISC (MIT benzeri, izinli); 26.3k yıldız | 1600+ / 2000+ | aday |
| Phosphor | [phosphor-icons/core](https://github.com/phosphor-icons/core) | MIT; 416 yıldız | ~1.2 bin ikon x 6 ağırlık | aday (ağırlık seçenekleri) |
| Hero Patterns | [heropatterns.com](https://www.heropatterns.com/) | CC BY 4.0 rozeti (Steve Schoger): atıf kaydı gerekir | desen sayısı doğrulanmadı | aday (atıf şartıyla) |
SVG'ler yalnızca metin (tipik 0.3-1 KB/ikon); toplu indirme: npm paketleri (`@tabler/icons`, `lucide-static`, `@phosphor-icons/core`). Toplam birkaç MB. Projeksiyonda maske için fill/stroke rasterize edilir.

## 6. OFL fontlar (Türkçe)
Kaynak: [Fontsource API](https://api.fontsource.org/v1/fonts/space-grotesk) (lisans OFL-1.1, subset `latin-ext` var; ğ ş ı İ ç ö ü bu alt kümede, her glifin tam doğrulaması yapılmadı, `latin-ext` kapsamı Google Fonts tanımına dayanır). Dosya boyutları doğrulanmadı (woff2 başına tahmini 30-120 KB). MSDF üretimi için TTF gerekir: Google Fonts GitHub (`google/fonts`) ya da Fontsource npm'den.
| Rol | Font | Lisans | Ağırlıklar | Son değişiklik |
|---|---|---|---|---|
| Display geniş | [Unbounded](https://api.fontsource.org/v1/fonts/unbounded) | OFL-1.1 | 200-900 | 2025-09-11 |
| Display dar/poster | [Bebas Neue](https://api.fontsource.org/v1/fonts/bebas-neue) | OFL-1.1 | 400 | 2025-09-16 (yalnız büyük harf stili) |
| Sans (başlık/gövde) | [Space Grotesk](https://api.fontsource.org/v1/fonts/space-grotesk) | OFL-1.1 | 300-700 | 2025-09-05 |
| Mono | [JetBrains Mono](https://api.fontsource.org/v1/fonts/jetbrains-mono) | OFL-1.1 | 100-800 | 2025-09-11 |
| El yazısı | [Caveat](https://api.fontsource.org/v1/fonts/caveat) | OFL-1.1 | 400-700 | 2025-09-05 |
Not: OFL fontu MSDF atlasına dönüştürmek türev sayılır, font adı/lisans kaydı ve OFL metni atlasla birlikte tutulmalı.
