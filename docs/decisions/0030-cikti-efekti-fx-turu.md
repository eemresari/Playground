# 0030: Çıktı efekti (`fx`) türü: program çıktısı üstünde sıralı son işlem zinciri

- **Durum:** Kabul (kullanıcı onayı 2026-12-03; çift bloom kabul)
- **Tarih:** 2026-12-03
- **İlgili:** ADR-0005, ADR-0006, ADR-0011, ADR-0017, ADR-0018, ADR-0019, ADR-0021 (§5 son işlem), ADR-0026; ROADMAP F10a

## Bağlam

Kullanıcı (2026-12-03) Kütüphane'den sürükleyip ekleyeceği **çıktı efektleri** istiyor: Bloom, iz (AfterImage), RGB kayması,
kromatik sapma, film gren, piksel, kenar (Sobel), nokta ekran, LUT, bulanıklık, sepya, bleach bypass, anamorfik vb.
(three 0.181.2 `three/addons/tsl/display/*`). Bugün:
- `core/render/postfx.js` yalnız `needs: ['body']` düğümü açıkken kurulur, ayarları `config.postfx`'te sabittir, arayüzü ve proje kaydı yoktur
  (ADR-0021 §5). Programın tamamını (nesneler dahil) işleyen, kullanıcıya açık bir yol yok.
- Manifest `kind` değerleri `object | signal | operator`. `operator` Node görünümü için **ayrılmış** (ADR-0018 §2); örneği yoktur.
- Güvenlik bileşimi (`safety.js`) programdan sonraki son geçiştir ve hiçbir operatör ona dokunamaz (ADR-0006, ADR-0018 §4).
- Çıktı zemini saf siyah `0x000000` (ADR-0006). Bloom/bulanıklık/gren gibi efektler zemini bozabilir (postfx.js bunu `blackFloor` ve hale
  sınırıyla çözüyor; ölçüm: bloom kuyruğu köşede ~0,002).
Parametreleri sinyale bağlamak (ör. bas → bloom şiddeti) projenin özü; çözüm graph düğümü olmalı.

## Seçenekler

### A. Yeni `kind: 'fx'` graph düğümü, zincir sırası `order`, tek platform geçişi
- Artı: Kütüphane, Inspector, undo/redo, kaydet, sinyal bağlama, `enabled`, yeniden sıralama (`node.move`) mevcut altyapıyla çalışır;
  ADR-0017/0018 modeli bozulmaz; güvenlik bileşimi aynen sonda kalır.
- Eksi: `kind` kümesi genişler (spec/validate/schema/outliner/bridge); Outliner'a "Çıktı efektleri" bölümü gerekir.

### B. Mevcut ayrılmış `operator` türünü kullanmak
- Artı: yeni tür yok.
- Eksi: `operator` Node görünümü için ayrıldı (port/bağlantı modeli); anlamı karışır, ileride çakışır. **Reddedildi.**

### C. Genel (graph dışı) son işlem listesi: `postfx`'in genişletilmesi
- Artı: graph'a dokunmaz.
- Eksi: Kütüphane'den sürükleme, undo, sinyal bağlama ve proje kaydı için ikinci bir model gerekir (ADR-0017 "tek graph" ilkesine aykırı). **Reddedildi.**

### D. Efektleri `object` yapıp program sahnesine quad olarak koymak
- Artı: yeni tür yok.
- Eksi: `object` programın çıktısını okuyamaz (kendi sahnesine çizer); yalnız renderer hedefini okuyan yol açmak ADR-0018 §3'ü (hedef yasak) bozar. **Reddedildi.**

## Karar

**A.** Kabul edilmiş ADR'lerin kararlarını değiştirmez; ADR-0018 manifest `kind` kümesine `fx` ekler, `operator`'ın ayrılmışlığını korur.

