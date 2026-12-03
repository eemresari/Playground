# Operatör yazma rehberi

Her operatör `operators/<id>/` altında bir klasördür. `index.js` default export'u bir **manifest**'tir; `registry.js`
derlemede bunu `import.meta.glob` ile bulur, `validateManifest`'ten geçirir ve kütüphaneye koyar. Başka kayıt gerekmez.
`_` ile başlayan klasörler (`_template/`, `_legacy/`) kütüphaneye girmez. Karar: ADR-0018. Tipler: `types.js`.

Başlamak için `_template/` klasörünü kopyala, `id`'yi klasör adıyla aynı yap. Gerçek örnek: `shape/`.

## Manifest

| Alan | Açıklama |
|---|---|
| `id` | Klasör adıyla aynı. Düğümün `type`'ı; **sonradan değişmez** (proje dosyaları buna bağlı). |
| `kind` | `object` (sahnede çizilen), `signal` (sayı üreten), `operator` (ayrılmış, F5-F8'de örnek yok). |
| `name`, `description`, `tags`, `order`, `thumbnail` | Kütüphane kartı. `thumbnail`: `import t from './thumb.svg?raw'` (200x96). |
| `params` | **Tek kaynak**: şema, varsayılan, Inspector, bağlanabilirlik. Aşağıda. |
| `outputs` | Yalnız `signal`: `{ anahtar: { label, min, max } }`. |
| `needs` | İstenen platform girdileri: `body`, `camera`, `audio`, `hand`, `pose` (F7/F8). `audio`: `ctx.inputs.audio.frame()` (skaler öznitelikler) ve `raw()` (ADR-0028: `{ wave, spectrum, sampleRate }` ya da null; sağlayıcının tamponları, salt okunur, her karede çağır, referans saklama). |
| `edit` | İsteğe bağlı (ADR-0029): Düzenle görünümünde sürükle/boyutlandır. `{ pos: ['x','y'], rotation: 'rotation' \| null, size: { w?, h? } \| { s } }`; hepsi manifestte var olan `number` parametre (`validateManifest` denetler). Yoksa nesne yalnız Inspector'dan düzenlenir (gövde efektleri taşımaz). |
| `create(ctx)` | Örneği kurar (async olabilir). |

### Parametre belirtimi (`params`)

Anahtarlar düz ve `^[a-z][A-Za-z0-9_.]*$` desenine uyar (iç içe nesne yok; gruplama `group` ile).

| `type` | Alanlar |
|---|---|
| `number` | `min`, `max`, `default`, `step?`, `unit?`, `label`, `group?`, `bindable?` (false değilse sinyale bağlanır) |
| `bool` | `default`, `label`, `group?` |
| `color` | `default: '#rrggbb'`, `label`, `group?` |
| `enum` | `options: [{ value, label }]`, `default` (seçeneklerden biri), `label`, `group?` |
| `text` | `default`, `maxLength`, `label`, `group?` |
| `node` | `accept: 'maskSource'`, `label`, `group?`. `default` yazılmaz (her zaman `''` = "Kamera bedeni"), bağlanamaz. Değer `''` ya da başka bir düğümün kimliği; kural 10 düğümün var olmasını, manifestinde `maskSource` taşımasını ve kendisi olmamasını ister (`node-unknown` / `node-kind` / `node-self`). Hedef silinince başvuru aynı geri al adımında `''` olur; dosya yüklemede geçersiz başvuru `''` + `dangling-ref` uyarısı |
| `asset` | `accept: 'image' \| 'video' \| 'model'`, `label`, `group?`. `default` yazılmaz (her zaman `''`), bağlanamaz. Değer `''` ya da varlık kimliği (sha256); kural 9 kimliğin projenin `assets` tablosunda ve doğru türde olmasını ister (ADR-0020 §7) |

Manifestin üst düzey `maskSource: { asset }` beyanı (isteğe bağlı) nesnenin beden maskesi kaynağı olabildiğini söyler:
`asset` aynı manifestteki `accept: 'image'` varlık parametresidir ve `edit` (`pos` + `size.h`) şarttır (plan F9b-4 §2.2).

`group`: `'temel'` (5-8 anlaşılır ayar) ya da `'gelismis'`. Etiketler Türkçe.
**`opacity` ortak parametredir**: platform her `object` düğümüne ekler (core config `objectParams`); operatör aynı adı
tanımlayamaz (`validateManifest` reddeder). Varsayılan değerleri `paramDefaults(manifest)` verir.

`validateManifest(manifest, { folder, reservedKeys, keyPattern })` hata iletileri dizisi döner (boş = geçerli);
`assertManifest` fırlatır. Kontroller: `id` = klasör, `kind`, `min < max`, varsayılan aralıkta, enum varsayılanı
seçeneklerde, ayrılmış anahtar yok, `signal` için `outputs`.

## Örnek (`create` dönüşü)

```
object: { objects?, light?, update?(frame), setParams(params, changed), trigger?(), reset?(), stats?(), dispose() }
signal: { update?(frame), read(), setParams(params, changed), dispose() }
frame = { dt, now, outAspect }
```
- `setParams(params, changed)`: `params` donmuş düz nesne (çözülmüş değerler). İlk çağrı `create`'ten hemen sonra,
  `changed` verilmeden ya da tüm anahtarlarla. Sonra yalnız değişen anahtarlar: **yalnız onları uygula**.
  `changed` dizi ya da `Set` olabilir.
- `bounds()` (isteğe bağlı, `edit` ile; ADR-0029): `{ w, h, ox?, oy? }` dünya biriminde, döndürmeden önce, `(x, y)` merkezli, sonlu pozitif. `ox`/`oy` (isteğe bağlı, varsayılan 0):
  kutu merkezinin `(x, y)`'ye göre yerel ofseti (ör. sol/sağ hizalı metin); Düzenle onu döndürüp konuma ekler.
  Yoksa platform `edit.size` anahtarlarından türetir. `dispose` sonrası fırlatmaz. Sayılar operatörün `config.js`'inde.
- `update(frame)` her kare; `enabled: false` iken çağrılmaz. Kare başı CPU işini sınırla, GPU'da yapılabileni GPU'ya bırak.
- `dispose()` tüm geometri, materyal ve texture'ı bırakır.

## Bağlam (`ctx`)

- `ctx.opacity`: TSL uniform (düğümün `opacity x enabled`). **Tüm materyallerin opaklığı bununla çarpılır**:
  `material.opacityNode = ctx.opacity` (kendi alfan varsa `ctx.opacity.mul(alfa)`).
- `ctx.space.outAspect()`: projektör uzayı dikeyde [-1, 1] (y yukarı), yatayda [-outAspect, outAspect].
- `ctx.renderer`: yalnız kaynak/compute için. `clearColor`, çıktı hedefleri, `setRenderTarget` yasak.
- `ctx.face` (`world`, `dim`, `soft`): yüz elipsi uniform'ları; spawn'ı yüzden uzak tutmak / ek yumuşak kısma için, zorunlu değil.
- `ctx.assets` (ADR-0020 §9; biçim `types.js` `OperatorAssets`): `texture(id)`, `video(id)`, `gltf(id)` söz döner,
  ret `AssetError { code: 'missing'|'decode'|'too-large'|'unsupported' }`. Kural: her istek (başarılı ya da başarısız)
  `release(id)` ile bırakılır; `src` değişince yeni istek + eskisini bırak, geç gelen eski sözü belirteçle yok say.
  Yüklenen varlık operatörde kullanılamazsa `fail(id, err)`. `src === ''` ya da hata → `placeholder({ width, height })`.
  URL üretme, `platform/` içe aktarma; örnek: `image`, `video`, `model`.
- `ctx.body` (`needs: ['body']`, F8).

## Zorunlu kurallar

1. **Yüz koruma platformdadır.** Güvenlik bileşimi program sahnesinin son geçişidir; kapatma/atlama yolu açma. Çok parçacıklı
   operatörde spawn'ı `ctx.face` ile yüzden uzak tut.
2. **Opaklık:** her materyalin opaklığı `ctx.opacity` ile çarpılır.
3. **Siyah zemin:** zemine ışık ekleme, `clearColor`'a dokunma.
4. **Sayılar config'te:** `operators/<id>/config.js`; manifest sayıları buradan alır, koda gömülmez.
5. **WebGPU sınırı:** instanced nesnede en fazla 8 vertex buffer; yeni veriyi mevcut vec4'lere paketle.
6. **Çevrimdışı:** varlıklar yerelde. Dışarıdan kod/shader alırsan kaynağı ve lisansı `THIRD_PARTY.md`'ye ve
   `docs/libraries/CATALOG.md`'ye yaz.
7. **İçe aktarma sınırı (ADR-0016 §2):** yalnız `three`, `three/tsl`, `three/webgpu`, `core/render`'ın operatöre açtığı
   yardımcılar ve kendi klasörün. `legacy/`, `platform/`, `ui/` yok.
8. TSL/three API'sini `node_modules/three` `.d.ts` ve örneklerinden doğrula; three'yi yükseltme.

## Eski efekt köprüsü (F8)

`_legacy/bridge.js` `fromLegacyEffect(effectManifest, portConfig)` ile eski efektleri bu sözleşmeye sarar (ADR-0018 §7).
F8: 5 efekt (`gommage`, `silhouetteGlow`, `neonGlitch`, `hologram`, `cyberScan`) bu köprüyle taşındı; her biri
`index.js` (köprü çağrısı) + `effect.js` (legacy kopyası) + `config.js` + `thumb.svg`. Köprüyü yalnız bu 5 klasör içe
aktarabilir (U-BOUND-6); paylaşılan kod her efektin klasörüne kopyalanır. `needs: ['body']` → `ctx.body` (`camAspect`
TSL düğümü, sayı için `camAspectValue()`; `store`/`dist` salt okunur görünüm) ve `ctx.builtin.{texture(name,{repeat}),
gltf(name)}`; `needs: ['hand'|'pose']` → `ctx.inputs.hand|pose.frame()` (ADR-0021 §3–4). Vision bayatken platform beden
düğümlerinin nesnelerini gizler ve gövde ışığını 0 yapar; operatör yüz korumaya dokunmaz.
F5'te yalnız iskelet; F8 doldurur. Efekt dosyaları `legacy/app/src/effects/<id>/`'den buraya **kopyalanır**.
