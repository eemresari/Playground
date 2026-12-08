# F12c planı: Çalışma alanı v2, Inspector grupları, Kütüphane v2, komut paleti, çekmeceler

- **Dal:** `faz/12c-inspector-kutuphane`. **Dayandığı ADR:** 0032 (Kabul). **Yeni ADR gerekmiyor** (aşağıdaki sapmalar ADR kapsamında).
- **Esas:** maket `docs/design/kaynak/ekranlar/calisma-alani-v2.html` (`.grp`, `.chips/.cat/.grid`, `.dlg`, `.drawer` blokları) ve onun `:root` token'ları.
- **Süre:** ≈ 3 saat, iki yarı (T1-T4/T8/T10 → `/clear` → T5-T7/T9/T11/T12). Tek dal, tek faz kapısı. Yalnız macOS.
- **Kütüphane adayları (ADR-0012):** komut paleti için `ninja-keys` (web bileşeni) değerlendirildi, **sıfırdan** seçildi: ~150 satır, mevcut `foldText`
  aramasını ve token'ları kullanır, yeni bağımlılık yok. Çekmece: yerel `<dialog>` + CSS `translate` (maket böyle). Arama: 50 operatörde bulanık arama
  (fuse.js vb.) gereksiz. `lab/` denemesi yok. Önizleme kodlaması: Chromium `canvas.toBlob('image/webp')` (doğrulanacak, T10).

## Kararlar (omurga)
1. **Operatör kimliği/sözleşmesi korunur.** `category` isteğe bağlı manifest alanı; geçerli değerler `validate.js` içinde `CATEGORIES` (ADR-0032 listesi, aynı sıra).
   `category` yoksa: `kind:'signal'` → Sinyal, diğerleri "Diğer" (çip yalnız o kümede öğe varsa görünür). `LIBRARY_GROUPS` kategoriden kurulur, `libraryGroups(manifests, query, category)` imzası geriye uyumlu.
2. **Önizleme görseli zinciri:** `thumb.webp` (registry `import.meta.glob('./*/thumb.webp', {query:'?url'})` ile `thumbUrl`; **doğrulanacak**, T1) → mevcut `thumb.svg` (17 operatörde var, `manifest.thumbnail`) → yer tutucu (kategori harfi). Bu fazda `.webp` dosyası üretilmez.
3. **`scripts/thumbs.mjs` bu fazda iskelet** (karar): CLI (`--only <id>`, `--out`, `--dry`), operatör listesi, çıktı yolu kuralı, render çağrısı `TODO`. Gerekçe: gerçek render fx için kaynak görsel/WebGPU kare sabitliği ister (risk), mevcut SVG'ler Kütüphane'yi zaten doldurur, F13 efektleri gelmeden toplu üretim anlamsız. Çalışan sürüm F13a başında. Testte koşmaz.
4. **Inspector grupları:** parametre `group` alanı `temel|gelismis` (validate.js, değişmez); iki grup da `<details>` + sayaç, Temel açık, Gelişmiş kapalı varsayılan; tek grup varsa tek başlık. Maketteki "Renk/Hareket" gibi serbest gruplar **kapsam dışı** (ROADMAP sapması; F13'te gerekirse `section` alanı, ADR'siz). Katlama durumu `playground.workspace` içine `inspectorOpen: ['temel']` olarak yazılır (eksik alan = varsayılan; `WORKSPACE_VERSION` 1 kalır), operatörden bağımsız grup adına göre.
5. **Çekmece = yerel `<dialog>` kalır:** `showModal`, `.vz-dialog`/`.su-dialog` sınıfları ve `hasOpenDialog` korunur; yalnız CSS (sağdan `translate`, tam boy) + dış tıklama kapatır. e2e seçicileri değişmez.
6. **Palet ve kısayol kartı `<dialog>`** (maket `.dlg`): açıkken genel kısayollar `hasOpenDialog` ile zaten susar. `⌘K`/`Ctrl+K` metin alanında da çalışır; `?` yalnız odak metin alanı değilken (Shift ile üretilir, `e.key==='?'`).
7. **Dockview düzen sürümü artmaz** (panel kimlikleri ve boyutlar değişmiyor; ADR-0032 §8 "gerekiyorsa"). `layout.test.js` dokunulmaz.

