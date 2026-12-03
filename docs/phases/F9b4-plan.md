# F9b-4 planı: Görsele efekt (efekt "Kaynak" seçici)

- **Dal:** `faz/09b4-gorsele-efekt`. **Kapsam:** ROADMAP F9b-4 (ADR-0026 çekirdek kesimi; yeni istek yok). Yalnız macOS (Windows Sonra). **Video kaynağı yok** (ilk sürüm).
- **Dayandığı ADR'ler:** **0027 (Kabul, seçenek A)**, 0006 (yüz koruma/siyah zemin), 0011 (yeni ekran yok, `/tasarim` atlanır), 0012, 0017 (graph/geri al), 0018 (operatör sözleşmesi),
  0020 (varlık), 0021 (gövde katmanı), 0022 (bayat vision), 0025, 0026, 0029 (`edit` sözleşmesi, görselin dönüşümü). **Yeni ADR gerekmiyor** (aşağıda §2.1; istenirse kısa bir ek ADR yazılır).
- **Süre:** ≈ 5 saat ajan emeği, kritik yol (T78→T79→T82) ≈ 3,5 saat → **iki alt kapı** (ADR-0025): **F9b-4a "Motor"** (graph türü, görsel→maske/uzaklık, düğüm başına görünüm, kaynak bağlama; ≈ 2,5 saat)
  → `/clear` → **F9b-4b "Seçici ve bağlama"** (efektlere `source` parametresi, köprü, Inspector seçici, e2e; ≈ 2 saat). 4a'da kullanıcıya görünen yeni davranış yok (kamera çıktısı bayt bayt aynı); görsel kaynaklı efekt 4b sonunda görülür.
  **Electron'a dokunulmaz** (`electron/**`, preload yok) → Electron e2e yok.

## 1. Bugünkü durum (kod incelemesi)

- `body.js` (`createBody`): **tek** paylaşımlı kamera kaynağı: tek homografi uniform'u (`U.H0..H2`, proj→maske), tek `maskTexNode/distTexNode/distOutTexNode`, tek `inside`, tek `camAspect`; `nodesTsl` ve `ctx` (donmuş) bunlardan kurulur. Gövde quad'ı = Σ(`light × opacity`) × `inside` × `gain`.
  Köprü her `needs:['body']` düğümüne **aynı** `body.ctx` verir; efektler TSL düğümlerini `create`'te yakalar (çalışma anında kaynak değiştirilemez, yani düğüm başına **bağlanabilir** düğümler gerekir).
- `mask`/`dist` = `core/inputs/mask.js` `Mask` ve `core/inputs/distance.js` `DistanceField` (Chamfer 3-4, delik doldurma, dış uzaklık; satır 0 üstte). `Mask.update(data,w,h)` ilk çağrıda EMA'sız; `DistanceField.update(store,thr)`. **Görsel için yeniden kullanılır, yeni kod/kütüphane yok.**
- Görsel varlığı: `ctx.assets.texture(id)` → `{ texture, width, height }` (TextureLoader, `texture.image` = HTMLImageElement; paylaşımlı, başvuru sayımlı; sınır `assets.image.maxDimension` 8192). CPU pikseli için `drawImage` + `getImageData` (emsal: `loadPerlinDefault`).
- Görsel operatörü: `edit: { pos:['x','y'], rotation:'rotation', size:{h:'height'} }`, `bounds()` (F9b-3); düzlem genişliği = `height × en-boy`; `x,y,height,rotation` bindable (köprüde çözülmüş değerler `entry.applied`).
- Graph: parametre türleri `number|bool|color|enum|text|asset` (`core/graph/spec.js`, `operators/validate.js`); **düğüm başvurusu türü yok**. `nodeSchema` = `strictObject(paramSchemas)`; dosya yüklemede eksik parametre varsayılanla doldurulur (`project/file.js normalize`) → mevcut 5 efekte yeni parametre eklemek eski projeleri bozmaz, sürüm artmaz.
  `node.remove` bağlantıları aynı immer reçetesinde siler (kural 7, tek geri al adımı) → emsal: başvuruları da aynı reçetede temizlemek geri alma ile tutarlı kalır.
