# F12b planı: Çalışma alanı v2 iskeleti

- **Dal:** `faz/12b-iskelet`. Yalnız macOS, yalnız Chromium e2e. **Dayandığı ADR:** 0032 (Kabul). **Yeni ADR gerekmiyor.**
- **Esas:** onaylı maket `docs/design/kaynak/ekranlar/calisma-alani-v2.html` (`:root` bloğu ve düzen). Süre ≈ 3 saat (tek kapı).
- **Kapsam dışı (F12c):** Inspector grupları, Kütüphane v2 (ızgara/kategori/thumb), `⌘K`, kısayol kartı, çekmeceler. Kurulum ve Ayarlar
  bu fazda yine mevcut modal `<dialog>`'u açar (rail düğmesi). Electron'a (`electron/**`, preload) dokunulmaz; Electron e2e koşmaz.
- **Kütüphane adayları (ADR-0012):** yok. Katlama/gizleme dockview-core 8.11.0'ın kendi API'siyle; yeni bağımlılık eklenmez.

## Mimari kararlar (planın omurgası)
1. **Rail dockview dışı:** 48 px `<nav class="rail">` `app-dock`'un solunda düz DOM (flex satır). Dockview yalnız orta/sağ/alt/sol içerik gruplarını yönetir.
2. **Sol sütun tek dock paneli (`sahne`) kalır.** İçinde Sahne, Kütüphane, Vision bölümleri yan yana (flex satır); sekme şeridi kalkar, bölümleri
   rail açar/kapatır. Böylece `createLibraryPanel`/`createVisionPanel`/dnd bağları ve `[data-panel="sahne"]` seçicisi bozulmaz. Bölüm genişlikleri
   maketten: Sahne 244, Kütüphane 292, Vision 244 (config). Hepsi kapalıysa `group.api.setVisible(false)`.
3. **Projektör paneli dock'tan çıkar** (`PANEL_IDS` = sahne, onizleme, sinyaller, inspector). `createProjectorPanel` aynen çipin açılır kartının içeriği olur.
4. **Dock sekme şeridi CSS ile gizlenir** (her grupta tek panel; paneller kendi başlığını taşır). `hideHeader` seçeneği serileştirmede var
   (`dockview-core.js` satır 11435/11918) ama `addPanel` ile verilişi doğrulanmadı: T1 önce dener, olmazsa CSS yedeği.
