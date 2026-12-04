# F10 Alan B: Parçacık, simülasyon, etkileşimli nesne

Tarih: 2026-12-03. Kısıt: three 0.181.2 sabit, WebGPURenderer + TSL, çevrimdışı. Lisans eleyicisi: MIT/BSD/Apache-2.0/ISC/Zlib/CC0/Unlicense.
"doğrulanmadı" = sayfada görünmedi. Son commit tarihleri GitHub sayfasında görünmedi; bakım göstergesi olarak npm yayın tarihi kullanıldı.

## 1. Parçacık

| Ad | Kaynak | Sürüm | Lisans (kanıt) | Uyum | Boyut | Öneri |
|---|---|---|---|---|---|---|
| three.quarks | https://github.com/Alchemist0823/three.quarks (1.4k yıldız, 10 açık issue); https://registry.npmjs.org/three.quarks/latest | 0.18.0 (2026-11-17); 0.17.1 (2026-05-21); 0.17.0 (2026-02-04); 0.16.0 (2025-03-29) | MIT (npm + repo sayfası). Haftalık indirme 33.665 (api.npmjs.org) | `three.quarks/webgpu` alt yolu TSL node materyalleri üzerine kurulu BatchedRenderer; WebGPURenderer ve WebGL2 yedeği. Billboard, stretched, mesh, trail, sprite sheet, soft particle. **Çakışma:** 0.17.0 ve 0.18.0 `peerDependencies.three >=0.182.0`; bizim 0.181.2 ile uyumsuz (ERESOLVE/uyarı). 0.16.0 peer `>=0.165.0` ama 0.16'da WebGPU alt yolu olup olmadığı doğrulanmadı (https://unpkg.com/three.quarks@0.16.0/package.json) | doğrulanmadı | **aday (şartlı)**: lab'da 0.16.0 ile `three/webgpu` yolu var mı bak; yoksa `overrides` ile 0.18.0'ı 0.181'de dene. Çalışmazsa ret |
| three r181 TSL compute örnekleri (aşağı, bölüm 5) | https://github.com/mrdoob/three.js/tree/r181/examples | r181 | MIT (three.js deposu; LICENSE ayrıca açılmadı, doğrulanmadı) | Birebir sürüm, WebGPU/TSL | HTML örnek, paket yok | **aday** (kod referansı) |
| ULuIQ12/webgputest-particlesSDF | https://github.com/ULuIQ12/webgputest-particlesSDF (8 yıldız, 2 commit) | doğrulanmadı | **lisans yok** | TSL compute parçacık | - | **ret** (lisanssız) |
| Makio64/advanced-threejs-tsl-webgpu-rendering | https://github.com/Makio64/advanced-threejs-tsl-webgpu-rendering (23 yıldız, 1 commit) | - | **lisans yok**, yalnız rehber .md | - | - | **ret** (lisanssız; okuma notu olarak kalabilir, kod alınmaz) |
| juniorxsound/Particle-Curl-Noise, al-ro embers | https://uithub.com/juniorxsound/Particle-Curl-Noise | - | doğrulanmadı | WebGL FBO, eski | - | **ret** (lisans doğrulanmadı, WebGL). Curl noise matematiği için Bridson makalesi kullanılır, TSL'de sıfırdan yazılır |

## 2. Sıvı / duman

