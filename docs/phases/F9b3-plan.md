# F9b-3 planı: Önizleme = çalışma alanı ("Düzenle" görünümü)

- **Dal:** `faz/09b3-calisma-alani`. **Kapsam:** ROADMAP F9b-3 (ADR-0026 çekirdek kesimi; yeni istek yok). Yalnız macOS (Windows Sonra).
- **Dayandığı ADR'ler:** 0006 (yüz koruma/siyah zemin), 0011 (mevcut tasarım dili, `/tasarim` yok: kullanıcı kararı), 0012, 0016 (katman sınırı), 0017 (komut/geri al),
  0018 (operatör sözleşmesi), 0025, 0026 (Kabul) + **ADR-0029 (Önerildi, kullanıcı onayı gerekli)**: Düzenle görünümü ve operatör `edit` beyanı.
  **ADR-0029 Kabul olmadan kod başlamaz** (T59–T75 hepsi buna dayanır, "bloklu"). Seçilmiş tasarım: `docs/design/README.md` satır 9-10 (Sahne A · Üç panel,
  Önizleme 1 · Tek monitör); yeni ekran yok, yeni görünüm mevcut `.vp-view` düğmesi + token'lı SVG katmanı (`--accent`, `--line-2`, `--raised`), `/tasarim` atlanır.
- **Süre:** ≈ 5-6 saat ajan emeği; bağımsız görevler paralel olsa da duvar saati ≈ 3,5-4 saat → **iki alt kapı** (ADR-0025): **F9b-3a** (görünüm + çerçeve/ızgara +
  seçme + taşıma + operatör sınırları, ≈ 2,5 saat) → `/clear` → **F9b-3b** (köşe tutamaçlarıyla boyutlandırma + bırakılan noktaya yerleşme, ≈ 1,5 saat).
  Her alt kapı kendi testiyle kapanır, arada kullanıcı onayı. **Electron'a dokunulmaz** (`electron/**`, preload yok) → Electron e2e gerekmez.

## 1. Bugünkü durum (kod incelemesi)

