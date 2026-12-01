# F6 planı: Sahne görünümü (MVP)

- **Dal:** `faz/06-sahne-gorunumu` (açık).
- **Dayandığı kararlar (Kabul):** ADR-0005, 0006, 0009, 0011, 0012, 0013, 0014, 0015 (arayüz yığını), 0016, 0017,
  0018, 0019. **Yeni gereken:** ADR-0020 Varlıklar (görsel/video/3D model içe aktarma, saklama, proje dosyasında
  başvuru). Bu plan ADR'yi yazmaz; içeriği §5'te. **F6b'nin tüm kod görevleri ADR-0020'ye bloklu.**
- **Hedef (ROADMAP):** yerleştirilebilir paneller, Outliner, Viewport, Inspector; temel nesneler çizgi, şekil, metin,
  görsel, video, 3D model. **Kabul:** e2e: nesne ekle → çıktıda piksel olarak görünür, Inspector değişikliği çıktıyı
  değiştirir, undo geri alır.
- **Bölme önerisi (aynı faz, iki kapı):**
  - **F6a · Sahne görünümü + yerleşik nesneler:** paneller, Outliner + Kütüphane sekmesi (en küçük alt küme),
    Viewport, Inspector, "+ Bağla" menüsü + sinyal seçici, canlı sinyal şeridi, projektör kartı (sade), `line` ve
    `text` operatörleri (+ mevcut `shape`), yerel fontlar ve Türkçe MSDF atlasları, kaydedilmemiş değişiklik onayı,
    test kancalarının paketten çıkarılması. ROADMAP kabulü F6a'da çizgi/şekil/metinle tam karşılanır.
  - **F6b · Varlıklı nesneler:** ADR-0020 kabulünden sonra varlık deposu, `asset` parametre türü, `image`, `video`,
    `model` operatörleri, Inspector dosya seçici, Kütüphane bırakma alanı. Aynı kabul ölçütleri bu üç nesneye de uygulanır.
  - Neden: görsel/video/model kullanıcı dosyası ister; dosyanın proje içinde nasıl saklanacağı ve Mac → Windows
    taşınabilirliği kabul edilmiş hiçbir ADR'de yok (ADR-0016 renderer'a yol vermez, ADR-0017 parametreleri
    sayı/bool/metin sayar, ADR-0018 ParamSpec'te `asset` yok). F6a bu karar beklenirken ilerler.
- **F5/F7'den devredilenler:** "+ Bağla" menüsü + kaynak seçici → F6a (T3b) · canlı sinyal şeridi → F6a (T3a) ·
  kaydedilmemiş değişiklik onayı → F6a (T5; yalnız Yeni/Aç, kapanışta sorulmaz, bkz. §7) · test kancası kodunun
  paketten çıkması → F6a (T5, düşme sırasında).
- **Kapsam dışı:** Karart (blackout) ve Tetikle düğmeleri (ROADMAP "sonraki fazlar"), üst çubuktaki görünüm segmenti
  Simülasyon/Maske/Hizalama (kamera F8), Kamera/Maske/Kumanda durum ışıkları (ilgili fazda), popout paneller (ADR-0015
  "doğrulanacak", ayrı iş), Viewport'ta sürükleyerek taşıma/gizmo, çoğaltma, gruplama/hiyerarşi, Kütüphane girdi
  çipleri ve sürükle-bırak, içe aktarma raporu, Kütüphane tarayıcısı (tam ekran), el/poz (F7b), Node görünümü.
- **Tasarım (ADR-0011):** `docs/design/README.md`: **Sahne görünümü A · Üç panel** + bağlama "menüden seç"
  (`docs/design/kaynak/sahne/Main.dc.html`), **Stüdyo** tasarım dili (`dil/tokens.json`, `dil/components/*`,
  `bundle.css`), **Önizleme 1 · Tek monitör + projektör kartı** (`ekranlar/Main.dc.html`; sağ sütunda projektör kartı
  Inspector'ın üstünde), **Kütüphane 1 · Panel sekmesi** (`ekranlar/KutuphanePanel.dc.html`; F6a'da yalnız arama +
  gruplu liste + ayrıntı + "Sahneye ekle"). Yeni ekran yok. Tasarımda karşılığı olmayan küçük öğeler (ses kaynağı
  seçimi, dosya seçici satırı) tasarım dilinin mevcut bileşenleriyle (Segmented, Button) kurulur ve "kullanıcı
  kontrolü"ne yazılır. Uygulama adı başlıkta **Playground** (tasarımdaki "Stüdyo" yerine, 2026-12-01 kararı).
- **Süre:** F6a ~6 saat (T0 ~25 dk, dalga 1 ~90 dk, entegrasyon ~40 dk, dalga 2 ~60 dk, kapı + düzeltme ~60 dk,
  belgeler ~15 dk). F6b ~3 saat (ADR kabulünden sonra).

---

## 1. Görevler (F6a)

```
T0  kurulum + iki spike (studio-dev, 25 dk)  ∥  T0b lib-scout: fontlar + tweakpane (20 dk)
    T0b → T0'ın son adımı: font paketlerini kur (package.json yalnız T0)
T0 → dalga 1 (paralel, dosya sahipliği ayrı):
     T1  tasarım dili CSS + UI fontları + dockview teması (designer)                 src/ui/styles/**
     T1b tweakpane denemesi, 30 dk zaman kutusu (designer, T1'den sonra)            studio/lab/tweakpane/
     T2  uygulama çerçevesi: üst çubuk, dock düzeni, Viewport, projektör kartı, seçim (studio-dev, opus)
                                                                                   src/ui/{app,layout,selection,dom}.js, src/ui/panels/{viewport,projector}.js
     T3a Outliner + Kütüphane sekmesi + sinyal şeridi (studio-dev)                  src/ui/panels/{scene,library,signals}.js, src/ui/outliner-model.js
     T3b Inspector + kontroller + "+ Bağla" menüsü (studio-dev, opus)               src/ui/panels/inspector.js, src/ui/controls/**, src/ui/bind/**, src/ui/params.js
     T4  line + text operatörleri, font atlasları, ctx.assets.font (operator-author)  src/operators/{line,text}/, scripts/make-font-atlas.mjs,
                                                                                   assets-src/fonts/, public/fonts/msdf/, src/core/render/assets.js
     T5  platform + Electron + derleme: ayarlar, onay, kirli durum, test kancaları (studio-dev)
                                                                                   src/platform/**, electron/**, src/core/project/dirty.js, src/testHooks.js,
                                                                                   vite.config.js, scripts/paketle.mjs
     T8a e2e altyapısı: fikstürler, DOM yardımcıları, config eşikleri (e2e-verifier) test/e2e/helpers/ui.js, test/e2e/e2e.config.js
T1..T5 → T6 entegrasyon: main.js, index.html, config.ui, shortcuts, shell.js kaldırma (studio-dev, T2 sahibi, opus)
T6 → dalga 2: T7 birim (test-engineer) ∥ T8b e2e senaryoları (e2e-verifier)
T7, T8b → faz kapısı koşusu (ana oturum) → T9 inceleme (reviewer, yalnız diff) → ≤3 düzeltme turu → T10 belgeler (ana oturum)
```

