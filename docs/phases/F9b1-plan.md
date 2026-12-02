# F9b-1 planı: Önizleme modu (Kamera / Sahne) + sürükle-bırak

- **Dal:** `faz/09b1-onizleme-surukle`. **Kapsam:** ROADMAP F9b-1 dört madde (ADR-0026 çekirdek kesimi; yeni istek yok). Yalnız macOS (Windows Sonra).
- **Dayandığı ADR'ler (hepsi Kabul):** 0006 (yüz koruma/siyah zemin), 0011 (tasarım: mevcut dil, yeni ekran yok, `/tasarim` atlanır),
  0012 (açık kaynak), 0015 (vanilla ESM), 0016 (katman sınırı), 0017 (`node.add`/undo), 0018, 0020 §2/§7 (içe aktarma, dosya yolu yok),
  0025, 0026. **Yeni ADR gerekmez, bloklu görev yok.** Seçilmiş tasarım: `docs/design/README.md` satır 9-10 (Sahne A · Üç panel,
  Önizleme 1 · Tek monitör); yeni ekran yok, düğmeler/vurgu mevcut token'lardan (`drop-zone--over` ile aynı: `--accent`, `--accent-soft`).
- **Süre:** ≈ 2,5 saat duvar saati (≈ 4 saat ajan emeği), tek kapı. **Electron'a dokunulmaz** (`electron/**`, preload yok; dosya `File` nesnesiyle
  gelir, `webUtils` kullanılmaz, ADR-0020 §2) → **Electron e2e gerekmez**; Finder'dan gerçek sürükleme kullanıcı kontrolü.

## 1. Kararlar (plan)

1. **"Kamera / Sahne" = iki bağımsız katman düğmesi** (önizleme başlığında `Kamera` `Sahne`, `aria-pressed`), karşılıklı dışlayan mod değil: ikisi
   birden açık (Simülasyon bugünkü hâli), yalnız biri ya da hiçbiri olabilir. `Sahne` yeni bir vision katmanı `sahne` (config `ui.vision.layers` sonuna,
   Shift+7, opaklık varsayılan 1, varsayılan açık). Kayıt yolu mevcut (`studyo` ayarı, proje dosyasına girmez); eski kayıtta `sahne` yoksa varsayılan
   açık (`parseStored` eksik katmanı atlar, sürüm artmaz). Çıktı görünümünde ikisi de pasif (`aria-disabled`; çıktı zaten yalnız sahne).
2. **`previewPlan`:** `output` bayrağı = Çıktı görünümü ya da `visible.sahne !== false`. Maske/Hizalama'da sahne artık çizilir (kamera + maske tonu
   üstüne toplamsal; Maske tonu görünürlüğü bozulmasın diye sahne en altta). Simülasyonda kamera yok + sahne açık → `direct` (K33 korunur); sahne
   kapalı + kamera yok → siyah `compose`. Sahne opaklığı `outFactor` (var, bugün hep 1). Yüz koruma sahneden önce uygulanmış `safety.render`
   çıktısından gelir; önizleme yüz kısmasına erişmez, değişmez (ADR-0006). `scope` (`secili`/`cikti`) `sahne`yi etkilemez (yalnız görünürlük).
3. **Sürükleme türleri:** (a) dosya (`dataTransfer.types` ∋ `Files`) → `importer.importDrop`; (b) Kütüphane öğesi, özel MIME
   `application/x-studio-operator` (değer = operatör id) → `node.add` + seç (Kütüphane "Sahneye ekle" ile aynı yol, tek undo). (c) Dockview sekme
   ve Outliner `text/plain` sıralama sürüklemeleri **kabul edilmez** (vurgu yok, mevcut davranış sürer).
4. **Hedefler:** önizleme sahnesi (`.vp-stage`), Outliner (`.outliner-list`), "Sahne" sekmesi başlığı (Kütüphane sekmesi aynı sol panelde olduğundan
   Outliner sürüklerken görünmez: Sahne sekmesinin üstünde `springLoadMs` bekleyince sekme açılır; başlığa doğrudan bırakmak da ekler = güvenli yedek).
   Kütüphane'deki küçük kutu aynen kalır. Bırakma konumuna göre nesne yerleştirme **yok** (Sonra). Outliner'a bırakılan nesne mevcut `node.add`
   varsayılanıyla (sona) eklenir.
5. **Tek yönlendirici:** `ui/dnd-model.js` (saf: tür sınıflama, MIME, operatör doğrulama) + `ui/dnd.js` (`createDropRouter({ store, importer, selection, notify })`
   ve `attachDropTarget(el, { router, accept, onOver })`: derinlik sayacı, `dropEffect='copy'`, vurgu sınıfı `is-drop-over` + `data-drop-over`).
   `src/main.js` genel `dragover/drop` kalkanı korunur (hedef dışı: `dropEffect='none'`, sayfa yönlenmez); hedefler `defaultPrevented` yapar.