| Ad | Kaynak | Lisans (kanıt) | Uyum | Öneri |
|---|---|---|---|---|
| bandinopla/threejs-fluid-simulation | https://github.com/bandinopla/threejs-fluid-simulation (46 yıldız, 28 commit) | MIT (README "MIT license") | WebGL sürümü ana dal; WebGPU sürümü `gpu-compute` dalında `src/FluidMaterialGPU.ts`. TSL kullanımı README'de geçmiyor (doğrulanmadı). npm paketi yok, "sınıfı kopyala". Forumda demo bozuk raporu var | **aday** (port kaynağı; dal ve three sürümü lab'da doğrulanacak) |
| matsuoka-601/WebGPU-Ocean | https://github.com/matsuoka-601/WebGPU-Ocean (574 yıldız, 112 commit) | MIT | 3D MLS-MPM (+SPH), ham WebGPU/WGSL, screen-space render. TSL değil; three'ye girmek için port gerekir | **aday** (algoritma/WGSL referansı, ağır) |
| indiana-dev/WebGPU-Fluid-Simulation | https://github.com/indiana-dev/WebGPU-Fluid-Simulation (136 yıldız) | Sayfada yok, LICENSE dosyası 404 (main/LICENSE) | Jos Stam stable fluids, ham WGSL | **ret** (lisans doğrulanamadı) |
| kishimisu, isjackwild, ngwnos, rand-monster/jellyfish | arama sonucu: https://github.com/isjackwild/stable-fluids-in-webgpu , https://github.com/ngwnos/webgpu-fluid , https://github.com/rand-monster/jellyfish | doğrulanmadı | stable fluids / TSL compute | **ret** (lisans doğrulanmadı; açılırsa yeniden bakılır) |
| holtsetio MLS-MPM | forum: https://discourse.threejs.org/t/mls-mpm-simulation-with-webgpu-and-threejs/77686 | doğrulanmadı (tahmin ettiğim repo URL'si 404) | three WebGPU + TSL | **ret** (repo/lisans bulunamadı) |
| three r181 `webgpu_compute_particles_fluid`, `webgpu_compute_texture_pingpong`, `webgpu_compute_water` | files.json r181 | MIT (three) | TSL, birebir sürüm | **aday** (2D ızgara sıvı için ping-pong + particles_fluid temeli) |

## 3. Boids / reaction-diffusion / physarum / CA

TSL + izinli lisanslı hazır repo **bulunamadı**. Bulunanlar:

| Ad | Kaynak | Lisans | Uyum | Öneri |
|---|---|---|---|---|
| nitodeco/slime-mold-simulation | https://github.com/nitodeco/slime-mold-simulation (0 yıldız, 37 commit) | MIT (README + LICENSE) | WebGPU compute, TSL değil; WGSL kullanımı doğrulanmadı | **aday (zayıf)**: yalnız algoritma referansı |
| WebGPU-Art/protea (compute boids) | arama sonucu: https://github.com/WebGPU-Art/protea | MIT (arama özeti; repo açılmadı) | WebGPU samples computeBoids tabanlı, three/TSL değil | **aday (zayıf)**: referans |
| three r181 `webgpu_compute_birds` | r181 files.json | MIT | TSL boids (GPGPU kuş sürüsü) | **aday**: boids için ana taban |
| Codrops reaction-diffusion (Gray-Scott) | https://tympanus.net/codrops/2024/05/01/reaction-diffusion-compute-shader-in-webgpu/ | kod lisansı doğrulanmadı | ham WebGPU, ping-pong | **ret** (lisans doğrulanmadı). Gray-Scott kısa; TSL'de `webgpu_compute_texture_pingpong` üzerine yazılır |
| brandosha/physarum, Bleuje/interactive-physarum, gpu-io örnekleri, dudoxx boids sayfası | arama sonuçları | doğrulanmadı | WebGL2 ya da kapalı demo | **ret** (lisans doğrulanmadı) |

Sonuç: physarum, reaction-diffusion ve CA için kendi TSL kodumuz (r181 compute_texture_pingpong + compute_points temelli) gerekir; tarif bilinen algoritmalar.

## 4. Fizik