**Dosya sahipliği:** `package.json` yalnız T0. `src/main.js`, `index.html`, `src/config.js`, `src/ui/shortcuts.js`,
`src/ui/shell.js` (silinir) yalnız T6. Dalga 1 görevleri config sayılarını kendi modüllerinin başında beklenen
anahtar adıyla (`config.ui.layout`, `config.ui.strip`, `config.ui.bind`…) alır ve listesini rapora yazar; T6
`src/config.js`'e taşır. `src/core/render/index.js`'e yalnız T4 dokunur (`assets` alanı); Viewport canvas'ı için
render tarafında değişiklik gerekirse T2 ana oturuma bildirir, T6'da yapılır. `THIRD_PARTY.md`, `CATALOG.md` yalnız
T10 (görevler satırlarını raporda verir).

**Paneller arası sözleşme (T2 ↔ T3a/T3b, paralel çalışma için):** her panel modülü
`createXPanel({ store, registry, selection, signals, commands, config, platform }) → { element, dispose(), onShow?() }`
döner. `selection`: `{ get(): string|null, set(id|null), subscribe(fn) }` (UI durumu, graph'ta değil, geçmişe girmez).
`signals`: köprünün salt okunur görünümü `{ resolved(id), outputs(id) }` (main.js'te bridge'den; test kancası değil).
Canlı güncellemeler panelin kendi `requestAnimationFrame`'i yerine T2'nin tek UI saatinden (`ui.tick(fn)`,
config `ui.liveHz`) gelir.

**Seçici sözleşmesi (T3 ↔ T8, DOM testleri için ARIA önce):** Outliner `role=listbox` ad "Sahne nesneleri", öğe
`role=option` + `aria-selected` + `data-node-id`; Kütüphane sekmesi `role=tab` "Kütüphane", arama `role=searchbox`
"Kütüphanede ara", öğe `role=option` + `data-operator`, düğme "Sahneye ekle"; Inspector `role=region` "Inspector",
satır `data-param=<anahtar>`, sayı kontrolü `role=slider` (`aria-label` = parametre etiketi, `aria-valuenow/min/max`);
"+ Bağla" düğmesi `aria-label="<etiket> için bağla"`; bağlama menüsü `role=dialog`; şerit `role=list` "Sinyaller";
dockview panel kimlikleri `sahne`, `onizleme`, `sinyaller`, `projektor`, `inspector`.

**Düşme sırası (süre yetmezse):** T1b tweakpane denemesi (yerel `<input type=color>` kalır) → projektör kartı küçük
çıktı görüntüsü → Viewport'ta tıkla-seç → test kancalarının paketten çıkması (T5 son adım; F6b'ye) → Kütüphane
ayrıntı kartı (liste + "Sahneye ekle" kalır). **Düşmeyecek:** K1–K12, K15–K17, K20.

### T0 · Kurulum + spike'lar · `studio-dev` (sonnet) · ~25 dk
- `npm i -E dockview-core@8.11.0 three-msdf-text-utils@1.2.1` (`dependencies`), `npm i -E -D msdf-bmfont-xml@2.8.0
  tweakpane@4.0.5`; T0b sonucuna göre font paketleri (`dependencies`, tam sürüm). `npm ls three` tek kopya.