6. **Vurgu:** `box-shadow: inset 0 0 0 2px var(--accent)` + `--accent-soft` yarı saydam örtü (`pointer-events:none`), renk sabiti yok (K11),
   `prefers-reduced-motion`'da geçiş yok. Bırakınca, ayrılınca, `dragend`/Esc'te ≤ 1 rAF'ta kalkar.
7. **Config (`config.js`):** `ui.dnd = { operatorMime: 'application/x-studio-operator', springLoadMs: 500, overClass: 'is-drop-over' }`; yeni katman `sahne`.

## 2. Dosya sahipliği (aynı dosyaya tek görev; `main.js` sıralı)

| Dosya | Görev |
|---|---|
| `src/core/render/preview.js`, `src/ui/vision-model.js` (`layerVisibility` yalnız `sahne` kuralı), `src/ui/shortcuts.js` (`toggleLayer7`), `src/config.js` (`layers`, `ui.dnd`) | T47 |
| `src/main.js` | T47 (`state().opacity.sahne`) → T50 (router, deps, genel kalkan) |
| `src/ui/dnd-model.js`, `src/ui/dnd.js` (yeni) | T48 |
| `src/ui/panels/library.js`, `src/ui/panels/scene.js` | T49 |
| `src/ui/panels/viewport.js` | T50 |
| `src/ui/styles/preview.css`, `src/ui/styles/assets.css` (+ `components.css` gerekirse) | T51 |

## 3. Görevler ve sıra (≤ ~40 araç çağrısı; ADR-0025)

```
T47 sahne katmanı: config + layerVisibility + previewPlan + Shift+7 + main.js state().opacity   (studio-dev, 35 dk)  [önce]
T48 dnd-model + dnd (router, attachDropTarget); saf kısım DOM'suz                                 (studio-dev, 30 dk)  [T47 ile paralel]
 ├─ T49 Kütüphane öğesi draggable + Outliner/Sahne sekmesi hedefi + spring-load                   (studio-dev, 35 dk)  ← T48
 ├─ T50 viewport: Kamera/Sahne düğmeleri + önizleme hedefi; main.js router bağlama + kalkan       (studio-dev, 35 dk)  ← T47, T48
 └─ T51 CSS: .vp-sources/.vp-source, .is-drop-over (stage, outliner, sekme), sahne çip token'ı     (designer, 25 dk)   ← sınıf adları §4 sözleşmesi, T49/T50 ile paralel
T52 birim testleri                                                                                (test-engineer, 40 dk) ← T47–T51
T53 e2e Chromium E122–E128 + yardımcılar (tek proje, tam koşu bir kez)                            (e2e-verifier, 45 dk)  ← T52
```
**Sözleşme (T51 ile T50 arası sabit):** `.vp-sources` (`role=group`, "Önizleme kaynağı") içinde `.vp-source[data-layer="kamera"|"sahne"][aria-pressed]`;
hedefler `[data-drop-over="true"]` + `.is-drop-over`; Outliner hedefi `.outliner-list`, sekme `#sol-tab-sahne`, önizleme `.vp-stage`; Kütüphane öğesi `.library-item[draggable="true"]`.
`createDropRouter(...).handle(dataTransfer) → Promise<{ kind: 'files'|'operator'|'none', added: string[] }>`; geçersiz id/boş taşıma → `notify('warn', …)`, düğüm yok.

## 4. Kabul kriterleri (K81–K97)

**Kamera / Sahne**
- **K81** `previewPlan` (saf): Maske/Hizalama + sahne açık + kamera kapalı → `path:'compose'`, `output:true`, `camera:0`; sahne kapalı → `output:false`; Çıktı → hep `direct`;
  Simülasyon + kamera yok + sahne açık → `direct` (K33 değişmez); Simülasyon + ikisi kapalı → `compose`, `output:false`, `camera:0`.
