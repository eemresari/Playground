# 0042: Nesneye özel efekt: fx hedefi ve efekt katmanı

- **Durum:** Kabul (Emre, 2026-12-13)
- **Tarih:** 2026-12-13
- **İlgili:** ADR-0030 (fx türü; §3 konum, §4 siyah zemin, §5 geri besleme, §7 "nesne mi çıktı efekti mi"; bu ADR §3'ün zincir kapsamını
  genişletir, kararlarını değiştirmez), ADR-0006 (yüz koruma, saf siyah), ADR-0017 (graph modeli, komutlar, geri al, dosya sürümü),
  ADR-0018 (operatör sözleşmesi, `light`/beden quad'ı), ADR-0021 (beden katmanı, postfx), ADR-0029 (Düzenle görünümü, `edit`),
  ADR-0011/0035 (tasarım), ADR-0026 (Emre'nin açık isteği), ROADMAP F19b, `docs/phases/F19-plan.md`

## Bağlam

Bugün her `fx` düğümü programın tamamını işler (ADR-0030 §3). Emre (2026-12-13): "Efekti sahneye direkt de ekleyebilmeliyim,
bir nesnenin üstüne direkt sürükleyerek de." Yani fx iki kipte çalışmalı: **tüm çıktı** (bugünkü) ya da **bir / birkaç nesne**.
Kütüphane'den fx'i önizlemedeki bir nesnenin (ya da Sahne listesindeki satırının) üstüne bırakınca o nesneye hedefli fx oluşur;
boş alana bırakınca tüm çıktıya. Yüz koruma ve saf siyah zemin yine en sonda kalır.

Koddaki durum (v0.32.0):
- `core/render/fx.js` `createFx({ config, program })`: tek zincir, girdi ve çıktı `program.target` (HalfFloat), iki hedefli ping-pong,
  halka başına siyah sınıfı koruması ve `[0,1]` kıskacı, `feedback` halkası için halka başına `fbRT`.
- `core/render/bridge.js`: her `object` düğümü kendi `Group`'u (`renderOrder` = sıra), hepsi tek `program.scene`'e eklenir.
  Beden ışığı veren operatörler (gommage, hologram, cyberScan, silhouetteGlow, neonGlitch; `fromLegacyEffect` köprüsü, "yalnız ışık verir,
  nesne yok") `instance.light` taşır ve `body.js` tek bir gövde quad'ında toplanır (program sahnesinin en altı).
- Düğüm şeması `strictObject { id, type, kind, name, enabled, params }`; `params` yalnız bool/string/number (liste taşıyamaz).
- Nesneler `transparent: true, depthTest: false`, normal karışım, hedef siyaha temizlenir (ışık-siyah-üstünde modeli).

## Seçenekler

### A. Hedefli nesneler ayrı katmana (render hedefi) çizilir, fx o katmana uygulanır, sonra toplamsal bileşilir
- Artı: efekt yalnız hedefin piksellerini görür (bulanıklık/bloom komşuya sızmaz); mevcut `createFx` halka mantığı aynen yeniden kullanılır
  (girdi/çıktı = katman hedefi); geri besleme, siyah sınıfı, hata yalıtımı hazır; tüm-çıktı yolu (hedefli fx yokken) bayt aynı kalır.
- Eksi: katman başına bir tam çözünürlüklü HalfFloat hedef (1080p ≈ 16 MB, 4K ≈ 64 MB) ve ek geçişler; nesne sıralaması katman/taban arasında
  geçerli değil (aşağıda).

### B. Tüm program + maske tamponu: fx tüm görüntüye, sonuç hedef maskesiyle karıştırılır
- Artı: tek ek hedef (maske) ve tek zincir.
- Eksi: hedefsiz nesneler efekt girdisine karışır (bulanıklık/bloom/iz komşu nesneyi de işler, sonra maskeyle kesilince kenarda halka/boşluk);
  maske geçişi nesne başına silüet çizimi ister. Emre'nin "yalnız o nesne" beklentisini karşılamaz. **Reddedildi.**

### C. Efekti nesnenin kendi materyaline (TSL) gömmek
- Artı: katman yok.
- Eksi: çok geçişli efektler (bulanıklık, bloom, iz, anamorfik) nesne materyalinde yapılamaz; fx sözleşmesi (girdi dokusu) kırılır. **Reddedildi.**

### D. Nesnenin kendi "Efektler" listesi (Inspector)
- ROADMAP'te soruldu; Emre fx düğümüne hedef seçti ("sahneye direkt de ekleyebilmeliyim"). Liste modeli ayrı bir veri yapısı ve ikinci arayüz
  ister (ADR-0030 §C ile aynı gerekçe). **Seçilmedi.**

## Karar

**A**, şu çerçevede (ADR-0030'un hiçbir maddesini değiştirmez; §3'e "hedefli katmanlar" ekler):

1. **Graph modeli.** `kind: 'fx'` düğümüne isteğe bağlı `targets: string[]` (düğüm kimlikleri, tekrarsız, en çok `config.fx.maxTargets` = 16).
   - Alan yok = **tüm çıktı** (bugünkü davranış; eski dosyalar aynen açılır).
   - `targets` dolu = o nesneler. `targets: []` = **hedefsiz**, atıl: hiçbir şey işlemez (bkz. madde 7).
   - Yalnız `fx` düğümünde izinli (başka türde şema reddeder). Dosya sürümü artmaz (F15c1 `map.colors`, F17 `map.gain` emsali); hedefli dosyayı eski sürüm
     açamaz (ADR-0030 §9 ile aynı kabul).
   - Hedef kuralları (komutta ve dosya yüklemesinde, `core/graph/fxTargets.js`): hedef var olmalı (`fx-target-unknown`), `kind: 'object'` olmalı
     (`fx-target-kind`), **beden ışığı** vermemeli (`fx-target-body`: manifest `bodyLight: true`; `fromLegacyEffect` işaretler), kendisi olmamalı,
     **örtüşme kuralı** (madde 2).
   - Yeni komut `node.setTargets { id, targets: string[] | null }` (`null` = alanı kaldır = tüm çıktı) ve `node.add`'e isteğe bağlı `targets` alanı
     (bırakmada tek komut, tek geri al adımı). `node.remove` silinen nesneyi her fx'in `targets`'ından aynı işlemde çıkarır (kural 10 emsali).
2. **Katman = aynı hedef kümesi.** Aynı kümeye (sıra önemsiz) sahip tüm hedefli fx'ler **tek katmanı** paylaşır ve `state.order` sırasıyla
   zincirlenir. Bir nesne en çok bir katmanda olabilir: kısmen örtüşen (eşit olmayan, kesişen) küme komutta `fx-target-overlap` ile reddedilir.
   Neden: fx örneği durumludur (AfterImage, geri besleme) ve tek örnek tek girdiye derlenir; iki katmanda aynı örnek çalışamaz.
   **Bırakma örtüşürse katılır:** nesne zaten bir katmandaysa yeni fx o katmanın kümesini alır (arayüz iletisi: "Katmana eklendi: N nesne").
3. **Render sırası** (ADR-0030 §3'ün genişlemesi):
   program tabanı (hedefsiz nesneler + gövde quad'ı) → `program.target` · her katman: katman sahnesi → katman hedefi → **katmanın fx zinciri**
   (`createFx`, `program` yerine katman hedefi; ara hedef çifti tüm katmanlarca paylaşılır) → **ışık bileşimi (screen)** `program.target = katman + taban·(1 − katman)`
   (E1: HalfFloat'ta `One,One` blend kıskaçlanmaz ve 1'i aşar; screen yalnız ışık ekler, hiç karartmaz, 1'de yumuşak doyar; `renderer.autoClear=false` şart) · (beden) postfx · **tüm-çıktı fx zinciri** (hedefsiz fx'ler; bugünkü) · kalibrasyon deseni · **güvenlik bileşimi** (yüz koruma, karartma).
   - Hedefli nesnenin `Group`'u katman sahnesine taşınır (bridge; yeniden ebeveynleme), katman bozulur/atlanırsa taban sahneye geri döner
     (nesne kaybolmaz). Katmanlar tabanın üstündedir, katmanlar kendi aralarında ilk fx'lerinin `state.order` sırasıyla bileşilir.
   - **Sıralama sınırı (kabul):** bileşim toplamsaldır (projeksiyon ışık modeli, nesneler zaten siyah üstüne ışık yazar). Hedefli bir nesne ile hedefsiz
     bir nesne üst üste biniyorsa normal "üstte olan örter" yerine ışıklar toplanır; `state.order` sırası taban/katman arasında geçerli değildir
     (yalnız katman içinde ve taban içinde). Doğrulama E2'de ölçülür.
   - Hedefli fx yoksa katman, hedef ve geçiş **kurulmaz**; çıktı bayt bayt aynıdır (ADR-0030 K184 emsali).
4. **Siyah zemin ve yüz koruma.** Katman hedefi saf siyaha temizlenir; her halka ADR-0030 §4 koruması ve `[0,1]` kıskacından geçer; bileşim screen'dir
   (katman ve taban ∈ [0,1] → sonuç ∈ [0,1]); tümüyle siyah girdide katman çıktısı `(0,0,0)` kalır. `safety.js`, `output.js`, `postfx.js` dokunulmaz; yüz elipsi ve karartma
   hedefli çıktıyı da kısar. fx yüz korumayı kapatamaz (değişmez).
5. **Maliyet ve tavan.** Hedefli her katman: +1 HalfFloat hedef + katman sahnesi geçişi (nesne çizimi tabandan taşındığı için net 0) + halka sayısı kadar
   geçiş + 1 bileşim quad'ı. Geri besleme halkası +1 hedef. Config (`config.fx`): `maxLayers: 3` (aynı anda uygulanan katman; fazlası atlanır, nesneleri
   tabanda kalır), `maxLayerRings: 6` (tüm katmanlarda toplam halka; tüm-çıktı `maxActive: 6` ayrı sayılır), `maxTargets: 16`. Aşımda `stats().layers.skipped`
   artar ve Inspector'da tek satır ipucu. Sayılar E1 lab ölçümüyle (1080p ve 4K, kare süresi + bellek) kesinleşir; ölçüm tavanı karşılamazsa
   `maxLayers` düşer, ADR değişmez.
6. **Desteklenmeyenler.**
   - **Beden ışığı veren nesneler (bodyLight) hedeflenemez:** ışıkları tek gövde quad'ında toplanır (ADR-0021), ayrılamaz. Düzenle'de zaten `edit`'leri
     yok (isabet yok); Sahne listesi satırına bırakma "Beden efektine efekt uygulanamaz" iletisiyle reddedilir. Beden efektleri için tüm-çıktı fx ve `postfx` aynen çalışır.
   - **Geri besleme fx'leri desteklenir:** fx örneği tek katmandadır, kendi `fbRT`'si katman hedefi boyutundadır; katman üyeliği ya da boyut değişince
     sıfırlanır (ADR-0030 §5). Ek maliyet +1 hedef, `maxLayerRings` içinde sayılır.
   - Tek-örnekli fx (`single`, `palet`): hedefli olabilir (katmana palet eşlemesi); aynı kural.
7. **Hedef silinince.** Silinen nesne `targets`'tan çıkar (aynı geri al adımı). Liste **boşalırsa fx silinmez ve tüm çıktıya DÖNMEZ**: `targets: []`
   hedefsiz/atıl kalır; Inspector ve Sahne satırı "Hedef yok" uyarısı gösterir, "Tüm çıktıya uygula" düğmesi tek tıkla `targets`'ı kaldırır. Neden:
   sessiz kapsam genişlemesi (bir nesneye ayarlı güçlü bloom'un birden bütün çıktıyı kaplaması) sahnede ve göz güvenliği açısından kötü sürprizdir.
   Hedef nesne `enabled: false`/hata/eksik operatör olursa nesne zaten çizilmez; fx katman kurmaz (boş katman maliyeti yok).
8. **Sürükle-bırak** (ADR-0011: yeni ekran yok).
   - Düzenle görünümü: fx kartı sürüklenirken (kütüphane `dragstart` fx işaretçi MIME'ı ekler; `dragover`'da yalnız MIME türleri okunabilir) imlecin altındaki
     nesne `edit-model.hitTest` ile bulunur, çerçevesi vurgulanır; bırakınca `node.add { targets: [nesne] }` (örtüşmede madde 2). Boş alana: `targets` yok.
     Düzenle dışı görünümlerde bırakma tüm çıktıya (bugünkü).
   - Sahne listesi: nesne satırına bırakma aynı; fx bölümüne/boş alana bırakma tüm çıktıya.
   - Inspector (fx): "Hedef" bölümü (Tüm çıktı / Seçili nesneler + hedeflenebilir nesne onay listesi) `node.setTargets` gönderir; çakışan nesneler pasif + ipucu.
9. **Kopyalama (ADR-0043).** fx kopyası aynı hedeflerle (aynı katmana katılır) gelir; hedefler birlikte kopyalanıyorsa yeniden eşlenir; hedef yeni projede yoksa `targets: []`.

## Sonuçlar

- Kolaylaşan: yalnız seçili nesneye bloom / bulanıklık / piksel / glitch; efekt kapsamı sahnede doğrudan sürüklenerek seçilir; mevcut 50+ fx değişmeden hedeflenir.
- Zorlaşan: `createFx` katman hedefiyle ve paylaşımlı ara hedef havuzuyla çalışmalı; bridge nesne gruplarını sahneler arası taşır; bellek artar
  (katman başına 1 hedef); toplamsal bileşim "üstte olan örter" davranışını katman sınırında değiştirir; şema/komut/Inspector/Sahne listesi yüzeyi genişler.
- Etkilenen: `core/graph/{schema,commands,rules,model,spec}.js` + yeni `core/graph/fxTargets.js`, `core/render/{fx,bridge,index}.js` + yeni `core/render/fxLayers.js`,
  `operators/{types,validate}.js` + `operators/_legacy/bridge.js` (`bodyLight`), `config.js` (`fx.maxLayers/maxLayerRings/maxTargets`), `ui/{dnd,dnd-model,outliner-model}.js`,
  `ui/panels/{library,scene,inspector}.js`, `ui/edit/{edit-controller,edit-layer}.js`, `operators/README.md`. `electron/**`, `safety.js`, `output.js`, `postfx.js` dokunulmaz.
- Yeni bağımlılık yok (ADR-0012: three/TSL içi; kütüphane adayı yok).
- **Doğrulanacaklar (lab görevi E1, kabul öncesi):** (a) toplamsal bileşim quad'ının `program.target`'ı silmeden çizilmesi (`renderer.autoClear`/`QuadMesh` davranışı;
  `pattern.js`'in yöntemi referans); (b) `createFx`'in `program` yerine katman hedefiyle ve dışarıdan verilen ara hedef çiftiyle çalışması (TSL doku düğümü referansları);
  (c) `Group`'u sahneler arası taşımanın operatörleri (GPU compute, `onBeforeRender`, instanced) bozmaması (sürü, sıvı, reaksiyonDifüzyon, model); (d) bellek ve kare süresi
  (1080p + 4K, 3 katman × 2 halka) ve `maxLayers` değeri; (e) `bodyLight` işaretinin `fromLegacyEffect` ile beş beden efektinin tamamına düşmesi.
- Sonra (kapsam dışı): hedef nesnenin Sahne listesinde fx rozeti, katman bileşiminde "üstte olan örter" kipi, çoklu seçimle toplu hedefleme, hedefli `postfx`.
- **E1 sonucu (2026-12-14, `studio/lab/fx/SONUC-F19.md`):** (a)-(c) olumlu; bileşim toplamsal+kıskaç yerine screen (anlam aynı: ışık ekler). (d) Mac headless 1080p: taban 2,1 ms, 3 katman × 2 halka 11,4 ms, + tüm-çıktı 6 halka 19,0 ms; halka ≈1,5 ms (1080p) / ≈8 ms (4K). `maxLayers 3`, `maxLayerRings 6` kalır. RTX 5070 ölçülmedi.
