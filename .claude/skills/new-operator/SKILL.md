---
name: new-operator
description: Stüdyoya yeni bir operatör (nesne, davranış, sinyal, görüntü işlemi, beden efekti, parçacık/simülasyon, shader) ekler - iskelet, config, panel şeması, sinyale bağlanabilir parametreler ve güvenlik kontrol listesiyle. "Yeni efekt/nesne/operatör yaz", "şu shader'ı stüdyoya ekle" isteklerinde kullan.
---

# /new-operator

> Sözleşme: **ADR-0018** ve `studio/src/operators/README.md` (manifest, `params` belirtimi, `ctx`, örnek yaşam döngüsü).
> Tipler `studio/src/operators/types.js`, iskelet `studio/src/operators/_template/`, gerçek örnek `shape/`.
> Eski efekt taşıması için `/port-effect` (kaynak `legacy/app/src/effects/`, köprü `operators/_legacy/`).

## Adımlar
1. **Tanım:** Operatör ne yapar; `kind` (`object` sahnede çizilen, `signal` sayı üreten), girdileri (`needs`: body,
   camera, audio, hand, pose), çıktısı (nesne, ışık, sinyal çıkışları). Tarifi tek paragrafla yeniden yaz. Belirsizse sor.
2. **Kaynak:** Dışarıdan kod/shader kullanılıyorsa (Shadertoy, ISF, GitHub) lisansı ve kaynağı not et.
   WebGL kodu ise: TSL'e port mu, HTML Kaynak yolu mu (ADR-0002)?
3. **İskelet:** `_template/`'i `studio/src/operators/<id>/` olarak kopyala; `id` = klasör adı (sonradan değişmez,
   proje dosyaları buna bağlı). Registry kendiliğinden bulur.
4. **Config:** Belirtimdeki tüm sayılar `operators/<id>/config.js`'te.
5. **Parametreler (`params`, tek kaynak):** 5–8 anlaşılır `group: 'temel'`, gerisi `'gelismis'`; etiketler Türkçe.
   Sinyale bağlanması anlamlı sayılar `bindable` (varsayılan açık). `opacity` tanımlama, platform ekler.
6. **Kod:** `operator-author` agent'ına delege et (küçükse kendin yaz). `setParams(params, changed)` yalnız değişeni uygular.
7. **Thumbnail:** `thumb.svg` (200×96 viewBox), `?raw` ile.
8. **Kullanıcı dosyası gerekiyorsa** (görsel, video, 3D model; ADR-0020): parametre `{ type: 'asset', accept, label }`
   (`default` yok, bağlanamaz). Yükleme yalnız `ctx.assets` ile; kalıp `image`/`video`/`model` operatörlerinde:
   istek belirteci, her istek (hata dahil) `release`, kullanılamayan sonuçta `fail`, `src === ''`/hata → `placeholder`.

## Güvenlik kontrol listesi (hepsi ✓ olmadan bitmez)
- [ ] Yüz koruma platformda (son bileşim geçişi); operatör ona dokunamaz. Spawn yüzden uzak (`ctx.face`), gerekirse ek kısma
- [ ] Opaklık: tüm materyaller `ctx.opacity` ile çarpılıyor
- [ ] Siyah zemin: zemine ışık yok, `clearColor`/çıktı hedeflerine dokunulmuyor (`ctx.renderer` yalnız kaynak/compute)
- [ ] Sayılar config'te
- [ ] Varlıklar `public/` altında, CDN yok
- [ ] Instanced nesnede ≤8 vertex buffer
- [ ] `dispose()` tüm kaynakları bırakıyor
- [ ] Varlıklı operatörde: kullanıcı dosyası yalnız `ctx.assets` ile, URL/yol üretilmiyor, her istek bırakılıyor
- [ ] Dış kaynak varsa `studio/THIRD_PARTY.md` + CATALOG.md

## Doğrulama
- `npm test` (`validateManifest` her operatörü denetler) ve `npm run build` geçiyor (`cd studio`).
- `e2e-verifier`: düğüm eklenince konsol hatası yok, çıktıda görünür, opacity 0 → piksel 0, siyah zemin ve yüz koruma
  testleri geçiyor.
- Kullanıcıya: nasıl deneneceği ve görsel beğeni kontrolü.