- **K82** Maske görünümü, kamera kapalı, sahne dolu (≥ 1 görünür nesne): önizleme canvas'ında sıfırdan farklı piksel > 0; `Sahne` kapatılınca tüm pikseller (0,0,0).
- **K83** Simülasyon + `Kamera` kapalı + `Sahne` açık: önizleme pikselleri Çıktı görünümüyle aynı (≤ 2/255 fark; mevcut K33/E-preview ailesi değişmeden yeşil).
- **K84** Yüz koruma: Maske + Sahne, yüz elipsi açık: elips içi önizleme parlaklığı Çıktı görünümündeki aynı bölgeyle ±2/255 (kısma önizlemede de var); `safety.js` diff'i boş.
- **K85** Başlıkta `Kamera`/`Sahne` düğmeleri: `aria-pressed` durumu katman görünürlüğüyle eşit, tıklama katmanı değiştirir, varsayılan ikisi açık, Çıktı'da `aria-disabled="true"`,
  yükseklik ≥ 28 px (`--control-h-sm`+4), Shift+7 `sahne`yi değiştirir, metin alanında etkisiz.
- **K86** Eski ayar kaydı (`sahne` yok) yüklenince sahne açık, uyarı yok; `sahne` kapalı kaydı yeniden yüklemede korunur; proje serileştirmesi (`serialize`) değişmez.

**Sürükle-bırak**
- **K87** `.library-item` `draggable=true`; `dragstart` MIME `application/x-studio-operator` = `data-operator` değeri; tıklama/çift tık/Enter ekleme davranışı bozulmaz.
- **K88** Kütüphane öğesi önizlemeye bırakılınca tam 1 `node.add` (düğüm sayısı +1), yeni düğüm seçili, tek `undo` geri alır; bilinmeyen id → düğüm yok + uyarı (toast).
- **K89** Kütüphane öğesi Outliner'a bırakılınca +1 düğüm, satır görünür, seçili; Kütüphane sekmesinden sürüklerken `#sol-tab-sahne` üstünde ≤ `springLoadMs`+300 ms içinde Sahne sekmesi açılır
  (tab dışına çıkarsa sayaç iptal); Sahne sekmesi başlığına doğrudan bırakma da +1 düğüm ekler.
- **K90** Finder dosyası (`dort-renk.png`, `hareket.webm`, `kutu-draco.glb` fixture) önizlemeye ve Outliner'a bırakılınca `importDrop` ile nesne eklenir (dosya başına 1 düğüm, son nesne seçili, tek undo adımı;
  mevcut E-assets kriterleriyle aynı); desteklenmeyen/aşırı dosya → düğüm yok + toast (sessiz yutma yok); sayfa URL'si değişmez.
- **K91** Hedef dışında (ör. Inspector, üst çubuk) dosya bırakma: düğüm yok, yönlenme yok, `dropEffect='none'`.
- **K92** Vurgulu çerçeve: kabul edilen sürükleme hedefte iken `data-drop-over="true"` + hesaplanan `box-shadow` ≠ `none`, renk = `--accent`; çocuk öğelere geçerken titremez (derinlik sayacı);
  bırakma/ayrılma/`dragend` sonrası ≤ 1 rAF'ta kalkar; kabul edilmeyen sürükleme (Dockview sekmesi, Outliner satırı sıralama, Inspector üstündeki Kütüphane öğesi) vurgulamaz ve ekleme yapmaz.
- **K93** Regresyon: Outliner satır sıralama sürüklemesi (`node.move`), Kütüphane bırakma kutusu (`drop-zone--over`, E-assets ailesi), Dockview panel sürükleme çalışır.
- **K94** Sürükleme sırasında önizleme ≥ 55 FPS (Chromium headless, `metrics` yardımcısı, ≥ 200 `dragover`); `dragover` işleyicisi yalnız sınıf/öznitelik değiştirir (düzen okuması yok; birim yapı testi).
- **K95** Yapı: `dnd*.js` `three`/`core/render` içe aktarmaz, `operators/**` `dnd`/`drop` dizgesi içermez, renk sabiti yok (K11); `electron/**` ve `preload.cjs` diff'i boş.

**Kullanıcı kontrolü** (otomatik değil; macOS Electron): K96 gerçek Finder sürüklemesi (dosya + çoklu dosya) önizleme/Outliner'a iner, vurgu görünür ve okunur. K97 Sahne/Kamera
düğmelerinin yeri, boyu ve vurgu çerçevesi beğeni olarak uygun; Kütüphane → Outliner spring-load hissi (500 ms) doğal.

## 5. Test planı

