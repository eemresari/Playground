# F20 · Yüzey projection mapping: köşe + maske, her yüzey bir "mini projektör"

**Dal:** `faz/20-yuzey-mapping` (main 1f6d400 / v0.38.0'dan) · **Dayanak:** **ADR-0046 (Önerildi: yüzey modeli + render yeri + geriye uyum)**, ADR-0006 (yüz koruma, saf siyah), ADR-0017 (graph, komut,
geri al, dosya sürümü), ADR-0018 (`ctx.space`), ADR-0021/0030/0042 (postfx, fx, fx katmanları), ADR-0036 (otomatik kayıt), ADR-0031 (test bütçesi), ADR-0025 (token), ADR-0026 (Emre'nin açık isteği),
ADR-0011/0035 (tasarım), ADR-0012 (kütüphane).
**Emre'nin kararları (2026-12-19):** tek projektör (tek çıktı penceresinde çok yüzey; çok projektör/pencere Sonra) · ilk kapı hizalama araçları **köşe (corner pin, 4 nokta homografi) + çokgen maske**; mesh/ızgara warp sonraki kapı.
**ADR-0026 sınıfı:** Çekirdek listesinde değil; VISION.md:14 ve ROADMAP "Sonra"daki "yüzey mapping" maddesi Emre'nin açık isteğiyle bu fazda çekirdeğe alındı.
**Dört alt kapı** (≈ 9 saat; her biri ≤ 2,5 saat, arada `/clear`, her kapı sonunda `npm run paketle` + sürüm): **F20a1** lab + model (v0.39.0, **bloklu: ADR-0046 Kabul**) ·
**F20a2** render (v0.40.0, bloklu: ADR-0046 + F20a1) · **F20b1** yüzey listesi/atama arayüzü (v0.41.0, **bloklu: ADR-0046 + önce /tasarim**) · **F20b2** köşe/maske tutamaçları + yüzey içeriği düzenleme
(v0.42.0, bloklu: ADR-0046 + F20b1 + /tasarim). F20a arayüzsüz çekirdektir (test kancası ile doğrulanır; Emre'nin elle kullanabileceği ilk kapı F20b1+F20b2'dir).
Görev numaraları bu fazda `Y1…` (F19 harf+numara emsali; K = kabul kriteri, bu fazın içinde K1…).

## Doğrulanan kod gerçekleri
- Çizim: `core/render/index.js` `drawProgram`: program sahnesi → hedefli fx katmanları (`runFxLayers`) → postfx (`body.active`) → tüm-çıktı fx (`runFx`) → `pattern.render` → `composite` (`safety.update` + `safety.render`; projektör sonra önizleme). Güvenlik bileşimi kaynağı `program.target.texture`
  (`createSafetyComposite({ source })`); karartma yalnız projektör geçişinde (`render(..., true)`); yüz elipsi projektör uzayında (`world` uniform).
- `core/render/fxLayers.js` yeniden kullanılacak kalıp: katman sahnesi + HalfFloat hedef + `createFx` + screen bileşim (`CustomBlending One / OneMinusSrcColor`) + `autoClear` yalnız quad süresince kapalı; hedefli fx yokken hiçbir şey kurulmaz (ADR-0042). Köprü `moveGroups` ile `Group`'u sahneler arası taşır.
- `core/render/fx.js` `createFx({ config, program, pingpong })`: `program.target/width/height` okur; yüzey bağlamı bu üç alanla program benzeri bir nesne verebilir (doğrulandı: `fx.js` yalnız `program.target/width/height` okur, `outAspect` okumaz).
- `core/calib/homography.js`: `solveHomography(src, dst)` (≥4 nokta, dejenere → `null`), `applyH(H,x,y)` (w ≤ 0 arkada), `invert`, `multiply`; saf, three yok. Corner pin = `solveHomography([[0,0],[1,0],[1,1],[0,1]], corners)`. Kütüphane gerekmez.
- Graph: durum `{ version, meta, nodes, order, connections, assets }`; düğüm `strictObject` (koşullu `targets` yalnız fx); dosya `config.project.version = 2`, `core/project/migrate.js` `migrations[1]`; komutlar `core/graph/commands.js` (immer yama, `coalesceKey` ADR-0040 emsali).
- Operatörler `ctx.space.outAspect()` (reaksiyonDifuzyon) ve `frame.outAspect` kullanır; köprü ctx'i düğüm başına kurar (`context.assets.forNode`), `space` bugün tüm düğümlere ortaktır (`context.space`, `index.js`). `antialias: false`.
- Önizleme: `ui.preview.views = ['simulation','mask','align','output','edit']` (kısayol 1-5), Düzenle (`edit`) katmanı `ui/edit/*`, 2B overlay `ui/overlay/*` (kamera/kalibrasyon), `ui/panels/viewport.js`. Seçilmiş tasarım yok (aşağıda).
- Yüzeyle ilgili hiçbir kod/ayar yok (`grep -rli surface studio/src` boş). Mevcut dosya sürümü 2, ADR-0046 sürümü 3'e çıkarır.

## Kararlar (mimar; ADR'de olmayan ayrıntı)
1. **Ana katman kalır.** `surface` alanı olmayan nesne bugünkü gibi çıktıya çizilir (kamera hizalı beden katmanı ve postfx yalnız ana katmandadır). Yüzeye nesne atanınca o nesne ana katmandan ÇIKAR (iki yerde çizilmez). Tamamen mapping kuran kullanıcı tüm nesneleri yüzeylere atar; "ana katmanı gizle" düğmesi YOK (Sonra; ihtiyaç doğarsa `meta`'ya bayrak).
2. **Köşe depolama:** çıktı uv (0..1, y aşağı), sıra sol-üst, sağ-üst, sağ-alt, sol-alt; yüzey en-boyu `aspect` (0 = çıktı). İçerik uzayı çıktı uzayı gibi dikey [-1,1] (operatör kodu değişmez).
3. **Bükme yöntemi (Y1 lab belirler):** varsayılan = homojen koordinatlı ağ (`vertexNode` klip konumu) + CPU üçgenlenmiş maske; yedek = tam ekran dörtgen + `H⁻¹` + maske dokusu. İkisi de `surfaceMath.js` saf kısmını paylaşır (köşe→H, maske→üçgenler/uv).
4. **Yüzey fx'i:** `fx.surface = id` ⇒ o yüzeyin zincirine girer (`createFx`, kendi ara hedef çifti, yalnız o yüzeyde fx varsa yaratılır). Yüzeyli fx `targets` taşıyamaz (Sonra); `planFxLayers` yüzeyli fx'leri hariç tutar.
5. **Test kancası (F20a'da kabuk düğmesi yerine):** `window.studio.test.surfaces`: `add(spec)`, `testPattern(id|'all'|null)`, `stats()` (`{ active, targets, skippedFx, builds }`), `frameMs()`; yalnız `?test=1`. Faz F20a kapısında kullanıcı UI'sı yoktur.
6. **Yüzey tuvali çözünürlüğü:** yükseklik `min(program.height × quality, config.surface.maxContentHeight)`, genişlik `yükseklik × a`; `quality` varsayılan 1. Program yeniden boyutlanınca yeniden kurulur.
7. **Sıra bağımlılığı:** Y1 (lab) ve Y2 (saf geometri) paralel; Y3-Y4 Y2'den sonra; render (Y7+) model + lab sonucundan sonra; UI (Y13+) F20a bitmeden ve tasarım seçilmeden başlamaz.

## Görevler (her biri ≤ 40 araç çağrısı)
### F20a1: lab + model (v0.39.0 · **bloklu: ADR-0046 Kabul** · ≈ 2 saat · Electron'a dokunmaz)
| # | Görev | Agent | Dosyalar | Sıra |
|---|---|---|---|---|
| Y1 | **Lab** (`lab/surface/`, ADR-0046 "Doğrulanacaklar" a-e): `vertexNode` w-hilesi + perspektif-doğru uv; `ShapeUtils.triangulateShape` (≤16 nokta, içbükey); kenar kalitesi seçenekleri (kenar mesafesi niteliği / `samples` / kabul); per-düğüm `space.outAspect` çağrı yerleri taraması; 4 yüzey × 3 nesne kare süresi + bellek (1080p, 4K). Sonuç `lab/surface/SONUC-F20.md` (kısa), `maxSurfaces`/`maxFxPerSurface` önerisi. Kapı: sonuç olumsuzsa ADR-0046 güncellenir, render başlamaz | operator-author | `studio/lab/surface/*` | Y2 ile paralel, ilk |
| Y2 | Saf geometri: `core/graph/surfaces.js` (`checkSurface`: köşe dışbükeyliği/alan/aralık, maske basit çokgen, `defaultCorners`, `surface-*` kodları) + `core/render/surfaceMath.js` (`cornersToH`, `contentUvToClip`, `triangulateMask`, `contentSize`); `config.surface.*` | studio-dev | `src/core/graph/surfaces.js`, `src/core/render/surfaceMath.js`, `src/config.js` | Y1 ile paralel |
| Y3 | Model: `surfaces` durumu + dosya şeması (`createEmptyState`, `createFileSchema`, `model.validateState`), düğümde koşullu `surface` (object + fx), kurallar (`surface-unknown/body/targets`), **dosya sürümü 3 + `migrations[2]`**, şablonlar/otomatik kayıt yolu | studio-dev | `src/core/graph/{schema,model,rules,spec}.js`, `src/core/project/{migrate,file,templates}.js`, `src/config.js` | Y2'den sonra |
| Y4 | Komutlar: `surface.add/remove/update/reorder`, `node.setSurface` (fx `targets` temizliği tek adım), `node.add.surface`, kopyala/yapıştır `surface` eşlemesi (aynı projede korunur, yoksa düşer) | studio-dev | `src/core/graph/{commands,clipboard}.js` | Y3'ten sonra |
| Y5 | Birim: tek dosya, parametrik (K1-K3, K10-K12) | test-engineer | `test/unit/core/surfaces.test.js` (yeni saf modül, ADR-0031 §4 istisnası), `test/unit/core/project-core.test.js` (sürüm 3 satırı) | Y4'ten sonra |
| Y6 | Belgeler: ARCHITECTURE (dosya sürümü 3, çizim sırası), `operators/README.md` ("yüzeydeki nesnenin `outAspect`'i yüzey en-boyudur"), ADR-0046 Sonuçlar notu, ROADMAP | ana oturum (küçük) | `docs/ARCHITECTURE.md`, `src/operators/README.md`, `docs/decisions/0046-*.md`, `docs/ROADMAP.md` | son |

### F20a2: render (v0.40.0 · bloklu: ADR-0046 + F20a1 · ≈ 2,5 saat · Electron'a dokunmaz)
| # | Görev | Agent | Dosyalar | Sıra |
|---|---|---|---|---|
| Y7 | `core/render/surfaces.js` (GPU): yüzey başına sahne + kamera + HalfFloat hedef (tembel), bükme ağı + materyal (Y1 yöntemi, screen bileşim, `opacity`, `[0,1]` kıskacı, `autoClear` kuralı fxLayers emsali), yüzey fx zinciri (`createFx` + kendi pingpong), test deseni (ızgara + renkli köşe işaretleri), yüzey yokken sıfır kurulum, `stats()` | studio-dev | `src/core/render/surfaces.js` | ilk |
| Y8 | Köprü: `node.surface` grupları yüzey sahnesine (`moveGroups` genişler; `bodyLight` asla), düğüm başına `ctx.space.outAspect()` + `frame.outAspect` (yüzey en-boyu), yüzeyli fx → yüzey zinciri alıcısı, `planFxLayers` yüzeyli fx'i hariç tutar, grup taşıma geri dönüşü (yüzey silinince/devre dışı) | studio-dev | `src/core/render/bridge.js`, `src/core/graph/fxTargets.js`, `src/core/render/index.js` (`context.space`) | Y7'den sonra (aynı agent) |
| Y9 | `index.js` sırası: postfx → **yüzey bileşimi** → tüm-çıktı fx → desen → güvenlik; `api.surfaces`; `testHooks.js` `surfaces` kancası; yeniden boyutlandırma; `dispose` | studio-dev | `src/core/render/index.js`, `src/testHooks.js` | Y8'den sonra |
| Y10 | Birim: `surfaceMath` (köşe→H, klip, üçgenleme), bridge grup taşıma/geri dönüş (sahte sahne), yüzey yokken sıfır nesne (K4-K9 saf kısmı, K13); parametrik tek dosya | test-engineer | `test/unit/render/surfaces.test.js` (yeni saf modül, ADR-0031 §4), `test/unit/render/fx-bridge.test.js` (1-2 vaka) | Y9'dan sonra |
| Y11 | e2e (yeni spec yok, mevcut spec'lere `test.step`): piksel K4-K9, K11; yüz koruma K10; karartma + siyah zemin K9; FPS K12 | e2e-verifier | `test/e2e/graph-render.spec.js`, `face.spec.js`, `black.spec.js`, `blackout.spec.js`, `fx.spec.js`, `metrics.spec.js` | Y10'dan sonra |
| Y12 | Belgeler + `npm run paketle` + sürüm etiketi | ana oturum | `docs/ARCHITECTURE.md`, `docs/ROADMAP.md` | son |

### F20b1: yüzey listesi, atama, Inspector (v0.41.0 · **bloklu: ADR-0046 Kabul + F20a2 + /tasarim ya da Emre'nin tasarımsız Grafit kararı** · ≈ 2 saat · Electron'a dokunmaz)
| # | Görev | Agent | Dosyalar | Sıra |
|---|---|---|---|---|
| Y13 | **/tasarim turu** (aşağıda "Tasarım" bölümü): Sahne listesinde Yüzeyler grubu, Inspector yüzey bölümü, yüzey sihirbazı yok. Emre 3 varyasyondan seçer ya da "Grafit diliyle `/tasarim`'sız" der (F19c bağlam menüsü emsali) | ana oturum + Emre | `docs/design/README.md` | ilk |
| Y14 | Sahne listesi: "Yüzeyler" bölümü (yüzey satırı: ad, göz/etkin, sil; "Yüzey ekle"), nesneyi yüzeye atama (satır sürükle-bırak ve sağ tık "Yüzeye taşı"), yüzeydeki nesne satırı girintili/rozetli, Yüzeyden çıkar; saf `ui/surface-model.js` (gruplama, atama kararı, ileti) | studio-dev (mantık), designer (CSS) | `src/ui/{outliner-model,dnd,dnd-model,surface-model,context-menu}.js`, `src/ui/panels/scene.js`, `src/ui/styles/*` | Y13'ten sonra |
| Y15 | Inspector "Yüzey" bölümü (yüzey seçiliyken): ad, etkin, opaklık, en-boy (çıktı/serbest), kalite, köşe sayısal alanları (8 alan, 3 ondalık), "Maskeyi sıfırla", "Test deseni" düğmesi (oturum), nesnede "Yüzey" seçici (ana katman / yüzeyler); bağlı olmayan `surface-body` iletisi | studio-dev + designer | `src/ui/panels/inspector.js`, `src/ui/params.js` (gerekirse), `src/ui/styles/*` | Y14 ile sıralı |
| Y16 | Birim: `surface-model` (K15) ; e2e `ui.spec`/`dnd.spec` adımı (K14-K16) | test-engineer, e2e-verifier | `test/unit/ui/surface-model.test.js` (yeni saf modül), `test/e2e/ui.spec.js`, `dnd.spec.js` | Y15'ten sonra |
| Y17 | Belgeler + paketle + sürüm | ana oturum | `docs/ROADMAP.md` | son |

### F20b2: köşe/maske tutamaçları + yüzey içeriği düzenleme (v0.42.0 · bloklu: F20b1 + /tasarim · ≈ 2,5 saat · Electron'a dokunmaz)
| # | Görev | Agent | Dosyalar | Sıra |
|---|---|---|---|---|
| Y18 | Önizlemede **Yüzeyler** görünümü (`views`'e `surfaces`, kısayol `6`): çıktı tabanlı önizleme + SVG katmanında 4 köşe tutamacı (sürükle; ok = 1 çıktı px, Shift+ok = 10 px; `coalesceKey` ile tek geri al), seçili yüzey çerçevesi, maske noktaları (kenara çift tık = ekle ≤ 16, Alt+tık = sil ≥ 3, sürükle; kendini kesen çokgen reddedilir ve nokta geri döner), saf `ui/surface-handles.js` (`dragCorner`, `insertMaskPoint`, `hitHandle`) | studio-dev + designer | `src/ui/surface-handles.js`, `src/ui/panels/viewport.js`, `src/ui/overlay/*` (ya da yeni `ui/surface-layer.js`), `src/config.js` (`ui.surface.handlePx`), `src/ui/shortcuts.js`, CSS | Y17'den sonra |
| Y19 | **Yüzey içeriği** görünümü: seçili yüzeyin içerik tuvali (bükülmemiş) önizlemede, mevcut Düzenle araçları (`edit-controller`) yüzey en-boyuyla çalışır (`outAspect` yerine yüzey `aspect`; `locate`/`hitTest`); render tarafında "içerik tuvalini önizlemeye çiz" kancası (`surfaces.previewTexture(id)`) | studio-dev | `src/ui/edit/{edit-controller,edit-layer,edit-model}.js`, `src/core/render/{preview,surfaces,index}.js` | Y18 ile sıralı (gerekirse F20b3'e bölünür) |
| Y20 | Birim: `surface-handles` (K17-K19); e2e: `preview.spec`/`edit.spec` adımları (K17-K20) | test-engineer, e2e-verifier | `test/unit/ui/surface-handles.test.js` (yeni saf modül), `test/e2e/preview.spec.js`, `edit.spec.js` | Y19'dan sonra |
| Y21 | Belgeler, faz raporu, paketle + sürüm; **DUR** (kullanıcı onayı) | ana oturum | `docs/ROADMAP.md`, `docs/phases/F20-rapor.md` (faz sonunda) | son |

## Kabul kriterleri ve testler (ölçülebilir)
| K | Kriter | Test |
|---|---|---|
| K1 | Sürüm 2 dosya açılır: `version 3`, `surfaces: []`, düğümler bayt aynı; sürüm 4 reddedilir (`newer-version`); kanonik yazıcı round-trip `surfaces` dahil kararlı (kaydet → aç → kaydet aynı bayt) | birim `surfaces.test.js` (tablo), `project-core.test.js` |
| K2 | Geçerlilik: dışbükey olmayan/alanı < `minArea`/aralık dışı köşe, 2 noktalı ya da kendini kesen maske, 9. yüzey, bilinmeyen `surface`, `bodyLight` nesne, `targets`'lı yüzeyli fx → kodlu hata (`surface-corners/mask/limit/unknown/body/targets`) ve dosyada onarım/uyarı (tablo, ≥ 10 satır) | birim `surfaces.test.js` |
| K3 | `cornersToH`: birim karenin 4 köşesi 1e-6 içinde hedef köşelere gider; merkez noktası köşegen kesişimine (trapez dahil 6 köşe kümesi) 1e-6; tersi dönüşür | birim `surfaces.test.js` (parametrik) |
| K4 | Yüzey yokken (`[]` ya da hepsi `enabled:false`) çıktı **bayt aynı**: F19 `graph-render.spec` baseline imzaları değişmez; `stats().surfaces.targets === 0` (hiç RenderTarget/ağ kurulmaz) | e2e `graph-render.spec` (mevcut baseline) + birim sıfır kurulum |
| K5 | Köşe piksel doğruluğu (1280×720 sanal çıktı): düz beyaz içerikli yüzey, köşeler (0,2/0,2)-(0,8/0,25)-(0,75/0,8)-(0,25/0,75): iç 5 noktada ≥ 250/255; dış 4 noktada ve kenardan ≥ 3 px dışta **(0,0,0)**; kenar konumu ≤ 2 px (köşegen kesişim ve kenar orta noktaları H ile hesaplananla) | e2e `graph-render.spec` adımı |
| K6 | Perspektif doğruluğu: içerik tuvalinin u = 0,5 çizgisi (sol kırmızı | sağ yeşil) trapezde `H(0,5; v)` konumunda ±2 px (afin yaklaşım ≥ 6 px sapar; testi ayırt eder) | e2e `graph-render.spec` adımı |
| K7 | Maske: 3 noktalı üçgen maske: üçgen içi ≥ 250, dışı (0,0,0); dışbükey olmayan 6 noktalı çokgende içbükey bölge (0,0,0); konum ≤ 2 px | e2e adımı + birim `triangulateMask` (alan toplamı = çokgen alanı) |
| K8 | İki yüzey, ayrı içerik: A'daki nesne yalnız A bölgesinde, B'deki yalnız B'de, ana katman nesnesi bükülmeden; üst üste bindirmede ışık toplanır ama **≤ 255** (kıskaç) | e2e `graph-render.spec` adımı |
| K9 | Yüz koruma + karartma + siyah zemin: yüz elipsi yüzey içeriği üstündeyken elips içi/dışı oranı `face.spec`'in mevcut eşiğini sağlar (hedefli katman adımıyla aynı ölçüm); karartma açıkken tüm piksel (0,0,0); yüzey `opacity 0` → alan (0,0,0); `enabled:false` → (0,0,0); `opacity` 0 → 0,5 → 1 üç ölçüm monoton artan | e2e `face.spec`, `black.spec`, `blackout.spec` adımları |
| K10 | Yüzey fx'i yalnız o yüzeyi işler (A fark ≥ 40/255, ana katman ve B fark 0; `fx.spec` "hedefli piksel" yöntemi); tüm-çıktı fx hepsini işler (yüzey bileşimi fx'ten önce); yüzeyde fx yoksa pingpong yaratılmaz (`stats().surfaces.targets` = yüzey sayısı) | e2e `fx.spec` adımı |
| K11 | Beden efekti yüzeye atanamaz (`surface-body`); yüzeydeki nesne silinen yüzeyde kalmaz: `surface.remove` nesneleri ana katmana döndürür ve tek geri al adımı hepsini geri getirir; `setSurface` fx `targets`'ını temizler (tek adım) | birim `surfaces.test.js` (komut tablosu) |
| K12 | Performans: 4 yüzey × 3 nesne, Mac headless 1080p, kare süresi p95 ≤ 16,7 ms (60 fps); 8 yüzey sınırı aşımı komutta reddedilir. Eşik Y1 lab ölçümüyle kesinleşir (ADR-0042 §5 emsali); RTX 5070 ölçülmedi (kullanıcı kontrolü) | e2e `metrics.spec` adımı + lab SONUC |
| K13 | Yüzeydeki nesnenin `outAspect`'i yüzey en-boyu (`aspect 1`'de 1,0; 0'da çıktı en-boyu); program yeniden boyutlanınca hedef boyutları `contentSize` ile; `dispose` tüm hedefleri bırakır | birim `render/surfaces.test.js` |
| K14 | Test deseni oturum durumudur: açıkken ızgara + 4 renkli köşe işareti görünür; kaydedilen dosyada ve undo yığınında yok | birim + e2e (K5 adımında pikseller) |
| K15 | Sahne listesi: "Yüzey ekle" → listede satır; yüzeye sürükle-bırak/Inspector seçici → `node.surface` ayarlanır, satır girintilenir, "Yüzeyden çıkar" ana katmana döner; tek geri al | birim `surface-model.test.js` + e2e `ui.spec`/`dnd.spec` adımı |
| K16 | Inspector köşe alanı 8 sayısal giriş: değer girince `corners` karşılığı ≤ 0,001 hata, geçersiz (dışbükey değil) değer reddedilir ve alan eski değere döner; bağlı olmayan nesne için `surface-body` iletisi | e2e `ui.spec` adımı |
| K17 | Köşe tutamacı: önizlemede 40 px sürükleme → `corners` farkı = 40 / önizleme genişliği ± 1 px karşılığı; ok = 1 çıktı px, Shift+ok = 10; bir sürükleme = tek geri al adımı | birim `surface-handles.test.js` + e2e `preview.spec` adımı |
| K18 | Maske noktası: kenara çift tık +1 (≤ 16'da durur), Alt+tık −1 (≥ 3'te durur), kendini kesen sonuç reddedilir (nokta eski yerine döner) | birim `surface-handles.test.js` |
| K19 | Yüzey içeriği görünümü: yüzeydeki nesne Düzenle'de taşınınca `x,y` yüzey `aspect`'iyle hesaplanır ve çıktıda H ile beklenen yerde görünür (±2 px) | e2e `edit.spec` adımı |
| K20 | Yeni bağımlılık yok; `electron/**`, `safety.js`, `output.js`, `postfx.js` diff'i boş (`git diff main -- ...`); Electron e2e 13/13 değişmez (koşulmaz, yalnız paketle) | inceleme (reviewer) + `deps.test.js` |

**Test bütçesi (ADR-0031):** birim ≈ 1192 → yaklaşık +90 vaka, **4 yeni saf modül dosyası** (`core/surfaces`, `render/surfaces`, `ui/surface-model`, `ui/surface-handles`; ADR-0031 §4 saf yeni modül istisnası; parametrik tablo, faz kimlikli dosya yok);
Chromium e2e **45'te kalır** (yeni spec yok, `test.step`); Electron e2e yok (kabuğa dokunulmaz). Tam e2e yalnız faz sonunda bir kez (ADR-0025); kapı içinde yalnız ilgili spec'ler. Test koşusu bütçesi: tam birim bir kez, sonra yalnız düşen dosya.
**Otomatik test edilemeyenler → Kullanıcı kontrolü (aşağıda).**

## Kütüphane adayları (ADR-0012)
| Yetenek | Karar |
|---|---|
| 4 nokta homografi (corner pin) | **Sıfırdan değil, mevcut:** `core/calib/homography.js` (`solveHomography` DLT + Hartley, `applyH`, `invert`); kütüphane gerekmez. |
| Çokgen maske üçgenleme | three çekirdeği `ShapeUtils.triangulateShape` (Earcut içte). Doğrulanacak: `three/webgpu`'dan erişim ve ≤ 16 nokta içbükey doğruluğu (Y1 lab). Dış paket (`earcut`, `polygon-clipping`) eklenmez. |
| Çokgen basitlik denetimi (kendini kesme) | ≈ 30 satır saf işlev (`checkSurface`); küçük, dış paket gereksiz. |
| Perspektif doğru bükme ağı | `NodeMaterial.vertexNode` (kaynakta var); Y1 lab. Başka bir "projection mapping" web kütüphanesi (CSS `matrix3d` tabanlı) WebGPU hattına uymaz; `lib-scout` ile CATALOG.md'de "projection mapping" taraması önerilir (Y1'e eklenebilir, kısa) ama ADR-0046 kararı buna bağlı değildir. |
| Mesh/ızgara warp (Sonra) | Aynı ağın iç köşelerle genişlemesi; o kapıda ayrıca `lib-scout`. |

## Tasarım (ADR-0011): `docs/design/README.md` taraması
Seçilmiş **yüzey/mapping ekranı yok**. Mevcut seçimler: Grafit tasarım dili + esnek düzen (ADR-0035), tek monitör önizleme + projektör kartı, Sahne listesi/Inspector. `/tasarim` gereken ekranlar:
1. **Sahne listesinde "Yüzeyler" grubu + Inspector yüzey bölümü** (F20b1: yüzey satırı, atama, köşe sayısal alanlar).
2. **Önizlemede "Yüzeyler" (hizalama) görünümü**: köşe/maske tutamaçları, seçili yüzey çerçevesi, maske noktası düzenleme, test deseni düğmesi (F20b2). En kritik ekran.
3. **Yüzey içeriği görünümü** (F20b2): bükülmemiş içerik tuvali + Düzenle araçları; görünüm seçici ve rozet.
Y13 `/tasarim` turunu çalıştırır; F19c bağlam menüsü emsaliyle Emre "Grafit diliyle, tasarımsız" derse (kararı README'ye yazılır) bloklu kalkar. UI ADR-0046 Kabul + tasarım seçimi olmadan kodlanmaz.

## Riskler
- **Kenar tırtığı:** program hedefi MSAA'sız; bükülmüş eğik kenarlar projektörde tırtıklı olabilir (Y1 c). Çözüm yöntemi lab'da seçilir; `samples` baseline'ı değiştirirse yalnız yüzey bileşiminde (yüzey yokken kapalı) kullanılır.
- **Operatör bağlamı:** per-düğüm `space.outAspect` bazı operatörlerde oluşturma anında okunuyorsa (yüzey en-boyu değişince) yeniden okuma gerekir; Y1 taraması + Y8'de `aspect` değişince yüzeydeki nesneleri yeniden kurma yedeği.
- **Sim nesneleri (suru, sıvı, reaksiyonDifüzyon, parçacık alanı):** etkileşimleri çıktı uzayındadır, yüzeyde etkileşimsiz çalışır (ADR-0046 §6 kabul); doğrulama kullanıcı kontrolünde.
- **Dosya sürümü 3:** eski uygulama yeni projeyi açamaz (kabul, ADR-0030 §9 emsali). Şablonlar/örnek projeler `surfaces: []` ile yazılır.
- **Y19 büyük olabilir** (Düzenle araçları `outAspect`'e sıkı bağlı): ~40 araç çağrısını aşarsa F20b3'e bölünür.
- **Projektör penceresinde köşe sürükleme yok:** köşeler yalnız kontrol penceresinde düzenlenir; Emre duvara bakarak sürükleyecekse ok tuşu ince ayarı ve test deseni yeterli mi, saha denemesiyle görülür.

## Kullanıcı kontrolü (otomatik test edilemeyen)
- Gerçek projektör + duvar/nesne: köşe sürüklerken gecikme ve his, ok tuşu ince ayarı, test deseni kenar/köşe işaretlerinin görünürlüğü, Retina.
- Bükülmüş kenarların görsel kalitesi (tırtık/yumuşaklık), iki yüzey komşu kenarında boşluk/taşma.
- RTX 5070 + Windows'ta 4-8 yüzey × fx ile 60 FPS ve bellek (şimdilik Windows Sonra; Mac ölçümü yeterli kabul).
- Yüzeydeki sim nesnelerinin (sürü, sıvı) görünümü ve etkileşimsizliğinin kabulü; yüzeyde beden efekti olmaması (ana katmanda kalır).
- Gerçek kamera + yüz: yüz bükülmüş yüzey içeriğinin altındayken yüz korumanın gözle doğrulanması (göz güvenliği: otomatik elipsle ölçülür, canlı yüzde Emre kontrol eder).
- Maske çizimi ergonomisi (nokta ekle/sil/sürükle), yüzey listesi düzeni, Sahne listesinde yüzey gruplaması beğenisi.

## Emre kararları (2026-12-19)
- **Tasarım (Y13 bitti):** Yüzey listesi A · Yüzeyler grubu, Hizalama B · küçük resimler + büyüteç + sayısal pad, Yüzey içeriği A · tuval + mini önizleme (`docs/design/README.md`, kaynak `docs/design/kaynak/f20/`).
- ADR-0046 **Kabul**.
- Arayüz: **/tasarim turu** (F20b1/F20b2 öncesi; F20a kapılarını bekletmez).
- Üst üste binme: **ışık toplanır**; "üstteki örter" kipi Sonra.
- "Ana katmanı gizle" düğmesi: **gerekmez**, Sonra.