| Ad | Kaynak | Sürüm | Lisans | Haftalık indirme | Uyum / boyut | Öneri |
|---|---|---|---|---|---|---|
| @dimforge/rapier2d-compat | https://registry.npmjs.org/@dimforge/rapier2d-compat/latest | 0.21.0 | Apache-2.0 | doğrulanmadı | wasm base64 gömülü ("compat"), çevrimdışı, unpacked 12,1 MB (npm sayfası) | **aday** (2D: el/beden ile itilen nesneler için en güçlü) |
| @dimforge/rapier3d-compat | https://registry.npmjs.org/@dimforge/rapier3d-compat/latest | 0.21.0 | Apache-2.0 | 21.715.911 (api.npmjs.org, 26 Kas-2 Ara 2026; tuhaf yüksek, olduğu gibi aktarıldı) | unpacked 15 MB; three r181'de `physics_rapier_instancing` örneği var | **aday** |
| Rapier kaynak | https://github.com/dimforge/rapier (6,2k yıldız, Apache-2.0); eski https://github.com/dimforge/rapier.js (701 yıldız, **arşivlenmiş**, `typescript` dizinine birleşmiş) | - | - | - | JS bağlama artık ana depoda | not |
| matter-js | https://github.com/liabru/matter-js (18,7k yıldız, 233 açık issue) | 0.20.0, 2024-06-23 | MIT | 516.786 | saf JS, wasm yok; 36 ay sınırının içinde (~29 ay) ama yeni sürüm yok | **aday** (basit 2D, hafif) |
| planck | https://github.com/piqnt/planck.js (5,3k yıldız, 27 açık issue) | 1.5.1 | MIT | 294.095 | saf JS Box2D portu; yayın tarihi doğrulanmadı | **aday** |
| cannon-es | https://github.com/pmndrs/cannon-es (2,1k yıldız, 54 açık issue, arşivli değil) | 0.20.0 | MIT | 243.339 | saf JS 3D; yayın tarihi doğrulanmadı (36 ay kuralı kontrol edilmeli) | **aday (zayıf)**: rapier3d varken gerek yok |

Seçim notu: ana-iş parçacığında 2D çarpışma için matter-js veya rapier2d. Rapier sağlam ve wasm gömülü olduğundan Electron'da sorunsuz beklenir (denenmedi). Matter hafiftir ve JS'tir, ama yeni sürümü yok. Beden maskesinden statik çarpışma gövdesi üretmek her iki durumda ayrı iştir.

## 5. three r181 TSL compute örnekleri

Kaynak: https://raw.githubusercontent.com/mrdoob/three.js/r181/examples/files.json (webgpu kategorisi). Lisans: three.js deposu MIT (LICENSE açılmadı, doğrulanmadı). npm paketinde HTML örnek yok; GitHub r181 etiketinden alınır.

- compute: audio, birds, cloth, geometry, particles, particles_fluid, particles_rain, particles_snow, points, reduce, sort_bitonic, texture, texture_3d, texture_pingpong, water
- tsl: compute_attractors_particles, galaxy, vfx_flames, vfx_linkedparticles, vfx_tornado, raging_sea, halftone, earth, wood, procedural_terrain, interoperability
- diğer: webgpu_particles, webgpu_storage_buffer, webgpu_instance_points, webgpu_instance_sprites, webgpu_skinning_points, webgpu_ocean, webgpu_water

Operatöre çevrilebilirlik (kaynak kodları okunmadı, adlardan çıkarım; her biri okunarak doğrulanmalı): particles/rain/snow/attractors → parçacık operatörü (kaynak ctx ile bağlanır); birds → boids operatörü; texture_pingpong/texture → RD, CA, sıvı ızgarası; compute_audio → ses reaktif; cloth → itilebilir bez; compute_water → su yüzeyi; sort_bitonic ve reduce → komşu araması ve toplama yardımcıları.

## Riskler
- three.quarks peer >=0.182 ile 0.181 sabitiyle çelişir; ADR-0005 yükseltmeyi yasaklıyor.
- Sıvı için hazır TSL + izinli repo yok; bandinopla WebGPU dalı ve WebGPU-Ocean ham WebGPU (port).
- Çoğu GitHub sayfasında son commit tarihi görünmedi.
