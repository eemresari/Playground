# F17 · Bağ düzenleme: anında kalıcı, kaynak değiştirme, kazanç

**Dal:** `faz/17-bag-duzenleme` · **Dayanak:** ADR-0040 (Kabul), ADR-0019 §1 (eşleme sırası genişler), ADR-0017 (komutlar, `coalesceKey`),
ADR-0037 (renk bağı), ADR-0011 (Sahne A "menüden seç"), ADR-0035 (Grafit), ADR-0031 (test bütçesi), ADR-0026 (Emre'nin açık isteği, öne alındı).
**Tek kapı** (v0.30.0, ≈ 2,5 saat): alt kapı gerekmez, Electron'a dokunulmaz → Electron e2e koşmaz. Kapı sonunda `npm run paketle` + sürüm etiketi.

## Doğrulanan kod gerçekleri
- `core/signals/map.js` `mapValue`: `normalize → smoothStep → shapeValue(eğri → ters → aralık → kırpma)`. Kazanç `normalize` ile `smoothStep` arasına girer.
- **ADR'nin etkilenen dosya listesinde olmayan üç kopya noktası** (gain burada unutulursa sessizce kaybolur):
  1. `core/graph/commands.js:56-62` `mapPatch` (strictObject): `gain: v.optional(num)` yoksa `setMap`/`add` komutu reddedilir.
  2. `core/graph/model.js:80-100` `canonicalConnection`: harita alanlarını tek tek kopyalıyor; `gain` eklenmezse **kayıtta düşer** (`colors` gibi koşullu: yalnız tanımlıysa yazılır, eski dosya bayt bayt aynı).
  3. `core/graph/schema.js:156-165` `map` strictObject: `gain: v.optional(sayı, [min,max])`.
- `connection.add` varsayılan `map`'i `...defined(cmd.map)` ile birleştirir; `gain` komutta verilirse geçer, verilmezse alan yoktur (= 1).
- `connection.setMap` yalnız değişen anahtarları yazar (`keys` süzgeci); değişiklik yoksa yama boş, geçmişe girmez (`store.dispatch` `patches.length === 0`).
- `history.record(entry, key)`: **yalnız art arda aynı anahtar** (`key === lastKey`) birleşir; `commitUndo/commitRedo` `lastKey`'i sıfırlar. Alan başına anahtar, başka alan araya girince ayrı adım üretir (istenen).
- `menu.js` kendi komutunu `send()` ile `dispatching=true` altında gönderir; Inspector abonesi (`sync` → `renderBindline`, `menu?.refresh`) aynı eşzamanlı çağrıda çalışır.
- Inspector `bindSignature` imzası `c.id` içerir: kaynak değişince kimlik değişir, bağlı kutu yeniden kurulur (beklenen).
- Canlı kipte dock gizlenir (`workspace.enterSceneMode`), Inspector ve bağ menüsü erişilemez; menü kodu kipe bakmaz. Bu davranış değişmez (ADR §Doğrulanacaklar d).
- Kırılacak mevcut testler: bkz. "Kırılma noktaları".

## Kararlar (mimar; ADR değişmez, yalnız ayrıntı)
1. **Saf eylem modülü** `src/ui/bind/actions.js` (DOM'suz, store alır): `bindFromChip(store, nodeId, param, from, map, key)`, `switchSource(store, connId, from, key)`,
   `commitMap(store, connId, patch, key)`. DOM'a bağlı `menu.js` bunları çağırır; böylece (a), (b) ve geri alma birimde sınanır (menü DOM testi yok, e2e ile).
2. **coalesceKey biçimi:** `bind:<oturum>:<alan>` (alanlar `lo|hi|ms|curve|invert|gain`; oturum = menü açılış sayacı). Kaynak değişimi `bind:<oturum>:src:<n>` (`n` her değişimde artar, yoksa art arda iki değişim tek adıma birleşirdi; ADR "değişim başına bir adım").
3. **Alan olayı:** metin/sayı alanları `input` olayında, `select` ve onay kutusu `change`'de değerlendirilir. Geçerliyse `setMap`, geçersizse yazılmaz + hata satırı (alan `aria-invalid`). Yarım yazım ("0.") yazılmaz. Odak çıkışında geçerli son değer korunur; formu store'a **geri yazma yok** (yazarken imleç kaymasın), menü kapanınca form zaten kalkar.
4. **Bağsız ilk bağ:** çip tıklaması formu `readMapForm` ile okur; form geçersizse bağ kurulmaz, hata satırı. Başarılıysa menü `editId`'yi yeni kimliğe alır (`editId` değişken), çipler `aria-pressed` ile düzenleme kipine geçer, başlık "`<etiket>` · bağ".
5. **Kaynak değişimi:** çip kimliği aynıysa (seçili çipe tıklama) işlem yok. Değilse `remove` + `add` (eski `map` aynen, hedef aynı) tek anahtar. `add` reddedilirse `store.undo()` ile `remove` geri alınır, hata satırı. Aday listesi `candidateSources` zaten döngü/çift bağ süzdüğü için ret nadirdir (örn. `maxConnections`). Not: `undo` sonrası redo yığınında kalan `remove` girdisi kabul edilen küçük artık (nadir yol; riskler).
6. **Düğmeler:** `Kapat` (`close('closed')`) + `Bağı kaldır` (yalnız bağlıyken). `Bağla/Uygula/Vazgeç` ve okBtn kalkar. Esc ve Enter (metin alanında) `close('closed')`; değişiklikler kalır. `onClose` nedenleri: `'closed'|'removed'|'gone'` (`'cancel'|'bound'|'updated'` kalkar; `inspector.js` yalnız `reason`'ı odak için okur, ayrım yok).
7. **Kazanç alanı:** `<input type=number aria-label="Kazanç" min=.25 max=8 step=.25>` + "×" son eki, Aralık satırının üstünde. `defaultMap` ve `readMapForm` `gain` döner (varsayılan 1; boş ya da aralık dışı → hata "Kazanç 0,25 ile 8 arasında olmalı."). Doğrulama `config.connection.gain`'dan okur, sayı gömülmez.
8. **Özet:** `describeMap` kazanç ≠ 1 ise başa `×N` ekler (`×2`, `×0,5`; `toLocaleString('tr')`, en çok 2 ondalık). Hepsi varsayılansa "tam aralık" aynen. Inspector imzası `c.map` içerdiğinden kazanç değişiminde özet kendiliğinden yenilenir (renk bağında `updateMapView` zaten her sync çağrılır).
9. **Palet bağı** (`kind:'palette'`) eşlemesiz: menü açılmaz (mevcut), kazanç yok, değişiklik yok.

## Görevler (her biri ≤ 40 araç çağrısı)
| # | Görev | Agent | Dosyalar | Sıra |
|---|---|---|---|---|
| T1 | Çekirdek: `config.connection.gain {min .25, max 8, default 1, step .25}`; `schema.js` `map.gain` (isteğe bağlı, sonlu, `[min,max]`); `commands.js` `mapPatch.gain`; `model.js` `canonicalConnection` koşullu `gain`; `map.js` `mapValue` (`t = clamp(t·(map.gain ?? 1), 0, 1)` normalize'dan sonra, yumuşatmadan önce) + üst yorum sırası; JSDoc `model.js:7` | studio-dev | `src/config.js`, `src/core/graph/{schema,commands,model}.js`, `src/core/signals/map.js` | ilk |
| T2 | Çekirdek birim testleri (aşağıda K1-K4, K9) | test-engineer | `test/unit/signal/map.test.js`, `test/unit/core/graph-core.test.js`, `test/unit/core/project-core.test.js`, `test/unit/core/perf-core.test.js` | T1'den sonra, T3 ile paralel |
| T3 | UI modeli + eylem modülü: `model.js` (`defaultMap` gain, `readMapForm` gain, `describeMap` ×N), yeni `bind/actions.js` (karar 1), Inspector özet imzası kontrolü (gerekirse tek satır) | studio-dev | `src/ui/bind/model.js`, `src/ui/bind/actions.js` (yeni), `src/ui/panels/inspector.js` | T1'den sonra |
| T4 | Menü yeniden yazımı: anında bağ, alan başına `setMap`, düzenleme kipinde seçilebilir kaynak çipleri, Kazanç satırı, düğmeler Kapat + Bağı kaldır, Esc/Enter, `editId` izleme, `refresh` kuralları (kendi komutu atlanır, `editId` yoksa ve başkası kaldırdıysa `gone`), `onClose` nedenleri; Inspector `openMenu` odak dönüşü | studio-dev | `src/ui/bind/menu.js`, `src/ui/panels/inspector.js` (yalnız `onClose`) | T3'ten sonra |
| T5 | CSS: Kazanç satırı (Aralık üstü, "×" son eki), düzenleme kipinde seçili çip (`aria-pressed=true`: seçim rengi, **kehribar yalnız seçim**, ADR-0035), iki düğme düzeni, 340 px Inspector'da taşma yok; Grafit belirteçleri, yeni bileşen yok | designer | `src/ui/styles/components.css` | T4'ten sonra, T6 ile paralel |
| T6 | UI birim testleri (K5-K8 saf kısmı) | test-engineer | `test/unit/ui/bind-model.test.js`, yeni dosya yok: eylem modülü testi `bind-model.test.js` içine bölüm olarak | T4'ten sonra |
| T7 | e2e: `ui.spec.js` E62 adımlarını yeni akışa uyarla + yeni adımlar (K5-K10); `helpers/ui.js` ve `e2e.config.js` `bindText`; `signals.spec.js` E45'e kazanç adımı (K3 e2e); ölçüm ekran görüntüsü; tam paket **yok**, yalnız `ui.spec` + `signals.spec` | e2e-verifier | `test/e2e/ui.spec.js`, `test/e2e/signals.spec.js`, `test/e2e/helpers/ui.js`, `test/e2e/e2e.config.js` | T5 ve T6'dan sonra |
| T8 | Belgeler: ADR-0019 §1 sırasına "kazanç" notu (`docs/ARCHITECTURE.md` eşleme satırı varsa), `docs/design/README.md` Sahne A satırına "F17: anında bağ + kazanç" notu, `studio/src/operators/README.md` yalnız eşleme geçiyorsa | ana oturum (küçük) | `docs/ARCHITECTURE.md`, `docs/design/README.md` | son |

Bağımlılık: T1 → (T2 ‖ T3) → T4 → (T5 ‖ T6) → T7 → T8. Çakışma: T3/T4 `inspector.js` ve `model.js` ortak, sıralı.

## Kırılma noktaları (mevcut testler)
| Dosya:satır | Neden | Düzeltme (T7) |
|---|---|---|
| `test/e2e/e2e.config.js:186-189` `bindText` `{cancel:'Vazgeç', confirm:'Bağla'}` | düğmeler kalkıyor; **`confirm` aynı zamanda Inspector'daki `+ Bağla` düğme metni** (`ui.spec.js:112` bunu okuyor) | `confirm` → `open: 'Bağla'` (Inspector düğmesi), `cancel` → `close: 'Kapat'`, `gain: 'Kazanç'` ekle |
| `test/e2e/helpers/ui.js:491-513` `ui.bind()` | akış: çip → alanlar → `Bağla` tıkla; artık çip tıklaması bağı kurar, alanlar sonra `setMap` | çip önce (form varsayılanla bağlar), alanlar sonra, kapatma `Kapat`; `confirm=false` seçeneği kalkar (`ui.spec.js` yalnız varsayılanı kullanıyor); dönüş = çip sonrası yeni bağlantı kimliği (`diffAdded`) |
| `test/e2e/helpers/ui.js:514-516` `cancelBind` | `Vazgeç` kalktı | `Kapat`'a bağla (ad `closeBind`; çağıran `ui.spec.js:211` güncellenir) |
| `test/e2e/ui.spec.js:139-147` | çip → `Bağla` tıkla → `waitFor hidden` → kimlik farkı | çip tıkla → bağ **hemen** var (`connections` farkı, menü açık) → `Kapat` |
| `test/e2e/ui.spec.js:180-185` | `Uygula` tıklaması; `fill` sonrası `setMap` bekleniyor | `fill` sonrası menü açık, `smooth` hemen 0,2; `Kapat` |
| `test/e2e/ui.spec.js:112` | `U.bindText.confirm` Inspector düğme metni | `U.bindText.open` |
| `test/e2e/ui.spec.js:187-197` "Bağı kaldır" (`framesUntil` ile düğme arama) | `T.remove` adı aynı kalıyor, kırılmaz; yine de menü kapanış beklemesi `close` nedeni değişti | kontrol et, gerekmedikçe dokunma |
| `test/e2e/ui.spec.js:220,234` renk bağı (`ui.bind('Renk')`, `dialogRemove`) | `ui.bind` yeni akış | yardımcı güncellenince çalışır; adım "iki ⌘Z" sayımı: bağ kurma tek adım (alan yok) → değişmez, doğrula |
| `test/unit/ui/bind-model.test.js` `defaultMap`/`readMapForm`/`describeMap` beklentileri (satır 71-85, 125-135) | dönen eşlemeye `gain: 1` eklenir (`toEqual` kırılır), `readMapForm` form arabiriminde `gain` alanı | beklentiler `gain` ile güncellenir |
| `test/unit/signal/map.test.js:22-31` | `shapeValue` imzası değişmez; kırılmaz. `mapValue` testi varsa `map`'e `gain` gerekmez (varsayılan 1) | kırılmaz |
| `test/unit/core/graph-core.test.js:160-186` (`toEqual` `map`) | `add` varsayılan `map`'inde `gain` yok (alan isteğe bağlı) → kırılmaz; `gain` verilince `toEqual` yeni testte | kırılmaz |
| `test/unit/core/project-core.test.js:24` bağlantı sırası | `canonicalConnection` koşullu `gain` → eski dosya aynı | kırılmaz (K4 ile sabitlenir) |

`Uygula` yazan `src/ui/setup-model.js`, `setup/step-calibration.js`, `test/e2e/dnd.spec.js` ve Electron `Vazgeç` testleri **ilgisiz** (kalibrasyon ve Kaydet? onayı); dokunulmaz.

## Kabul kriterleri ve testler
| Kriter | Test |
|---|---|
| **K1** `mapValue` sırası: normalize → kazanç → yumuşatma → eğri → ters → aralık. v=0,3 (çıkış 0-1), gain 2, doğrusal, aralık [0,1] → 0,6; gain 4 → 1,0 (kırpma); gain yok = gain 1 aynı sonuç; gain 2 + `ease-in` + `invert` + aralık [0,4]: `t=0,3 → 0,6 → 0,36 → 0,64 → 2,56` (±1e-9); kazanç yumuşatmadan **önce**: smooth ve gain 2'de basamak girişi 0,3→0,6 hedefine ilerler (τ anında %63,2 ± 1, hedef 0,6) | birim `map.test.js` (yeni `K-F17 kazanç` bölümü; `mapValue` doğrudan) |
| **K2** Şema: `gain` `0,25` ve `8` kabul, `0,24`, `8,01`, `NaN`, `Infinity`, `"2"` ret; alan yoksa geçerli; `palette` bağında `gain` yok (strict) ret; komutlar `connection.add{map:{gain}}` ve `setMap{map:{gain}}` kabul, aralık dışı ret | birim `graph-core.test.js` (yeni bölüm) |
| **K3** `setMap` gain: değişince 1 yama; aynı değer → boş işlem (geçmiş sayısı artmaz); renk hedefte de çalışır; `evaluate`: gain 2'li lfo→sayı bağı çıkışı gain'siz bağın `min(1, 2t)` karşılığı; renk bağında `t` ölçeklenir (kırpılmış) | birim `graph-core.test.js` + `bridge-signals.test.js` (mevcut, `evaluate` kullanıyorsa) |
| **K4** Geriye uyum: `gain`'siz eski dosya `parse → serialize` bayt bayt aynı, `version` aynı; `gain: 2`'li dosya gidiş-dönüş eşit (`canonicalConnection` düşürmüyor); sürüm sabiti değişmedi | birim `project-core.test.js` |
| **K5** Anında bağ + menü: bağsız menüde çipe tıklama → ≤ 1 komutla `connection.add` (form varsayılanı, `gain: 1`), menü açık, çip `aria-pressed=true`, düğmeler adı **tam** `Kapat` ve `Bağı kaldır`; `Bağla`, `Uygula`, `Vazgeç` diyalogda 0 adet; geçersiz form (Aralık dışı) → bağ yok + `role=alert` | e2e `ui.spec` E62 adımı; birim `actions.js` `bindFromChip` |
| **K6** Alan başına tek geri al adımı: aynı alanda art arda 5 `fill`/yazım (yumuşatma 100→200→300…) = **1** geri al girdisi (`ui.history()` +1); iki farklı alan = 2; tek ⌘Z yalnız son alanı geri alır; kapatıp yeniden açınca yeni oturum anahtarı → yeni adım; geçersiz girdi yazılmaz (`undoSize` aynı) | birim `bind-model.test.js` (`commitMap` gerçek store üstünde, `store.history`); e2e E62 (`ui.history()` farkları) |
| **K7** Kaynak değiştirme: bağlı menüde LFO "Değer" → ses "Bas" çipi: tek tıkla `connections` içinde eski kimlik yok, yeni bağ `from` ses, `map` (aralık, yumuşatma, eğri, ters, kazanç, renkte `colors`) **aynen**, `to` aynı; **tek ⌘Z** eski bağı (eski kimlik, eski `from`) geri getirir; tek ⇧⌘Z yeniden değiştirir; art arda iki değişim = **2** adım; seçili çipe tıklama işlem yapmaz (`undoSize` aynı); menü yeni kimliği izler (sonra alan düzenlemesi **yeni** bağa yazılır); döngü yaratacak kaynak çipte yok | birim `bind-model.test.js` (`switchSource`); e2e E62 |
| **K8** Reddedilen değişim geri alınır: `maxConnections` dolu (ya da `add`'i reddeden sahte durum) iken `switchSource` → `ok:false`, bağ eskisi gibi (durum `toEqual` öncesi), hata satırı; `undo` sonrası redo yığını artığı belgelenir | birim `bind-model.test.js` (`config.project.maxConnections` küçük store) |
| **K9** Perf: 100 bağlantı (hepsi `gain` ≠ 1, bir kısmı renk) evaluate p95 ≤ `config.signals.budgetMs` (0,5 ms); bridge `updateMs` e2e'de aşılmaz | birim `perf-core.test.js` (mevcut test genişler, gain ekle); e2e `signals.spec` mevcut `budgetMs` denetimi |
| **K10** Kazanç etkisi sahnede: ses bas ≈ 0,3 fikstürü, aralık [0,1], gain 1 vs 2: çözülmüş değer oranı 2,0 ± 0,05 (kırpma altında); menüde Kazanç alanı `fill 2` → `setMap` `gain:2` hemen, çözülmüş değer değişir ≤ 2 kare; Kazanç 0,1 ve 9 → hata satırı, store aynı | e2e `signals.spec` E45 yeni adım (`st.test.resolved`); `ui.spec` E62 hata adımı |
| **K11** Özet: bağlı kutuda `.st-bind-desc` kazanç 2 → metin `×2` ile başlar; 0,5 → `×0,5`; 1 → "×" yok, hepsi varsayılansa "tam aralık"; sayı ve renk bağında ikisinde de | birim `describeMap`; e2e E62 (`.st-bind-desc`) |
| **K12** Canlı kip değişmedi: Canlı'dayken `.st-bindmenu` DOM'da görünür değil ve `+ Bağla` tıklanamaz; menü açıkken Canlı'ya girilirse görünmez ve store değişmez (ADR d) | e2e E62 adımı (ya da `signals`/`ui` Canlı adımına ek) |
| **K13** Yerleşim/erişilebilirlik: Inspector 300 px (dock en dar) ve 538 px'te menü yatay taşma yok (`scrollWidth ≤ clientWidth`); Kazanç etiketli (`getByLabel('Kazanç')`); tüm kaynak çipleri `aria-pressed` (yalnız biri `true`); Tab odak tuzağı korunur; Esc ve Enter menüyü kapatır, değişiklik **kalır** | e2e E62; ekran görüntüsü (görsel beğeni kullanıcı kontrolü) |
| **K14** Değişmezler: yüz koruma, saf siyah, çevrimdışı, FPS 60 (headless) etkilenmedi; `core/` içinde DOM/three yok (yeni `actions.js` `ui/` altında, DOM'suz) | mevcut `structure.test.js` + `signals.spec`/`ui.spec` FPS ölçümü (mevcut) |

**Bütçe (ADR-0031):** birim 888 → ≈ 905-910 (mevcut dosyalara); e2e Chromium sayı **45 sabit** (yeni spec yok, `ui.spec` E62 ve `signals.spec` E45 genişler); Electron e2e **koşmaz** (`electron/` değişmedi). Koşu: önce birim `test:q` tam bir kez, sonra yalnız `ui.spec` + `signals.spec` (`test:e2e:q`); tam e2e paketi kapı sonunda **bir** kez.

## ADR-0040 §Doğrulanacaklar nasıl doğrulanır
- **(a) `coalesceKey` tek adım:** kod okuması geçti (`history.record` yalnız `key === lastKey`). Kanıt: K6 birimi, gerçek store'da 5 art arda `commitMap` → `store.history.undo` +1, sonra tek `undo` hepsini geri alır; farklı alan araya girince +1 daha. Dikkat: `lastKey` `dispatch` dışı her şeyde değil yalnız undo/redo'da sıfırlanır, yani menüde araya başka bir panelden başka komut girerse zaten ayrılır (istenen).
- **(b) remove+add ara karesi:** `dispatch` eşzamanlıdır, Inspector `sync` iki çağrıda da çalışır (ara durum bir kez DOM'a yazılır, aynı görev içinde tekrar yazılır) → tarayıcı boyamaz; değerlendirici render döngüsünde çalıştığından ara durumu görmez. Kanıt: e2e, kaynak değişimi sırasında `requestAnimationFrame` örnekleyici: hiçbir karede satırda `+ Bağla` düğmesi ve `resolved[param] === taban` (bağsız) **yok**, `unbindFrames` mantığıyla (≥ 30 kare izleme). Birimde: `store.subscribe` ara durumu **görür** (belgelenir, kabul). Yan etki: yeni kimlik → yumuşatma durumu sıfırlanır, çıkış `primed:false` ile ilk örneği doğrudan alır (kaynak değişiminde kısa sıçrama normal; ADR-0019 yumuşatma kuralı). Dosya otomatik kaydı `fileDelayMs` debounce'lu, ara durumu yazmaz (`file-autosave.test.js` zaten sınıyor). Titreme görülürse yedek: B1 (`connection.setFrom`) için **yeni ADR** (bu fazda yapılmaz).
- **(c) Perf:** K9 (birim p95) + e2e `bridge.stats().updateMs` bütçesi. Ek maliyet bir çarpma + `clamp`.
- **(d) Canlı kip:** K12 (e2e): menü kodu değişmez, dock gizli olduğu için erişilemez; kural değişmez, yalnız teyit.

## Kütüphane adayları (ADR-0012)
Yeni kütüphane **gerekmiyor**: kazanç tek çarpma, menü mevcut `el()`/Grafit bileşenleri, geri al birleştirme mevcut `history`. `lab/` denemesi ve `lib-scout` görevi yok.

## Tasarım (ADR-0011)
Yeni ekran yok. Seçilmiş **Sahne A "menüden seç"** (`docs/design/README.md` satır 9) diyaloğu genişler: Kazanç satırı, düzenleme kipinde kaynak çipleri, düğmeler Kapat + Bağı kaldır (ADR-0040 §4). `/tasarim` turu yok (Emre kararı). Görsel beğeni kullanıcı kontrolüne.

## Riskler
- **`remove`+`add` sonrası redo artığı** (add reddedilirse `undo` redo yığınına `remove` girdisini bırakır; ⇧⌘Z bağı siler): ret yalnız `maxConnections`/yarış gibi nadir yolda. Önlem: `switchSource` önce `candidateSources` ile ön doğrulama yapar (pre-check), `undo` yalnız ön doğrulamadan kaçan durumda. Kabul edilemezse `history`'ye `dropRedo()` eklemek ayrı karar.
- **Kimlik değişimi:** Inspector imzası, e2e ve başka kodlar bağ kimliğine tutunmamalı. `row.conn` her sync'te `connectionFor` ile bulunur (hedef+parametre), tehlike düşük; `grep` ile T4'te teyit.
- **`input` olayı yağmuru:** yazarken her geçerli tuşta `setMap` (patch yoksa boş işlem). Kayıt `coalesceKey` ile tek adım; otomatik kayıt debounce'lu; sorun yok.
- **Menü `refresh` ve `dispatching`:** kendi `send()` bildirimini atlıyor; `switchSource` içinde `editId` ara durumda var olmayan kimliğe bakıp `gone` kapatmasın diye `editId` **iki komuttan sonra** güncellenir (T4 dikkati; K7 e2e kapsıyor).
- **Alan hata durumu:** geçersiz alan yazıldı sanılmasın: `aria-invalid` + hata satırı, store değişmez; kapatınca form kalkar, store'daki son geçerli değer geçerli.
- **Kazanç + `ease-in-out` birlikte:** t kırpılınca yüksek kazançta eğri tavanda yatay; beklenen, "×N" özeti uyarır.
- **Kayıtlı dosya yazma:** `gain` `canonicalConnection`'a eklenmezse sessiz kayıp; K4 sabitler.

## Kullanıcı kontrolü (otomatik test edilemeyen)
Gerçek mikrofon/ses ile bas → tiz geçişinin sahnede hissi ve kazancın "duyarlı" olup olmadığı; menünün göz ve parmak rahatlığı (çipe tıkla → etkisini anında gör); Grafit görünümü; macOS dışı (Windows) ertelendi (Mac öncelik kararı).
