# 0018: Operatör sözleşmesi ve graph → render köprüsü

- **Durum:** Kabul (2026-12-01; kullanıcının gece verdiği özerk karar yetkisiyle, sabah teyit edilecek)
- **Tarih:** 2026-12-01
- **İlgili:** ADR-0003, ADR-0004, ADR-0005, ADR-0006, ADR-0015, ADR-0016, ADR-0017, ROADMAP F5–F8,
  `legacy/app/src/effects/types.js` + `README.md` (eski efekt sözleşmesi)

## Bağlam

ADR-0003: operatörleri Claude yazar, iki görünümde de kullanılır. ADR-0006: operatör sözleşmesi yüz koruma, siyah
zemin ve "sayılar config'te" kurallarını zorunlu alan olarak taşır. ADR-0004: 5 eski efekt F8'de yeni sözleşmeye
taşınır, davranış F2 baseline'ıyla doğrulanır.

Eski efekt sözleşmesi (`EffectManifest` + `EffectInstance`) iyi çalıştı: klasör başına bir efekt, `import.meta.glob`
ile keşif, `create(ctx)` → `{ params, light, objects, update, applyParams, dispose }`. Eksikleri: parametre aralıkları
üç yere dağılmış (`defaults()`, `basic`/`advanced` kontrolleri, `ranges`); parametreler iç içe nesne (yol `a.b.c`);
yüz koruma ve katman opaklığı efektin elle uygulamasına kalmış; her efekt beden (maske) girdisini varsayıyor.

F5 hedefi: graph → render köprüsünün en ince hali; F6 nesneleri, F7 sinyalleri ve F8 beden efektleri aynı sözleşmeye
oturmalı.

## Seçenekler

### A. Eski sözleşmenin evrimi: düz parametre belirtimi + tür (`kind`) + platform bileşiminde yüz koruma
- Artı: Eski efektler küçük bir köprüyle taşınır; yazarlar tanıdık kalıbı kullanır; parametre belirtimi tek kaynak olur.
- Eksi: Köprü geçiş dönemi kodu.

### B. Tamamen yeni, düğüm-port tabanlı sözleşme (TD tarzı giriş/çıkış portları, her operatör bir render geçişi)
- Artı: Node görünümüne doğrudan uyar.
- Eksi: MVP'de (Sahne görünümü) gereksiz karmaşıklık; eski efektler yeniden yazılır; F4/F8 takvimini bozar.

## Karar

**A.**

