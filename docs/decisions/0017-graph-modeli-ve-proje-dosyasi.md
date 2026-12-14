# 0017: Graph modeli, undo/redo ve proje dosyası

- **Durum:** Kabul (2026-12-01; kullanıcı teyit etti); §5 son cümle yerini aldı: 0036 (2026-12-13)
- **Tarih:** 2026-12-01
- **İlgili:** ADR-0003, ADR-0006, ADR-0012, ADR-0015, ADR-0016, ADR-0018, ROADMAP F5–F8, `docs/phases/F4-rapor.md`
  ("F5'e taşınan zorunlu kriterler"), `legacy/app/lab/proje-durum/` (D8 denemesi)

## Bağlam

ADR-0003: proje JSON olarak saklanan tek bir graph; Sahne ve Node görünümleri aynı modeli düzenler; her işlem graph
değişikliğidir (undo/redo ve Node görünümü buna dayanır). ADR-0015: arayüz durum → DOM eşlemesini graph'ın abonelik
API'siyle yapar. F4 D8 denemesi immer 11.2.14 (`produceWithPatches`) + valibot 1.5.0'ı seçti: 1000 düğümde işlem p95
≤ 0,28 ms, geri al 0,21 ms, tam doğrulama 1,5 ms. F4 incelemesi F5'e üç zorunlu kriter taşıdı: prototip anahtarı
güvenliği; her işlemin şemayla aynı doğrulayıcıdan geçmesi, değişmez alanların yamalanamaması, döngü ve çift bağlama
kuralı; `autoFreeze`'in çağıranın nesnesini dondurması.

F6 (nesneler, Inspector), F7 (sinyaller, bağlama), F8 (beden efektleri) bu modelin üstüne kurulur; model onları
kilitlememeli, ama F5'te kullanılmayan alan da eklenmemeli (eklemek = sürüm taşıması, ucuz).

## Seçenekler

### A. Komut tabanlı değişmez durum (immer yamaları) + valibot şeması, tek doğrulayıcı
Her değişiklik düz JSON bir komuttur; komut immer tarifine çevrilir, dokunulan varlıklar dosya şemasının aynı
parçalarıyla ve aynı kural modülüyle doğrulanır; geçmiş yama çiftleri tutar.
- Artı: F4'te ölçüldü; komutlar serileşir (kumanda, günlük, test); dosya ve işlem doğrulaması tek kaynak.
- Eksi: Komut listesi elle bakım ister.

### B. Değişebilir nesne + olay yayını, undo için komut deseni (do/undo elle)
- Artı: Bağımlılık yok.
- Eksi: Her işlem için ters işlem elle yazılır; hata kaynağı; F4 verisi yok.