**Birim (Vitest; T52, `test-engineer`)**
| Dosya | Kapsar |
|---|---|
| `test/unit/render/preview-plan.test.js` (var olana ek) | K81 plan tablosu (tüm görünüm × kamera × sahne × hazır) |
| `test/unit/ui/vision-model.test.js` + `shortcuts-f8b1.test.js` (ek) | K85 Shift+7, çakışma tablosu tekil; K86 `parseStored` eski kayıt, `layerVisibility(sahne)`, scope etkisiz |
| `test/unit/ui/dnd-model.test.js` | tür sınıflama (Files/operator/diğer), MIME, geçersiz id (K87, K88, K91, K92 kabul/ret) |
| `test/unit/ui/dnd-router.test.js` | router: operator→`node.add`+seç+tek undo; files→`importDrop` çağrısı; bilinmeyen id uyarı; derinlik sayacı vurgu (K88, K90, K92) |
| `test/unit/ui/library-dnd.test.js`, `scene-drop.test.js` | `draggable`+payload (K87); Outliner hedefi, spring-load zamanlayıcısı (sahte saat) iptal/tetik (K89) |
| `test/unit/structure-f9b1.test.js` | K94 yapı (dragover'da düzen okuması yok), K95 (`three`/`electron` diff, token kuralı), `ui.dnd` config anahtarları |

**e2e (T53, Chromium; E122'den)**
| No | Kapsar |
|---|---|
| E122 | Maske + Sahne açık/kapalı piksel, Hizalama aynı; yüz elipsiyle çıktıyla eşleşme (K81–K84) |
| E123 | Kamera/Sahne düğmeleri `aria-pressed`, Çıktı'da pasif, Shift+7, yeniden yüklemede kalıcılık, Simülasyon sahne-yalnız = Çıktı (K83, K85, K86) |
| E124 | Kütüphane öğesi → önizleme: +1 düğüm, seçili, undo; bilinmeyen id uyarı (K87, K88) |
| E125 | Kütüphane → Outliner, spring-load, Sahne sekmesi başlığına bırakma (K89) |
| E126 | Dosya (png/webm/glb) → önizleme ve Outliner; geçersiz dosya uyarı; Inspector üstünde etkisiz, URL sabit (K90, K91) |
| E127 | Vurgu çerçeve: görünür, hesaplanan stil, kalkar, kabul edilmeyen sürüklemede yok (K92) |
| E128 | Regresyon: Outliner reorder, Kütüphane kutusu, Dockview sürükleme + FPS ≥ 55 (K93, K94) |
Dosya: `test/e2e/dnd.spec.js` (yeni; sürükleme `DataTransfer` ile `dispatchEvent`, Playwright `dragTo` yalnız Kütüphane→önizleme/Outliner için) + `preview.spec.js` ek (E122–E123).
Sentetik `DataTransfer` mevcut `assets.spec.js` (dropZone) yöntemiyle; fixture'lar `test/fixtures`. **Electron projesi: gerekmez** (Electron'a dokunulmuyor); tam Chromium koşusu bir kez, sonra yalnız düşen test.

## 6. Kütüphane adayları (ADR-0012)

Yok, `lab/` denemesi gerekmez. **Yerel HTML5 Drag and Drop yeterli:** Outliner sıralaması zaten yerel DnD ile çalışıyor (`scene.js`), dosya bırakma `Files` türüyle yerel,
Dockview kendi sekme sürüklemesini yönetir. SortableJS/interact.js/dnd-kit yeni bağımlılık, Dockview ile olay çakışması ve Outliner kodunu yeniden yazma getirir;
kazanç yok (yerel `DataTransfer` Playwright ile sınanabilir). `lib-scout` görevi yok.

## 7. Riskler ve doğrulanacaklar (bloklamaz)

- **Spring-load ve kaynak gizleme:** sürükleme sürerken sol panelin Kütüphane bölmesi gizlenince (kaynak öğe DOM'dan çıkar) Chromium `drop` olayını yine de iletir mi: **doğrulanacak** (T49 ilk adım, küçük
  deneme). Olmazsa yedek: Sahne sekmesi başlığına bırakma + önizleme hedefi (K89 yedek yolu); spring-load `springLoadMs: 0` ile kapatılır, Outliner hedefi yalnız Sahne sekmesi açıkken kalır.
- **Dockview** `dragover`'ı dış (dosya) türlerde dinleyip kendi örtüsünü göstermesi: **doğrulanacak** (T50; önizleme paneli `renderer:'always'`). Gerekirse hedef dinleyicisi capture aşamasında.
- **Maske görünümünde sahne ışığı** maske tonunu yeniden parlak gösterebilir: varsayılan açık (kullanıcı isteği), `Sahne` düğmesiyle tek tıkla kapanır; K82 bunu sınar. Beğeni kullanıcı kontrolünde.
- **Karartma:** önizleme karartılmaz (F9 kararı 4), sürükle-bırak karartmayı etkilemez.
- **Sorular (bloklamaz):** (1) Kamera/Sahne bağımsız iki düğme mi (öneri, bu plan) yoksa tek-seçimli segment mi? (2) Önizlemeye bırakılan nesnenin bırakılan noktaya yerleşmesi istenirse "Sonra"ya eklenir.
