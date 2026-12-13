# 0037: Renk bağlama ve Palet

- **Durum:** Kabul (Emre, 2026-12-13, önerilerle)
- **Tarih:** 2026-12-13
- **İlgili:** ADR-0017 (kurallar 4, 5, 7; bağlantı şeması), ADR-0018 (parametre belirtimi, `color`), ADR-0019 (eşleme, sinyal yok → taban),
  ADR-0030 (`fx` türü, siyah sınıfları, konum), ADR-0006 (yüz koruma, saf siyah), ADR-0035 (Grafit), ROADMAP F15c

## Bağlam

Emre (2026-12-13): "Renk parametresini ses/sinyale bağlayamıyorum", "tüm nesnelerin renklerini tek yerden yönetmek istiyorum".
Kararları (tekrar sorulmaz): renk sinyale bağlanınca **paletin renkleri boyunca gezinir** (palet yoksa bağlantının A→B renkleri);
**Palet** hem nesne renklerini çeker hem **isteğe bağlı çıktıyı palete eşler**. Kodda bulunanlar:

- Bağlantı yalnız `type: 'number'` hedefe gider (`rules.js` kural 4, `evaluate.js` `isNumberTarget`). `color` parametresi `'#rrggbb'` metnidir;
  operatör `setParams`'ta onu kendi ayrıştırır (ör. `material.color.set(params.color)`; renk yönetimiyle sRGB metin → doğrusal).
- Bağlantı şeması: `kind: 'signal'` (tek değer), `map: { range, smooth, curve, invert }` (ADR-0017). `range` hedef birimindedir.
- Değerlendirme (`evaluate.js`): `normalize → smooth → eğri → ters → range → [min,max] kırp`. Çözülmüş parametre kopyası köprüde yaşar, store'a
  yazılmaz (taban korunur). `Object.is` ile değişmeyen değer `setParams`'a gitmez.
- Çıktı fx zinciri (ADR-0030): program → postfx → **fx** → kalibrasyon deseni → **güvenlik bileşimi**. Siyah sınıfı `lifts` (girdi ≈ 0 pikselde çıktı 0'a
  karışır). `gradyanHaritaFx` parlaklıktan 4 duraklı gradyan okur ve doğrusal ↔ sRGB'yi kendi çevirir; fx girdisi **doğrusal** sRGB.
- `node` kümesi `kind: 'object' | 'signal' | 'fx'`; "tek örnek" kısıtı yok. Palet için ortak bir model, undo, kayıt ve Inspector gerekir.

## Seçenekler

### 1. Palet nerede yaşar

**A. Graph düğümü, `kind: 'fx'`, operatör `palet` (tek örnek).**
- Artı: undo/redo, kayıt, Outliner, `enabled`, Inspector, çıktı eşleme için fx zinciri hazır (ADR-0030 §2-4); siyah sınıfı ve yüz koruma konumu
  doğrudan geçerli; proje şemasına yeni üst düzey alan yok.