- Inspector: `createControl(spec)` (`controls/index.js`): enum ≤ `segmentedMax` segment, fazlası `createSelect` (`.st-select`). Sinyal "Kaynak" satırı (`st-audio-source`) yalnız `needs audio` için. Düğüm-başvuru kontrolü yok; **dinamik seçenekli select** yok (seçenekler manifestten statik).
- Beden efektleri `_legacy/bridge.js` `fromLegacyEffect` ile üretilir (5 efekt, tek yer) → ortak `source` parametresi **yalnız orada** eklenir; efekt dosyalarına dokunulmaz. `needs: ['body']`, `kind:'object'`. Köprü `body.setNodes([{id, light, opacity}])`; bayat vision tüm gövde ışığını ve `needsBody` gruplarını kapatır.
- `postfx.js` kamera uzaklık alanından hale sınırı kullanır (`body.projParts/outsideDist`); beden düğümü varken devrede. Kamera dokusu yokken `outBytes` 0 → sınırlama kapalı (haloK = 1).

## 2. Kararlar (plan)

1. **`node` parametre türü** (graph + operatör sözleşmesi): `{ type:'node', accept:'maskSource', label, group }`, `default` yazılmaz (her zaman `''` = "Kamera bedeni"), bağlanamaz. Değer `''` ya da bir düğüm kimliği. `accept:'maskSource'` = hedef düğümün manifesti `maskSource` taşır.
   **Yeni ADR gerekmez:** ADR-0027 "Sonuçlar" Inspector seçme listesini ve graph doğrulamasını (silinen kaynak, undo tutarlı) zaten karara bağlar; tür, bu kararın uygulama ayrıntısıdır, ADR-0018 sözleşme tablosuna (README) satır olarak girer. (Mimar/kullanıcı aksini isterse tek sayfalık ek ADR; kod işini bloklamaz.)
2. **Kaynak olabilme beyanı:** manifest `maskSource: { asset: 'src' }` (isteğe bağlı düz JSON; `asset` = aynı manifestteki `accept:'image'` varlık parametresi) + `edit` (`pos`, `rotation`, `size.h`) şart. Platform dönüşümü bu iki beyandan okur; yalnız `image` taşır. Video sonra aynı beyanla eklenebilir.
3. **Referans bütünlüğü (graph):** kural 10: `node` değeri `''` ya da var olan, `maskSource` taşıyan, kendisi olmayan düğüm (`node-unknown` / `node-kind` / `node-self`; yol `nodes.<id>.params.<key>`). `node.remove` aynı reçetede başvuran tüm `node` parametrelerini `''` yapar (= "silinen kaynak → Kamera bedeni"; tek geri al adımı, undo düğümü ve başvuruyu birlikte geri getirir).
   Dosya yükleme: başvurusu geçersiz parametre `''` yapılır + tek `dangling-ref` uyarısı (`normalize`); kural 10 yine güvenlik ağı. Proje sürümü artmaz.
4. **Görsel → maske (CPU, bir kez):** `drawImage(img)` ile en uzun kenar `bodySource.maxSide` (512) olacak şekilde küçültülmüş tuvale çiz, `getImageData`. **Alfa anlamlıysa alfa** (piksellerin ≥ `alphaMinFraction` (0,005) kadarı alfa < 250 ise), **değilse parlaklık** (Rec.709, `alfa × parlaklık`); sonuç 0..1 `Float32Array` → `Mask.update` → `DistanceField.update(mask, maskThreshold)`.
   Maske uzayı = görselin kendi uv'si (u sağa, v aşağı, satır 0 üstte), `camAspect` = görselin en-boyu. Eşik platformun `mask.lo/hi`'si (ayrı parametre yok).