1. **Manifest.** `kind: 'fx'`, `params` (ParamSpec; sayılar `config.js`'te; sayılar `bindable`), zorunlu `fx: { black: 'zero' | 'halo' | 'lifts', feedback?: boolean }`.
   `needs` ve `edit` yoktur. Platform her `fx` düğümüne ortak `mix` (0..1, Karışım; `config.fxParams`) ekler, operatör aynı adı tanımlayamaz
   (`object` için `opacity` emsali). Örnek: `{ build(input, env) → TSL node, setParams(params, changed), update?(frame), dispose() }`.
   `input`: önceki halkanın çıktısı (TSL doku düğümü); `env`: `{ time, aspect, size, previous? }`. Operatör renderer'a, çıktı hedeflerine,
   yüz uniform'larına ve safety'ye erişmez (`env`'de yoktur).
2. **Zincir sırası.** `state.order` içindeki `fx` düğümlerinin göreli sırası; önce gelen önce uygulanır. Sıralama mevcut `node.move` ile
   (yeni komut yok). `enabled: false` ya da `mix = 0` halka atlanır. Zincir anahtarı (kimlik, tür, `enabled`, sıra) değişince tek QuadMesh
   fragment zinciri yeniden kurulur; parametre değişimi yalnız uniform (derleme yok). `config.fx.maxActive` aşılırsa fazlası atlanır ve Inspector'da tek satır ipucu.
3. **Konum.** program render → mevcut `postfx` (beden düğümü varken; **değişmez**) → **fx zinciri** → kalibrasyon deseni → **güvenlik bileşimi**
   (yüz koruma, karartma) → projektör ve önizleme. `fx` düğümü yok ya da hepsi atlanmışsa geçiş kurulmaz ve çıktı bayt bayt aynıdır.
   `safety.js`, `output.js`, `postfx.js` bu ADR ile değişmez. Yüz elipsi ve karartma fx çıktısını da kısar; fx yüz korumayı kapatamaz.
4. **Siyah zemin.** Her fx manifestte sınıfını bildirir; platform sınıfa göre koruma uygular, sonra `mix(input, çıktı, mix)`:
   - `zero`: piksel başı siyah → siyah (RGB kayması, sepya, gren…); platform dokunmaz, test kanıtlar.
   - `halo`: ışık yayar (bloom, bulanıklık, anamorfik, iz); eklenen ışıktan `config.fx.blackFloor` çıkarılır (`out = in + max(out − in − floor, 0)`, postfx emsali).
   - `lifts`: siyahı kaldırabilir (LUT, bleach bypass); girdi parlaklığı ≈ 0 olan pikselde çıktı 0'a doğru karıştırılır (`smoothstep(0, config.fx.blackEps, maxBileşen(input))`).
   Zorunlu sınama: tümüyle siyah girdi → her fx için, varsayılan ve uç parametrelerde, tümüyle `(0,0,0)` çıktı (birim + e2e).
5. **Geri besleme.** `feedback: true` ise platform fx başına bir önceki-kare HalfFloat hedefi verir (`env.previous`); boyut değişince sıfırlanır;
   koruma uygulandıktan sonra yazılır (siyah sürüklenmesi olmaz). Three'nin kendi durumlu düğümleri (AfterImage) kendi tamponunu yönetir.
6. **Hata yalıtımı.** `build`/`update` atarsa o halka atlanır, bir kez `console.warn`, zincir sürer.
7. **Nesne mi çıktı efekti mi.** Girdi okumayan, kendi başına görüntü üreten = `object` (quad; konum/boyut/`edit`). Program çıktısını okuyup işleyen = `fx`.
8. **Arayüz (ADR-0011).** Yeni ekran yok: Kütüphane'ye "Çıktı efektleri" grubu (mevcut grup başlığı + kart deseni), Sahne panelinde aynı satır deseniyle
   "Çıktı efektleri" bölümü (sürükleyerek sıralama = `node.move`), Inspector mevcut kontroller. Nesne konumu/edit/bırakma noktası yoktur.
9. **Proje dosyası.** `kind` yeni değer alır; sürüm artmaz (eski dosyalar `fx` içermez, geriye uyumlu). `fx`'li dosyayı eski sürüm açamaz (kabul).

## Sonuçlar

- Kolaylaşır: sinyale bağlı efektler, sıralı zincir, her efektin tek tip güvenlik ve siyah zemin sınaması, F10b/F10c'nin üreteç/işleyici ayrımı.
- Zorlaşır: `kind` kümesinin her tüketicisi (spec, validate, schema, outliner, library, bridge) güncellenir; zincir derleme maliyeti ve çoklu geçişli düğümlerin
  (bloom, bulanıklık) bellek ve süre bütçesi izlenir (`maxActive`, FPS eşiği faz planında).
- Çift işlem: beden efekti açıkken `postfx` (varsayılan bloom açık) ile kullanıcının eklediği `fx` Bloom birlikte uygulanır. `postfx`'in `fx` altına
  taşınması bu ADR'nin kapsamında değil (Sonra, ayrı karar).
- Etkilenen: `core/graph/{spec,schema}.js`, `operators/{types,validate,registry}.js`, `core/render/{bridge,index}.js` + yeni `core/render/fx.js`,
  `ui/outliner-model.js`, `ui/panels/{library,scene}.js`, `config.js` (`fx`, `fxParams`), `operators/README.md`.
- Doğrulanacak (faz planında lab görevleri): (a) addon düğümlerinin tek fragment zincirinde art arda kullanımı (afterImage→bloom→anamorphic→film F8'de çalışıyor;
  diğerleri `lab/fx`); (b) `pixelationPass` sahne ister, `motionBlur` hız tamponu ister, ikisi doğrudan fx olamaz (kendi TSL piksel; yön bulanıklığı);
  (c) `lifts` formülü ve `blackEps`/`blackFloor` değerleri ölçümle; (d) HalfFloat zincir ve 8-bit çıkışta saf siyah; (e) `feedback` hedefinin boyut değişimindeki davranışı.
- **Ek (F19b, 2026-12-14):** ADR-0042 bu ADR'nin "fx programın tamamını işler" kuralını genişletti: fx'e `targets` ile nesne hedefi verilebilir (ayrı katman, screen bileşim, postfx öncesi). Hedefsiz fx'ler bu ADR'deki gibi çalışır.