### 1. Manifest (`src/operators/<id>/index.js` default export)
```
{
  id: 'shape',                       // klasör adı = düğümün `type`'ı; sonradan değişmez (dosyalar buna bağlı)
  kind: 'object' | 'signal' | 'operator',
  name, description, tags?, order?, thumbnail?,     // kütüphane kartı (thumbnail: ?raw SVG)
  params: { [key]: ParamSpec },      // TEK KAYNAK: şema, varsayılan, Inspector, bağlanabilirlik
  outputs?: { [key]: { label, min, max } },          // yalnız signal: bağlanabilir çıkışlar
  needs?: ['body' | 'camera' | 'audio' | 'hand' | 'pose'],   // platformdan istenen girdiler (F7/F8)
  create(ctx) → Instance | Promise<Instance>,
}
ParamSpec =
  | { type: 'number', min, max, default, step?, unit?, label, group?: 'temel' | 'gelismis', bindable?: true }
  | { type: 'bool',  default, label, group? }
  | { type: 'color', default: '#rrggbb', label, group? }
  | { type: 'enum',  options: [{ value, label }], default, label, group? }
  | { type: 'text',  default, maxLength, label, group? }
```
- Anahtarlar düz ve deseni `^[a-z][A-Za-z0-9_.]*$` (nokta, eski iç içe yolları düz anahtar olarak taşımak için).
- **Sayılar config'te:** belirtimdeki tüm sayılar operatörün `config.js`'inden gelir (ADR-0006 madde 5).
- Keşif: `src/operators/registry.js` `import.meta.glob('./*/index.js', { eager: true })`; `_` ile başlayan klasörler
  (`_template`, `_legacy`) kütüphaneye girmez. `validateManifest` her manifesti açılışta ve birim testinde denetler
  (id = klasör, `kind` geçerli, `min < max`, varsayılan aralıkta, `opacity` gibi platform anahtarları tanımsız,
  signal'da `outputs` var).

### 2. Örnek (create dönüşü)
```
object:   { objects?: Object3D[],        // program sahnesine eklenir; projektör uzayı
            light?: Node,                // yalnız needs 'body': gövde quad'ına toplamsal ışık (F8, eski `light`)
            update?(frame), setParams(params, changed), trigger?(), reset?(), stats?(), dispose() }
signal:   { update?(frame), read(): { [output]: number }, setParams(params, changed), dispose() }
operator: ayrılmış (Node görünümü); F5–F8'de örnek yok
frame = { dt, now, outAspect }
```
- `setParams(params, changed)`: `params` donmuş düz nesne (çözülmüş değerler: taban değer, F7'den sonra bağlama
  uygulanmış), `changed` değişen anahtarlar. İlk çağrı `create`'ten hemen sonra tüm anahtarlarla.
- `dispose()` tüm geometri/materyal/texture'ı bırakır.

### 3. Bağlam (`ctx`)
```
{ renderer,                 // yalnız kaynak/compute için; clearColor, çıktı hedefleri, setRenderTarget yasak
  opacity,                  // TSL uniform: düğümün opacity × enabled; nesne materyallerinin opaklığı bununla çarpılır
  space: { outAspect() },   // projektör uzayı: dikey [-1, 1], yatay [-outAspect, outAspect]
  assets,                   // yerel varlık yükleyicileri (F6: texture, gltf, video, font); CDN yok
  face: { world, dim, soft },   // yüz elipsi uniform'ları (spawn yasağı ve ek yumuşak kısma için; zorunlu değil)
  body?,                    // needs 'body' ise (F8): maskTex, distTex, maskUV, store, dist, faceContains, maskToWorld…
}
```

### 4. Güvenlik platformdadır (ADR-0006)
- Program sahnesi bir render hedefine çizilir; **güvenlik bileşimi** (yüz elipsinde kısma, alt sınır config
  `safety.face.dimMin`) bu hedefi projektör ve önizleme canvas'larına yazan son geçiştir. Operatör bu geçişe, çıktı
  canvas'larına ya da `clearColor`'a erişemez; yüz koruma operatörün materyallerine bağlı değildir. Son işlem (bloom vb.,
  F8) güvenlik bileşiminden önce gelir. Blackout (ileride) bu geçişle aynı yerdedir.
- Yüz koruma açık/kapalı anahtarı yoktur; yüz bulunmadığında kısma 0'dır. Test kancası yalnız sentetik elips
  **girdisi** üretir (ADR-0013 madde 6).
- Zemin: platform her karede `clearColor 0x000000`'ı yeniden uygular.

### 5. Graph → render köprüsü (`core/render/bridge.js`)
Store'a abone olur (ADR-0017):
- `object` ve `signal` düğümü eklenince manifestin `create(ctx)`'i; nesneler düğüm başına bir `Group` altında program
  sahnesine, sıra `state.order` (`renderOrder`). Kaldırılınca `dispose` ve sahneden çıkış.
- Parametre yaması → `setParams(params, changed)`; `enabled: false` → grup görünmez, `update` çağrılmaz.
- Async `create`: düğüm sonuçlanmadan silinirse sonuç `dispose` edilir, sahneye girmez. `create` ya da `update` atarsa
  düğüm hatalı işaretlenir, bir kez `console.warn`, uygulama sürer, diğer düğümler etkilenmez.
- Eksik operatörlü düğüm: örnek yok, çizilmez.
- `load` → tam yeniden kurulum. Kare döngüsü: sinyaller (F7'de topolojik sıra + bağlama çözümü) → nesne `update` →
  program render → güvenlik bileşimi.

### 6. F5 operatörü ve şablon
- `shape` (Şekil, `object`): `form` (`rect` | `ellipse`), `x`, `y`, `width`, `height`, `rotation`, `color` +
  platform `opacity`. F6 bu operatörü genişletir (anahtar eklemek uyumludur), adını değiştirmez.
- `_template/`: yeni operatör iskeleti (`/new-operator` bunu kopyalar).

### 7. Eski efekt köprüsü (F8, `src/operators/_legacy/bridge.js`)
`fromLegacyEffect(effectManifest, portConfig)` → yeni manifest:
- `kind: 'object'`, `needs: ['body']`; `params`: `defaults()` iç içe nesnesi düz anahtarlara (`'cont.erosion'`)
  açılır; aralık/adım `basic`/`advanced` kontrolleri ve `ranges`'ten, bulunamayan sayının aralığı `portConfig`'te
  açıkça verilir (taşıma sırasında eksik aralık hata). Renk dizgeleri `color`, seçenekli kontroller `enum`.
- `create(ctx)`: `ctx.body` + `ctx.face` + `ctx.opacity`'den eski `EffectContext`'i kurar (`layerOpacity` =
  `ctx.opacity`, `faceU` = `ctx.face`), eski `create`'i çağırır; `setParams` düz değerleri eski canlı `params`
  nesnesine yazar ve `applyParams()`'ı çağırır; `light`, `objects`, `update`, `trigger`, `reset`, `stats`, `dispose`
  aynen geçer.
- Efekt dosyaları `legacy/app/src/effects/<id>/`'den `studio/src/operators/<id>/`'ye **kopyalanır** (içe aktarma yok,
  ADR-0016). Köprü geçişliktir; yerli yazılan sürüm köprüyü kaldırır.

## Sonuçlar

- Kolaylaşan: Parametre aralığı tek yerde; Inspector ve bağlama otomatik; yüz koruma operatör hatasından bağımsız;
  eski efektler kısa bir köprüyle F8'e girer.
- Zorlaşan: Tam ekran son bileşim her kare bir ek geçiş (1080p'de ölçülecek, F5 E-FPS); düz anahtarlar iç içe
  yapıyı kaybettirir (gruplama `group` alanıyla).
- Etkilenen: `/new-operator`, `/port-effect` skill'leri ve `operator-author` agent'ı yeni sözleşmeyi gösterecek şekilde
  güncellenir (F5 belgeler görevi).
- Doğrulanacaklar: güvenlik bileşiminin 1080p kare maliyeti (Apple + RTX); eski efektlerin kendi yüz kısmasıyla
  platform kısmasının üst üste binmesinin F2 yüz/gövde oranını değiştirip değiştirmediği (F8; değişirse eski kısma
  köprüde kapatılır, platform kısması kalır); `three` çekirdeğinin (`Object3D`, `Group`) Node'da (Vitest) WebGPU
  olmadan içe aktarılabildiği (köprü birim testleri için).