## Görevler
| # | Agent | Görev | Dosyalar | Sıra |
|---|---|---|---|---|
| T1 | studio-dev | Veri katmanı: `CATEGORIES` + `category` doğrulama (geçersiz → hata, yok → geçerli), README satırı, registry `thumbUrl` glob (spike), `LIBRARY_GROUPS` kategoriden, `libraryGroups(..., category)` + `categoryChips(manifests)` (sayılı, boş kategori yok) | `src/operators/{validate,registry}.js`, `src/operators/README.md`, `src/ui/outliner-model.js` | G1 |
| T2 | operator-author | Tüm operatörlere `category`: shape/line/text/image/video/model → Geometri; audioViz → Visualizer; audio/hand/pose/lfo → Sinyal; gommage/hologram → Beden; silhouetteGlow, bloomFx → Işık; cyberScan, neonGlitch, rgbKaydirFx, filmGrenFx → Retro/Glitch; izFx → Geri besleme; `_template` örnek satırı | `src/operators/*/index.js` | T1 sonrası (G2) |
| T3 | studio-dev | Kütüphane v2: arama + kategori çipleri (`aria-pressed`, çip∧arama), ızgara kartları (`role=option` korunur), görsel zinciri, hover açıklaması, sürükle/Enter/çift tık korunur, klavye gezinmesi ızgarada | `src/ui/panels/library.js` | T1 sonrası (G2), T2 ∥ |
| T4 | studio-dev | Inspector grupları: `<details>` katlama, sayaç, `inspectorOpen` kalıcılığı (`workspace-model.js` `foldOpen/setFold`), `deps.workspace` isteğe bağlı | `src/ui/panels/inspector.js`, `src/ui/workspace-model.js` | G1 (T1 ∥) |
| T5 | studio-dev | `ui/palette.js`: saf model (`paletteItems`, `filterItems`: operatör ekle, panel aç/kat, Ayarlar, Kurulum, Kısayollar, Sahne modu) + `<dialog>` DOM (↑↓/Enter/Esc, odak dönüşü) + kısayol kartı; `shortcuts.js`: `openPalette` (`Cmd/Ctrl+K`), `openShortcuts` (`?`), `SHORTCUT_HELP` veri tablosu | `src/ui/palette.js`, `src/ui/shortcuts.js` | G1 |
| T6 | studio-dev | Çekmece JS: dış tıklamada kapat, `data-drawer`, başlık/kapat düğmesi, odak dönüşü korunur | `src/ui/settings-dialog.js`, `src/ui/setup/wizard.js` | G1 |
| T7 | studio-dev | Bağlama: palet komutları (store/registry, rail bölümleri, çekmeceler, sahne modu), `?`/`⌘K` kısayol işleyicileri, Inspector'a `workspace` | `src/ui/app.js`, gerekirse `src/main.js` | T3, T4, T5, T6 sonrası (G3) |
| T8 | designer | CSS: Kütüphane ızgarası + çipler + kart önizleme + hover; Inspector `.grp` başlığı (chevron, sayaç) | `src/ui/styles/{panels,inspector}.css` | T3, T4 sonrası (G3, T7 ∥) |
| T9 | designer | CSS: palet/kısayol kartı (`.dlg`), çekmece (`.drawer`, 380 px, wizard ≤ 440), `@starting-style`; yeni `palette.css` + `index.css` import; eski modal stilleri çekmeceye çevrilir | `src/ui/styles/{palette,index,components,setup,vision}.css` | T5, T6 sonrası (G3, T7/T8 ∥) |
| T10 | studio-dev | `scripts/thumbs.mjs` iskeleti + `package.json` `thumbs` script'i + operators README notu (≤ 15 çağrı) | `scripts/thumbs.mjs`, `package.json` | G1 ile paralel |
| T11 | test-engineer | Birim (aşağıda) | `test/unit/**` | T7 sonrası |
| T12 | e2e-verifier | e2e güncelle + 1 yeni test, `build`, Chromium tam paket bir kez, sonra **Electron tam paket bir kez** | `test/e2e/**` | T8, T9, T11 sonrası |

**Paralel gruplar (dosya kümeleri ayrık):** G1 = T1 ∥ T4 ∥ T5 ∥ T6 ∥ T10 (aynı anda en çok 3 agent). G2 = T2 ∥ T3 (T1 bitince). G3 = T7 ∥ T8 ∥ T9. Çakışma kuralı: `app.js` yalnız T7; `workspace-model.js` yalnız T4; `shortcuts.js` yalnız T5; CSS dosyaları T8/T9 arasında bölünmüş (`index.css` yalnız T9). Ana oturum her görev sonunda `npm run test:q | tail`.