5. **Maske uzayı → dünya (dönüşüm, saf):** görselin `(x, y, height, rotation°, aspect)` değerlerinden proj→maske **homografisi** (afin, son satır 0 0 1) ve tersi hesaplanır (`imageHomography`). Aynı shader formülü (`projParts`) ve CPU yolu (`maskToWorldPoint`) kare başına yalnız uniform güncellemesiyle çalışır; **maske/uzaklık yeniden üretilmez**, dönüşüm animasyonu (bağlı `x/y/rotation`) bedava izlenir.
6. **Düğüm başına görünüm (view):** her beden efekti düğümü kendi `ctx.body`'sini (aynı şekil, donmuş) alır: kendi H uniform'ları, `camAspect`, `maskTex/distTex/distOutTex` düğümleri, `inside`, `gain`. Görünüm bir **kaynağa bağlanır** (kamera ya da görsel düğümü); bağlama = doku `.value` + uniform ataması
   (shader yeniden derlenmez, efekt örneği yeniden kurulmaz: gommage gibi durumlu efektlerin durumu korunur). CPU erişimcileri (`store`, `dist`, `maskToWorld`, `maskDirToWorld`, `snapToEdge`, `faceContains`, `camAspectValue`, `maskThreshold`) bağlı kaynağı çözer. Kamera kaynaklı görünüm bugünkü davranışla **bayt bayt aynı** olmalıdır.
   Paylaşımlı kamera düğümleri `postfx` için kalır (`projParts/outsideDist` değişmez). Gövde quad'ı: Σ `light × opacity × view.inside × view.gain`.
7. **Kaynak kayıt defteri (önbellek):** `bodySources` görsel düğümü başına bir kaynak tutar (kimlik: görsel düğüm kimliği → varlık kimliği `src`); `src` değişince yeniden üretir; aynı görsele bakan birden çok efekt aynı kaynağı paylaşır; son görünüm bırakılınca ve görsel silinince varlık kirası + GPU dokuları bırakılır (`disposeDelayMs`).
   Kaynak durumu: `camera | ready | loading | missing` (`missing` = `src` boş/çözülemedi: **boş maske**, kameraya dönülmez, tek uyarı).
8. **Davranış kararları:** (a) Doğrulanacak 1: otomatik alfa/parlaklık (§2.4), ayrı eşik parametresi yok; "Ters çevir/eşik" ihtiyacı kullanıcı kontrolüne (K177) yazılır. (b) Doğrulanacak 2: kaynak görsel `enabled:false` olsa da maske kullanılır (gizlemek kullanıcıda).
   (c) Doğrulanacak 3: küçültme çizimde (`maxSide`), 4K görselde bile toplam üretim ≤ 16 ms hedefi (K158, K173); aşarsa `maxSide` config'ten düşürülür.
   (d) Görsel kaynakta `faceContains` hep `false` (kamera yüzü yok); **yüz koruma platformda ve son geçiş** (`safety.js`/`output.js` diff boş). (e) Bayat kamera yalnız kamera kaynaklı görünümü kapatır; görsel kaynaklı efekt kamerasız çalışır.
   (f) `postfx` aynen kalır: görsel-yalnız sahnede hale sınırı kapalı (haloK = 1).
9. **Tasarım (ADR-0011):** yeni UI öğesi yok. "Kaynak" = mevcut `st-param` satırı + `.st-select` deseni (seçenekler dinamik; segmentli olmaz). `/tasarim` gerekmez. Boş durum ipucu mevcut `.st-hint`. Satır, efekt parametrelerinin **ilki** (`group:'temel'`).
10. **Config:** `config.bodySource = { maxSide: 512, alphaMinFraction: 0.005, alphaOpaque: 250 /*0..255*/, luma: [0.2126, 0.7152, 0.0722] }`; sayılar kodda yok.

## 3. Dosya sahipliği (aynı dosyaya aynı anda tek görev)