- Önizleme = tek WebGPU canvas (`main.js`'te kurulur, `viewport.js`'te `.vp-stage`'e eklenir) + 2B overlay canvas'ı (`pointer-events:none`, kamera/yüz). Görünümler
  `config.ui.preview.views = [simulation, mask, align, output]`, tuş `1`-`4` (`VIEW_SHORTCUTS` dizin tabanlı); `defaultView: 'output'`; görünüm kayda girmez.
- Çıktı yolu: `safety.render(renderer, canvasAspect, outAspect)` projektör görüntüsünü canvas'a **contain** oturtur (`core/render/safety.js:201`). Yani çerçeve =
  `fitRect(outAspect, 1, canvasW, canvasH)`; ekran→dünya dönüşümü saf geometri (dünya: dikeyde [-1,1] y yukarı, yatayda [-outAspect, outAspect]; `ctx.space.outAspect()`).
- Nesneler `bridge.get(id).instance.objects` (Group); `renderOrder` = graph sırası (sondaki üstte). Nesne konum/boyut parametreleri operatöre göre değişir:
  shape/audioViz `x,y,width,height,rotation`; image/video `x,y,height,rotation` (genişlik = yükseklik × en-boy); text `x,y,size,rotation`; model `x,y,size` (döndürme yok);
  line `x,y,length,thickness,rotation`. Gövde efektleri (gommage vb.) konumsuz. Aralıklar `registry.entry(type).specs[key].min/max`.
- Geri al: `store.dispatch(cmd, { coalesceKey })`; aynı anahtarla art arda gelen komutlar tek girdide birleşir (`core/graph/history.js`). `node.setParams { id, values }` ve
  `node.add { operator, params }` mevcut. Sürükleme için graph/history değişmez.
- Bırakma: `ui/dnd.js` `createDropRouter().handle(dt)` operatörü `node.add` ile ekler (konumsuz, F9b-1 "Sonra"); `attachDropTarget` olay koordinatını iletmez.
- Seçim: `ui/selection.js` (`get/set/subscribe`). Bağlı parametre: `state.connections[*].to = { node, param }`.

## 2. Kararlar (plan; ayrıntı ADR-0029)

1. **Düzenle = 5. görünüm** (`edit`, tuş `5`, `ui.preview.keys.edit`, `defaultView: 'edit'`). `views` sırası kısayol sırası olduğundan 1-4 değişmesin diye sona eklenir (düğme sırası da bu: `… Çıktı · Düzenle`).
   `previewPlan`: `edit` Simülasyon gibi (kamera yok/kapalı + sahne açık → `direct`; kamera açıksa toplamsal `compose`, kamera çarpanı simülasyonla aynı). "Kalibrasyonsuz oturtma"
   rozeti yalnız Simülasyon'da kalır. Görünüm kayda girmez (bugünkü kural): her açılış Düzenle.
2. **Kamera Düzenle'de görünüm-yerel, varsayılan kapalı:** `vision-model` `st.editCamera` (varsayılan `ui.edit.cameraDefault = false`, ayar kaydında `editCamera` isteğe bağlı, sürüm artmaz).
   `layer('kamera').visible`, `setVisible('kamera')`, `toggleIndex(0)` ve `visibility()` Düzenle'de bu değeri okur/yazar; diğer görünümlerde eski `layers.kamera` (varsayılan açık) → Maske/Hizalama/Simülasyon
   ve kalibrasyon akışı değişmez. `serialize` (proje) değişmez.
3. **Çerçeve/ızgara/seçim/tutamaç = SVG katmanı** (`ui/edit/edit-layer.js`, `.vp-edit`, `.vp-stage` içinde canvas'ın üstünde), **yalnız Düzenle'de** DOM'da (diğer görünümde kaldırılır). GPU önizleme canvas'ına,
   projektöre, `safety`/`output`'a girmez (zorunlu kontrol: önizleme canvas'ı Düzenle'de yalnız sahne pikseli içerir, çerçeve/ızgara çizgisi yok). Tutamaç/çerçeve gerçek DOM öğesi (`data-handle`) → CSS token'larıyla
   biçimlenir, Playwright ile sürülebilir, renk sabiti yok (K11).
4. **Çerçeveye pay (`ui.edit.padPx`, 24):** Düzenle'de önizleme canvas'ı (ve 2B overlay öğesi) `.vp-stage` içinde `padPx` kadar içeri alınır (canvas CSS kutusu küçülür; `syncPreviewSize` zaten kutudan okur, render
   koduna dokunulmaz). Böylece çerçeve kenarına yakın nesnenin tutamaçları ve çerçeve dışına taşan kısım SVG'de erişilir kalır. Çerçeve = `fitRect(outAspect, 1, canvasKutusu)`; canvas dışı pay saf siyah (CSS, zaten stage zemini).
5. **Saf modüller (DOM'suz, `three`/`core/render` yok):**
   - `ui/edit/edit-geometry.js`: `frameRect(box, outAspect)`, `screenToWorld(pt, frame, outAspect)`, `worldToScreen(...)`, `gridLines(outAspect, step, majorEvery)` + `gridPath(...)` (SVG `d`), `handlePoints(corners)`.
   - `ui/edit/edit-model.js`: `nodeBounds(entry, params, instanceBounds)` (→ `{ w, h }` ya da `null`), `nodeCorners(center, bounds, rotRad)`, `hitTest(items, pointWorld, slopWorld)` (graph sırasının sonu üstte; döndürülmüş kutu için yerel çerçeve),
     `movePatch(entry, params, startPos, deltaWorld)` (aralık kıskaçlı, `edit.pos` anahtarlarına), `lockedKeys(state, nodeId)` (sinyale bağlı anahtarlar), `dropParams(entry, pointWorld, outAspect)` (3b), `resizePatch(...)` (3b).
6. **Operatör sözleşmesi (ADR-0029 §4):** manifest `edit` (isteğe bağlı düz JSON) + örnek `bounds()` (isteğe bağlı). Sözleşme (T62 ile T63 arasında sabit):
   ```
   edit: { pos: ['x','y'], rotation: 'rotation' | null, size: { w?: key, h?: key } | { h: key } | { s: key } | { w: key } }
   bounds(): { w, h }   // dünya birimi, döndürmeden önce, (x,y) merkezli; yoksa size'tan: w = params[size.w], h = params[size.h]
   ```
   `{w,h}` serbest; `{h}` yalnız yükseklik, en-boy kilitli (image/video; genişlik `bounds()`'tan); `{s}` tek ölçek (text `size`, model `size`); `{w}` yalnız uzunluk (line `length`, audioViz `width`).
   Atama: shape `{w:'width',h:'height'}` rot `rotation`; image/video `{h:'height'}` rot `rotation`; text `{s:'size'}` rot `rotation`; model `{s:'size'}` rot `null`; line `{w:'length'}` rot `rotation`;
   audioViz `{w:'width'}` rot `rotation` (daire biçiminde `bounds()` kare `w × w`). Gövde efektleri `edit` taşımaz → tıkla seçilmez, tutamaç yok (Outliner ile seçilir).
   `validateManifest`: `edit` varsa `pos` iki `number` parametresi, `rotation`/`size` anahtarları var ve `number`; yoksa hata. `edit` yoksa geçerli (geri uyum).
7. **Etkileşim (`ui/edit/edit-controller.js`):** `pointerdown` (yalnız Düzenle, birincil düğme, tutamaç dışı): `hitTest` → `selection.set(id)` / boşta `selection.set(null)`; isabette taşıma oturumu başlar
   (`setPointerCapture`). `pointermove` rAF ile birleştirilir: kare başına en çok 1 `node.setParams { x, y }`, `coalesceKey = edit:<id>:<oturum>` → tek geri al adımı. `minDragPx` (3 px) altı tıklamadır (komut yok).
   Sinyale bağlı eksen yazılmaz (`lockedKeys`): imleç `not-allowed`, `data-locked`. Devre dışı (`enabled:false`), hazır olmayan (`status !== 'ready'`) ya da `edit`'siz nesne isabet almaz. Esc ile iptal ve ızgaraya yapışma yok (Sonra).
8. **Boyutlandırma (3b):** seçili `edit` taşıyan nesnede 4 köşe tutamacı (`.vp-edit-handle[data-handle=nw|ne|se|sw]`); karşı köşe sabit (döndürmede yerel çerçevede); `{w,h}` serbest, Shift oran kilidi; `{h}`/`{s}` orantılı;
   `{w}` yalnız uzunluk; sonuç manifest `min/max`'a kıskaçlı; bağlı boyut parametresi yazılmaz. Aynı `coalesceKey` düzeni, ayrı oturum = ayrı geri al adımı. `{s}` için ölçek = yeni yükseklik / eski yükseklik (bounds), text/model `size`'ı onunla çarpılır.
9. **Bırakılan noktaya yerleşme (3b):** `attachDropTarget(el, { router, locate })`: `locate(clientX, clientY) → { x, y } | null`; `router.handle(dt, { at })`. Operatör bırakmada `dropParams` ile `node.add.params` (tek komut, tek undo);
   nokta çerçeveye kıskaçlı, `specs` aralığına kıskaçlı; yalnız Düzenle'de `locate` döner (diğer görünümler eski davranış, K88 aynen); `edit`'siz operatör varsayılan konum. **Dosya bırakma konumu bu fazda yok** (importer yolu aynen; Sonra).
10. **Config (`config.js`):** `ui.preview.views += 'edit'`, `keys.edit = '5'`, `defaultView = 'edit'`; `ui.edit = { padPx: 24, cameraDefault: false, grid: { step: 0.25, majorEvery: 4 }, hitSlopPx: 6, handlePx: 10, handleHitPx: 18, minDragPx: 3, coalescePrefix: 'edit' }`.
11. **Yüz koruma / siyah zemin:** önizlemenin yüz kısması `safety.render` çıktısından gelir (Düzenle ona dokunmaz, `safety.js`/`output.js` diff boş). SVG katmanı çıktı yoluna girmez; boş sahne + kamera kapalı önizleme tüm pikselleri (0,0,0).
    Karartma (`B`) davranışı değişmez (önizleme karartılmaz, F9).

## 3. Dosya sahipliği (aynı dosyaya aynı anda tek görev)

| Dosya | Görev |
|---|---|
| `src/config.js` (`ui.preview`, `ui.edit`), `src/ui/vision-model.js`, `src/ui/shortcuts.js` (`viewEdit`), `src/core/render/preview.js` (`cameraFactor`, `previewPlan`) | T61 |
| `src/ui/edit/edit-geometry.js` (yeni) | T59 |
| `src/ui/edit/edit-model.js` (yeni; 3a: bounds/hit/move/lock) → 3b'de resize/drop eklenir | T60 → T70 |
| `src/operators/validate.js`, `types.js`, `README.md`, `_template/`, `shape`, `line`, `audioViz` | T62 |
| `src/operators/image`, `video`, `text`, `model` (`index.js` + `config.js` gerekirse) | T63 |
| `src/ui/edit/edit-layer.js` (yeni; 3a: çerçeve/ızgara/seçim kutusu) → 3b'de tutamaçlar | T64 → T71 |
| `src/ui/edit/edit-controller.js` (yeni; 3a seçme+taşıma) → 3b'de boyut oturumu | T65 → T71 |
| `src/ui/panels/viewport.js`, `src/main.js` (bağlama), `src/ui/app.js` (gerekirse) | T66 (3a) → T72 (3b) |
| `src/ui/styles/preview.css` (+`components.css` gerekirse) | T67 → T73 |
| `src/ui/dnd.js` | T72 |

## 4. Görevler ve sıra (≤ ~40 araç çağrısı; ADR-0025) · hepsi **bloklu: ADR-0029 Kabul**

### F9b-3a (görünüm, çerçeve/ızgara, seçme, taşıma)
```
T59 edit-geometry.js: frameRect, screenToWorld/worldToScreen, gridLines/gridPath   (studio-dev, 30 dk)  [paralel]
T60 edit-model.js (3a): nodeBounds, nodeCorners, hitTest, movePatch, lockedKeys    (studio-dev, 35 dk)  [paralel; yalnız dünya koordinatı, T59'a bağımlı değil]
T61 Düzenle görünümü durumu: config + vision-model (editCamera) + preview.js plan + Shift/5 tuşu (studio-dev, 35 dk) [paralel]
T62 Operatör `edit` sözleşmesi: validate/types/README/_template + shape, line, audioViz `edit`+`bounds()`  (operator-author, 35 dk) [paralel]
T63 image, video, text, model: `edit` + `bounds()` (text genişliği/model kutusu doğrulanacak)               (operator-author, 40 dk) [paralel; T62 sözleşmesi §2.6'da sabit]
 ├─ T64 edit-layer.js: SVG katmanı (çerçeve, ızgara, seçim kutusu; mount/unmount, ResizeObserver, idempotent güncelleme) (studio-dev, 35 dk) ← T59
 └─ T65 edit-controller.js: seçme + taşıma oturumu (rAF, coalesceKey, minDrag, kilit, hata toleransı)                      (studio-dev, 40 dk) ← T59, T60
T66 viewport entegrasyonu: Düzenle etiketi/HUD, canvas+overlay inset, katman+denetleyici yaşam döngüsü, main.js bağlama (`edit` deps: store, selection, getBounds, outAspect) (studio-dev, 40 dk) ← T61, T64, T65
T67 CSS: .vp-edit, çerçeve, ızgara (ince/majör), seçim kutusu, kilit imleci, Düzenle düğmesi, reduced-motion (designer, 25 dk) [T64/T65 ile paralel; sınıf sözleşmesi §5]
T68 birim testleri 3a                                                          (test-engineer, 40 dk) ← T59–T66
T69 e2e Chromium E137–E144 + yardımcılar (varsayılan görünüm düzeltmesi, tam koşu bir kez) (e2e-verifier, 45 dk) ← T68
```
### F9b-3b (boyutlandırma + bırakma noktası) · 3a onaylanınca
```
T70 edit-model.js: resizePatch (köşe, karşı köşe sabit, döndürme, Shift, kıskaç, kilit) + dropParams (studio-dev, 35 dk) [paralel]
T71 tutamaçlar: edit-layer (4 köşe) + edit-controller boyut oturumu (studio-dev, 40 dk) ← T70
T72 bırakma noktası: dnd.js (`locate`, `handle(dt,{at})`) + viewport/main bağlama   (studio-dev, 35 dk) ← T70 (dropParams) [T71 ile paralel: farklı dosyalar]
T73 CSS tutamaç (handle, vuruş alanı, imleçler: nwse/nesw)                          (designer, 15 dk) [paralel]
T74 birim testleri 3b                                                               (test-engineer, 35 dk) ← T70–T73
T75 e2e Chromium E145–E148                                                          (e2e-verifier, 40 dk) ← T74
```
**Sınıf/öznitelik sözleşmesi (T64/T65/T66/T67 arası sabit):** `.vp-edit` (`<svg role="presentation">`, `data-view="edit"`; yalnız Düzenle'de DOM'da, kendisi `pointer-events:none`), içinde `.vp-edit-frame` (rect),
`.vp-edit-grid` (path; majör çizgiler `.vp-edit-grid-major`), `.vp-edit-sel` (seçili kutu, döndürmeli `<g>`/rect; yoksa gizli), `.vp-edit-handle[data-handle="nw|ne|se|sw"]` (3b; `pointer-events:auto`).
`.vp-stage[data-edit="true"]` Düzenle'de; `.vp-stage[data-edit-lock="true"]` bağlı eksen üstünde; Düzenle düğmesi `.vp-view[data-view="edit"]`.
`createEditController({ store, selection, getBounds, outAspect, host, config })` → `{ attach(stageEl, canvasEl), detach(), dispose() }`; `createEditLayer({ config })` → `{ element, update({ box, outAspect, selected }), dispose() }`.

## 5. Kabul kriterleri (K121–K151)

**Görünüm ve plan (3a)**
- **K121** `previewPlan` (saf): `view:'edit'` + kamera yok/kapalı + sahne açık + opaklık 1 → `path:'direct'`; sahne kapalı → `compose`, `output:false`; kamera hazır+açık → `compose`, `camera = min(opaklık, simCameraDim)` (= Simülasyon çarpanı);
  `view:'edit'`'te `mask` her zaman `null`; görünümler 1-4 tablosu (F9b-1 K81) değişmez.
- **K122** `config.ui.preview.views` sonu `'edit'`, `keys.edit === '5'`, `defaultView === 'edit'`; `VIEW_SHORTCUTS.length === 5`; `5` tuşu görünümü `edit` yapar, `1`-`4` eskisi gibi, metin alanında/diyalogda etkisiz; açılışta görünüm `edit`; başlıkta `Önizleme · Düzenle`;
  Düzenle düğmesi `aria-pressed` durumu görünümle eşit, yükseklik ≥ 28 px.
- **K123** Kamera görünüm-yerel: Düzenle'de `layer('kamera').visible === false` (varsayılan); Kamera düğmesi/Shift+1 Düzenle'de yalnız `editCamera`'yı değiştirir; Simülasyon/Maske/Hizalama'ya geçince kamera katmanı eski değerinde (varsayılan açık);
  eski ayar kaydı (`editCamera` yok) yüklenince `false`, uyarı yok; `editCamera` kaydı yeniden yüklemede korunur; `serialize` (proje) çıktısı değişmez.
- **K124** Çıktı bütünlüğü (zorunlu): Düzenle'de sahne boş + kamera kapalı → önizleme canvas'ında **tüm** pikseller (0,0,0) (çerçeve/ızgara canvas'a girmiyor); sahne dolu → sahne pikseli > 0, çerçeve çizgisi konumundaki sahne-dışı pikseller (0,0,0);
  projektör çıktısı (bayt) Düzenle açıkken ve Çıktı görünümünde aynı; yüz elipsi açıkken elips içi önizleme parlaklığı Çıktı'daki aynı bölgeyle ±2/255; `git diff` `safety.js`/`output.js`/`electron/**` boş.

**Çerçeve, ızgara, yapı (3a)**
- **K125** `edit-geometry` (saf): `frameRect` = `fitRect(outAspect,1,w,h)` (16:9 ve 21:9 için ±1e-9); `screenToWorld`/`worldToScreen` gidiş-dönüş hatası < 1e-9; çerçeve merkezi = (0,0); sol-üst = (-outAspect,+1), sağ-alt = (+outAspect,-1) (y yukarı);
  geçersiz/sıfır kutu → `null`, NaN yok.
- **K126** `gridLines(16/9, 0.25, 4)`: dikey 15 + yatay 9 = 24 çizgi, hepsi çerçeve içinde; majör = merkez eksenleri ve her 4. çizgi; `gridPath` geçerli SVG `d` (sonlu sayılar); adım config'ten.
- **K127** Düzenle'de `.vp-edit` DOM'da; `.vp-edit-frame` konumu `frameRect` ile ±1 px, oranı 16/9 ±0,01 (sanal 1920×1080); `.vp-edit-grid` var; katman `pointer-events:none`; **Düzenle dışı görünümde `.vp-edit` yok** ve canvas boyutu stage ile eşit (±1 px);
  Düzenle'de canvas = stage − 2 × `padPx` (±1 px).

**Operatör sınırları (3a)**
- **K128** `validateManifest`: `edit` yok → geçerli; `edit.pos` olmayan/`number` olmayan anahtar → hata; yedi operatör (shape, image, video, text, model, line, audioViz) `edit` taşır ve geçerlidir; gövde efektleri taşımaz.
- **K129** `bounds()` (mock ctx, varsayılan parametre): shape `{w:width,h:height}`; image/video `w = height × en-boy` (yer tutucu oranı dahil, > 0); line `w = length`; audioViz `w = width` (daire: `w×w`); model `h = size`, `w > 0`; text (`'Merhaba'`) `w > 0, h > 0`;
  hepsi sonlu pozitif; `dispose` sonrası çağrı fırlatmaz. **Doğrulanacak:** text/model kaynağı (T63 ilk adım).
- **K130** `edit-model.nodeBounds`: `edit` yoksa `null`; `bounds()` yoksa `size`'tan türetir; `enabled:false` ya da hazır olmayan düğüm `null`.

**Seçme, taşıma, geri al (3a)**
- **K131** `hitTest` (saf): üstteki (graph sırasında sonraki) nesne kazanır; 45° döndürülmüş dikdörtgenin içi isabet, köşe dışı ıska; `hitSlopPx` payı; devre dışı/`edit`'siz atlanır; boş → `null`.
- **K132** Seçme: Düzenle'de nesneye tıklama `selection.get()` = o düğüm (Outliner satırı seçili, Inspector o düğümü gösterir); boş alana tıklama seçimi `null` yapar; seçili nesnede `.vp-edit-sel` sınırı ±2 px; gövde efekti (edit'siz) tıkla seçilmez.
- **K133** Taşıma: sürükleme sonunda `x,y` = başlangıç + piksel Δ / ölçek (±0,01 dünya birimi), `specs` aralığına kıskaçlı; Inspector "Konum X/Y" alanı aynı değeri gösterir (≤ 1 kare); `minDragPx` altı hareket komut üretmez (undo boyu +0).
- **K134** Geri al tek adım: ≥ 30 `pointermove`'lu sürükleme sonrası `store.history.undo` +1; tek `undo` x,y'yi başlangıca döndürür, `redo` geri getirir; art arda iki ayrı sürükleme = iki adım.
- **K135** Kilit: x ya da y sinyale bağlıysa o eksen sürüklemede değişmez (dispatch'e girmez), `data-edit-lock="true"` ve imleç `not-allowed`; serbest eksen taşınır; bağ kaldırılınca serbest.
- **K136** Performans: 200 `pointermove` sırasında önizleme ≥ 55 FPS (Chromium headless, `metrics` yardımcısı); kare başına en çok 1 `node.setParams` (sayaç kancası ile); `pointermove` işleyicisi düzen okuması yapmaz (kutu `attach`/`ResizeObserver`'da önbellekli; birim yapı testi).
- **K137** Yapı: `ui/edit/edit-geometry.js`, `edit-model.js` `three`/`core/render`/DOM içe aktarmaz; `ui/edit/**` renk sabiti içermez (K11); `operators/**` `ui/` içe aktarmaz; `ui.edit` anahtarları mevcut; `electron/**`, `preload.cjs`, `safety.js`, `output.js` diff boş.
- **K138** Regresyon: görünümler 1-4'ün pikselleri/davranışı değişmez (mevcut `preview.spec.js`, `dnd.spec.js`, `objects.spec.js` ailesi yeşil; e2e yardımcıları testi başlatırken görünümü açıkça ayarlar); Outliner seçimi, Inspector, F9b-1 sürükle-bırak (dosya + Kütüphane) çalışır.

**Boyutlandırma ve bırakma (3b)**
- **K139** `resizePatch` (saf): döndürmesiz shape'te köşe sürüklenince karşı köşe dünya koordinatında sabit (±1e-6); 30° döndürülmüşte karşı köşe sabit (yerel çerçeve); `width/height` `specs` min/max'a kıskaçlı; Shift oran kilidi (en-boy ±1e-6);
  `{h}` (image/video) oran korunur; `{s}` (text/model) `size` yeni/eski yükseklik oranıyla ölçeklenir; `{w}` (line/audioViz) yalnız uzunluk; negatif/sıfır boyut üretmez (min'e kıskaç).
- **K140** Tutamaç: `edit` taşıyan seçili nesnede 4 `.vp-edit-handle` (nw, ne, se, sw), görünür kenar ≥ `handlePx` (10 px), vuruş alanı ≥ 18 px; çerçeve kenarına yakın nesnede tutamaç `padPx` payı içinde görünür/erişilir; seçim yoksa ya da `edit`'siz nesnede tutamaç yok.
- **K141** Boyutlandırma (e2e): shape köşe sürüklemesi `width/height`'ı değiştirir, Inspector senkron, tek `undo` önceki boyut/konuma döndürür; image oran sabit; bağlı `width` yazılmaz; taşıma ve boyut ayrı oturum = ayrı geri al adımı.
- **K142** Bırakma noktası: Düzenle'de Kütüphane öğesi (shape, audioViz, text) bırakılan noktaya iner: `x,y` = dünya noktası ±0,01 (çerçeve + aralık kıskacı), tek `node.add` (düğüm +1, `history.undo` +1, yeni düğüm seçili, tek `undo` kaldırır);
  çerçeve dışı pay bölgesine bırakma çerçeveye kıskaçlanır; Simülasyon/Maske/Hizalama/Çıktı'da bırakma eski davranış (K88 aynen: varsayılan konum); `edit`'siz operatör (ör. gommage) varsayılan konumda eklenir; bilinmeyen id → düğüm yok + uyarı (K88).
- **K143** Dosya bırakma Düzenle'de F9b-1 davranışı aynen (içe aktarma, tek undo, varsayılan konum); URL değişmez.
- **K144** Zorunlu (3b sonu): konsol hatası/uyarısı yok (beklenen uyarılar hariç), önizleme saf siyah zemin (boş sahne), yüz koruma elipsi Düzenle'de Çıktı ile ±2/255, `Karart` (B) çalışır, FPS ≥ 55 boyutlandırma sürükleme sırasında.

**Kullanıcı kontrolü** (otomatik değil; macOS Electron): K145 çerçeve/ızgara/seçim kutusu/tutamaç görünüşü ve ölçüsü okunur ve tasarım diliyle uyumlu (beğeni); K146 taşıma/boyutlandırma hissi (gecikme yok, tutamaç tutması rahat);
K147 gerçek projektörde Düzenle'de yerleştirilen nesne projektörde ekrandaki yerinde (çerçeve = projektör sınırı); K148 Retina (DPR 2) ekranda çerçeve/tutamaç konumu kaymıyor; K149 Kütüphane'den bırakma Düzenle'de doğal;
K150 kalibrasyonlu kurulumda Maske/Hizalama'ya geçince kamera durumu beklenen (Düzenle'deki kapalı kamera onları etkilemiyor); K151 Esc ile iptal, ızgaraya yapışma, ok tuşu itme ihtiyacı var mı (Sonra'ya yazılır).

## 6. Test planı

**Birim (Vitest; T68, T74, `test-engineer`)**
| Dosya | Kapsar |
|---|---|
| `test/unit/ui/edit-geometry.test.js` | K125, K126 (frameRect, dönüşüm gidiş-dönüş, ızgara sayımı, geçersiz girdi) |
| `test/unit/ui/edit-model.test.js` | K130, K131 (hitTest), K133 (movePatch kıskaç), K135 (lockedKeys) |
| `test/unit/ui/edit-resize.test.js` (3b) | K139 (karşı köşe sabit, döndürme, Shift, `{h}/{s}/{w}`, kıskaç) + `dropParams` (K142 saf kısım) |
| `test/unit/ui/edit-controller.test.js` | K133-K136 (sahte store/selection/olay: coalesceKey, `minDragPx`, rAF birleştirme = kare başı 1 komut, kilitli eksen, oturum başına yeni anahtar) |
| `test/unit/ui/edit-layer.test.js` | K127 (mini DOM: mount/unmount, çerçeve rect, grid path, seçim kutusu, tutamaç sayısı 3b K140) |
| `test/unit/render/preview-plan.test.js` (ek) | K121 |
| `test/unit/ui/vision-model.test.js`, `shortcuts-f8b1.test.js` (ek) | K122, K123 (editCamera, eski kayıt, serialize değişmez, çakışma tablosu tekil) |
| `test/unit/operators-edit.test.js` | K128, K129 (yedi operatör `edit` geçerli, `bounds()` sonlu pozitif; mevcut `validate` testleri yeşil) |
| `test/unit/ui/dnd-router.test.js` (ek, 3b) | K142 (`handle(dt,{at})` → tek `node.add` + `params`, `locate` null → eski yol), `library-dnd`/`scene-drop` değişmez |
| `test/unit/structure-f9b3.test.js` | K137 (içe aktarma yasakları, renk sabiti, `ui.edit` anahtarları, `pointermove`'da düzen okuması yok, diff-boş dosyalar) |

**e2e (Chromium; T69, T75; E137'den)** · dosya `test/e2e/edit.spec.js` (yeni) + `preview.spec.js` yardımcı düzeltmesi. Sürükleme `page.mouse` ile gerçek işaretçi olayı; Kütüphane bırakma mevcut `dnd.spec.js` yöntemiyle.
| No | Kapsar |
|---|---|
| E137 | Açılışta Düzenle (başlık, `aria-pressed`, `5` tuşu, 1-4 geri dönüş), kamera kapalı, `.vp-edit` çerçeve/ızgara DOM + oran, Düzenle dışında yok, canvas boyutu pay (K122, K123, K127) |
| E138 | Piksel: boş sahne tüm (0,0,0); sahne dolu çerçeve dışı (0,0,0); projektör baytı Düzenle ≡ Çıktı; yüz elipsi ±2/255 (K124) |
| E139 | Seçme: nesne tıkla, boşa tıkla, Outliner/Inspector eşliği, `edit`'siz (gommage) ve devre dışı nesne seçilmez, üst üste binmede üstteki (K131, K132) |
| E140 | Taşıma: sürükle, `x,y` değeri, Inspector Konum X/Y senkron, tek undo/redo, iki sürükleme = iki adım (K133, K134) |
| E141 | `minDragPx` altı hareket undo üretmez; sinyale (lfo) bağlı x kilidi, y serbest, imleç/`data-edit-lock` (K133, K135) |
| E142 | Görünüm geçişleri: Maske/Hizalama'da kamera eski değerinde, Düzenle kamera düğmesi yalnız Düzenle'yi etkiler, ayar kaydı yeniden yükleme (K123, K127, K138) |
| E143 | FPS ≥ 55 taşıma sırasında + kare başına ≤ 1 `setParams` (kanca) (K136) |
| E144 | Regresyon + zorunlu: `preview.spec`/`dnd.spec`/`objects.spec` yardımcıları açık görünümle yeşil, konsol hatası yok, saf siyah (K138; 3a kapı) |
| E145 | Tutamaçlar: 4 köşe, ölçü ≥ 10/18 px, kenara yakın nesnede erişilir, seçimsiz/edit'siz yok (K140) |
| E146 | Boyutlandırma: shape serbest + Shift oranı, image oran, döndürülmüş shape (30°) karşı köşe, Inspector senkron, tek undo, bağlı kilit (K141) |
| E147 | Kütüphane → Düzenle bırakma noktası (shape, audioViz, text), pay bölgesi kıskacı, tek undo; diğer görünümlerde eski davranış; edit'siz operatör (K142) |
| E148 | Dosya bırakma Düzenle'de eski davranış; zorunlu kontroller: konsol, saf siyah, yüz koruma, `B` karartma, FPS (K143, K144; 3b kapı) |

Koşu bütçesi (ADR-0025): tam Chromium paketi kapı başına **bir kez**, sonra yalnız düşen test; Electron projesi **yok**. Mevcut e2e yardımcıları (`test/e2e/helpers/preview.js`) açılış görünümü değişince
bozulan testleri düzeltmek T69'a dahildir (varsayılan görünümü açıkça `output`/ilgili görünüme alır; bkz. risk 1).

**Otomatik test edilemeyen** (kullanıcı kontrolü): K145-K151 (yukarıda); gerçek kamera/projektör/Retina; Finder gerçek sürüklemesi (F9b-1 K96 ile aynı).

## 7. Kütüphane adayları (ADR-0012)

Yok, `lab/` denemesi gerekmez. İşlevler: ekran→dünya dönüşümü ve dikdörtgen isabeti (≈ 60 satır saf matematik), SVG'de çerçeve/tutamaç (DOM), taşıma/boyut (işaretçi olayı + mevcut graph komutu). Aday araçlar
(interact.js, moveable, Konva/Fabric, three `TransformControls`) yeni bağımlılık getirir, kendi koordinat/DOM modelini dayatır, hepsi nesne başına parametre sözleşmemize (operatör `edit`, `node.setParams`, tek geri al, kıskaç/kilit)
çevrilmek zorundadır ve three `TransformControls` önizleme canvas'ını (WebGPU, ayrı `ui`/`core` sınırı) ve gerçek 3B kamerayı varsayar. Kazanç yok; `lib-scout` görevi yok.

## 8. Riskler ve doğrulanacaklar (bloklamaz)

1. **Açılış görünümü değişimi** (`defaultView: 'output'` → `'edit'`): canvas `padPx` kadar küçüldüğü için piksel/boyut varsayan e2e ve birim testleri etkilenebilir; T61 birim varsayımlarını, T69 e2e yardımcılarını (görünümü açıkça ayarlama) düzeltir.
   Çıktı pikselleri aynı kalır (Düzenle `direct` yolu). Gerekirse yalnız `defaultView` satırı geri alınabilir.
2. **Text/model sınırı:** `three-msdf-text-utils` düzen genişliği ve model kutusu `bounds()` için erişilebilir mi: **doğrulanacak** (T63 ilk adım). Olmazsa bu iki operatör `size`'tan yaklaşık kutu (text: karakter sayısı × `size` × sabit oran config'te) ile beyan eder; K129 buna göre gevşer, kullanıcı kontrolüne not düşülür.
3. **Inspector canlı yenileme:** sürükleme sırasında Inspector alanlarının yeniden çizilmesi odağı/seçimi bozmasın: **doğrulanacak** (T65 sonrası, E140). Bozarsa Inspector'a yalnız değer güncelleme yolu (T66'ya ek, küçük).
4. **2B overlay hizası:** canvas ve overlay aynı `inset` ile kısılır; yüz elipsi çizimi kamera `contain` dikdörtgeninden hesaplanır, pay eşit olduğundan kayma beklenmez; yine de K124 (elips parlaklığı) ve E138 ile sınanır.
5. **Dockview** `pointerdown`'ı panel sürüklemesi için yutabilir: **doğrulanacak** (T66; olay `.vp-stage` içinde, panel başlığında değil; gerekirse `stopPropagation` yalnız tutamaç/isabette).
6. **Bağlı parametre kilidi ayrıntısı:** tek eksen kilitliyse serbest eksen taşınır (plan); tümünü kilitleme isteniyorsa tek satır değişir.
7. **Karartma/çıktı:** Düzenle karartmayı ve projektör çıktısını etkilemez; sürükleme sırasında `B` çalışmaya devam eder (E148).
8. **Sorular (bloklamaz):** (1) Düzenle düğmesi `… Çıktı` sonrası (plan) mı yoksa başta mı? Başa almak `views` sırası = tuş sırası kuralını bozar (kısayol yeniden eşleme). (2) Dosya bırakmada konum Sonra'da (plan). (3) Esc ile iptal, ızgaraya yapışma, ok tuşu itme Sonra'da.