## Kabul kriterleri (1440×900, Chromium) ve bağlantılı test
- **K1** Inspector: seçili nesnede her grup `<summary>` + sayaç (satır sayısı); tıkla → grup satırları gizlenir/açılır; Temel varsayılan açık, Gelişmiş kapalı; yenilemede durum korunur. → e2e P1 + birim `workspace-model` (foldOpen)
- **K2** `category` doğrulama: geçersiz değer hata, yok geçerli; tüm gerçek operatörlerde `category` ∈ `CATEGORIES`. → birim `validate`/`structure` (parametrik, mevcut dosyaya +1)
- **K3** Çipler: "Tümü" + yalnız en az 1 öğeli kategoriler; çip toplamları = operatör sayısı; çip seçince yalnız o kategori kartları; çip ∧ arama. → birim `outliner-model` + e2e P1
- **K4** Izgara: Kütüphane bölümü 292 px iken aynı satırda ≥ 2 kart (kutular yan yana, kesişmez); her kartta görsel alanı (img/svg/yer tutucu), boş değil; hover'da açıklama ≤ 300 ms görünür. → e2e P1
- **K5** Sürükle-bırak + Enter + çift tık ekleme değişmeden çalışır. → mevcut `dnd.spec`, `objects.spec` (güncellenerek)
- **K6** Palet: `Ctrl/Cmd+K` açar (metin alanında da), `"bloom"` → ilk sonuç Bloom, `Enter` graph'a fx ekler; `Esc` kapatır ve odak önceki öğede; açıkken `Tab` sahne modunu açmaz; "Kütüphane" komutu rail düğmesini `aria-pressed=true` yapar. → e2e P1 + birim `palette` (filtre/sıra)
- **K7** Kısayol kartı: gövdede `?` açar, metin alanında açmaz; `EDIT_SHORTCUTS` + `openPalette/openShortcuts` her eylemi tabloda (`SHORTCUT_HELP`) kapsar. → birim `shortcuts` (+1, mevcut tekillik testiyle birleşik) + e2e P1
- **K8** Çekmece: Ayarlar ve Kurulum açıkken kutu sağ kenara yapışık (`right` = 1440 ± 1, yükseklik 900 ± 1), genişlik Ayarlar 380 ± 2, Kurulum ≤ 440; dış tıklama ve `Esc` kapatır, odak açan düğmeye döner; E105 ve Ayarlar `Esc` testi seçici değişmeden geçer. → mevcut `setup-wizard.spec` E105, `preview.spec` (genişletilir) + P1
- **K9** Değişmezler: `core/render/**`, `safety.js`, `output.js` diff'te yok; önizleme zemini `rgb(0,0,0)`; `face/black/blackout/workspace` spec'leri değişmeden geçer; hex yalnız `tokens.css` (K11 taraması); düzen sürümü 2 kalır, `layout.test.js` değişmez. → mevcut paket
- **K10** Electron tam paket **11/11** geçer (projektör kartı çipte: `projector`, `blackout-closing`, `files`, `ui`). → `test:e2e:electron` bir kez
- **K11** `thumbs.mjs --dry` hatasız çalışır ve operatör başına çıktı yolu yazar; testte koşmaz. → elle (ana oturum)

## Test planı (bütçe ADR-0031: birim ≈ 500, şu an 531; Chromium ≤ 45, şu an 45; Electron ≤ 12, şu an 11)
**Birim (net ≤ +4, mevcut ilgili testlerle birleştirerek):** `outliner-model.test` (kategori grupları + çip sayıları + geri uyum, mevcut `libraryGroups` testine eklenir); `palette.test` (yeni, 1 test: filtre/katlanmış arama/sıra/komut kümesi); `workspace-model.test` (+1: `inspectorOpen` yaz/oku, eksik alan = varsayılan); `shortcuts.test` (+1: `Cmd/Ctrl+K`, `?` ve tablo kapsaması); `structure.test` (`category` doğrulama + tüm operatörler kategorili, mevcut parametrik testin içine). Fazla çıkarsa test-engineer eski kasıtlı testleri birleştirir.
**e2e Chromium (net 0, ≤ 45):** yeni `library-palette.spec.js` P1 (tek açılış: K1, K3, K4, K6, K7, K8 ölçümleri) **+ iki mevcut Kütüphane/arama testi (örn. `ui.spec` arama/klavye) tek teste birleştirilir**; `helpers/ui.js`/`e2e.config.js` kart seçicileri (`role=option` korunur) gerekirse güncellenir. Tam paket bir kez, düşen yalnız yeniden.
**Electron (net 0):** yeni test yok; faz sonunda `test:e2e:electron` bir kez.
**Otomatik doğrulanamayan (kullanıcı kontrolü):** ızgara/çip/çekmece/palet görsel beğenisi, hover süresi hissi, `⌘K` Electron menüsüyle çakışma (macOS), `.app` paketi (`npm run paketle` + sürüm etiketi, faz sonu), Windows (Sonra).

## Riskler
- **`thumb.webp` glob:** Vite `?url` glob'u ve paketli build'de yol (Electron `file://`) doğrulanmadı (T1 spike); olmazsa yalnız SVG zinciri, webp alanı kaldırılır.
- **`?` tuşu:** Türkçe/ABD klavyede Shift+`/` farklı `e.key` üretebilir; `shortcutFor` Shift'i reddeder, `?` için ayrı koşul (T5 birim testi ile). Palet `Ctrl+K` Chromium'da adres çubuğu kısayolu değil (uygulama içinde), Electron menü hızlandırıcısıyla çakışırsa T7 menüden çıkarır.
- **Kütüphane bölümü 292 px'de ızgara:** 2 sütun sığmazsa `sections.library` config'te 292 → 316 (tek sayı, T8 önerir); sol grup toplam genişlik testleri (`workspace-model`) etkilenmez.
- **Çekmece + `hasOpenDialog`:** çekmece yerel `<dialog>` kaldığı için sahne modu/Delete kısayolları susar (istenen); dış tıklama kapatma `click` hedefi `dialog` kökü iken yapılır (içerik tıklaması etkisiz).
- **Wizard içeriği 380 px'e sığmaz** (kamera önizlemesi): genişlik ≤ 440; sığmazsa içeriği kaydır, düzen değil.
- **e2e bütçesi dolu:** birleştirme T12'nin işi; birleştirilemezse yeni spec eklenmez, P1 `workspace.spec` W1'e eklenir.