### C. CRDT (Yjs) + UndoManager
- Artı: İleride çok kullanıcılı düzenleme.
- Eksi: Y tiplerine bağlar, ihtiyaç yok (F4'te ret).

## Karar

**A.**

### 1. Çalışma durumu (runtime)
```
state = {
  version: 1,                         // proje biçimi sürümü
  meta: { name, created },            // created: ISO tarih, yeni projede bir kez
  nodes: { [id]: Node },              // kimlik anahtarlı sözlük (yama yolu kararlı)
  order: [id, ...],                   // çizim ve Outliner sırası (alttan üste); her düğüm tam bir kez
  connections: { [id]: Connection },
}
Node = { id, type, kind, name, enabled, params: { [key]: number | boolean | string } }
Connection = { id, kind: 'signal',
               from: { node, output },         // sinyal düğümünün çıkışı
               to:   { node, param },          // hedef düğümün sayı parametresi
               map:  { range: [a, b], smooth, curve, invert } }
```
- **Düğüm türleri (`kind`):** `object` (sahnede çizilen her şey: şekil, metin, görsel, video, model, parçacık, beden
  efekti), `signal` (sayı üreten: LFO, ses bandı, el, poz, telefon), `operator` (görüntü işleyen; Node görünümü için
  ayrılmış, F5'te örneği yok). `type` operatör kimliğidir (ADR-0018); `kind` oluşturulurken manifestten yazılır ve
  dosyada saklanır (operatörü eksik düğüm de türünü korur).
- **Parametre tanımı tek kaynak:** operatör manifestinin `params` belirtimi (ADR-0018). Şema, komut doğrulaması,
  varsayılanlar, Inspector (F6) ve bağlanabilirlik (F7) bunu okur. Platformun tüm `object` düğümlerine eklediği ortak
  parametreler (F5: `opacity` 0..1) core config'tedir; operatör aynı adı tanımlayamaz.
- **Yalnız durum, görünüm yok:** seçim, panel düzeni, kamera/projektör/kalibrasyon ayarları proje durumunda değildir
  (kullanıcı ayarı ya da kurulum dosyası). Hiyerarşi (grup/ebeveyn) yok; gerektiğinde sürüm taşımasıyla eklenir.
- **Yüz koruma ve siyah zemin modelde yoktur:** ne düğüm alanı, ne proje alanı, ne komut bunları değiştirebilir
  (ADR-0006). Şema kök düzeyde bilinmeyen anahtarı reddeder.

### 2. Kurallar (`core/graph/rules.js`, dosya yüklemesi ve komutlar aynı modülü kullanır)
1. Kimlik deseni config'te (`^[A-Za-z][A-Za-z0-9_-]{0,63}$`); kimlikleri sistem üretir (`n_…`, `c_…`, rastgele,
   çakışma denetimli). Tamsayı gibi kimlik olamaz (anahtar sırası), `__proto__` desene uymaz.
2. **Prototip güvenliği:** tüm sözlük aramaları `Object.hasOwn` ile; `in` ve çıplak `obj[id]` doğruluk sınaması yok.
   `constructor`, `toString`, `hasOwnProperty` geçerli kimliklerdir ve testlerde kullanılır.
3. **Değişmez alanlar:** düğümde `id`, `type`, `kind`; bağlantıda `id`, `kind`, `from`, `to`. Hiçbir komut bunları
   yazamaz (komutlar alan bazında beyaz listeli; genel `Object.assign` yok).
4. Bağlantı kaynağı `kind: 'signal'` düğüm ve manifestte tanımlı bir `output`; hedef parametre manifestte
   `type: 'number'` ve `bindable !== false`. Kendine bağlantı yok.
5. **Çift bağlama yok:** bir `(to.node, to.param)` çiftine en çok bir bağlantı. Birden çok sinyali karıştırmak ileride
   bir karıştırıcı sinyal operatörüyle yapılır.
6. **Döngü yok:** sinyal düğümlerinin parametreleri de bağlanabilir (LFO hızını başka sinyal sürer); sinyal bağımlılık
   grafiği yönlü ve döngüsüz olmalı. Bağlantı eklenirken DFS ile denetlenir; dosya yüklemesinde tüm graph için.
   Değerlendirme sırası (F7) topolojik sıradır.
7. Düğüm silinince ona giren/çıkan bağlantılar aynı işlemde silinir (tek geri al adımı).
8. Değerler sonlu (`NaN`, `Infinity` yok), aralık içinde; durumda `undefined` yok (`null` da kullanılmaz, alan ya
   vardır ya yoktur).

### 3. Komutlar ve store
Komutlar düz JSON'dur (`{ type, ... }`), tek listede (`core/graph/commands.js`):
`node.add {type, name?, params?, index?}` · `node.remove {id}` · `node.rename {id, name}` ·
`node.setParam {id, key, value}` · `node.setParams {id, values}` · `node.setEnabled {id, enabled}` ·
`node.move {id, index}` · `connection.add {from, to, map?}` · `connection.remove {id}` ·
`connection.setMap {id, map}` (yalnız `map` alanları) · `project.rename {name}`.

İşlem hattı: komut yükü valibot komut şemasıyla doğrulanır → immer tarifi taslağı değiştirir → **dokunulan düğüm ve
bağlantılar dosya şemasının aynı varlık şemalarıyla** ve aynı kural modülüyle (artımlı: döngü denetimi yalnız
`connection.add`'de) doğrulanır → hata varsa tarif atar, immer durumu atar, durum ve geçmiş değişmez.

```
const store = createStore({ registry, config })
store.state                                   // dondurulmuş anlık görüntü (immer autoFreeze açık)
store.dispatch(cmd, { coalesceKey? })         // → { ok: true, id? } | { ok: false, error: { code, message, path } }
store.undo() / store.redo()                   // → boolean;  store.canUndo / store.canRedo
store.load(state)                             // yeni/açılan proje; geçmişi sıfırlar
store.subscribe(fn)                           // → unsubscribe
  fn({ state, prev, patches, origin, command })   // origin: 'dispatch' | 'undo' | 'redo' | 'load'; load'da patches null
```
- Dinleyiciler eşzamanlı, abonelik sırasıyla çağrılır; birinin hatası diğerlerini durdurmaz (yakalanır, `console.warn`).
- **Geçmiş:** girdi `{ patches, inverse }`; sınır config'te (`history.limit`). Aynı `coalesceKey` ile art arda gelen
  komutlar (kaydırıcı sürükleme) tek adımda birleşir; geri al/yinele birleşme zincirini keser. Yeni komut yinele
  yığınını temizler. Boş işlem (yama yok) geçmişe girmez. Geçmiş diske yazılmaz.
- **autoFreeze:** store dışarıdan aldığı her nesneyi (`load` girdisi, komut yükü) `structuredClone` ile kopyalar;
  çağıranın nesnesi dondurulmaz. Durum nesneleri donmuştur, tüketiciler değiştirmez, kopyalar.
- `enablePatches()` bir kez; `Map`/`Set` eklentileri kullanılmaz (düz nesne).

### 4. Proje dosyası
```json
{
  "format": "playground",
  "version": 1,
  "meta": { "name": "Adsız", "created": "2026-12-01T22:00:00.000Z" },
  "nodes": [ { "id": "n_k3j9x0", "type": "shape", "kind": "object", "name": "Şekil 1", "enabled": true,
               "params": { "form": "rect", "x": 0, "y": 0, "opacity": 1 } } ],
  "connections": []
}
```
- Uzantı `.studyo` (içerik UTF-8 JSON, 2 boşluk girinti, sonda `\n`). Dosyada `nodes` dizi (sıra = `order`),
  bağlantılar ekleme sırasıyla. **Kanonik yazım:** anahtar sırası sabit (yazıcı nesneleri sabit sırayla kurar,
  parametreler manifest sırasıyla); aynı durum her kayıtta aynı baytları verir. Değişiklik zamanı dosyaya yazılmaz.
- **Şema:** valibot; tür başına düğüm şeması manifestten üretilir (`variant('type')`), kök `strictObject`. Bütünlük
  (yinelenen kimlik, var olmayan uç, kural 4–6) `rawCheck` içinde aynı kural modülüyle, hata yolu
  (`nodes.3.params.opacity`) ile. Kullanıcıya giden tüm mesajlar Türkçe: şema kurucuları her eyleme mesajı açıkça verir.
- **Yükleme hattı:** metin (boyut ≤ config `project.maxBytes`) → `JSON.parse` → `format` denetimi → `version`:
  güncelden büyükse ret ("daha yeni bir sürümle kaydedilmiş"), küçükse `migrations[v]` ile sırayla yükseltme →
  doğrulama → çalışma durumu → `store.load`. Taşıma işlevleri saf ve testlidir (`core/project/migrate.js`).
- **Operatör sürümleri arası esneklik:** dosyada eksik parametre → manifest varsayılanı; manifestte artık olmayan
  parametre → atılır ve yükleme sonucunda uyarı olarak döner. Parametre yeniden adlandırma gerekirse operatör
  manifestine sürüm + taşıma eklenir (ilk ihtiyaçta, proje sürümüyle).
- **Eksik operatör:** kayıtlı olmayan `type` reddedilmez; düğüm genel şemayla (`params`: anahtar deseni
  `^[a-z][A-Za-z0-9_.]*$`, değer sayı/bool/metin) olduğu gibi tutulur, çizilmez, bağlantıları korunur, kaydedince
  değişmeden yazılır. Yükleme sonucu bunları uyarı olarak listeler.

### 5. Otomatik kayıt
`core/project/autosave.js` store'a abone olur; son değişiklikten `autosave.delayMs` sonra (config) kanonik metni
`platform.autosave.write`'a verir (ADR-0016). Kapanış/sayfa gizlenirken `flush` (son değişiklik kaybolmaz). Açılışta
`platform.autosave.read()` → geçerliyse yüklenir (geçmiş boş), geçersizse metin `keepCorrupt` ile saklanır, boş proje
açılır, `notify('warn')`. Açılıştaki geri yükleme yazma tetiklemez. Açık bir dosyaya "Kaydet" ayrı ve kullanıcı
eylemidir; otomatik kayıt kullanıcının dosyasının üstüne yazmaz.

## Sonuçlar

- Kolaylaşan: Undo/redo, otomatik kayıt, kumanda (komutlar ağdan gelebilir), Node görünümü ve testler aynı komut
  hattını kullanır. Dosya ve işlem doğrulaması ayrışamaz.
- Zorlaşan: Yeni düzenleme türü = yeni komut (ve testi). Görüntü bağlantıları (Node görünümü), hiyerarşi, operatör
  sürümleri ileride proje sürüm taşıması ister.
- F7: bağlantıların değerlendirmesi (aralık, yumuşatma, eğri, ters; topolojik sıra) bu modelin üstünde, render
  köprüsüne kare başı parametre olarak girer (ADR-0018). F6: Inspector parametre belirtimini okur, sürekli kontroller
  `coalesceKey` verir.
- Doğrulanacaklar: artımlı doğrulamalı komut maliyetinin 1000 düğümde p95 ≤ 2 ms kalması (F4 ölçümü doğrulamasızdı);
  `structuredClone`'un Electron 45 renderer'ında ve Node 22+'da aynı davranışı; valibot `variant` + `rawCheck` ile
  eksik operatör düğümlerinin aynı dizide genel şemaya düşmesi (gerekirse `union` ya da ön sınıflandırma).
- **Ek (F19, 2026-12-14):** yeni komutlar `node.setTargets` (fx hedefi, ADR-0042) ve atomik `nodes.paste` (birden çok düğüm + bağ, tek geri al adımı; pano `core/graph/clipboard.js`, ADR-0043). `node.remove` fx `targets` temizliğini aynı tarifte yapar.
