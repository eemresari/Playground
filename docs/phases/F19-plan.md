# F19 · Nesne düzenleme: döndürme, nesneye özel efekt, kopyala/yapıştır/çoğalt

**Dal:** `faz/19-nesne-duzenleme` · **Dayanak:** ADR-0029 (Düzenle görünümü, `edit`; döndürme tutamacı "Sonra" idi, ek not yeter, yeni ADR yok),
ADR-0030 (fx), **ADR-0042 (Önerildi: fx hedefi + efekt katmanı)**, **ADR-0043 (Önerildi: pano + `nodes.paste`)**, ADR-0017 (komut/geri al), ADR-0040 (bağ + `coalesceKey` emsali),
ADR-0031 (test bütçesi), ADR-0026 (Emre'nin açık isteği, çekirdek dışı), ADR-0011/0035 (Grafit; yeni ekran yok), ADR-0006 (yüz koruma, siyah zemin).
**Dört alt kapı** (≈ 8,5 saat; her biri ≤ 2,5 saat, arada `/clear`, her kapı sonunda `npm run paketle` + sürüm): **F19a** serbest döndürme (v0.33.0, ADR gerekmez, hemen başlar) ·
**F19b1** fx hedefi: model + render (v0.34.0, **bloklu: ADR-0042 Kabul**) · **F19b2** fx hedefi: sürükle-bırak + Inspector (v0.35.0, bloklu: ADR-0042) ·
**F19c** kopyala/yapıştır/çoğalt (v0.36.0, **bloklu: ADR-0043 Kabul**; fx `targets` eşlemesi F19b1'e dayanır). Sıra a → b1 → b2 → c.
Emre cevapları (2026-12-13): döndürme İKİSİ DE (2B düzlem + önizleme tutamacı; model ayrıca X/Y/Z); fx "tüm çıktı" ya da bir/birkaç nesne, nesne üstüne bırakılabilir;
kopyalamada sinyal bağları da gelir, dizi çoğaltma yok.

## Doğrulanan kod gerçekleri
- `edit` (manifest) on dört nesnede var; `edit.rotation` yalnız shape, line, image, video, text, audioViz'de dolu. `rotation: null` olanlar: model, parcacikAlani, suru, sivi, reaksiyonDifuzyon,
  sesBulutu, lissajous, spektrogram (`operators/<id>/index.js`). Aralık kalıbı `rotation: { min: -180, max: 180, step: 1 }` + `unit: '°'`, `bindable: true` (shape `config.js`).
- Düzenle modeli döndürmeyi zaten biliyor: `ui/edit/edit-model.js` `nodeCorners(center, bounds, rotRad)`, `hitTest` (rot), `resizePatch` (start.rot); `edit-controller.js` `editItem` `edit.rotation` parametresini
  derece → radyan okur. **Eksik olan:** tutamaç, `rotatePatch`, `startRotate` oturumu. Konvansiyon: pozitif derece = saat yönünün tersi (shape `mesh.rotation.z = rotation * DEG`).
- Sürükleme kalıbı: `dispatch({ type: 'node.setParams', ... }, { coalesceKey: 'edit:<düğüm>:<oturum>' })`, bağlı (sinyalli) parametre `lockedKeys` ile yazılmaz, tutamaç `.vp-edit-handle[data-handle]`.
- `model` operatörü `rotX`, `rotY` (derece), `spin` taşır, kök grup yapısı `root > rot > fit > holder`; Z dönüşü yok. Sim nesneleri (suru, sivi, reaksiyonDifuzyon, parcacikAlani) beden/el etkileşimini dünya koordinatında yapar.
- fx: `core/render/fx.js` `createFx({ config, program })` zinciri (ping-pong, `fxProtect`, `clamp`, `feedback` fbRT); `bridge.js` `pushFx` her `object`'i `scene.add(group)` ile tek sahneye ekler (satır ~245), fx sahneye eklenmez;
  `index.js` `drawProgram`: program → postfx (beden varken) → fx → desen → güvenlik. `config.fx.maxActive = 6`. Beden efektleri (gommage, hologram, cyberScan, silhouetteGlow, neonGlitch) `fromLegacyEffect`, "yalnız ışık verir (nesne yok)", gövde quad'ında toplanır.
- Graph: düğüm `strictObject`, `params` yalnız bool/string/number; `node.remove` kural 10 ile başvuruları temizler; store'da toplu komut yok. `kind`'lar `object|signal|operator|fx`.
- UI: sağ tık menüsü **hiç yok** (`contextmenu` dinleyicisi yok); açılır menü bileşeni `.app-menu` (layout-menu/audio-menu). Kısayol tablosu `ui/shortcuts.js` (`MENU_SHORTCUTS` = Electron menüsünün sahibi olduğu kısayollar). Electron menüsü `edit` altında yerel `Kopyala/Yapıştır` rolleri, geri al/yinele özel öğe + `editableFocusScript` (R7).
- Seçim tek düğümdür (`ui/selection.js`); çoklu seçim yok. Kütüphane kartı `dragstart` MIME'a operatör kimliğini yazar (`ui/panels/library.js`); bırakma `ui/dnd.js` `createDropRouter` + `locate` (dünya noktası).
- Proje açma/yeni proje aynı renderer'da `store.load` (sayfa yenilenmez), varlık baytları kullanıcı düzeyinde depoda (`electron/config.js` `varliklar`).

## Kararlar (mimar; ADR'lerde olmayan ayrıntı)
1. **Döndürme tutamacı:** seçili nesnenin döndürülmüş kutusunun üst kenar ortasından, döndürülmüş "yukarı" ekseninde `ui.edit.rotateHandleOffsetPx` (24) dışarıda dairesel tutamaç + kutuya ince bağ çizgisi (SVG, yalnız önizleme DOM'u; ADR-0029 §2).
   Sürüklemede açı = `atan2(imleç − merkez)`; oturum başı farkı mevcut dereceye eklenir (zıplama yok), aralığa `[-180,180]` sarılır; **Shift = `ui.edit.rotateSnapDeg` (15°) katına yuvarla**. Aynı `coalesceKey` ile tek geri al adımı; bağlı parametrede tutamaç gizli. Çift tık tutamaca: 0°'ye sıfırla (tek komut).
   Yalnız `edit.rotation` dolu ve parametre bağlı değilken görünür.
2. **Eksik `rotation` (8 nesne):** her operatör kendi kök nesnesini (konum pivotu (x,y)) `rotation.z` ile döndürür; parametre adı **`rotation`** (derece, `-180..180`, varsayılan 0, `bindable`), `edit.rotation: 'rotation'`.
   **model** ek olarak `rotZ` DEĞİL: 2B düzlem `rotation` (Z ekseni = ekran düzlemi) + mevcut `rotX`/`rotY` = **X/Y/Z üç eksen** (Inspector grubunda "Dönüş X / Y / Z (düzlem)" sırası; Euler sırası mevcut `rotX/rotY` ile tutarlı, doğrulanacak).
   Varsayılan 0 → eski projeler ve baseline'lar bayt aynı. **Sim nesnelerinde (suru, sivi, reaksiyonDifuzyon, parcacikAlani) döndürme yalnız ÇİZİMİ döndürür; beden/el etkileşim koordinatı dönmez** (kabul, Inspector açıklaması "etkileşim ekran eksenindedir"); bkz. Açık sorular.
3. **F19b1 katman kurulumu:** `core/graph/fxTargets.js` (saf: `targetable`, `checkFxTargets`, `layerKey`, `planFxLayers(state, registry, caps)`) komutlar ve render planlayıcısı tarafından paylaşılır; `core/render/fxLayers.js` GPU yüzü
   (katman sahnesi + katman hedefi + `createFx` örneği + toplamsal bileşim quad'ı); `createFx`'e isteğe bağlı `pool` (paylaşımlı ping-pong) eklenir, `program` katman hedefini besler. `bridge.js` hedefli nesne gruplarını katman sahnesine taşır, plan değişince geri alır.
4. **F19b2 bırakma:** kütüphane fx kartı `dragstart`'ta ikinci MIME türü `application/x-studio-fx` yazar (dragover'da yalnız türler okunur); `ui/fx-target-model.js` (saf): `resolveFxDrop(state, registry, hitId)` → `{ targets, joined, rejected }`; Düzenle vurgusu `edit-layer` çerçevesi (`.vp-edit-drop-target`).
5. **F19c:** `core/graph/clipboard.js` saf (`copyNodes`, `planPaste`), komut `nodes.paste`; pano belleği `ui/app` tarafında (modül düzeyi `let`, `store.load` ile bozulmaz); `ui/context-menu.js` `.app-menu` bileşeninin imleç konumunda açılan örneği; Electron menüsü Kopyala/Yapıştır/Çoğalt özel öğeleri (R7 kalıbı).
6. **Sıra bağımlılığı:** F19c'nin fx `targets` yeniden eşlemesi F19b1'den sonra; F19b1/b2 başlamadan ADR-0042, F19c başlamadan ADR-0043 `Kabul` olmalı. F19a bağımsız, bu yüzden önce.

## Görevler (her biri ≤ 40 araç çağrısı)
### F19a: serbest döndürme (v0.33.0 · ADR gerekmez · Electron'a dokunmaz)
| # | Görev | Agent | Dosyalar | Sıra |
|---|---|---|---|---|
| A1 | Saf döndürme: `rotatePatch(entry, start, pointWorld, { shift, locked, spec })` (açı farkı, 15° adım, sarma, bağlı → `null`), `rotateHandlePoint(center, bounds, rot, offsetWorld)` + `config.ui.edit.{rotateHandlePx, rotateHandleOffsetPx, rotateSnapDeg}` | studio-dev | `src/ui/edit/edit-model.js`, `edit-geometry.js`, `src/config.js` | ilk |
| A2 | Tutamaç + oturum: `edit-layer.js` döndürme tutamacı (SVG daire + bağ), `edit-controller.js` `startRotate` (pointer, Shift, `coalesceKey`, çift tık sıfırla, Esc yok), CSS `.vp-edit-rotate` Grafit belirteçleri | studio-dev (mantık), designer (CSS ≈ 15 satır) | `src/ui/edit/edit-layer.js`, `edit-controller.js`, `src/ui/styles/preview.css` | A1'den sonra |
| A3 | `rotation` + `edit.rotation` ekle: **lissajous, spektrogram, sesBulutu** (CPU/GPU geometri kökü) ve **model** (düzlem döndürmesi, Inspector Dönüş X/Y/Z sırası, `bounds()` döndürmeden önce) | operator-author | `src/operators/{lissajous,spektrogram,sesBulutu,model}/{index,config}.js` | A1'den bağımsız, A2 ile paralel |
| A4 | `rotation` ekle: **parcacikAlani, suru, sivi, reaksiyonDifuzyon** (önce `lab/sim` ile kök grubu döndürmenin instanced/compute çizimi bozmadığını doğrula; yalnız çizim döner, etkileşim eksenel; Inspector açıklaması) | operator-author | `src/operators/{parcacikAlani,suru,sivi,reaksiyonDifuzyon}/{index,config}.js`, `lab/sim` | A3'ten sonra (aynı agent) |
| A5 | Birim: `rotatePatch`/`rotateHandlePoint` (K1-K3), controller oturumu (K4), 14 nesnede `edit.rotation` dolu + varsayılan 0 bayt-aynı (K5-K6), `operators-contract` parametrik testine "edit.rotation anahtarı params'ta number" | test-engineer | `test/unit/ui/edit-model.test.js`, `edit-controller.test.js`, `test/unit/operators-contract.test.js`, `test/unit/core/project-core.test.js` | A1-A4'ten sonra |
| A6 | e2e: `edit.spec` içine mevcut testlere adım (K7-K8), `graph-render.spec`/`objects.spec` baseline'ı aynen yeşil (K9) | e2e-verifier | `test/e2e/edit.spec.js` (yeni dosya yok) | A5'ten sonra |
| A7 | Belgeler: ADR-0029 Sonuçlar'a "döndürme tutamacı uygulandı (F19a)" notu, `operators/README.md` `edit.rotation` satırı, ROADMAP işaretleri | ana oturum (küçük) | `docs/decisions/0029-*.md`, `src/operators/README.md`, `docs/ROADMAP.md` | son |

### F19b1: fx hedefi, model + render (v0.34.0 · **bloklu: ADR-0042 Kabul** · Electron'a dokunmaz)
| # | Görev | Agent | Dosyalar | Sıra |
|---|---|---|---|---|
| E1 | **Lab doğrulaması** (ADR-0042 "Doğrulanacaklar" a-d): (a) toplamsal bileşim quad'ı `program.target`'ı silmeden çizer mi (`pattern.js` yöntemi), (b) `createFx` katman hedefi + paylaşımlı ara hedef çiftiyle, (c) `Group`'u sahneler arası taşıma sürü/sıvı/rd/model'i bozmuyor mu, (d) 1080p+4K kare süresi/bellek, 3 katman × 2 halka. Sonuç `lab/fx/SONUC-F19.md` kısa not; `maxLayers`/`maxLayerRings` önerisi | operator-author (lab) | `lab/fx/*`, `lab/sim/*` | ilk (kapı: sonuç olumsuzsa ADR-0042 güncellenir, kod başlamaz) |
| E2 | Graph modeli: `targets` alanı (şema, `node.setTargets`, `node.add.targets`, `node.remove` temizliği, kurallar `fx-target-{unknown,kind,body,overlap}`), `fxTargets.js` saf modül, `bodyLight` manifest alanı (`types.js`, `validate.js`, `_legacy/bridge.js`), `config.fx.{maxLayers,maxLayerRings,maxTargets}` | studio-dev | `src/core/graph/{schema,commands,rules,model,spec,fxTargets}.js`, `src/operators/{types,validate}.js`, `src/operators/_legacy/bridge.js`, `src/config.js` | E1'den sonra |
| E3 | Render: `fxLayers.js` (katman sahnesi/hedefi, `createFx` örneği, toplamsal bileşim), `fx.js` `pool` seçeneği, `bridge.js` grup taşıma + `fxLayers` alıcısı + `stats().layers`, `index.js` sıra (tabanın ardından katmanlar, postfx öncesi), test kancası | studio-dev | `src/core/render/{fxLayers,fx,bridge,index}.js`, `src/testHooks.js` | E2'den sonra |
| E4 | Birim: şema/komut kuralları + `planFxLayers` (aynı küme tek katman, örtüşme reddi, tavan, atıl `[]`, devre dışı fx katman kurmaz) (K10-K14), bridge grup taşıma + geri dönüş (K15), `createFx` havuz (K16), mevcut fx siyah-girdi parametrik testi hedefli kipte (K17) | test-engineer | `test/unit/core/graph-core.test.js`, `test/unit/render/fx-bridge.test.js`, `fx-chain.test.js`, yeni `test/unit/core/fx-targets.test.js` (saf yeni modül, ADR-0031 §4 istisnası) | E3'ten sonra |
| E5 | e2e: `fx.spec` adımı (hedefli piksel K18-K19, tavan K20), `black.spec`/`face.spec` adımı (hedefli katmanla yüz kısması + saf siyah K21) | e2e-verifier | `test/e2e/fx.spec.js`, `black.spec.js`, `face.spec.js` | E4'ten sonra |
| E6 | Belgeler: ARCHITECTURE çizim düzeni (katman adımı), `operators/README.md` fx bölümü (`bodyLight`, hedefli kip), ADR-0030 Sonuçlar'a ADR-0042 göndermesi | ana oturum | `docs/ARCHITECTURE.md`, `src/operators/README.md`, `docs/decisions/0030-*.md` | son |

### F19b2: fx hedefi, sürükle-bırak + Inspector (v0.35.0 · **bloklu: ADR-0042 Kabul + F19b1** · Electron'a dokunmaz)
| # | Görev | Agent | Dosyalar | Sıra |
|---|---|---|---|---|
| D1 | Saf `ui/fx-target-model.js` (`targetableNodes`, `resolveFxDrop`, `targetLabel`, hedef listesi durumu: pasif/çakışan/seçili) + `outliner-model.js` fx satırı hedef metni ("Tüm çıktı" / "Daire, Metin" / "Hedef yok") | studio-dev | `src/ui/fx-target-model.js` (yeni), `src/ui/outliner-model.js` | ilk |
| D2 | Bırakma yolu: kütüphane fx MIME işareti (`library.js`, `dnd-model.js`), Düzenle'de bırakma → `hitTest` → `node.add { targets }` (`dnd.js` `placeParams`/`targetAt`), `edit-layer` hedef vurgusu `.vp-edit-drop-target`, Sahne listesi nesne satırına bırakma (`scene.js`), reddedilen (bodyLight) için durum iletisi | studio-dev | `src/ui/dnd.js`, `dnd-model.js`, `src/ui/panels/{library,scene,viewport}.js`, `src/ui/edit/{edit-layer,edit-controller}.js` | D1'den sonra |
| D3 | Inspector fx "Hedef" bölümü (Tüm çıktı / Seçili nesneler + onay listesi + çakışma ipucu + "Hedef yok" uyarısı + "Tüm çıktıya uygula") ve CSS (mevcut grup başlığı + onay kutusu bileşenleri) | studio-dev (mantık), designer (CSS ≈ 20 satır) | `src/ui/panels/inspector.js`, `src/ui/styles/inspector.css` | D1'den sonra, D2 ile paralel |
| D4 | Birim: `resolveFxDrop` (nesne/boş/katmana katılma/bodyLight reddi), `targetLabel`, outliner satırı (K22-K25) | test-engineer | `test/unit/ui/dnd-router.test.js`, `fx-outliner.test.js`, `outliner-model.test.js`, yeni `test/unit/ui/fx-target-model.test.js` | D1-D3'ten sonra |
| D5 | e2e: `dnd.spec`/`edit.spec` adımı (önizlemede nesne üstüne bırak → `targets`, boşa bırak → yok; Sahne satırı; Inspector işareti → `node.setTargets`; tek ⌘Z) (K26-K28) | e2e-verifier | `test/e2e/dnd.spec.js`, `edit.spec.js`, `fx.spec.js` | D4'ten sonra |

### F19c: kopyala / yapıştır / çoğalt (v0.36.0 · **bloklu: ADR-0043 Kabul** · Electron'a dokunur → Electron e2e hedefli)
| # | Görev | Agent | Dosyalar | Sıra |
|---|---|---|---|---|
| C1 | Saf `core/graph/clipboard.js` (`copyNodes`, `planPaste`: yeniden eşleme, bağ kuralları, `single`, `maxNodes`, `node` param, fx `targets`, ofset) + `config.clipboard`, `ui.edit.pasteOffset` | studio-dev | `src/core/graph/clipboard.js` (yeni), `src/config.js` | ilk |
| C2 | Komut `nodes.paste` (atomik tarif, künye kaydı, bağ ekleme, tek geri al) + `COMMAND_TYPES`/şema | studio-dev | `src/core/graph/{commands,rules,model}.js` | C1'den sonra |
| C3 | Arayüz bağlama: komutlar `copySelection/pasteClipboard/duplicateSelection` (app/main), kısayollar (`shortcuts.js`, `MENU_SHORTCUTS`, düzenlenebilir alanda yerel), seçimi kopyaya taşı, durum iletisi ("N bağ atlandı") | studio-dev | `src/ui/{shortcuts,app}.js`, `src/main.js`, `src/ui/selection.js` (gerekirse) | C2'den sonra |
| C4 | Sağ tık menüsü `ui/context-menu.js` (`role=menu`, `.app-menu` deseni; Kopyala, Yapıştır, Çoğalt; Sahne satırı + Düzenle önizlemesi nesne üstü; Esc/dış tık/odak kaybı kapatır) + CSS | studio-dev (mantık), designer (CSS) | `src/ui/context-menu.js` (yeni), `src/ui/panels/scene.js`, `src/ui/edit/edit-controller.js`, `src/ui/styles/components.css` | C3'ten sonra |
| C5 | Electron: menü `Kopyala/Yapıştır` özel öğe (R7 kalıbı: odak düzenlenebilirse yerel), yeni `Çoğalt` ⌘D, `studioApi` girdileri | studio-dev | `electron/main.js`, `electron/config.js` | C3'ten sonra, C4 ile paralel |
| C6 | Birim: pano/`planPaste` (K29-K35), `nodes.paste` komutu (atomiklik, geri al/yinele, `maxNodes` tümüyle reddi) (K36), kısayol eşlemesi + `MENU_SHORTCUTS` (K37) | test-engineer | yeni `test/unit/core/clipboard.test.js` (yeni saf modül), `graph-core.test.js`, `test/unit/ui/shortcuts.test.js` | C1-C3'ten sonra |
| C7 | e2e: Chromium `ui.spec`/`edit.spec` adımı (⌘C/⌘V/⌘D, sağ tık, tek ⌘Z, sinyal bağı kopyası, projeler arası pano) (K38-K40); Electron `ui.spec` tek adım (menü öğeleri ve ⌘D accelerator, K41) | e2e-verifier | `test/e2e/{ui,edit}.spec.js`, `test/e2e/electron/ui.spec.js` | C4-C6'dan sonra |
| C8 | Belgeler: kısayol listesi (`ui/shortcuts.js` başlığı, README/yardım), ARCHITECTURE komut listesi | ana oturum | `docs/ARCHITECTURE.md`, `docs/decisions/0017-*.md` Sonuçlar notu | son |

## Kabul kriterleri ve testler
Bütçe (ADR-0031): birim ≈ mevcut (≈ 1030 çalışma anı sayısı; +≈ 80 vaka, çoğu mevcut dosyalara, 3 yeni saf modül dosyası), Chromium e2e ≤ 45 (yeni spec YOK, mevcut testlere adım), Electron ≤ 12 (şu an 5; yalnız F19c +1 adım).

**F19a**
- K1 `rotatePatch`: imleç merkezin sağında/üstünde/solunda → derece farkı ±0,01°; `[-180,180]` sarma (181 → -179); Shift ile 15° katı; bağlı parametre → `null`. (`edit-model.test.js`)
- K2 `rotateHandlePoint`: döndürülmüş kutunun üst kenar ortasından 24 px dışarıda (rot 0, 90°, 45° ±1e-6). (`edit-model.test.js`)
- K3 tutamaç yalnız `edit.rotation` dolu ve parametre bağlı değilken var. (`edit-controller.test.js`)
- K4 sürükleme = tek geri al adımı (aynı `coalesceKey`), kare başına en çok 1 `node.setParams`; Shift'te adım 15°; çift tık → 0°. (`edit-controller.test.js`)
- K5 14 `edit` nesnesinin hepsinde `edit.rotation` dolu ve params'ta `number` `rotation` var, aralık `-180..180`, varsayılan 0; model `rotX/rotY/rotation` üç eksen. (`operators-contract.test.js` parametrik)
- K6 varsayılanda eski proje dosyası yükle-kaydet bayt aynı (`version` artmaz). (`project-core.test.js`)
- K7 e2e: Düzenle'de model/sesBulutu nesnesi seçili, tutamaç sürüklenir → `rotation` ≠ 0, Shift ile 15° katı; Inspector değeri eşleşir; tek ⌘Z geri alır. (`edit.spec`)
- K8 e2e piksel: shape `rotation=90` ve sim dışı bir yeni nesne (spektrogram, test sesiyle) çizim kutusu en/boy yer değiştirir (±%2, ölçüm yöntemi doğrulanacak: Box3 ya da piksel sınır kutusu). (`edit.spec`)
- K9 `rotation` varsayılan (0) iken `graph-render`/`objects` baseline'ları ve yüz koruma/siyah zemin testleri değişmeden yeşil. (mevcut spec'ler)

**F19b1**
- K10 şema: `targets` yalnız `fx`'te, tekrarsız, ≤ 16, var olan `object`, bodyLight değil, kendisi değil; hata kodları `fx-target-{unknown,kind,body,overlap}`. (`graph-core.test.js`)
- K11 örtüşme: eşit küme geçer, kesişen eşit-olmayan küme reddedilir; `node.setTargets null` alanı kaldırır; eski dosya (alan yok) bayt aynı, `version` artmaz. (`graph-core.test.js`, `project-core.test.js`)
- K12 `node.remove` hedefi tüm fx'lerin `targets`'ından aynı adımda çıkarır; boşalan `[]` olur ve **tüm çıktıya dönmez**; tek ⌘Z hepsini geri getirir. (`graph-core.test.js`)
- K13 `planFxLayers`: aynı küme tek katman (sıra `state.order`), katman sırası ilk fx indeksine göre, devre dışı/`mix=0`/gate kapalı fx katman kurmaz (nesneler tabanda), `maxLayers=3` ve `maxLayerRings=6` aşımı atlanır + `skipped`. (`fx-targets.test.js`)
- K14 `[]` atıl fx hiç katman/halka üretmez; tüm-çıktı fx'ler `maxActive`'te ayrı sayılır. (`fx-targets.test.js`)
- K15 bridge: hedefli nesnenin grubu katman sahnesindedir, plan kalkınca (fx silinir/devre dışı) taban sahneye döner; nesne `visible/renderOrder` korunur. (`fx-bridge.test.js`)
- K16 `createFx({ program: katman, pool })`: iki katman tek ara hedef çiftini paylaşır (stats: ara hedef sayısı 2, katman başına +1); hedefli fx yokken katman/hedef nesnesi hiç oluşmaz (K184 emsali: `stats()` null). (`fx-chain.test.js`)
- K17 siyah-girdi kanıtı (ADR-0031 dokunulmaz): tümüyle siyah girdi + hedefli katman → her fx sınıfında (zero/halo/lifts), varsayılan ve uç parametrelerde çıktı tümüyle `(0,0,0)`. (mevcut fx siyah parametrik testi hedefli kipe de koşar)
- K18 e2e piksel: iki shape (A sol, B sağ), A'ya hedefli `pikselFx`/`rgbKaydirFx`: B bölgesi fx'siz referansla bayt aynı (fark 0), A bölgesi farklı. (`fx.spec`)
- K19 e2e: aynı fx tüm çıktıya alınınca (hedef kaldırılınca) B de değişir; hedefli → tüm çıktı geçişi tek ⌘Z ile geri döner. (`fx.spec`)
- K20 e2e: 4 farklı hedef kümeli fx → `stats().layers` ≤ 3, `skipped` ≥ 1, atlanan katmanın nesnesi çizilmeye devam eder. (`fx.spec`)
- K21 e2e güvenlik: hedefli katman varken yüz elipsi içinde piksel kısılır (mevcut dim eşiği), tümüyle siyah sahnede (hedefli bloom dahil) çıktı `(0,0,0)`, karartma çalışır. (`face.spec`, `black.spec`)
- K22 (ölçüm, otomatik değil, rapora yazılır) lab E1: katman başına bellek ≈ 16 MB (1080p), kare süresi artışı; `maxLayers` kesinleşir.

**F19b2**
- K23 `resolveFxDrop`: nesne üstü → `targets:[id]`; boş → `null`; nesne bir katmandaysa → katmanın kümesi + `joined:true`; bodyLight/hedeflenemez → `rejected`. (`fx-target-model.test.js`, `dnd-router.test.js`)
- K24 `targetLabel`: "Tüm çıktı", "A", "A, B", "A +3", `[]` → "Hedef yok" (uyarı). (`fx-target-model.test.js`, `fx-outliner.test.js`)
- K25 Inspector hedef listesi: yalnız hedeflenebilir nesneler, çakışanlar pasif + ipucu, sıra graph sırası. (`fx-target-model.test.js`)
- K26 e2e: Düzenle'de nesne üstüne bırakılan fx kartı → fx düğümü `targets=[nesne]`, tek ⌘Z kaldırır; boş alana bırakma → `targets` yok; dragover'da nesne çerçevesi vurgusu (`.vp-edit-drop-target`) sürükleme bitince kalkar. (`dnd.spec`/`edit.spec`)
- K27 e2e: Sahne listesi nesne satırına bırakma aynı; fx bölümüne bırakma tüm çıktı; beden efekti satırına bırakma reddedilir (düğüm eklenmez, ileti görünür). (`dnd.spec`)
- K28 e2e: Inspector'da hedef işaretleme → `node.setTargets` ve çıktı pikseli değişir; klavyeyle (Space) işaretlenebilir (erişilebilirlik). (`fx.spec`)

**F19c**
- K29 `copyNodes`: düz JSON, `structuredClone` eşit, kaynak kimlikleri yok, ≤ 64 düğüm. (`clipboard.test.js`)
- K30 `planPaste`: yeni benzersiz kimlik, ad `Ad kopya` / `Ad kopya 2`, `enabled` korunur. (`clipboard.test.js`)
- K31 sinyal bağı: kopyanın gelen bağı **aynı kaynağa** kurulur, `map` (kazanç dahil) aynen, bağ kimliği yeni; kaynak da kopya kümesindeyse yeni kaynağa; giden bağ kopyalanmaz; döngü reddi; kaynak yoksa atlanır + sayaç. (`clipboard.test.js`)
- K32 ofset: `edit.pos` anahtarlarına `pasteOffset` × n, aralığa kırpılır, bağlı parametreye yazılmaz; `edit`'siz nesne ofsetsiz. (`clipboard.test.js`)
- K33 `single` (palet) hedefte varsa atlanır, diğerleri eklenir; `maxNodes` aşımı → tüm komut reddi, durum değişmez. (`graph-core.test.js`)
- K34 fx kopyası: `targets` aynı kalır / kümedeyse yeniden eşlenir / projede yoksa `[]`; `node` parametresi eşlenir. (`clipboard.test.js`)
- K35 künye: hedef projede olmayan varlık künyesi aynı komutta eklenir. (`clipboard.test.js`)
- K36 `nodes.paste` atomik: hata → durum aynı; başarı → tek geri al girdisi (düğümler + bağlar + künye), yinele aynı kimliklerle geri getirir. (`graph-core.test.js`)
- K37 kısayol: ⌘C/⌘V/⌘D (Ctrl) eşlemesi, düzenlenebilir alanda/diyalog/menü açıkken tetiklenmez, `MENU_SHORTCUTS` ile çift tetiklenme yok. (`shortcuts.test.js`)
- K38 e2e: nesne seç → ⌘D → kopya seçili, ofset uygulanmış, ad "… kopya"; tek ⌘Z kopyayı kaldırır. (`edit.spec`)
- K39 e2e: sinyale bağlı nesne ⌘C ⌘V → kopya aynı kaynağa bağlı (bağ sayısı +1), Inspector'da bağ çipi var. (`ui.spec`)
- K40 e2e: nesne kopyala → Yeni proje/Proje aç (`store.load`) → ⌘V → nesne gelir (varlık künyesiyle); sağ tık menüsü (Kopyala/Yapıştır/Çoğalt) açılır, Esc kapatır. (`ui.spec`)
- K41 Electron e2e: Düzenle menüsünde Kopyala/Yapıştır/Çoğalt öğeleri ve `CmdOrCtrl+D` accelerator, odak metin alanındayken Kopyala yerel çalışır (yalnız menü şablonu + kısayol denetimi). (`electron/ui.spec`)

Her kabul kriteri en az bir testle bağlıdır (K22 hariç: ölçüm). Test koşu bütçesi: kapı başına tam birim bir kez, sonra yalnız düşen; Chromium e2e kapı sonunda bir kez (`test:e2e:q`); Electron yalnız F19c.
Dokunulmaz testler (yüz koruma, siyah zemin, karartma, graph kalıcılığı, sinyal bağlama, operatör sözleşmesi, fx siyah-girdi, paket içeriği) her kapıda yeşil kalmalı.

## Kütüphane adayları (ADR-0012)
Yok. Gerekçe: döndürme saf matematik + mevcut SVG tutamaç altyapısı; hedefli fx three/TSL içi (mevcut `createFx` + `QuadMesh`); pano düz JSON + mevcut graph komut altyapısı. Bağlam menüsü için hazır kütüphane
bu yığına (çatısız vanilla, ADR-0015) küçük bir bileşenden pahalı. Deneme gerektiren tek şey **lab E1** (iç lab, kütüphane değil; `lab/fx`, `lab/sim`); katalog ekleme yok.

## Tasarım (ADR-0011)
Seçilmiş tasarım dili: **Grafit** (ADR-0035), çalışma alanı v3 + Sahne A (Inspector, Sahne listesi) + Kütüphane yan paneli (ADR-0038). **Yeni ekran yok.** Küçük eklemeler, mevcut bileşenlerle:
- Döndürme tutamacı: mevcut Düzenle SVG katmanı (`.vp-edit-handle` deseni), Grafit kehribar seçim rengi; ADR-0029 kapsamı.
- fx "Hedef" bölümü: Inspector'ın mevcut grup başlığı + onay kutusu/satır denetimleri; Sahne listesi fx satırında mevcut satır alt metni.
- Sürükle-bırak vurgusu: mevcut `data-drop-over` deseni + nesne çerçevesi renk vurgusu.
- **Sağ tık menüsü: ilk kez** (yeni bileşen). Mevcut `.app-menu` (düzen/ses menüsü) satır/ayırıcı/odak davranışı aynen, yalnız imleç konumunda açılır. Seçili tasarım yok; ADR-0040 §4 / F16b emsaliyle "`/tasarim` turu yok, Grafit belirteçleri" önerilir: **Emre'nin teyidi gerekli** (aşağıda açık soru 2). Teyit gelmezse C4 bloklu kalır, C1-C3 + C5 sürer (⌘C/⌘V/⌘D menüsüz çalışır).

## Riskler
- **Toplamsal bileşim** (ADR-0042 §3): hedefli ve hedefsiz nesne üst üste binerse "üstte olan örter" yerine ışık toplanır; E1'de ölçülür, kabul edilmezse ADR güncellenir (alfa bileşimi).
- **Grup taşıma** (compute/instanced nesneler) E1(c) ile sınanır; sorun çıkarsa o operatör `targetable: false` olur (manifest) ve iletiyle reddedilir.
- **Bellek**: 4K'da katman 64 MB; tavan 3 → 192 MB + ara hedefler. Ölçüm olumsuzsa `maxLayers` 2.
- **Döndürme + sim etkileşimi**: yalnız çizim döner (açık soru 1).
- **Electron kopya/yapıştır odağı**: menü öğesi odak denetimi (R7 kalıbı) F19c'de Electron e2e ile sınanır.
- **Faz büyüklüğü** ≈ 8,5 saat: alt kapılar arası `/clear`; F19b1 E1 olumsuz çıkarsa faz F19a + F19c ile bölünür, F19b ertelenir.

## Kullanıcı kontrolü (otomatik test edilemeyen)
- Önizlemede döndürme tutamacının hissi (tutamaç mesafesi, Shift adımı, imleç) ve 8 yeni nesnede döndürmenin görsel doğruluğu (özellikle sürü, sıvı, parçacık alanı).
- Hedefli efektin görsel kalitesi (bloom/bulanıklık kenarları, nesne etrafı siyah kalıyor mu) ve toplamsal bileşimin üst üste binen nesnelerde beğenilmesi.
- RTX 5070 + projektörde 2-3 katman × 2 fx ile 60 FPS ve bellek (gerçek GPU; Chromium e2e FPS ölçmez, yalnız sayaç).
- Gerçek Spotify/ses/kamera gerektirenler (sesBulutu döndürme, beden etkileşimli sim nesnelerinde döndürme sonrası el/beden isabeti).
- Sağ tık menüsünün ve ⌘D'nin Electron'da hissi (macOS native menü + sayfa kısayolu çatışması yok mu), Windows (Ctrl) şimdilik Sonra (Mac öncelik).

## Açık sorular: cevaplandı (Emre, 2026-12-13)
ADR-0042 ve ADR-0043 Kabul. 1-5 hepsi öneri gibi kabul: sim döndürmesi yalnız çizim; sağ tık menüsü `/tasarim` yok, `.app-menu` + Grafit (C4 bloklu değil); ışıklar toplanır; katmandaki nesneye bırakılan efekt katmanın tümüne; çoklu seçim Sonra.