| Dosya | Görev |
|---|---|
| `src/core/graph/spec.js`, `rules.js`, `commands.js`, `src/core/project/file.js`, `src/operators/validate.js`, `types.js`, `README.md` | T76 |
| `src/core/render/bodyImage.js` (yeni, saf), `src/config.js` (`bodySource`) | T77 |
| `src/core/render/bodyFields.js` (yeni; `createField/makeR8` body.js'ten taşınır), `bodyView.js` (yeni), `body.js` (view API), `render/bridge.js` (`body.viewFor`) | T78 |
| `src/core/render/bodySources.js` (yeni: kira, `readPixels`, önbellek), `body.js` (kaynak bağlama, quad per-view), `render/index.js` (assets enjekte) | T79 (← T77, T78) |
| `src/core/render/bridge.js` (`source` iletimi, çözümleyici, bayat kaynak bazlı) | T82 (← T79) |
| `src/operators/_legacy/bridge.js`, `src/operators/image/index.js` (`maskSource`) | T83 |
| `src/ui/controls/noderef.js` (yeni), `controls/index.js`, `ui/panels/inspector.js`, `ui/bind/model.js` (gerekirse) | T84 |
| `test/unit/**` | T80, T85 |
| `test/e2e/**` | T81, T86 |

## 4. Görevler ve sıra (≤ ~40 araç çağrısı; ADR-0025)

### F9b-4a "Motor" (kamera çıktısı bayt bayt aynı; görünen değişiklik yok)
```
T76 `node` param türü: spec/validate/types/README (`maskSource` doğrulaması dahil), kural 10, node.remove cascade, setParam/add denetimi, file.normalize dangling-ref  (studio-dev, 40 dk) [paralel]
T77 bodyImage.js (saf): buildImageField (alfa/parlaklık otomatik, Mask+DistanceField), imageHomography (+ters), config.bodySource                               (studio-dev, 35 dk) [paralel]
T78 Düğüm başına görünüm (kamera-yalnız): bodyFields.js + bodyView.js + body.js `viewFor/releaseView` + quad per-view inside/gain + render/bridge.js her beden düğümüne kendi ctx.body (studio-dev, 40 dk) [paralel; en riskli, mevcut body/bridge testleri güvence]
T79 Görsel kaynağı: bodySources.js (kira + readPixels + önbellek + durum), body.js `bind(source)`, setNodes `{source}`, çözümleyici, bayat/kaynak bazlı, dispose; index.js assets enjeksiyonu (studio-dev, 40 dk) ← T77, T78
T80 birim testleri 4a                                                                                                                         (test-engineer, 40 dk) ← T76–T79
T81 e2e 4a: regresyon (`body-effects.spec` baseline'ları, tam Chromium koşusu bir kez) E149                                                  (e2e-verifier, 30 dk) ← T80
```
### F9b-4b "Seçici ve bağlama" · 4a onaylanınca
```
T82 render/bridge.js: `source` değerini gövdeye iletir, çözümleyici (görsel düğüm → {assetId,x,y,height,rotation} = entry.applied ?? params), bayat yalnız kamera kaynaklı, kaynak durumu API (studio-dev, 35 dk) [paralel]
T83 `_legacy/bridge.js`: 5 efekte `source` (node, accept maskSource, '' varsayılan, ilk satır, temel) + legacy `setParams` yazmaz; `image/index.js` `maskSource: { asset:'src' }`    (operator-author, 30 dk) [paralel]
T84 Inspector: `controls/noderef.js` (dinamik seçenek, imza değişince yenile), inspector.js bağlama (state'ten aday listesi, durum ipucu), `node` satırı                  (studio-dev, 40 dk) [paralel]
T85 birim testleri 4b                                                                                                                          (test-engineer, 35 dk) ← T82–T84
T86 e2e 4b E150–E156 + yardımcı (canvas'tan alfalı PNG fikstürü, yeni bağımlılık yok)                                                          (e2e-verifier, 45 dk) ← T85
```
**Arayüz sözleşmesi (T78/T79/T82 arası sabit):**
`body.viewFor(nodeId) → ctx.body` (donmuş, bugünkü şekil) · `body.releaseView(nodeId)` · `body.setNodes([{ id, light, opacity, source: ''|<görselDüğümId> }])` ·
`body.setSourceResolver(fn(imageNodeId) → { assetId, x, y, height, rotation } | null)` · `body.sourceState(nodeId) → 'camera'|'ready'|'loading'|'missing'` · `body.stats().sources = { count, builds, lastBuildMs }`, `stats().views`.
`bodyImage`: `buildImageField(rgba:{data,width,height}, cfg, {thr}) → { mask, dist, aspect, channel:'alpha'|'luma' }` · `imageHomography({x,y,height,rotation,aspect}, outAspect) → { H, Hinv }` (3×3 satır düzeni, `maskToWorldPoint` ile uyumlu).

## 5. Kabul kriterleri (K152–K179)

**Graph ve sözleşme (4a)**
- **K152** `validateManifest`/`paramSchema`: `node` türü `accept:'maskSource'` ister, `default` yazılırsa hata, `bindable` yok; `maskSource` varsa `asset` aynı manifestte `accept:'image'` varlık parametresi ve `edit.pos`+`edit.size.h` var; `image` geçerli; `maskSource`'suz manifest geçerli (geri uyum).
- **K153** Kural 10: `''` geçerli; olmayan kimlik `node-unknown`, `maskSource` taşımayan düğüm (shape) `node-kind`, kendisi `node-self`; `node.setParam/setParams/add.params` GraphError (yol `nodes.<id>.params.source`); durum değişmez.
- **K154** `node.remove` (kaynak görsel): başvuran tüm `source` `''` olur, `history.undoSize` +1, tek `undo` düğümü ve başvuruyu geri getirir, `redo` yine temizler; bağlantı silme davranışı (kural 7) değişmez.
- **K155** Proje: `source`'suz eski dosya açılır → `''`, uyarı yok, sürüm aynı; geçersiz başvurulu dosya açılır → `''` + tek `dangling-ref` uyarısı; `serialize → parse` gidiş-dönüş eşit.

**Görsel → maske, dönüşüm (4a)**
- **K156** `buildImageField`: alfalı 8×8 örnek elle hesaplanan `cpu` ile birebir (`channel:'alpha'`); tümü opak örnek `channel:'luma'` ve Rec.709 değerleri ±1e-6; alfa eşiği `alphaMinFraction/alphaOpaque` config'ten (sınır örnekleri iki yönde).
- **K157** Maske uzayı: `cpu[0]` sol-üst piksel; `aspect = w/h`; yarı saydam disk: `dist` merkezde ≥ 0,9, kenarda ≤ 0,1; `hasMask:true`; tümü saydam → `hasMask` false/boş kutu, çökme yok.
- **K158** Küçültme: kenar > `maxSide` → en uzun kenar = `maxSide`, en-boy ±1 piksel; `buildImageField` (512 kenar) ≤ 8 ms (Vitest, ısınmadan sonra ortanca).
- **K159** `imageHomography`: tuval merkezi (0,5;0,5) ↔ dünya (x,y) ±1e-9; 90°/30° dönüşte köşe eşlemesi ve `H·Hinv = I` ±1e-9; ölçek = `height`, genişlik = `height × aspect`; `maskToWorldPoint(Hinv, …)` ile uyumlu.

**Görünüm ve kaynak bağlama (4a)**
- **K160** Düğüm başına görünüm: iki efekt düğümü farklı `maskTex` düğümü alır; kamera kaynaklı görünümlerde mevcut `body.test.js`, `bridge*.test.js` ve `body-effects.spec` baseline'ları **değişmeden** yeşil; beden düğümü yokken quad sahnede değil, çıktı bayt aynı; `stats().views` düğüm sayısı, `releaseView` sonrası 0.
- **K161** `source` değişimi derleme yapmaz: `stats().rebuilds` aynı (yalnız doku `.value`/uniform); aynı görsele bakan iki efekt `stats().sources.builds` = 1; `src` değişince +1; kaynak başına GPU dokusu 1 set.
- **K162** Görsel kaynaklı görünüm: `store.width/height` küçültülmüş boyut, `camAspectValue()` = görsel en-boyu, `maskToWorld(0.5,0.5)` = görselin (x,y) ±1e-6 ve `x/y/height/rotation` güncellemesini bir sonraki `update`'te izler (maske yeniden üretilmez, `builds` aynı); `faceContains` hep `false`.
- **K163** Hata/yaşam: varlık yok/çözülemedi → `sourceState:'missing'`, boş maske, tek uyarı, kameraya dönüş yok, çıktı çökmez; görsel düğümü silinince/`source ''` olunca `bind('')` kamera; kira sayacı: `releaseView`/görsel silme/`dispose` sonrası 0 (sahte assets sayacı), `body.dispose` sızıntı yok.
- **K164** Bayat vision: kamera kaynaklı görünümün ışığı/grubu eski gibi kapanır; **görsel kaynaklı görünüm bayat kamerada açık kalır** (gain 1, grup görünür) ve kamera hiç yokken çalışır.
- **K165** `postfx.js`, `safety.js`, `output.js`, `electron/**` diff boş; görsel-yalnız sahnede hale sınırı kapalı (haloK 1, birim: dist `outBytes` 0).

**Efekt `source` parametresi ve Inspector (4b)**
- **K166** `fromLegacyEffect`: 5 efekt de `source` (`node`, `accept:'maskSource'`, `group:'temel'`, etiket `Kaynak`, **ilk satır**); mevcut parametre anahtarları/aralıkları değişmez (`operators-legacy.test.js` yeşil); `setParams` `source`'u legacy `params`'a yazmaz; `image` manifesti `maskSource` taşır ve geçerli.
- **K167** Köprü: `source` değişimi efekt örneğini yeniden kurmaz (`create` sayısı 1, gommage `phase()` korunur); görünüm ≤ 1 kare içinde bağlanır; kaynak görsel `enabled:false` iken maske kullanılır, efekt görünür; kaynak `x/y/rotation` sinyale bağlıysa çözülmüş değer izlenir (`entry.applied`).
- **K168** Inspector "Kaynak": body efekti seçilince ilk satır `<select class="st-select">`; seçenekler = `Kamera bedeni` + sahnedeki her `maskSource` düğümü (graph sırası, düğüm adı); görsel eklendi/silindi/adı değişti ≤ 1 kare içinde listede; `shape` listede yok; seçim `node.setParam` ile tek geri al; varsayılan `Kamera bedeni`;
  görsel yokken yalnız `Kamera bedeni` + `.st-hint` "Sahnede görsel yok"; ölçü ≥ 28 px; seçili düğümün adı değişince etiket güncellenir, odak/seçim bozulmaz.
- **K169** Eksik kaynak: seçili görselin dosyası yok/yüklenemedi → satır `data-status="missing"` + Türkçe kısa ipucu; efekt ışığı 0 (kameraya dönmez).

**Sistem (e2e, 4b)**
- **K170** Piksel: kamera kapalı, `silhouetteGlow` + alfalı disk görsel (kaynak seçili): çıktıda disk kenar bandında parlaklık > 0 (eşik e2e config'ten), diskten uzak bölge ve görselin kendisi gizliyken boş sahne **(0,0,0)**; `x/y/rotation` değişince bant konumu yeni dönüşümü izler (±3 px); `Kamera bedeni`'ne dönünce kamera bandı geri gelir, görsel bandı kaybolur.
- **K171** Silme/undo: kaynak görseli silinince Inspector `Kamera bedeni`, efekt kamera bedeninde; tek `undo` görseli ve seçimi geri getirir, piksel bandı geri döner.
- **K172** Zorunlu: yüz elipsi açıkken (sentetik yüz) görsel kaynaklı efekt elips içi parlaklığı Çıktı'daki aynı bölgeyle ±2/255 (yüz koruma son geçiş, kaynaktan bağımsız); `Karart (B)` çalışır; konsol hatası/uyarısı yok (beklenen uyarılar hariç); boş sahne + kaynak yok saf (0,0,0).
- **K173** Performans: 4096×4096 alfalı görsel + 1 efekt ≥ 55 FPS, kaynak üretimi (`stats().sources.lastBuildMs`) ≤ 16 ms; 3 görsel × 3 efekt ≥ 55 FPS (Chromium headless, `metrics` yardımcısı).
- **K174** Proje: görsel kaynaklı efekti kaydet → yeniden aç: aynı kaynak seçili, piksel bandı aynı (±1/255); görsel olmadan açılırsa `''` + tek uyarı.
- **K175** Yapı: `bodyImage.js` `three`/DOM/`core/render` içe aktarmaz; `operators/**` `ui/` içe aktarmaz; renk sabiti yok; yeni sayılar `config.bodySource`'ta; `package.json` bağımlılık diff'i boş; `safety.js`/`output.js`/`postfx.js`/`electron/**` diff boş.

**Kullanıcı kontrolü** (otomatik değil; macOS Electron): K176 gerçek alfalı PNG (logo/siluet) üzerinde gommage, neonGlitch, hologram, cyberScan, silhouetteGlow görünümü beğenilir; K177 alfasız fotoğrafta parlaklık maskesi işe yarıyor mu (ters çevir/eşik ihtiyacı varsa Sonra'ya);
K178 gerçek projektörde görsel kaynaklı efekt ekrandaki yerinde (Düzenle çerçevesiyle birlikte); K179 "Kaynak" satırının yeri/etiketi (Kamera bedeni / görsel adı) anlaşılır.

## 6. Test planı

**Birim (Vitest; T80 = 4a, T85 = 4b; `test-engineer`)**
| Dosya | Kapsar |
|---|---|
| `test/unit/graph-node-param.test.js` (yeni) | K152–K155 (spec/validate, kural 10, `node.remove` cascade + undo/redo, dosya normalize/uyarı, gidiş-dönüş) |
| `test/unit/render/body-image.test.js` (yeni) | K156–K159 (alfa/parlaklık, uv yönü, disk uzaklığı, küçültme, ≤ 8 ms, homografi/ters) |
| `test/unit/render/body-view.test.js` (yeni) | K160–K164 (görünüm başına düğümler, bağlama derleme yapmaz, kaynak önbelleği/`builds`, hata/kira sayacı, bayat ayrımı, `faceContains`) |
| `test/unit/render/body.test.js`, `bridge*.test.js` (ek, **mevcutlar değişmez**) | K160, K164, K167 (`create` sayısı, `source` iletimi, `entry.applied` izleme, `enabled:false`) |
| `test/unit/operators-legacy.test.js` (ek) | K166 |
| `test/unit/ui/node-control.test.js` (yeni) | K168, K169 (aday listesi, dinamik seçenek, imza değişince yenileme, hint, `data-status`, `setParam`) |
| `test/unit/structure-f9b4.test.js` (yeni) | K165, K175 (içe aktarma yasakları, diff-boş dosyalar, config anahtarları, renk sabiti) |

**e2e (Chromium; T81, T86; E149'dan)** · dosya `test/e2e/image-source.spec.js` (yeni) + yardımcı `test/e2e/helpers/image-source.js` (alfalı disk PNG'si sayfa içinde canvas'tan üretilir, varlık olarak içe aktarılır; fikstür dosyası/yeni bağımlılık yok).
| No | Kapsar |
|---|---|
| E149 | 4a regresyon: `body-effects.spec` ve `preview/objects` baseline'ları aynen yeşil (kamera kaynaklı görünümler bayt aynı), konsol temiz (K160, K165) |
| E150 | Inspector "Kaynak": ilk satır, seçenekler (Kamera bedeni + görseller), shape yok, ekle/sil/yeniden adlandır canlı, boş durum ipucu, tek geri al (K168) |
| E151 | Piksel: görsel kaynaklı silhouetteGlow, kamera kapalı: kenar bandı > 0, uzak bölge (0,0,0), görsel gizliyken de maske (K167, K170) |
| E152 | Dönüşüm izleme (x/y/rotation Inspector ile) ±3 px; `Kamera bedeni`'ne dönüş; aynı görsele iki efekt (K162, K170) |
| E153 | Görsel silme → `Kamera bedeni`, tek undo geri getirir; eksik dosya durumu `missing` ve efekt ışığı 0 (K154, K169, K171) |
| E154 | Zorunlu: yüz elipsi ±2/255, `B` karartma, konsol, saf siyah zemin (K172) |
| E155 | FPS ≥ 55 (4K görsel; 3×3) ve `lastBuildMs` ≤ 16 (K173) |
| E156 | Kaydet → yeniden aç, kaynak korunur; görselsiz açılış uyarısı (K174, K155) |

Koşu bütçesi (ADR-0025): tam Chromium paketi kapı başına **bir kez**, sonra yalnız düşen test; **Electron e2e yok** (`electron/**` ve preload diff boş). Kodlayıcı agent e2e koşmaz.
**Otomatik test edilemeyen:** K176–K179 (görsel beğeni, gerçek fotoğraf, gerçek projektör).

## 7. Kütüphane adayları (ADR-0012)

Yok, `lab/` denemesi gerekmez, `lib-scout` görevi yok. İşlevler: uzaklık alanı = mevcut `core/inputs/distance.js` (Chamfer 3-4, aynı alan efektlerin beklediği biçimde ve kamera yoluyla birebir), maske = mevcut `Mask`, piksel okuma = tarayıcı `canvas.drawImage/getImageData` (emsal `loadPerlinDefault`),
dönüşüm = ≈ 30 satır afin/homografi matematiği. Aday araçlar (image-js, opencv.js, tiny-sdf) yeni bağımlılık/WASM getirir, kendi uzaklık/koordinat sözleşmesini dayatır; kazanç yok. **Yeni bağımlılık yok.**

## 8. Riskler ve doğrulanacaklar (bloklamaz)

1. **Düğüm başına görünüm (en riskli, T78):** 5 efekt `ctx.body` düğümlerini `create`'te yakalar; yeni görünüm düğümleri aynı şekilde olmalı. Doğrulanacak: hiçbir legacy efekt kaynak düğümlerini JS'te `value`'sundan kopyalamıyor mu (örn. `maskTex.value`); `texture().value` takası boyut değişimini taşıyor (mevcut kod boyut değişiminde yapıyor). Güvence: mevcut `body.test.js`/`bridge*.test.js`/`body-effects.spec` baseline'ları değişmeden geçmeli; T78 gerekirse yalnız `viewFor` kapalı bayrakla geri alınabilir.
2. **Görsel kaynakta `inside`:** efekt ışığı görsel dikdörtgeniyle sınırlıdır; parçacık/mesh nesneleri (efektin `objects`'i) kırpılmaz (kasıtlı; ADR-0027 maske tabanlı efektler). Kullanıcı kontrolünde K176'da bakılır.
3. **`readPixels` ortamı:** HTMLImageElement (TextureLoader) ve testteki `loaders.image` ImageBitmap/özel nesne olabilir; `drawImage` ikisini de alır, olmazsa `missing` (T79 ilk adım: `texture.image` türünü doğrula). CORS/`blob:` URL'leri aynı kökenli, tuval kirlenmez (doğrulanacak: Electron `file`/`app` protokolü, ADR-0014; e2e Chromium'da geçer, **Electron'da kullanıcı kontrolü K176**).
4. **Çözülmüş görsel parametreleri:** `entry.applied` yalnız çözümleme değişince güncellenir ve `needsResolve` devre dışı düğümde de çalışır (`applied !== params`); `enabled:false` görsel animasyonlu bağdaysa çözülmüş değer eski kalabilir (kabul; T82 ilk adım doğrular).
5. **`postfx` bayat hale:** görsel-yalnız sahnede postfx (bloom vb.) tüm çıktıyı etkiler (mevcut kamera davranışıyla aynı kural: beden düğümü varken devrede). Değişmez.
6. **Çift "Kaynak" etiketi:** ses düğümlerindeki "Kaynak" satırı farklı operatörlerde; aynı panelde ikisi bir arada olmaz (efektler `needs audio` değil). Etiket K179'da kullanıcıya bırakılır.
7. **Video kaynağı yok:** `maskSource` beyanı video için aynı biçimde genişleyebilir (Sonra; her karede okuma maliyeti ADR-0027 sınırı).
8. **Sorular (bloklamaz):** (1) `node` türü için ek ADR (plan: yok, §2.1). (2) Ters çevir/eşik parametresi (plan: yok, K177 kullanıcı kontrolüne). (3) İki alt kapı onayı (4a'da görünen değişiklik yok).