- **Spike A (10 dk):** dockview-core CSS'i (8.11.0'da yalnız UMD girişinde, `dockview-core/dist/dockview-core.js`;
  lab/paneller emsali) Vite üretim derlemesinde ve Electron `studio://` CSP'si altında (`style-src 'self'
  'unsafe-inline'`) uygulanıyor mu; konsol hatası 0. Uygulanmıyorsa yedek: CSS'i derleme anında dosyaya çıkaran küçük
  script; ana oturuma bildir (R1).
- **Spike B (10 dk):** WebGPU canvas'ı (`renderer: 'always'` panel) başka gruba sürüklenip kayan gruba (floating)
  alınınca bağlam yaşıyor mu (`device.lost` yok, kare sayacı artıyor, canvas boyutu yeni kutuya ±1 px). Kayan grup
  sorunluysa F6a'da kayan grup kapatılır (R2).
- Çıktı: rapor (≤10 satır), iki spike'ın sonucu, kurulan sürümler.

### T0b · Kütüphane doğrulaması · `lib-scout` · ~20 dk (T0 ile paralel)
- UI fontları: `@fontsource/manrope` (ya da `@fontsource-variable/manrope`) ve `@fontsource/dm-mono`: güncel sürüm,
  OFL lisans metni pakette mi, woff2 dosyaları `latin-ext` alt kümesinde Türkçe harfleri (ğĞşŞıİ) kapsıyor mu,
  Vite'ta yerel paketlenir mi (çalışma anında ağ yok). Ret durumunda yedek: Google Fonts deposundan woff2'ye çevrilmiş
  dosyaların `public/fonts/ui/`'ye işlenmesi.
- Atlas kaynağı: Manrope **statik** TTF (700) nereden (Manrope üst deposu ya da Google Fonts `static/`), lisansı;
  `Manrope[wght].ttf` değişken fonttan `msdf-bmfont-xml` (opentype.js 1.3.4) hangi ağırlığı üretir. DM Mono Regular
  statik TTF (CATALOG [3g1]).
- tweakpane 4.0.5 `--tp-*` CSS değişken listesi (kontrol yüksekliği, köşe, font).
- Çıktı: CATALOG için "F6" satırları (sürüm, lisans, kaynak URL), öneri. CATALOG'a T10 yazar.

### T1 · Tasarım dili CSS + UI fontları + dock teması · `designer` · ~60 dk
- `src/ui/styles/tokens.css`: `dil/tokens.json`'daki tüm renk, boşluk, köşe, boyut ve yazı stilleri CSS değişkeni
  (`--bg`, `--panel`, …, `--sig-audio`, `--control-h: 40px`, `--knob: 20px`). Elle değer yazılmaz, tokens.json'dan.
- `components.css`: `dil/components/bundle.css` uyarlaması (Button, Segmented, Param, SignalChip, StatusLight, bağla
  düğmesi, bağla diyaloğu, liste satırı 40 px, seçili satır `accent-soft`). Odak halkası `accent`.
- `fonts.css`: Manrope 400/500/600/700 ve DM Mono 400/500 **yerelden** (T0b kararı; Google Fonts bağlantısı yok).
- `dock.css`: dockview teması (`dockview-theme-*` sınıfı + değişkenler) token renkleriyle: panel `panel`, kenar
  `line`, sekme başlığı `title` stili, sürükleme ipucu `accent-soft`, ayraç ≥ 6 px yakalama alanı.
- `app.css`: üst çubuk, sol/sağ/orta düzen boşlukları (12 px), Viewport siyah alan, "Yüz koruma açık" rozeti.
- Kontrol: `sahne/Main.dc.html` 1440×900 ile yan yana ekran görüntüsü (rapora yol); token dışı renk 0 (T7 testi).

### T1b · tweakpane denemesi (ADR-0015, ADR-0012) · `designer` · 30 dk zaman kutusu
- `studio/lab/tweakpane/index.html` (Vite dev sayfası, build girdisi değil; ADR-0016 `lab/` ilk açılışı): renk
  seçicisi `--tp-*` ile tokenlara temalanır, 40 px satır, Manrope.
- Ölçüt: temalanabiliyor + çevrimdışı + Electron'da açılıyor → Inspector renk kontrolü tweakpane renk seçicisi; değilse
  yerel `<input type=color>` + 8 px köşeli renk kutusu (varsayılan, T3b bununla başlar). Sonuç CATALOG'a (T10).

### T2 · Uygulama çerçevesi · `studio-dev` (opus) · ~80 dk
- `src/ui/app.js`: üst çubuk (Playground · proje adı · kirli işareti "•"; durum ışıkları **Projektör** ve **Ses**;
  StatusLight renkleri `ok/warn/danger/line-2`), dock kökü, panellerin kaydı, UI saati (`ui.tick`, `config.ui.liveHz`).
- `src/ui/layout.js` (saf): varsayılan düzen (sol `sahne` 280 px · orta `onizleme` üstte, `sinyaller` altta · sağ
  `projektor` üstte, `inspector` altta, 360 px; tasarım A + Önizleme 1), `validateLayout(json)` (sürüm, bilinen panel
  kimlikleri, eksik çekirdek panel → varsayılan), `platform.settings` ile kalıcılık (anahtar config'te), "Düzeni
  sıfırla". Çekirdek paneller kapatılamaz.
- `src/ui/panels/viewport.js`: önizleme canvas'ını barındırır (canvas main.js'te kurulur, panele eklenir; spike B'ye
  göre), ResizeObserver, başlık "Önizleme · Çıktı" + meta `W×H · fps · ms` (DM Mono), "Yüz koruma açık" rozeti
  (tıklanamaz, kapatma yok).
- `src/ui/panels/projector.js`: projektör kartı (Önizleme 1): ışık + "Projektör" + durum, Çözünürlük, Pencere
  (kapalı/pencere/tam ekran), "Aç"/"Kapat" düğmesi (`window.studio.projector`). Kalibrasyon/Gecikme satırları yok (F8).
  Küçük çıktı görüntüsü düşebilir.
- `src/ui/selection.js` (saf çekirdek + abonelik): store olayında seçili düğüm silindiyse seçim `null`.
- `src/ui/dom.js`: `el()` yardımcısı (shell.js'ten taşınır).

### T3a · Outliner + Kütüphane + sinyal şeridi · `studio-dev` (sonnet) · ~70 dk
- `panels/scene.js`: sol panel, Sahne/Kütüphane sekmeleri (tasarımdaki hap sekmeler). **Sahne:** "Sahne adı · N nesne",
  `object` düğümleri **üstteki önce** (state.order ters), satır: operatör ikonu, ad, sağda bağlı sinyalin rengi
  (nokta) ya da "gizli". Tıkla = seç; çift tık / F2 = yeniden adlandır (`node.rename`); sürükle-bırak = `node.move`;
  satır bağlam düğmesi değil, Delete/Backspace (liste odaktayken) = `node.remove`; "+ Nesne ekle" → Kütüphane sekmesi,
  arama odaklanır. Alt bilgi: `Ses · <kaynak>`, `Çıktı · Projektör W×H`.
- `outliner-model.js` (saf): görünen sıra ↔ `node.move` indeksi, bırakma hedefi, benzersiz ad (`Çizgi 2`).
- `panels/library.js`: arama + gruplar (**Nesneler**: shape, line, text; **Sinyaller**: lfo, audio; `registry`'den,
  `order` sırası), öğe seçilince Inspector'da ayrıntı (ad, açıklama, "N parametre · M bağlanabilir"), "Sahneye ekle ⏎"
  ve çift tık → `node.add`, yeni düğüm seçilir.
- `panels/signals.js`: şerit; her sinyal düğümünün bağlı çıkışları + birincil çıkışı (`config.ui.strip.primary`:
  `audio → level`, `lfo → value`; `audio.beat` yanında BPM), seviye çubuğu düğümün sinyal renginde
  (`config.ui.signalColors`: `audio → sig-audio`, `lfo → sig-lfo`), güncelleme `liveHz`. Çip tıklanınca o sinyal düğümü
  seçilir (Inspector'da düzenlenir; sinyal düğümleri Outliner'da listelenmez, tasarım A).

### T3b · Inspector + kontroller + "+ Bağla" · `studio-dev` (opus) · ~90 dk
- `params.js`: `parseParamInput`, `parseRangeInput`, `titleFor` shell.js'ten taşınır + `formatValue`, `valueToPos`,
  `posToValue`, `stepValue(spec, dir, { shift })`.
- `controls/`: `slider` (Param satırı: etiket, değer DM Mono, 8 px yol, 20 px tutamak, `role=slider`, ok tuşları
  `step`, Shift ×10, Home/End, değere çift tık → yazarak girme; sürükleme `coalesceKey` = `param:<id>:<key>:<oturum>`
  → **tek geri al adımı**), `segmented` (enum ≤ 4 seçenek; fazlası `select`), `color` (T1b kararı), `toggle` (bool),
  `text` (metin; `textarea`, düzenleme oturumu başına tek coalesce).
- `panels/inspector.js`: başlık (ad + operatör adı, mono), "Görünür" anahtarı (`node.setEnabled`), Temel grubu (önce
  `opacity`), "Gelişmiş" açılır grup. Sinyal düğümünde çıkışların canlı çubukları; `audio` düğümünde **Kaynak**
  segmenti (Kapalı / Mikrofon / Dosya…) ve durum (`studio.inputs.audio`). Hiçbir şey seçili değilken boş durum.
- Bağlı satır (Param README): dolgu sinyal renginde, değer **çözülmüş** (`signals.resolved`), altında bağ satırı:
  kaynak çipi + aralık + `yumuşat N ms` + eğri/ters. Taban değer kontrolden düzenlenebilir (ADR-0019 §1).
- `bind/model.js` (saf): aday çıkışlar (sahnedeki sinyal düğümleri; kendisi, döngü yaratacak kaynak ve
  `bindable: false` hariç, kural modülü ile aynı denetim), varsayılan eşleme (aralık = parametrenin `[min, max]`,
  yumuşatma 0, `linear`), `smooth ↔ ms` (`ms = smooth × smoothMaxSec × 1000`), eğri adları Türkçe.
- `bind/menu.js`: tasarımdaki diyalog: kaynak başlıkları ("Ses", "LFO"; F7b'de El/Beden/Telefon), çıkış çipleri,
  Aralık (iki sayı), Yumuşatma (ms), Eğri (Doğrusal/Yavaş başla/Yavaş bit/Yumuşak), Ters çevir, Vazgeç / Bağla.
  Sahnede sinyal yoksa: "Sahnede sinyal yok" + "Ses ekle" / "LFO ekle" düğmeleri (ayrı `node.add`, ayrı geri al adımı).
  Bağlı satırda çipe tıklama → düzenleme kipi (`connection.setMap`) + "Bağı kaldır" (`connection.remove`).
  Esc kapatır, Enter onaylar, odak diyalogda kalır.

### T4 · `line` + `text` operatörleri + atlaslar · `operator-author` · ~90 dk
- `operators/line/` (Çizgi, `object`): `x`, `y`, `length`, `rotation` (°), `thickness` (dünya birimi), `color`,
  `amplitude`, `waves` (uzunluk boyunca dalga sayısı), `speed` (Hz, faz `dt` ile birikir); sayılar bindable.
  Uygulama: kendi şerit (ribbon) geometrisi + `MeshBasicNodeMaterial` (şeffaf, `opacityNode = ctx.opacity`); dalga
  TSL'de köşe kaydırmasıyla ya da CPU'da her kare (segment sayısı config). Line2 seçilmedi: `NoBlending`, opaklık
  karışmaz (CATALOG lab/nesneler).
- `operators/text/` (Metin, `object`): `text` (`maxLength` config, satır sonu serbest), `font` enum (`manrope` 700,
  `dmmono` 400), `size` (satır yüksekliği, dünya birimi), `x`, `y`, `rotation`, `color`, `align` (sol/orta/sağ).
  `MSDFTextGeometry` + `MSDFTextNodeMaterial` **yalnız `three-msdf-text-utils/src/...` ESM alt modülleri** (ana giriş
  ikinci three getirir). Opaklık `ctx.opacity` ile çarpılır (**doğrulanacak**: materyalin kendi opaklık uniform'u ile
  `opacityNode` birleşimi). Atlasta olmayan karakter: çizilmez, düğüm başına bir `console.warn`.
- `scripts/make-font-atlas.mjs` (lab `make-lab-atlas.mjs`'ten kopyala-uyarla): girdi `assets-src/fonts/*.ttf` (+
  `OFL.txt`, repoda), çıktı `public/fonts/msdf/{manrope-700,dmmono-400}.{json,png}` (repoda; çalışma anında üretim yok).
  Karakter kümesi ASCII 32–126 + `ğĞüÜşŞıİöÖçÇâîû·–—‘’“”…€₺°`. Sayılar `operators/text/config.js`.
- `src/core/render/assets.js` + `index.js` `assets` alanı: `ctx.assets.font(id)` → önbellekli `{ font, texture }`
  (göreli URL, `TextureLoader`/`FileLoader`, `three/webgpu`'dan). ADR-0018 §3'teki `assets` ile aynı; F6b
  `texture/video/gltf` ekler.
- Her iki operatör `validateManifest`'ten geçer, `thumb.svg`, `dispose` tam.

### T5 · Platform + Electron + derleme · `studio-dev` (sonnet) · ~60 dk
- `platform.settings` `{ get(key), set(key, value) }`: tarayıcı ve Electron'da `localStorage` (`studio://app` origin'i
  kalıcı, F5). Kullanıcı ayarı, proje dosyası değil (ADR-0017 §1). Bozuk değer → `null` + tek uyarı.
- `platform.confirmUnsaved({ name })` → `'save' | 'discard' | 'cancel'`: Electron'da ana süreçte
  `dialog.showMessageBox` (Kaydet / Kaydetme / Vazgeç; yeni IPC kanalı sabit listeye, origin denetimli), tarayıcıda
  `window.confirm` (Tamam = discard, İptal = cancel). F5 emsaliyle ADR-0016 platform yüzüne ek; raporda sapma.
- `src/core/project/dirty.js` (saf): kaydedilmiş/açılmış/yeni durumun kanonik metni (ya da özeti) tutulur; geri alıp
  kaydedilmiş duruma dönünce **temiz**. Otomatik kayıt "kaydet" sayılmaz. Hesap Yeni/Aç anında ve başlık için
  `autosave.delayMs` gecikmeyle (kare başı yok).
- Electron menüsü: **Görünüm › Düzeni sıfırla** (`window.studio.commands.resetLayout`), macOS `setDocumentEdited`.
  Kapanışta onay **yok** (otomatik kayıt korur; §7).
- **Test kancaları paketten çıkar (ADR-0016 §3 "paketli sürümde hiç"):** `main.js`'teki `studio.test` kurulumu
  `src/testHooks.js`'e taşınır (`installTestHooks(deps)`; T6 bağlar); derleme sabiti `__STUDIO_TEST_HOOKS__`
  (`vite.config.js` `define`, `--mode paket`'te `false`) ile dinamik içe aktarma ağaç sallamayla düşer.
  `scripts/paketle.mjs` `--mode paket` derler; `dist/` derleme kipi damgası (`electron/lib/freshness.js`), e2e
  global-setup kip uyuşmazsa yeniden derler. `npm run studio` her iki kiple çalışır.

### T6 · Entegrasyon · `studio-dev` (T2 sahibi, opus) · ~40 dk
- `main.js`: platform → store → otomatik kayıt → canvas (main.js kurar) → renderer + köprü → `mountApp` (T2) →
  paneller (T3a/T3b) → kısayollar → `window.studio` → `installTestHooks` (T5). `shell.js` silinir; testleri
  `params.js`'e taşınır.
- Komutlar: `newProject`/`openProject` kirliyse `confirmUnsaved` (save → kaydet, başarısızsa durur); `resetLayout`.
  `window.studio` yeni anahtar yalnız `commands.resetLayout` (E42 anahtar listesi güncellenir; T8 bildirir).
  Test kancasına ek: `ui.selection()`, `ui.stats()` (UI saati p95 ms), `ui.layout()`.
- `ui/shortcuts.js`: Delete/Backspace (seçili düğüm sil), F2 (yeniden adlandır), Esc (menü/seçim kapat), hepsi odak
  düzenlenebilir alandayken çalışmaz; **Delete Electron menü hızlandırıcısına bağlanmaz** (metin alanını çalar).
  Geri al/yinele kuralı aynen.
- `src/config.js` `ui` bölümü: `layout { storageKey, version, leftWidth 280, rightWidth 360, minLeft 240, minRight 320 }`,
  `liveHz 30`, `strip { primary }`, `signalColors`, `slider { shiftMultiplier 10 }`, `text.maxLength`; teknik kabuk
  anahtarları (`addOperator`, `addLfoOperator`, `addAudioOperator`) kalkar.

### T7 · Birim · `test-engineer` · ~40 dk
§3'teki U-UI, U-LAYOUT, U-BIND-UI, U-DIRTY, U-OBJ, U-FONT, U-HOOK, U-STR/U-DEP ekleri. Dosyalar `test/unit/ui/`,
`test/unit/operators-object.test.js`, `test/unit/project/dirty.test.js`, `test/unit/fonts.test.js`, mevcut
`structure.test.js`/`deps.test.js`'e ek. `shell-helpers.test.js` → `params.test.js` (testler korunur).

### T8 · E2E · `e2e-verifier` · T8a ~30 dk (dalga 1) + T8b ~50 dk
- T8a: `helpers/ui.js` (seçici sözleşmesiyle: `addFromLibrary(name)`, `select(name)`, `slider(label).press(...)`,
  `bind(label, source, output, map)`), eşikler `e2e.config.js` (`ui.*`, `objects.*`), referans karelerin piksel
  karşılaştırması (`maxDiff`), bbox içi lit piksel sayımı.
- T8b: yeni senaryolar `test/e2e/ui.spec.js`, `objects.spec.js`, `test/e2e/electron/ui.spec.js` (E56–E71). DOM üzerinden
  kullanıcı yolu; okuma `window.studio.test`. Electron'da geri al menü öğesiyle (`electronApp.evaluate` → menü
  `click`), Chromium'da klavye (Cmd/Ctrl+Z). Tam koşu bir kez; süre raporda.

### T10 · Belgeler · ana oturum · ~15 dk
THIRD_PARTY (dockview-core MIT, three-msdf-text-utils ISC beyanı, Manrope + DM Mono OFL + `OFL.txt`, font paketleri,
tweakpane sonucu), CATALOG (F6 satırları, T0b/T1b sonuçları), ARCHITECTURE "Güncel durum" (ui/ yapısı),
`operators/README.md` (`ctx.assets.font`), `/test-studio` (ARIA seçici sözleşmesi), ROADMAP notu, F6a raporu.

---

## 2. Kabul kriterleri (F6a)

| # | Kriter (ölçülebilir) | Test |
|---|---|---|
| K1 | **ROADMAP: ekle → görünür.** Kütüphane'den (DOM) Şekil, Çizgi, Metin eklenince ≤ 2 karede önizleme **ve** projektör çıktısında beklenen bbox içinde lit piksel (luma > 32) oranı: şekil ≥ %90, çizgi ≥ %60 (beklenen şerit alanına göre), metin ≥ %2 ve her glif hücresinde ≥ 1 lit piksel. Nesnenin dışındaki 4 köşe yaması 0. Chromium + Electron | E56 |
| K2 | **ROADMAP: Inspector değişikliği çıktıyı değiştirir.** Şekil seçili, "Konum X" kaydırıcısında ArrowRight ×50 (step 0,01 → +0,5): store tabanı 0,50, lit piksel ağırlık merkezi sanal 1920×1080'de +270 ± 3 px; renk `#ff0000` → merkez pikseli R ≥ 250, G ≤ 5, B ≤ 5; Metin alanına "İĞŞ" yazınca lit piksel sayısı değişir | E57 |
| K3 | **ROADMAP: undo geri alır.** K2'nin her değişikliğinden sonra geri al (Chromium Cmd/Ctrl+Z, Electron menü) → çıktı değişiklik öncesi kareyle piksel başı fark ≤ 2/255, Inspector değeri eski değer, `history.undo` 1 azalır; yinele → değişiklik geri gelir. Ekleme geri alınınca nesne çıktıdan ve Outliner'dan kalkar, seçim boşalır | E58 |
| K4 | Kaydırıcı sürükleme (30 `pointermove`) **tek** geçmiş adımı; metin alanında bir düzenleme oturumu tek adım | E59, U-UI-2 |
| K5 | Outliner: liste üstteki-önce (state.order ters); sürükle-bırak sırası değiştirince çakışma bölgesindeki renk üstteki nesnenin rengi; yeniden adlandırma (F2) `node.rename`; "Görünür" kapalı → nesnenin pikselleri 0, satırda "gizli"; Delete → düğüm + bağlantıları silinir, tek geri al ikisini de getirir | E60, U-UI-3..4 |
| K6 | Klavye odağı: metin alanında Delete/Backspace düğüm silmez, Cmd/Ctrl+Z graph'ı geri almaz (store `history` aynı); liste odaktayken Delete siler | E61, U-UI-5 |
| K7 | "+ Bağla" (DOM): LFO ekle → Şekil "Konum X" → LFO · Değer, Yumuşatma 0, Doğrusal → çözülmüş x serisi 2 Hz LFO'da **2,00 ± 0,10 Hz**; bağlı satır dolgusu `--sig-lfo` (hesaplanmış renk `rgb(242, 224, 94)`), bağ satırı "LFO" çipi; düzenle → `setMap` (yumuşatma 200 ms → `smooth` 0,2); "Bağı kaldır" → ≤ 1 karede taban; geri al → yeniden bağlı. Döngü yaratacak kaynak ve kendisi menüde yok | E62, U-BIND-UI-1..4 |
| K8 | Sinyal yokken menü "Sahnede sinyal yok" + Ses/LFO ekle düğmeleri; bağlanamaz parametrede (`form`, `color`, `text`) "+ Bağla" yok | E62, U-BIND-UI-5 |
| K9 | Sinyal şeridi: LFO birincil çıkışı ve bağlı çıkışlar görünür; seviye çubuğu genişliği çıkış değeriyle ±%5 (aynı UI karesinde); şerit ≤ `liveHz` güncellenir; ses dosyası (Inspector Kaynak › Dosya…, `bas-2hz.wav`) ile "Ses · Seviye" çubuğu > 0 ve "Ses · Bas" 5 s'de ≥ 8 kez %50'yi geçer | E63 |
| K10 | Paneller: varsayılan düzen 1440×900'de sol 280 ± 2 px, sağ 360 ± 2 px; ayraç 120 px sürüklenip sayfa yenilenince genişlik ± 1 px korunur; Viewport'u başka gruba taşıyınca canvas arka boyutu = içerik kutusu × DPR ± 1 px, kare sayacı artar, konsol hatası 0; yeniden boyutlandırma sırasında FPS ≥ %90 (durağan); bozuk düzen kaydı → varsayılan düzen + tek uyarı; "Düzeni sıfırla" varsayılana döner; çekirdek panel kapatılamaz | E64, U-LAYOUT-1..4 |
| K11 | Tasarım uyumu (hesaplanmış stil): kontrol yüksekliği 40 px, çip 28 px, tutamak 20 px, panel köşesi 16 px, `font-family` ilk aile Manrope (etiket) / DM Mono (değer), panel zemini `#11141a`, uygulama zemini `#0b0d10`; CSS'te token dışı renk 0 (tarama); `document.fonts.check('500 13px Manrope')` ve `('500 13px "DM Mono"')` true | E65, U-UI-6 |
| K12 | Çevrimdışı: açılıştan K1–K9 akışı sonuna kadar dış ağ isteği 0 (yalnız `studio://`, `localhost`, `blob:`, `data:`); fontlar ve atlaslar `dist/` içinde | E66 |
| K13 | Türkçe metin: atlas JSON'ları ASCII 32–126 + `ğĞüÜşŞıİöÖçÇ` ve config'teki ek karakterlerin **tümünü** içerir (eksik 0); "ĞÜŞİÖÇ ğüşıöç" metninde 12 glif hücresinin her birinde lit piksel; atlasta olmayan karakter tek `warn`, konsol hatası 0 | U-FONT-1..2, E56 |
| K14 | Kaydedilmemiş değişiklik: değişiklik sonrası Yeni → onay; Vazgeç → durum ve geçmiş aynı; Kaydetme → boş proje; Kaydet → kaydet çağrılır, sonra boş proje; kaydedilmiş duruma geri al ile dönünce ya da hiç değişiklik yokken onay **sorulmaz**; Aç için aynısı. Electron'da yerel diyalog (testte `dialog.showMessageBox` taklidi), tarayıcıda `confirm` | E67, U-DIRTY-1..5 |
| K15 | Yüz koruma + siyah zemin tam arayüzle: yüz elipsini örten beyaz Metin ve Çizgide yüz/gövde oranı ≤ 0,20; boş sahnede projektör + önizleme tüm pikseller 0 (arayüz renkleri çıktıya taşınmaz); "Yüz koruma açık" rozeti var, tıklanınca hiçbir durum değişmez | E68 |
| K16 | Bütçe: 20 nesne + 10 bağlantı + Inspector'da 6 bağlı satır açıkken UI saati p95 ≤ 1,5 ms/kare; kare sayısı aynı sahnede Inspector kapalıyken ölçülene göre ≥ %90; Electron'da FPS ≥ 0,9 × ekran tazeleme | E69 |
| K17 | Operatörler: `line`, `text` `validateManifest` geçer; `line` şerit köşe sayısı config segment sayısıyla tutarlı, `waves 0` düz, `speed` değişince faz sıçramaz (ardışık kare farkı ≤ 2π·speed·dt); `text` boş metinde 0 glif, `dispose` sonrası geometri/materyal/texture bırakılmış; kaydet→aç: line + text + bağlantı → kanonik bayt aynı | U-OBJ-1..6, E70 |
| K18 | Test kancaları paketsiz: `--mode paket` derlemesinde `dist/**/*.js` içinde `readOutput`, `setFace`, `audioFrame`, `installTestHooks` dizgeleri 0; o derlemede `?test=1` ile `window.studio.test` `undefined`; e2e global-setup kip damgasına göre yeniden derler ve paket sonrası e2e yeşil | E71, U-HOOK-1..2 |
| K19 | Katmanlar + bağımlılıklar: `dockview-core` yalnız `src/ui/**`'da içe aktarılır; `core/**` `ui/` içe aktarmaz; operatörler `ui/`, `platform/`, `legacy/` ve three-msdf-text-utils ana girişini içe aktarmaz (yalnız `src/` alt modülleri); `dependencies` tam sürüm (`dockview-core 8.11.0`, `three-msdf-text-utils 1.2.1`), `msdf-bmfont-xml`/`tweakpane` dev; `three` tek kopya | U-STR-4..6, U-DEP-11 |
| K20 | Regresyon: mevcut birim (381) ve e2e (63) yeşil; yalnız teknik kabuk DOM'una bağlı testler kaldırılır ya da taşınır ve **adlarıyla** raporda listelenir | tüm koşu |

**Kullanıcı kontrolü (otomatik test edilemez):** görünümün tasarım A ve Önizleme 1'e benzerliği (beğeni); panelleri
sürükleyip yerleştirme hissi; Inspector'da ses kaynağı segmenti ve bağlama menüsünün akışı (tasarımda yalnız menü
var); Windows'ta DPR 1,25/1,5'te panel ve canvas keskinliği, Türkçe klavyede kısayollar (Ctrl+Z, F2, Delete);
gerçek projektörde metnin ve ince çizginin okunurluğu; Manrope ağırlığının (700) metin nesnesine uygunluğu; macOS'ta
pencere başlığındaki "düzenlendi" noktası.

## 3. Test planı

**Birim (`test-engineer`, Vitest, Node):**
- U-UI-1 `params.js`: `valueToPos`/`posToValue` uçlar ve gidiş-dönüş, `stepValue` (step, Shift ×10, kırpma),
  `formatValue` (birim, ondalık); taşınan `parseParamInput`/`parseRangeInput`/`titleFor` testleri.
- U-UI-2 coalesce anahtarı: aynı oturum aynı anahtar, yeni oturum yeni anahtar (sahte store ile tek geçmiş adımı).
- U-UI-3..4 `outliner-model.js`: görünen sıra ↔ `node.move` indeksi (başa/sona/ortaya), benzersiz ad üretimi.
- U-UI-5 kısayol eşlemesi: Delete/F2/Esc, düzenlenebilir alanda null; Delete menü hızlandırıcısı listesinde yok
  (`electron/config.js` taraması).
- U-UI-6 CSS taraması: `src/ui/styles/**` içindeki renk literalleri yalnız `tokens.css`'te; tokens.css değerleri
  `docs/design/kaynak/dil/tokens.json` ile birebir.
- U-LAYOUT-1..4 `layout.js`: varsayılan düzende beş çekirdek panel; bozuk JSON / bilinmeyen panel / eksik çekirdek
  panel / eski sürüm → varsayılan + uyarı; geçerli düzen gidiş-dönüş eşit.
- U-BIND-UI-1..5 `bind/model.js`: aday listesi (kendisi, döngü, `bindable:false` hariç; kural modülüyle aynı sonuç),
  varsayılan eşleme, `smooth ↔ ms`, eğri adları config ile aynı küme, bağlanamaz parametrede aday üretilmez.
- U-DIRTY-1..5 `dirty.js`: yeni/aç sonrası temiz; değişiklik kirli; geri al ile kaydedilmiş duruma dönüş temiz;
  otomatik kayıt temizlemez; kaydet sonrası temiz.
- U-OBJ-1..6 `line`/`text`: manifest doğrulaması, config aralıkları, şerit geometri yardımcısı (köşe sayısı, dalga
  genliği, faz birikimi), metin yerleşim yardımcısı (glif sayısı, eksik karakter listesi), `dispose` sayaçları (sahte
  three nesneleri ya da Node'da three çekirdeği).
- U-FONT-1..2 atlas JSON karakter kapsamı; `assets-src/fonts/OFL.txt` ve THIRD_PARTY satırları var.
- U-HOOK-1..2 `main.js` test kancası kodu yalnız `testHooks.js`'te (statik tarama); `vite.config.js` `paket` kipinde
  `__STUDIO_TEST_HOOKS__ === false`.
- U-STR-4..6, U-DEP-11 (K19).

**E2E (`e2e-verifier`, Chromium + Electron; yeni kimlikler E56–E71):**
E56 ekle → görünür (üç nesne, Türkçe glifler) · E57 Inspector → çıktı (konum, renk, metin) · E58 geri al/yinele ·
E59 sürükleme tek adım · E60 Outliner (sıra, ad, gizle, sil + geri al) · E61 klavye odağı · E62 "+ Bağla" akışı +
sinyalsiz menü · E63 sinyal şeridi (LFO + ses dosyası) · E64 paneller (varsayılan, kalıcılık, taşıma, FPS, bozuk düzen,
sıfırla) · E65 tasarım uyumu (hesaplanmış stil, fontlar) · E66 ağ isteği 0 · E67 kaydedilmemiş değişiklik onayı
(Electron yerel diyalog taklidi, tarayıcı `dialog` olayı) · E68 yüz koruma + siyah zemin tam arayüzle · E69 bütçe ·
E70 kaydet→aç line/text · E71 paket kipi derlemesinde kanca yok (Electron projesi, geçici `outDir`).
Zorunlu kontroller her koşuda: konsol hatası 0, gerçek WebGPU (`assertRealWebGPU`).

**Otomatik test edilemeyenler:** Windows DPR ve panel davranışı, gerçek projektörde metin/çizgi okunurluğu, Türkçe
klavye düzeni, macOS başlık noktası, paketli `.app`/exe'de font yüklenmesi (yalnız elle), RTX 5070'te bütçe.

## 4. Kütüphane kararları (ADR-0012)

| Yetenek | Karar | Gerekçe / deneme |
|---|---|---|
| Yerleştirilebilir paneller | dockview-core 8.11.0 | F4 D6 seçildi; T0 spike A (CSS, CSP) ve B (canvas taşıma, kayan grup) |
| Outliner, Inspector kontrolleri, bağlama menüsü | sıfırdan (vanilla ESM) | ADR-0015; tasarım 40 px kontrolleri; durum → DOM store aboneliğiyle |
| Renk seçici | tweakpane 4.0.5 **ya da** yerel `<input type=color>` | ADR-0015 "F6'da bir kez denenir": T1b lab denemesi (30 dk) |
| Eğri seçimi | sıfırdan (4 seçenekli liste) | tasarım açılır liste; bezier editörü gerekmiyor (plugin-essentials yok) |
| Metin | three-msdf-text-utils 1.2.1 (ESM alt modülleri) + msdf-bmfont-xml 2.8.0 (dev, atlas) | F4 D5 seçildi; 1.5.0 yükseltmesi yapılmaz (comlink, build kırığı) |
| UI fontları | @fontsource paketleri (Manrope, DM Mono) ya da yerel woff2 | T0b `lib-scout` doğrular (sürüm, OFL, Türkçe alt küme) |
| Atlas font kaynağı | Manrope statik TTF 700, DM Mono Regular TTF (OFL) | T0b: Manrope statik dosya kaynağı / değişken fonttan üretim **doğrulanacak** |
| Çizgi | sıfırdan şerit geometri + `MeshBasicNodeMaterial` | Line2NodeMaterial `NoBlending`, opaklık karışmaz (F4 lab/nesneler) |
| F6b: görsel, video, 3D model | three dahili `TextureLoader`, `VideoTexture`, `GLTFLoader` (+ Draco/Meshopt) | F4 D5'te WebGPU'da çalıştı; Draco/Meshopt wasm'ın üretim CSP'si altında (`'wasm-unsafe-eval'` gerekebilir) **doğrulanacak** |

## 5. ADR-0020 taslağı gereksinimi (F6b; **kullanıcı onayı gerekli**, bu planda yazılmadı)

Başlık önerisi: "Varlıklar: içe aktarma, saklama ve proje dosyasında başvuru". Kabul edilmiş üç ADR'yi genişletir
(değiştirmez): ADR-0016 platform yüzü, ADR-0017 proje dosyası (sürüm 2 + taşıma), ADR-0018 ParamSpec.
Karar verilmesi gerekenler:
1. **Saklama:** (A) içerik adresli uygulama deposu (sha256; Electron `userData/varliklar/`, tarayıcı IndexedDB),
   projede yalnız başvuru · (B) projeye gömme (base64; 20 MB sınırı, video olmaz) · (C) proje paketi klasörü
   (`Ad.studyo/` içinde `proje.json` + `varliklar/`; Mac → Windows kopyalamayla taşınır, tarayıcıda yalnız zip).
   Öneri: A + sonradan "varlıklarla dışa aktar"; C taşınabilirlik için güçlü alternatif, kullanıcı seçer.
2. **Parametre türü:** `{ type: 'asset', accept: 'image'|'video'|'model', label, group? }`, değer `''` ya da varlık
   kimliği; proje dosyasına `assets` tablosu (`id, name, mime, bytes, kind`) ve `version: 2` taşıması.
3. **Renderer erişimi:** renderer yol görmez (ADR-0016); Electron'da salt okunur özel protokol ya da IPC baytları →
   `blob:` URL; CSP `img-src`/`media-src`/`connect-src` güncellemesi; Draco/Meshopt için `'wasm-unsafe-eval'` gerekip
   gerekmediği.
4. **Sınırlar ve hata:** tür başına boyut sınırı (config), içerik imzası denetimi, eksik varlık → yer tutucu + uyarı
   (eksik operatör kuralının karşılığı), kullanılmayan varlıkların silinmemesi (F6b'de çöp toplama yok).

**F6b görevleri (bloklu: ADR-0020):** T11 varlık çekirdeği + `asset` türü + platform/Electron deposu + proje v2
taşıması (`studio-dev` opus) ∥ T12 `image`, `video` (sessiz, döngü, hız), `model` (glTF/GLB; Draco/Meshopt yerel
çözücü kopyası, ışık ve opaklık) operatörleri (`operator-author`) ∥ T13 Inspector dosya seçici satırı + Kütüphane
bırakma alanı (`studio-dev` + `designer`) → T14 birim U-ASSET-*, U-EL-ASSET-* (`test-engineer`) ∥ T15 e2e E72–E78
(görsel/video/model ekle → görünür, Inspector → çıktı, geri al; video iki kare farklı; kaydet→aç başvuru; eksik
varlık uyarısı; boyut/tür reddi; ağ 0) (`e2e-verifier`; fikstürler script'le üretilir: pngjs PNG, tarayıcıda WebM,
elle yazılmış küçük glTF) → inceleme → belgeler.

## 6. Riskler

- **R1 dockview CSS + CSP:** UMD girişindeki stil enjeksiyonu üretimde uygulanmazsa derleme anında CSS dosyası
  çıkarılır (T0 spike A).
- **R2 WebGPU canvas taşıma:** grup değiştirme/kayan grupta bağlam ya da boyut bozulursa kayan grup kapatılır,
  Viewport yalnız yeniden boyutlanır (T0 spike B).
- **R3 MSDF opaklığı:** `MSDFTextNodeMaterial` opaklık uniform'u `opacityNode` ile çakışırsa materyal alt sınıfı ya
  da TSL çarpımı (T4, ilk 15 dk).
- **R4 Manrope atlası:** değişken fonttan yanlış ağırlık üretilirse statik TTF; bulunamazsa metin nesnesinde yalnız
  DM Mono (K13 yine geçer), Manrope atlası F6b'ye.
- **R5 Electron'da klavye kısayolları:** Playwright tuşları yerel menü hızlandırıcılarını tetiklemeyebilir; Electron
  e2e'de geri al menü öğesi tıklamasıyla, klavye yolu kullanıcı kontrolünde.
- **R6 Paralel dört studio-dev/designer:** sözleşme kayması; T2'nin panel sözleşmesi ve seçici sözleşmesi bu planda
  sabit, değişiklik ana oturum üzerinden.
- **R7 Kip damgası:** paket kipindeki `dist/` e2e'ye girerse testler kancasız düşer; global-setup damga denetimi K18.

## 7. Açık sorular (kullanıcı)

1. ADR-0020 seçeneği: A (uygulama deposu) mı, C (proje paketi klasörü) mı? F6b buna bağlı.
2. Kapanışta da "kaydedilmemiş değişiklik" sorulsun mu? Plan: hayır (otomatik kayıt son durumu açılışta geri getirir).
3. Karart (blackout) ROADMAP'te sonraki fazlarda; projektör kartında ve üst çubukta tasarımda var. F6a'da yok; öne
   alınsın mı?
4. Metin nesnesinin varsayılan fontu Manrope 700 mü, DM Mono mu?
