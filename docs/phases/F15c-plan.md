# F15c · Renk bağlama + Palet

**Dal:** `faz/15c-renk-palet` · **Dayanak:** **ADR-0037 (Önerildi; Emre kabul etmeden kod yok)**, ADR-0017 (bağlantı kuralları), ADR-0019 (eşleme), ADR-0030 (fx),
ADR-0006 (yüz koruma, saf siyah), ADR-0026 (Emre'nin açık isteğiyle öne alındı), ADR-0031 (test bütçesi), ADR-0035 (Grafit).
**Sürüm:** 0.24.0 (F15c1) → 0.25.0 (F15c2) → 0.26.0 (F15c3). Her alt kapı sonunda `npm run paketle` + sürüm etiketi. Electron'a dokunulmaz (`electron/` değişmez) → Electron e2e koşmaz.
**Alt kapılar** (her biri ≈ 2,5-3 saat; arada `/clear`, her kapıda faz raporu + DUR): **F15c1** renk bağlama (palet yok, A→B) · **F15c2** Palet düğümü + palete bağ + çekme + gezinme + Inspector · **F15c3** çıktıyı palete eşle (fx LUT).

## Doğrulanan kod gerçekleri
- Bağlantı yalnız `number` hedefe: `core/graph/rules.js:39` (`spec.type !== 'number'` → `not-bindable`), `core/signals/evaluate.js` `isNumberTarget`, `ui/bind/model.js` `isBindable`.
  Şema: `core/graph/schema.js:155-170` (`map` strictObject, `kind: literal('signal')`), `commands.js:303` bağlantıyı `kind: 'signal'` yazar.
- Eşleme zinciri `core/signals/map.js` (`normalize → smoothStep → eğri → ters → range → kırp`); çözülmüş değer store'a yazılmaz; yumuşatma durumu bağlantı referansına bağlı.
- `color` parametresi `'#rrggbb'` metni (`operators/README.md`); operatörler `setParams`'ta kendileri ayrıştırır (`material.color.set(params.color)`, `shape/index.js:67`).
  18 operatörde renk parametresi var (shape, line, text, audioViz, lissajous, sivi, suru, reaksiyonDifuzyon, sesBulutu, ditherFx, taramaFx, kenarFx, gradyanHaritaFx, …).
- Proje sürümü: `core/project/migrate.js` tablosu (1→2 var); yeni alanlar katkılı (isteğe bağlı `map.colors`, `kind` kümesi genişler, yeni operatör) → **sürüm artmaz, göç yok** (ADR-0030 §9 emsali).
- fx zinciri `core/render/fx.js` (`fxEligible`, `fxProtect`: `lifts` = `smoothstep(0, blackEps, max(rgb))`), `gradyanHaritaFx` Rec.709 Y + sRGB OETF/EOTF desenini zaten içerir; güvenlik bileşimi zincirden sonra (ADR-0030 §3, değişmez).
- E160 (`fx.spec.js`) kayıtlı tüm fx'i dolaşıp siyah girdi → `(0,0,0)` sınar: `palet` fx'i eklenince **otomatik kapsanır**.

## Kütüphane adayları (ADR-0012)
| Yetenek | Aday | Karar yolu |
|---|---|---|
| OKLab dönüşümü + gradyan örnekleme | `culori` (MIT; `oklab`, `interpolate`, `formatHex`), `colorjs.io` (MIT), `d3-interpolate` (ISC) | **T0 lab görevi** (`lab/color`): el yazması (~40 satır) vs culori; ölçüt: sonuç farkı ≤ 1/255, ağaç-sallanmış paket boyutu, 100 renk/kare ≤ 0,5 ms. Küçük ve ölçüt geçerse kütüphane; aksi halde el yazması (ADR-0037 §5 buna göre cilalanır). three 0.181'de OKLab var mı: **doğrulanacak** (`node_modules/three/src/math/ColorManagement.js`). |
| 256×1 gradyan dokusu | three `DataTexture` (zaten bağımlılık) | T17 lab spike; yedek: `gradyanHaritaFx` uniform durak deseni |
Yeni sistem kütüphanesi planlanmıyor.

## Tasarım (ADR-0011)
Yeni ekran yok. Palet Inspector'ı **mevcut Grafit bileşenleriyle** kurulur (renk satırları `controls/color.js`, `select`, `slider`; üstte ≤8 hücreli renk şeridi = mevcut `--field`/kenarlık
tokenları, ön ayar `select`'i + küçük renk önizlemesi) ve renk satırındaki bağ kutusu F14c1'in mevcut "bağlı parametre kutusu" desenidir (`--signal-*`). Yeni görsel dil yok → **`/tasarim` önerilmez**
(Emre isterse F15c2 başında bloklayıcı olarak çalıştırılır). Emre'nin 2026-12-13 kararı: giriş ekranı için `/tasarim` yok, Grafit genişletilir; aynı ilke önerilir.

## Görevler (her biri ≤ 40 araç çağrısı)
### F15c1 · Renk bağlama (palet yok)
| # | Görev | Dosyalar | Agent | Sıra |
|---|---|---|---|---|
| T0 | **Lab + denetim:** (a) OKLab el yazması vs culori karşılaştırması; (b) renk parametresi olan tüm operatörlerde `setParams` renk değişince yeniden kurulum/derleme/doku yeniden çizimi var mı (sınıflandırma tablosu: ucuz/pahalı) | `lab/color/`, (rapor) | operator-author | ilk |
| T1 | `core/signals/color.js` (saf): `hexToOklab`, `oklabToHex` (kutu dışı kırp), `lerpHex(a,b,t)`, `samplePalette(stops,t)`; `config.palette` (`maxColors 8`, `minColors 2`, `lutSize 256`, `defaultBlend '#ffffff'`) | `core/signals/color.js`, `config.js` | studio-dev | T0 (∥ T2) |
| T2 | Graph: `map.colors` (isteğe bağlı `[hex, hex]`), kural 4 `color` hedefe izin (`bindable !== false`), `range ⊂ [0,1]` ve renk hedefte `colors` zorunlu; `connection.add` varsayılanı `[taban renk, defaultBlend]`; `connection.setMap` `colors` yamalar; `model.js`/spec yorumları | `core/graph/{schema,rules,commands,spec,model}.js` | studio-dev | ∥ T1 |
| T3 | Evaluator renk dalı: renk hedefte `t = mapValue(..., {min:0,max:1})` → `lerpHex(colors, t)`; sinyal yok → taban; `isColorTarget`; bridge `needsResolve` aynı; kare bütçesi ölçümü | `core/signals/evaluate.js`, `core/render/bridge.js` (gerekirse) | studio-dev | T1, T2 |
| T4 | T0 sonucuna göre pahalı renk operatörlerini düzelt (yalnız uniform güncelle) ya da `bindable: false` yap | `operators/*/index.js` (ilgili) | operator-author | T0 (∥ T3) |
| T5 | UI: renk satırında "Bağla" (sayıyla aynı menü: `isBindable` renge genişler), bağlı renk kutusu (kaynak çipi + A/B renk seçici + aralık dilimi `range` + yumuşatma/eğri/ters aynı kontroller), renk önizleme şeridi (A→B) | `ui/bind/{model,menu}.js`, `ui/panels/inspector.js`, `ui/controls/color.js`, `ui/styles/*` | studio-dev (+ designer CSS) | T2, T3 |
| T6 | Birim testleri | `test/unit/{signal,core,ui}/` | test-engineer | T1-T5 |
| T7 | e2e adımı (aşağıda) | `test/e2e/signals.spec.js`, `ui.spec.js` | e2e-verifier | T6 |
| T8 | İnceleme (`reviewer`), ≤3 düzeltme turu, `npm run paketle`, 0.24.0, ROADMAP, faz raporu → **DUR** | ana oturum | ana | T7 |

### F15c2 · Palet düğümü + palete bağ
| # | Görev | Dosyalar | Agent | Sıra |
|---|---|---|---|---|
| T9 | Manifest `single: true` + kural `single-instance` (komut + dosya yükleme); `validateManifest`; Kütüphane kartı aynı karttan ikincisini reddeder (ipucu) | `operators/{types,validate,registry}.js`, `core/graph/rules.js`, `ui/panels/library.js`, `ui/ekle-layer.js` | studio-dev | ilk |
| T10 | Operatör `palet` (`kind:'fx'`, `single`, `fx:{black:'lifts', gate:'eslestir'}`, params `count`, `c1..c8`, `eslestir` (kapalı), ön ayar listesi `config.js`, thumb.svg). `build` bu kapıda **kimlik** (çıktı eşleme F15c3) | `operators/palet/{index,config}.js`, `thumb.svg` | operator-author | T9 |
| T11 | `kind: 'palette'` bağlantı: şema iki türe (`map` yalnız `signal`), kural (kaynak `palet` düğümü, çıkış `c1..c8`, hedef `color`, çift bağlama), `connection.add` komutu; evaluator: palet yuvasını çöz (yuva > `count` → son renk), sinyal→renk bağında palet varsa `samplePalette`; palet `enabled:false`/yok → A→B | `core/graph/{schema,rules,commands,model}.js`, `core/signals/evaluate.js` | studio-dev | T9 |
| T12 | Palete çekme: saf `paletteAdoptCommands(state, registry)` (nesne sırası × `color`/`temel` parametre sırası, döngüsel yuva) → `node.add palet` + `connection.add`'ler tek `coalesceKey`; Ekle akışı palet eklenince çalıştırır; sonradan eklenenler çekilmez | `core/graph/palette.js` (yeni, saf), `ui/ekle-layer.js`/`ui/panels/library.js` | studio-dev | T11 |
| T13 | Inspector: Palet bölümü (renk şeridi, `count`, ön ayar `select`, `c1..cN`), renk satırında "Palete bağla ▾ → Palet 1..N" (bağ kutusu kaynak çipi "Palet 3"), Outliner "Çıktı efektleri" satırı (palet etiketi) | `ui/panels/{inspector,scene}.js`, `ui/outliner-model.js`, `ui/bind/*`, `ui/styles/*` | studio-dev + designer | T10-T12 |
| T14 | Birim testleri | `test/unit/...` | test-engineer | T9-T13 |
| T15 | e2e adımı | `test/e2e/{signals,objects,ui}.spec.js` | e2e-verifier | T14 |
| T16 | İnceleme, düzeltme, `npm run paketle`, 0.25.0, ROADMAP, rapor → **DUR** | ana | ana | T15 |

### F15c3 · Çıktıyı palete eşle
| # | Görev | Dosyalar | Agent | Sıra |
|---|---|---|---|---|
| T17 | **Spike (kod atılabilir):** r181'de 256×1 `DataTexture` + TSL `texture()` fx içinde (renk yönetimi kapalı, `LinearFilter`, WebGPU + WebGL yedeği) ve sRGB OETF → LUT → EOTF zinciri; sonuç `gradyanHaritaFx` ile aynı gri girdide ≤ 2/255 fark. Olmazsa yedek: uniform duraklar | `lab/palet-lut/` | operator-author | ilk |
| T18 | `palet.build`: parlaklık (Rec.709 Y, sRGB kodlu) → LUT; `setParams`: duraklar değişince LUT şeridini yeniden yaz (uniform/doku, derleme yok); `fx.gate: 'eslestir'` → `fxEligible` + `fxLimitHint` (kapalıyken sayılmaz, halka atlanır) | `operators/palet/index.js`, `core/render/fx.js`, `ui/outliner-model.js` | operator-author (+ studio-dev `fx.js` 5 satır) | T17 |
| T19 | Birim + e2e adımları | `test/...` | test-engineer, e2e-verifier | T18 |
| T20 | İnceleme, düzeltme, `npm run paketle`, 0.26.0, ROADMAP, rapor → **DUR** | ana | ana | T19 |
Paralellik: F15c1: T0 → (T1 ∥ T2 ∥ T4) → T3 → T5 → T6 → T7 → T8. F15c2: T9 → (T10 ∥ T11) → T12 → T13 → T14 → T15 → T16. F15c3: T17 → T18 → T19 → T20.

## Kabul kriterleri
| K | Ölçüt | Test |
|---|---|---|
| **F15c1** | | |
| K1 | `connection.add` `color` hedefe kabul: `to.param` `color`, `map.colors` zorunlu, `range ⊂ [0,1]`; `number` olmayan/`color` olmayan (bool, enum, text, node, asset) hedef hâlâ `not-bindable`; çift bağlama reddi | birim `graph` kural + komut |
| K2 | Eşleme: A `#ff0000`, B `#0000ff`: `t=0 → #ff0000`, `t=1 → #0000ff` (birebir); `t=0,5` OKLab ortası, bağımsız hesapla (T0, culori) ±1/255 ve sRGB doğrusal ortadan **≥ 8/255 farklı**; `curve`/`invert`/`range` dilimi/`smooth` sayı bağlama ile aynı davranır | birim `signal/color`, `signal/evaluate` |
| K3 | Sinyal yok (kaynak `enabled:false`, eksik operatör, `read()` null) → çözülmüş renk = taban; yumuşatma sıfırlanır; `setParams` yalnız renk metni değişince çağrılır (aynı metin → çağrı yok) | birim `evaluate` |
| K4 | **Piksel:** shape `color` ses `bas` çıkışına bağlı (A `#ff0000`, B `#0000ff`); ses sessizken nesne merkezi ≈ A (her kanal ±3/255), bas tepesinde ≈ B (±3/255), tepe-dip kanal farkı ≥ 200/255; çözülmüş renk e45 gibi `resolved(id)` ile okunur | e2e `signals.spec.js` E45 ailesi (yeni test yok; adım) |
| K5 | Bütçe: 100 bağlı renk için evaluator p95 ≤ `config.signals.budgetMs` (0,5 ms); FPS ≥ 55 (headless 60) | birim ölçüm + e2e FPS adımı |
| K6 | Geri uyum: renk bağı ve palet içermeyen eski proje dosyası kanonik metni bayt bayt aynı yüklenir/kaydedilir; sürüm numarası değişmez | birim `project/file` |
| K7 | UI: renk satırı "Bağla" menüsü sayıdaki gibi; bağlı kutu kaynak çipi + A/B + dilim; Inspector 260 px sütunda taşma yok (`scrollWidth ≤ clientWidth`); bağlı renk satırı seçici devre dışı (taban gösterilir) | birim `ui` model + e2e `ui.spec.js` adımı |
| **F15c2** | | |
| K8 | Palet **tek**: ikinci `node.add palet` `single-instance` ile reddedilir (komut ve dosya yükleme); Kütüphane ikinci eklemeyi engeller | birim `rules`, `registry`; e2e `objects.spec.js` adımı |
| K9 | Palet eklenince çekme: sahnede N `object`'in her `color`/`temel` parametresi `palette` bağı alır, **tek ⌘Z** hepsini ve paleti geri alır (düğüm sayısı ve bağ sayısı eski); sonradan eklenen nesne bağlanmaz | birim `palette-adopt` + e2e adım |
| K10 | **Palet değişince nesne değişir (piksel):** `c2` değişince "Palet 2"ye bağlı shape merkezi yeni renk ±3/255; palet silinince nesne **taban** rengine döner; `count` küçülünce yuva son renge kırpılır, veri silinmez | e2e adım + birim |
| K11 | Sinyal → palet gezinme: 3 renkli palet (c1,c2,c3), `t=0 → c1`, `t=0,5 → c2` (bağımsız hesapla ±1/255), `t=1 → c3`; `range [0,5; 1]` yalnız c2→c3 dilimi; palet yok/`enabled:false` → bağın A→B'si | birim `evaluate` |
| K12 | Dosya: palet + `palette` bağları + `map.colors` kaydet → yükle → kanonik metin özdeş; `palet` operatörü eksikse düğüm korunur, bağlar tabana döner (hata yok) | birim `project/file` |
| **F15c3** | | |
| K13 | `eslestir` kapalı: `palet` fx halkası atlanır, çıktı bayt bayt aynı, `maxActive` sayısına girmez | birim `fx` + e2e adım |
| K14 | `eslestir` açık: bilinen gri girdiler (0,25/0,5/0,75 doğrusal) → LUT rengi (OKLab gradyandan bağımsız hesap) ±3/255 | e2e `fx.spec.js` adım |
| K15 | **Siyah:** `eslestir` açık, ilk durak siyah değil (ör. `#102040`), boş sahne: tüm piksel `(0,0,0)` (kenar/köşe/ortada maks 0); E160 döngüsüne `palet` (varsayılan + `eslestir` + `mix=1`) dahil | e2e `fx.spec.js` E160 adımı |
| K16 | **Yüz koruma sürer:** `eslestir` açık, E161 elips çekirdeği luma ≤ fx kapalı + 2/255, B karartma, önizleme = projektör | e2e `fx.spec.js` E161 adımı |
| K17 | Palet değişince çıktı eşlemesi güncellenir (LUT yeniden yazılır, shader yeniden derlenmez: `fx` derleme sayacı değişmez) | birim + e2e adım |
| K18 | Bütün alt kapılarda: Chromium e2e **45/45 (sayı artmaz)**, birim ≥ 774 (hedef ≈ 820), FPS ≥ 55, konsol hatası 0 | tam koşu (kapı başına bir kez) |

## Test planı
**Birim (test-engineer, ≈ +45; sayı 774 → ≈ 820; ADR-0031 ≥500 şartı korunur):** `signal/color.test.js` (OKLab gidiş-dönüş ≤1/255, uçlar birebir, kutu dışı kırpma, `samplePalette` kenar durumları: 1-2-8 durak, t=0/1/NaN),
`signal/evaluate.test.js` (renk dalı, sinyal yok, aynı metin → `changed` boş, palet varken/yokken, yuva kırpma), `graph/*` (K1, K8, K12, `single-instance`, `palette` bağı kuralları, silme zinciri: palet silinince bağlar gider),
`graph/palette-adopt.test.js` (yuvaların dağılımı, `fx`/`signal` çekilmez, eksik operatör atlanır), `render/fx.test.js` (`gate`), `project/file.test.js` (K6, K12), `ui/bind-model.test.js` + inspector modeli (renk satırı, Palete bağla menü adayları).
Yeni test dosyası yalnız `color.test.js` ve `palette-adopt.test.js`; gerisi mevcut dosyalara.
**e2e (e2e-verifier; yeni test yok, mevcut testlere adım; Chromium tek tam koşu kapı başına ~6,5 dk, önce yalnız ilgili spec):** `signals.spec.js` E45 ailesi (K4, K11 piksel/resolved), `objects.spec.js`/`ui.spec.js` (K7-K10, tek ⌘Z), `fx.spec.js` E160 (K13, K15), E161 (K16), gri-ölçek eşleme adımı (K14, K17).
Palet kodu `electron/`'a dokunmaz; Electron e2e koşmaz (kapı sonunda paketli uygulama açılış smoke'u Emre'de).
**Otomatik sınanamayanlar (Emre kontrolü, kapı raporunda liste):** gerçek müzikle bağlı rengin hissi (gecikme, titreme, yumuşatma ayarı), paletlerin ve ön ayarların görsel beğenisi, OKLab geçişinin sRGB'ye göre "daha doğal" olup olmadığı, çıktı eşlemenin gerçek projektörde (RTX 5070/Windows; macOS önceliği: Windows Sonra) görünümü ve renk doğruluğu, kamera yüzü ile birlikte yüz koruma elipsinin palet açıkken gözle kontrolü.

## Config (tek kaynak)
`config.palette`: `maxColors 8`, `minColors 2`, `lutSize 256`, `defaultBlend '#ffffff'`, `gamutClip 'clamp'`. Ön ayar listesi `operators/palet/config.js` (ad + renk dizisi; yeni sayı/renk sabiti başka yerde yok).
`config.fx`'e yeni sayı yok (`gate` manifest alanı). Mevcut: `signals.budgetMs`, `connection.curves/smooth`, `fx.maxActive/blackEps`.

## Emre'ye sorular (ADR-0037 kabulüyle birlikte) — 2026-12-13 yanıt: üçü de önerildiği gibi
1. **Palete çekme kapsamı:** palet eklenince sahnedeki her nesnenin tüm "temel" renk parametreleri palet yuvalarına sırayla (döngüsel) bağlansın (önerim). Sonradan eklediğin nesneler otomatik bağlanmasın, renk satırından "Palete bağla" ile bağlansın (önerim). Başka tercih var mı (ör. yeni nesneler de otomatik)?
2. **Çıktı eşleme varsayılanı kapalı** mı (önerim: palet yalnız nesne renklerini yönetir, "Çıktıyı palete eşle" açık seçim) yoksa palet eklenince açık mı?
3. **Tasarım (ADR-0011):** Palet Inspector'ı ve renk bağ kutusu mevcut Grafit bileşenleriyle kurulsun (önerim, `/tasarim` yok) mu, yoksa renk şeridi/ön ayar seçici için `/tasarim` mı çalıştırılsın (F15c2'yi bloklar)?

## Riskler
- Bağlı renk her karede `setParams` çağırır: pahalı renk tepkisi olan operatörler T0 denetimiyle ayıklanır (ADR-0037 doğrulanacak a).
- `fx.gate` platform eklentisi ADR-0030'a küçük ek (yalnız bu ADR'de beyan edildi); `fxEligible` + `fxLimitHint` birlikte güncellenir.
- OKLab dönüşümü kutu dışına taşabilir (canlı renkler): kırpma `config.palette.gamutClip`; görsel fark Emre kontrolünde.
- Palet operatörünün Kütüphane'de görünmesi (efekt gibi): kategori `Renk`, açıklama "Sahnenin renk paleti"; Outliner'da "Çıktı efektleri" bölümünde durur.