- Eksi: "tek örnek" için yeni manifest bayrağı gerekir; palet "efekt" gibi görünür (Outliner'da "Çıktı efektleri" bölümünde).

**B. Proje düzeyi alan (`state.palette`).**
- Artı: tek örnek doğal, Outliner'da yok.
- Eksi: ADR-0017 "tek graph" ilkesi bozulur; ikinci komut/undo/şema/Inspector yolu; çıktı eşleme için yine bir fx köprüsü. **Reddedildi.**

### 2. Renk nasıl bağlanır

**A. Mevcut `signal` bağlantısını `color` hedefe genişlet; palet rengine bağ ayrı bağlantı türü `palette`.**
- Artı: ADR-0017 modeli aynı (taban korunur, sinyal yok → taban, bağ kalkınca eski renk, düğüm silinince bağ silinir, çift bağlama yok).
- Eksi: şema iki bağlantı türüne ayrılır (`map` yalnız `signal`'de).

**B. Renk değerine `'palette:2'` metni yaz (değer içinde başvuru).**
- Artı: yeni bağlantı türü yok.
- Eksi: taban renk kaybolur (palet silinince renk ne?), `#rrggbb` doğrulaması ve tüm operatörlerin `setParams` ayrıştırması bozulur. **Reddedildi.**

### 3. Palete çekme

**A. Palet eklenince bir kez, tek geri al adımında: sahnedeki her `object`'in `color` parametreleri için `palette` bağı kurulur.**
- Artı: "palet değişince nesneler değişir" canlı bağla sağlanır; geri alınabilir; bağ kalkınca nesne kendi tabanına döner.
- Eksi: yeni eklenen nesneler otomatik bağlanmaz (elle "Palete bağla").

**B. Yalnız bir kez renk değerlerini üstüne yaz (kopya).** Eksi: palet değişince nesneler değişmez, kabul ölçütüne aykırı. **Reddedildi.**

### 4. Çıktı eşleme yeri

**A. `palet` fx'inin kendisi (mix > 0 / `eslestir` açık), fx zincirinde, güvenlik bileşiminden önce.**
- Artı: ADR-0030'un tüm korumaları (siyah sınıfı, mix, hata yalıtımı) hazır; yeni platform katmanı yok; kullanıcı sıralayabilir.
- Eksi: kullanıcı zincirde yeri değiştirebilir (kasıtlı; Bloom'dan önce/sonra).

**B. Platform son işlemi (fx zinciri dışı).** Eksi: ADR-0030 C'nin ikinci model sorunu, sıralanamaz. **Reddedildi.**

## Karar

**1-A, 2-A, 3-A, 4-A.**

1. **Palet = `fx` düğümü `palet` (tek örnek).** Manifest `single: true` (yeni, isteğe bağlı bayrak): `node.add` ikinci örneği `single-instance` kuralıyla
   reddeder (`rules.js`; dosya yüklemesinde de). Parametreler: `count` (2..`config.palette.maxColors`=8, bağlanamaz), `c1..c8` (`color`, bağlanamaz),
   `eslestir` (bool, varsayılan **kapalı**), platformun ortak `mix` (varsayılan 1). `enabled: false` ya da silinmiş palet = palet yok (bağlar tabana döner).
   Renk dışı hiçbir yeni durum yok; **ön ayarlar** `operators/palet/config.js`'te (ad + renk dizisi), Inspector'daki ön ayar satırı seçilince tek
   `node.setParams` (tek geri al adımı) yazar; "hangi ön ayar" saklanmaz.
2. **Sinyal → renk.** `connection.add` `color` hedefe izin verir (parametre `bindable !== false`). Bağlantı biçimi:
   `kind: 'signal'`, `map.range ⊂ [0,1]` (paletin hangi dilimi; varsayılan `[0,1]`), `smooth`/`curve`/`invert` aynı anlam; hedef renk için `map.colors:
   [hexA, hexB]` zorunlu (palet yokken uçlar; `connection.add` varsayılanı `[taban renk, '#ffffff']`). Çözüm: `t = mapValue(...)` (hedef belirtim yerine
   `{min:0,max:1}`) → palet varsa `samplePalette(stops, t)`, yoksa `lerp(A, B, t)` → `'#rrggbb'`. Sinyal yok → taban renk (ADR-0019 aynen).
3. **Palete bağ.** `kind: 'palette'` bağlantı: `from: { node: <paletId>, output: 'c1'..'c8' }`, `to: { node, param }` (`color`), `map` yok. Çift bağlama kuralı
   geçerli (bir renk parametresi ya sinyale ya palet rengine bağlı). Palet silinince bağları da silinir (kural 7). `count` < başvurulan yuva ise çözümde
   son geçerli renge kırpılır (veri silinmez). Arayüzde "Palet 1..N".
4. **Çekme.** Palet ilk eklendiğinde sahnedeki her `kind: 'object'` düğümünün `color` parametreleri, `group: 'temel'` olanlar, sırayla `c1..cN` yuvalarına
   (nesne sırası ve parametre sırası, döngüsel) bağlanır; `node.add` + `connection.add`'ler **tek geri al adımı**. Sonradan eklenen nesne otomatik
   bağlanmaz; renk satırında "Palete bağla ▾ (Palet 1..N)" seçeneği vardır. `fx`, `signal` ve platform rengi çekilmez.
5. **Renk karışım uzayı: OKLab.** Palet duraklarında gezinme ve A→B karışımı OKLab'da (sRGB metin → doğrusal sRGB → OKLab → doğrusal → sRGB metin; kutu dışına
   taşan kanal kırpılır). Gerekçe: sRGB'de karışım gri/çamurlu orta tonlar verir, OKLab algısal olarak düzgündür. Bu CPU'da `core/signals/color.js`
   (saf, bağımlılık yok; ~40 satır, Ottosson matrisleri; doğrulama: bilinen çiftlerle birim testi, culori ile çapraz kontrol `lab/`'da isteğe bağlı).
   Operatörler yine `'#rrggbb'` alır; renk yönetimi (sRGB metin → doğrusal) kendi yoludur, değişmez.
6. **Çıktıyı palete eşle (`eslestir` açık).** `palet` fx'i girdinin parlaklığını (`gradyanHaritaFx` ile aynı formül: Rec.709 Y, sRGB kodlu) paletin
   OKLab gradyanında arar. Gradyan CPU'da **256×1 şerit doku**ya (8 bit sRGB metni, renk yönetimi yok) örneklenir, shader dokuyu okur (böylece nesne rengi
   ile çıktı eşlemesi aynı OKLab sonucunu verir); `fx: { black: 'lifts' }`. Konum ADR-0030 §3 aynen: **yüz koruma öncesi**. Sıfır girdi → ilk durak siyah
   olmasa bile `lifts` platform geçidi çıktıyı `(0,0,0)`'a karıştırır: boş sahne saf siyah kalır. `eslestir` kapalıyken halka atlanır ve `config.fx.maxActive`'e
   sayılmaz (`fxEligible` manifest `fx.gate: 'eslestir'` alanını okur; ADR-0030 §2 "mix = 0 atlanır" ilkesinin genişlemesi). Varsayılan zincir yeri:
   eklendiğinde fx listesinin sonu.
7. **Proje dosyası.** Şema katkılıdır: `map.colors` isteğe bağlı alan, bağlantı `kind` kümesi `['signal','palette']`, yeni operatör `palet`. Sürüm **artmaz**
   (ADR-0030 §9 emsali), göç yok; eski dosyalar (renk bağı, palet yok) bayt bayt aynı yüklenir ve kaydedilir. Yeni dosyayı eski sürüm açamaz (kabul).
8. **Eksik palet.** `palet` operatörü olmayan bir kopyada düğüm "eksik operatör" yolu (ADR-0017) ile korunur, `palette` bağları bağsız kalır, renkler taban.
   **Katman istisnası (F15c3, Emre kararı 2026-12-13):** LUT'un renk bağıyla aynı OKLab sonucunu vermesi için `operators/palet/lut.js`
   `core/signals/color.js`'i, sayıların tek kaynakta durması için `operators/palet/config.js` `src/config.js`'i içe aktarır. İkisi de saf (DOM/three yok).
   Operatör sözleşmesinin "kendi klasörü dışına çıkmaz" kuralına tek istisnadır; `test/unit/structure.test.js` `PALET_SHARED` yalnız bu iki kenarı
   izinler, başka operatöre emsal değildir (genişletmek yeni ADR ister).
9. **Sayılar config'te:** `config.palette` (`maxColors: 8`, `minColors: 2`, `lutSize: 256`, `defaultBlend: '#ffffff'`, `gamutClip: 'clamp'`);
   ön ayarlar `operators/palet/config.js`.

## Sonuçlar

- Kolaylaşır: renk bağlama sayı bağlamayla aynı yoldan (undo, kayıt, `connection.setMap`, "+ Bağla" menüsü); tek yerden renk yönetimi; çıktıya palet
  uygulaması fx altyapısıyla; palet silinince nesneler eski rengine döner.
- Zorlaşır: bağlantı şeması ve komutlar iki türe ayrılır (`signal`/`palette`; `schema.js`, `commands.js`, `rules.js`, `model.js` doküman ve testleri);
  `single` bayrağı yeni kural; evaluator'a renk dalı (her karede renk metni üretimi; `Object.is` ile aynı metin tekrar gitmez); bağlı renk her karede
  `setParams` çağırır, bu yüzden pahalı renk tepkisi olan operatörler denetlenir.
- Etkilenen: `core/signals/{evaluate,map}.js` + yeni `core/signals/color.js`; `core/graph/{rules,schema,commands,spec,model}.js`;
  `operators/{types,validate,registry}.js`; yeni `operators/palet/`; `core/render/{fx,bridge}.js` (`fxEligible` kapısı); `ui/bind/*`,
  `ui/controls/color.js`, `ui/panels/inspector.js`, `ui/panels/scene.js` (Outliner satırı); `config.js` (`palette`); `operators/README.md`.
- Doğrulanacaklar (faz planında görev): (a) renk parametresi olan operatörlerden hangileri `setParams` renk değişince yeniden kurulum/derleme yapıyor
  (ditherFx, taramaFx, kenarFx, asciiFx, gradyanHaritaFx, sesBulutu vb.) → pahalı olanlar `bindable: false` ya da yalnız uniform güncellemeli;
  (b) 256×1 `DataTexture`'ın fx `build()` içinde TSL `texture()` ile okunması (r181, renk yönetimi kapalı, `LinearFilter`); olmazsa yedek:
  `gradyanHaritaFx` desenindeki uniform duraklar (sRGB karışım, ≤ 8 durak; OKLab tutarsızlığı kabul); (c) OKLab dönüşümünün 100 bağlı renk için
  `config.signals.budgetMs` (0,5 ms) içinde kalması; (d) `single` bayrağının `registry`/`validateManifest`/Kütüphane (aynı karttan ikinci ekleme) akışları;
  (e) `fx.gate` eklentisinin `fxEligible` ve Outliner `fxLimitHint` ile tutarlılığı.
- Emre kararları (2026-12-13, kabulle): palete çekme yalnız eklendiği andaki nesneler (sonradan eklenenler "Palete bağla" ile); "Çıktıyı palete eşle" varsayılan kapalı; Palet Inspector'ı ve renk bağ kutusu mevcut Grafit bileşenleriyle, `/tasarim` yok.
