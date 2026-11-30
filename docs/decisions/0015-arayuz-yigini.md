# 0015: Arayüz yığını: çatısız vanilla ESM + dockview-core + tasarıma göre kontroller

- **Durum:** Kabul (2026-12-01, F4 sonuçlarıyla; kullanıcının gece verdiği özerk karar yetkisiyle, sabah teyit edilecek)
- **Tarih:** 2026-12-01
- **İlgili:** ADR-0002, ADR-0003, ADR-0005, ADR-0011, ADR-0012, ROADMAP F4/F6, `docs/phases/F4-plan.md` §8,
  `docs/libraries/CATALOG.md` "F4 sonuçları" ve LS2

## Bağlam

F6 (Sahne görünümü MVP) yerleştirilebilir paneller (Outliner · Viewport · Inspector), parametre kontrolleri ve sahne
nesnelerinin metnini ister. Seçilen tasarımlar (ADR-0011, `docs/design/README.md`): Stüdyo tasarım dili (B · Konsol
renkleri, Manrope + DM Mono, 40 px yuvarlak kontroller), Sahne görünümü A · Üç panel + "+ Bağla" menüsü. Mevcut
uygulama çatısız vanilla ESM + Vite. Kısıtlar: çevrimdışı, three 0.181 tek kopya, Electron 45, macOS + Windows,
Türkçe arayüz ve Türkçe metin nesneleri.

F4 denemeleri (macOS, Chromium + Electron): dockview-core 8.11.0 canvas'ı panel boyutunda ±0 px tutar, düzen
`toJSON`↔`fromJSON` eşit, yeniden boyutlandırmada FPS kaybı %0. three-msdf-text-utils WebGPU'da çalışır ama ana girişi
ikinci three kopyası getirir; mevcut Cinzel atlasında Türkçe harflerin hepsi eksik, msdf-bmfont-xml ile üretilen
DM Mono atlası eksiksiz. Inspector kütüphanesi (tweakpane) bu fazda denenmedi.

## Seçenekler

### A. Çatısız vanilla ESM + dockview-core + kontroller tasarıma göre (tweakpane F6'da denenir)
- Artı: Derleme adımı yok, mevcut kodla aynı; dockview-core ve tweakpane çatısız; boyut küçük; React/Svelte bağı yok.
- Eksi: Bileşen modeli yok; durum → DOM eşlemesi elle (F5 graph modeli + abonelik ile).

### B. Bileşen kütüphanesi (Lit ya da Preact) + dockview-core
- Artı: Bileşen modeli, şablonlar; Lit 6 kB, Preact 5 kB.
- Eksi: Yeni kavram ve bağımlılık; Preact JSX derleme ister; şimdilik gerekçesi yok.

### C. React + flexlayout-react / rc-dock (ya da xyflow ile node editörü)
- Artı: En geniş ekosistem.
- Eksi: Derleme adımı, büyük bağımlılık, mevcut kodla uyumsuz; F4'te gerekçe bulunmadı.

## Karar

**A.** Arayüz çatısız vanilla ESM olarak yazılır. Paneller **dockview-core** (tam sürüm sabit; CSS UMD girişinden
gelir; Viewport `renderer: 'always'`, WebGPU canvas'ı panelden bağımsız yaşar ve panele eklenir). Inspector kontrolleri
seçilen tasarıma (40 px yuvarlak kontroller) göre **kendi bileşenlerimizle** yazılır; tweakpane 4.0.5 F6'da bir kez
denenir ve tasarıma temalanabiliyorsa yalnız karmaşık kontroller (renk, eğri) için kullanılır. Viewport metni
**three-msdf-text-utils yalnız ESM alt modülleriyle** (`MSDFTextGeometry`, `MSDFTextNodeMaterial`) ve
**msdf-bmfont-xml ile üretilen Türkçe atlaslarla** (Manrope/DM Mono, OFL) çizilir. Bileşen modeli ihtiyacı doğarsa
(B) yeni ADR'yle Lit eklenir.

## Sonuçlar

- F6: `dockview-core` ve `three-msdf-text-utils` `dependencies`'e; `msdf-bmfont-xml` dev aracı (atlas üretim
  script'i). Fontlar (Manrope, DM Mono) yerel, OFL lisans metniyle `THIRD_PARTY.md`'ye.
- Durum → arayüz akışı F5 graph modelinin abonelik API'sine dayanır (immer patch'leri).
- Popout paneller aynı origin ister; Electron'da kabuğun `setWindowOpenHandler` izin listesine popout sayfası eklenmeli
  (F6'da doğrulanacak).
- Node görünümü (Rete.js) bu kararın kapsamı dışında; ayrı ADR.
- Doğrulanmamış: tweakpane'in Stüdyo tasarım diline temalanabilirliği; Manrope değişken fontundan atlas üretimi;
  Windows'ta DPR ve panel davranışı.