5. **Düzen sürümü 1 → 2.** Sürüm farkı **sessiz** sıfırlanır (uyarı yok); yalnız bozuk/eksik kayıt uyarı yazar.
6. **Çalışma alanı durumu** (rail açık bölümler, şerit açık/kapalı) ayrı kullanıcı ayarı `playground.workspace` (dockview JSON'una girmez).
   Sahne modu kalıcı değildir (açılışta her zaman kapalı); sahne modundayken düzen kaydı askıya alınır.

## dockview-core 8.11.0 doğrulanan API (`dist/cjs/**/*.d.ts` + `dist/dockview-core.js`)
- `group.api.setVisible(bool)` (GridviewPanelApi; `onWillVisibilityChange` → `accessor.setVisible` → `gridview.setViewVisible`, satır 12538/17649);
  gizlenen grup `toJSON`'a `visible:false` yazar (satır 20775). `group.api.isVisible`, `onDidVisibilityChange` var.
- `group.api.setSize({width|height})`, `setConstraints({minimumWidth,minimumHeight,maximumWidth,maximumHeight})`: sabit boyut ve 32 px min için.
- `DockviewPanelApi` `setVisible`'ı **dışlıyor** (`Omit`): çağrı `panel.group.api` üstünden yapılmalı, `panel.api` üstünden değil.
- Edge group/auto-hide (`addEdgeGroup`, `collapse`) 8.11'de var ama ayrı modül ister, `validateLayout` kenar grubunu reddeder: **kullanılmaz**.
- **Doğrulanacak (T1 spike, ≤5 çağrı):** gizli grubun yeniden `setVisible(true)`'da önceki boyutu geri vermesi; `onizleme` `renderer:'always'` gizli
  komşuyla canvas'ı korur; `hideHeader` yolu. Sonuç `layout.js` başlık yorumuna yazılır.

## Görevler
| # | Agent | Görev | Dosyalar | Sıra |
|---|---|---|---|---|
| T1 | studio-dev | Config + düzen modeli: `ui.layout` v2 (`version:2`, `gap:6`, `rightWidth:320`, `sections{scene:244,library:292,vision:244}`, `railWidth:48`, `stripClosed:32`, `stripOpen:96`, `workspaceKey`); `layout.js` v2 (projektor yok, `PIN_KEYS` = `sahne.width`,`inspector.width`,`sinyaller.height`, `sceneGroupWidth(open,cfg)`, sürüm farkı sessiz); yeni saf `ui/workspace-model.js` (bölüm kümesi, şerit, sahne modu, `playground.workspace` oku/yaz/temizle); spike notu | `src/config.js`, `src/ui/layout.js`, `src/ui/workspace-model.js` | 1. adım (T2 ile paralel) |
| T2 | designer | Yoğunluk/token: maket `:root` değerleri `tokens.css`'e (kontrol 32, `--control-h-sm` 24, yazı 13, köşe 10/6, boşluk 6; yalnız renk tonu nötrleşir, mevcut ad kümesi korunur, `--radius-panel/-ctl` eklenir); `tokens.json` eşitlenir; `app.css` boyutları (üst çubuk 40, rail 48); tüm `*.css`'te 40 px/16 px sabitleri token'a | `src/ui/styles/{tokens,app,components,panels,inspector,dock}.css`, `docs/design/kaynak/dil/tokens.json` | 1. adım (T1 ile paralel); DOM'a bağımlı değil |
| T3 | studio-dev | Rail + sol bölümler: `app.js` rail DOM (5 düğme: Sahne, Kütüphane, Vision, Kurulum, Ayarlar; ilk üçü `aria-pressed` aç/kat, Kurulum/Ayarlar modal açar, sınıflar `btn app-setup`/`btn app-settings` korunur), v2 `defaultLayoutPlan`, sol grup `setVisible`+`setSize`, `deps.workspace`; `scene.js` sekme şeridi kalkar, bölümler yan yana, `sections.set/open/toggle` API, "Sahneye ekle" Kütüphane bölümünü açar+arama odağı, eklemeden sonra Sahne açık kalır | `src/ui/app.js`, `src/ui/panels/scene.js` | T1, T2 sonrası |
| T4 | studio-dev | Önizleme araç çubuğu: `vp-head` içeriği (görünüm, ayna, kaynak, fps/meta) `vp-stage` içinde alta yüzen `.vp-toolbar` olur; başlık sol üst `.vp-tag`; çubuk olayları canvas'a geçmez | `src/ui/panels/viewport.js` | T3 sonrası, T5/T6 ile paralel |
| T5 | studio-dev | Katlanır sinyal şeridi: başlıkta aç/kat düğmesi (`aria-expanded`), 32↔96 px (`group.api.setSize` + min 32), çipler her iki durumda tıklanabilir (kapalı: tek satır yatay kayar; açık: sarar), durum workspace'e yazılır | `src/ui/panels/signals.js`, `src/ui/app.js` (yalnız şerit kancası) | T3 sonrası, T4/T6 ile paralel |
| T6 | studio-dev | Projektör çipi: `app.js` üst çubukta `.chip` (nokta + "Projektör W×H · bağlı/kapalı/hata" + karartmada "KARARTMA"), tıklayınca çip altında açılır kart (`role=dialog`, Esc/dış tıklama kapatır, içerik `createProjectorPanel` elemanı); eski `st-status` projektör ışığı kalkar, ses ışığı kalır; `projector.js` panel-dışı kullanıma uyar | `src/ui/app.js`, `src/ui/panels/projector.js` | T3 sonrası (app.js: T5 kancasından sonra) |
| T7 | studio-dev | Sahne modu: `shortcuts.js` `toggleSceneMode` = `Tab` (yalnız odak metin alanı/`select`/contenteditable değilken, diyalog açıkken değil, Shift/Ctrl/Alt/Meta yok, tekrar yok; `EDIT_SHORTCUTS`'a eklenir); `app.js` tüm grupları gizler (önceki görünürlük saklanır), rail+üst çubuk çip hariç gizlenir, çıkışta aynı boyutlar (pin) geri; ipucu "Tab: çık" | `src/ui/shortcuts.js`, `src/ui/app.js`, `src/main.js` (komut bağı, gerekirse) | T6 sonrası |
| T8 | designer | DOM'a stil: rail (düğme 36, aktif şerit `--accent`, ipucu), sol bölümler, `.vp-toolbar` (maket `.toolbar`: alttan 12 px, ortalı, yarı saydam), `.chip`+kart, şerit 32/96 geçişi, dock sekme şeridi gizli, sahne modu (`[data-scene-mode]`), Vision/Kütüphane/Sahne iç dolgu 6 px | `src/ui/styles/{app,dock,panels,preview,components}.css` | T7 sonrası |
| T9 | test-engineer | Birim: aşağıdaki liste | `test/unit/ui/{layout,shortcuts,workspace-model}.test.js`, `test/unit/structure.test.js` | T8 ile paralel |
| T10 | e2e-verifier | e2e güncelleme + 1 yeni test; `build`, `test:e2e:q` bir kez, düşen yalnız yeniden | `test/e2e/helpers/ui.js`, `e2e.config.js`, `preview/signals/dnd/setup-wizard/ui.spec.js`, yeni `workspace.spec.js` | T8, T9 sonrası |

T3'ten sonra T4 ∥ T5 ∥ T6 (T5 ve T6 `app.js`'e ayrı bölgelerden dokunur; çakışırsa T5 → T6 sıralı). Ana oturum her görev sonunda `npm run test:q | tail`.

## Kabul kriterleri (1440×900, Chromium) ve bağlantılı test
- **K1** Rail genişliği 48 ± 1 px; 5 düğme `getByRole('button', { name })`; Sahne/Kütüphane/Vision `aria-pressed` ile açılır, tekrar tıklayınca katlanır. → e2e W1
- **K2** Varsayılan: yalnız Sahne açık; Kütüphane+Sahne birlikte açılınca iki bölümün kutuları kesişmez, Kütüphane Sahne'nin sağında. → W1
- **K3** Üç bölüm de kapalıyken `onizleme` kutusu genişliği ≥ 1050 px; Sahne açıkken bu değer ≈ 244 px düşer (± 8). → W1
- **K4** Şerit kapalı 32 ± 1 px, açık 96 ± 1 px; `aria-expanded` eşlenir; çip iki durumda da tıklanır (mevcut E62 geçer). → W1 + `ui.spec` E62
- **K5** Sahne modu: gövde odağında `Tab` → rail, sol sütun, Inspector, şerit görünmez (kutu 0 ya da `hidden`); `onizleme` ≥ 1430 px geniş; çip görünür; `Tab` yine → öncesiyle aynı boyutlar (± 1 px). Metin alanında `Tab` → mod değişmez. → W1 + birim
- **K6** Araç çubuğu `onizleme` sahnesi içinde, alt kenardan 12 ± 2 px, yatay merkez ± 4 px; `1`-`5` ve düğmeler görünümü eskisi gibi değiştirir (E103 geçer); çubuk üstünde tıklama nesne seçimini/gizmo'yu etkilemez. → `preview.spec` E103 (genişletilir)
- **K7** Çip: bağlı değilken "kapalı", bağlıyken "W×H · bağlı"; karartmada "KARARTMA"; tıkla → kart açılır (Aç/Kapat + Karart düğmesi erişilir), Esc kapatır; çip yüksekliği 24 ± 1. `B` kısayolu değişmez. → W1 + `blackout.spec` (mevcut, değişmeden geçer)
- **K8** Yoğunluk: hesaplı `--control-h` 32 px, `body` yazı 13 px, panel köşe 10 px, grup arası boşluk 6 ± 1 px; hex yalnız `tokens.css`. → birim (tokens ayrıştırma + mevcut K11 taraması) + W1 (boşluk ölçümü)
- **K9** Sürüm 1 kayıt → varsayılan düzen, konsolda uyarı/hata yok; bozuk JSON → uyarı. Rail/şerit durumu yenilemede korunur. → birim + W1
- **K10** Değişmezler: projektör çıktısı/yüz koruma/siyah zemin dosyaları diff'te yok (`core/render/**`, `safety.js`, `output.js`); önizleme zemini `rgb(0,0,0)`; `face.spec`, `black.spec`, `blackout.spec`, `ui.spec` E68/E69 değişmeden geçer.

## Test planı (bütçe: birim ≈ 500, Chromium e2e ≤ 45 (şu an 44), Electron ≤ 12)
**Birim (net ≈ +6, hedef toplam ≈ 520 → test-engineer aynı dosyalarda eski kasıtlı testleri birleştirir):**
`layout.test.js` güncelle: v2 plan beş yerine dört çekirdek panel, `PIN_KEYS`, sürüm 1 → `warning:null`; `workspace-model.test.js` (yeni, 4 test: bölüm aç/kapat + sol grup genişliği toplamı, şerit 32/96, sahne modu giriş-çıkış öncesi durumu geri verir ve kalıcı değil, bozuk kayıt → varsayılan); `shortcuts.test.js` +1 (Tab: gövde → `toggleSceneMode`; input/select/textarea/açık diyalog/değiştirici → yok; `EDIT_SHORTCUTS` ve tekillik testi kapsar); `structure.test.js` +1 (tokens.css: kontrol 32, yazı 13, köşe 10, boşluk 6; mevcut K11 hex taraması aynı).
**e2e (net +1 test):** `workspace.spec.js` W1 tek test, tek açılışta: K1, K2, K3, K4, K5, K7 (çip+kart), K9 (yenile + sürüm 1 tohum), K8 boşluk. K6 için `preview.spec` E103 genişler (+ araç çubuğu konum ölçümü, yeni test yok). Güncellenecek: `helpers/ui.js` `openLibrary/openScene` + `e2e.config.js` `libraryTab/sceneTab` (rol `tab` → rail `button`, `aria-pressed` kontrolü; `dnd.spec` bunu dolaylı kullanır), `preview.spec` `.app-settings` (sınıf rail düğmesinde korunur), `setup-wizard` helper `.btn.app-setup` (korunur, odak dönüşü rail düğmesine), `signals.spec`/`ui.spec` E62 şerit çipi (şerit kapalıyken de bulunur). `blackout.spec` rozet seçicisi (`[data-panel="onizleme"] > span.blackout-badge`) değişmez.
**Otomatik doğrulanamayan (kullanıcı kontrolü):** görsel beğeni (rail ipucu, çip/kart, araç çubuğu şeffaflığı, şerit geçişi), sahne modunda projektörle canlı akış, gerçek kamera/Vision paneli yan yana kullanımı, Windows (Sonra).

## Riskler
- **Sol grup boyut oynaması:** bölüm aç/kapa `setSize` + pay (`shares`) mantığıyla çakışır; `pinBoxes` yeni anahtarlarla yeniden yazılır, `layout.test.js` U-LAYOUT-4 eşiğini korur. Tolerans `pinTolerancePx` 0.5.
- **Gizli grup + canvas:** `onizleme` hiçbir zaman gizlenmez (yalnız komşular); WebGPU canvas ADR-0015 `renderer:'always'` korunur. Sahne modunda ResizeObserver ile `render.resize` tetiklenir; ≤ 2 kare içinde yeniden çizim T10'da ölçülür.
- **Çubuk canvas'ın üstünde:** Düzenle görünümü gizmo'su alt kenarda çubukla örtüşebilir; çubuk yalnız kendi kutusunda olayı yutar, `edit.spec` geçmezse konum 12 → 16 px (config).
- **`Tab` odak gezintisi:** gövde odağında yutulur (ADR-0032 §3 kabul); diyalog/menü/combobox açıkken tetiklenmez. Klavye kullanıcısı için rail düğmeleri `Tab` ile yine gezilebilir olmalı: odak düğmedeyse `Tab` normal gezinti (yalnız gövde/canvas odağında mod).
- **Çip kartında Electron projektör akışı:** kart içeriği aynı `createProjectorPanel`; Electron specleri (`projector.spec`, `blackout-closing`) seçici olarak yalnız `.app-dirty` ve IPC kullanıyor, bu fazda koşmaz; F12c sonunda tam paketle bir kez koşulur.
- **Eski çerçeve sınıfları:** `.st-bar/.app-bar` ikilisi (iki ad) ve `st-status` ışık yapısı; yalnız ses ışığı kalır, `data-light="projektor"` seçicisini kullanan test yok (grep ile doğrulandı).
