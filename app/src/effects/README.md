# Efekt yazma rehberi

Her efekt `effects/<id>/` altında bir klasördür. `index.js` dosyasının default export'u bir efekt tanımıdır;
derlemede `registry.js` bunu otomatik bulur ve kütüphanede gösterir. Başka bir yere kayıt gerekmez.
`_` ile başlayan klasörler (ör. `_template/`) kütüphanede görünmez.

Başlamak için `_template/` klasörünü kopyala, `id`'yi klasör adıyla aynı yap.
Tam sözleşme (JSDoc): `types.js`. Gerçek örnekler: `gommage/` (parçacıklı, dizili), `silhouetteGlow/` (yalnızca ışık).

## Tanım (default export)

| Alan | Açıklama |
|---|---|
| `id`, `name`, `description`, `tags`, `order` | Kütüphane kartı. `id` sahne kaydının anahtarıdır, sonradan değiştirme. |
| `thumbnail` | Satır içi SVG: `import thumbnail from './thumb.svg?raw'` (200×96 viewBox önerilir). |
| `defaults()` | Varsayılan parametre nesnesi, **her çağrıda yeni kopya**. "Varsayılana dön" ve sahne kaydı bunu kullanır. |
| `basic` | 5–8 anlaşılır **Temel** ayar. `key` = parametre yolu (`"cont.erosion"`). |
| `advanced` | Katlanmış **Gelişmiş** gruplar: `{ title, items }`, item = yol ya da kontrol nesnesi. |
| `ranges` | Gelişmiş slider aralıkları, yolun son parçasına göre: `{ size: [min, max, step] }`. |
| `create(ctx)` | Örneği kurar (async olabilir), aşağıdaki nesneyi döner. |

Kontrol türleri: `range` (varsayılan sayı), `toggle` (boolean), `color` (`#hex` dize), `segmented`, `select`,
`palette` (seçenekte `colors` dizisi), `swatch` (renk düğmeleri). `format`: `x` (×), `pct`, `px`, `signed`, `deg`, `s`.

## Örnek (create dönüşü)

| Alan | Açıklama |
|---|---|
| `params` | Panelin bağlandığı **canlı** nesne (`defaults()` yapısında). Platform değerleri yerinde yazar, sonra `applyParams()` çağırır. |
| `light` | İsteğe bağlı TSL düğümü (rgb): gövde quad'ına **toplamsal** ışık katkısı, projektör uzayında. |
| `objects` | İsteğe bağlı `Object3D[]`: projektör dünyasına eklenir (dikey [-1,1], yatay [-outAspect, outAspect]). |
| `update(frame)` | Her kare: `{ dt, now, camAspect, outAspect }`. Katman kapalıyken çağrılmaz. |
| `applyParams()` | `params` değişince uniform'ları güncelle. |
| `trigger()`, `reset()` | İsteğe bağlı: Tetikle (Space) / Sıfırla (R). |
| `phase()`, `stats()` | Önizleme rozeti ve Durum paneli satırları (`{label, value, sub}`). |
| `dispose()` | Geometri/materyal/texture bırak. |

## Bağlam (`ctx`)

- `ctx.nodes`: `maskUV` (maske/kamera uzayı, v aşağı), `mask` (eşiklenmiş gövde 0..1), `maskTex` / `distTex`
  (paylaşılan texture düğümleri — **`.sample(uv)` ile örnekle**, kendi `texture(store.texture)`'ını yaratma:
  maske boyutu değişince platform yalnızca paylaşılanı günceller), `maskLo`/`maskHi`, `camAspect`, `time`.
- `ctx.store` (CPU maske), `ctx.dist` (kenara uzaklık; `sample`, `outward`, `scale`), `ctx.perlinTexture` / `ctx.perlinCPU`.
- Uzay dönüşümleri: `maskToWorld`, `maskDirToWorld`, `snapToEdge`, `faceContains`, `camAspect()`, `outAspect()`, `maskThreshold()`.
- `ctx.faceU` (`world`, `dim`, `soft`) ve `ctx.layerOpacity`: nesne materyalleri için.

## Ortak cyberpunk yardımcıları (`_cyber/`)

- `body.js` → `bodyKit(ctx)`: maskeyi **istenen uv'de** değerlendirir (`bodyAt`, `distAt`, `rimAt`, `haloAt`). Glitch
  kayması / RGB ayrışması için. `update()`'i her kare çağır (uzaklık ölçeği).
- `glitch.js` → `GlitchDriver`: pmndrs GlitchEffect portu. `update(dt)` her kare, `uv(maskUV)` bozulmuş uv döner,
  `U.caOffset` kromatik ofset. Panel satırları: `glitchAdvancedItems('glitch')`. Varsayılanlar: `glitchDefaults.js`.
- `palettes.js` → `neonColors` (swatch seçenekleri).
- Kaynak/lisans: `app/THIRD_PARTY.md`. Dışarıdan kod alınca oraya ekle.

## Son işlem (platform, `engine/postfx.js`)

Bloom / anamorfik / iz / gren tüm katmanların toplam ışığına projektör çıktısında uygulanır (Stüdyo › Son İşlem).
Efektler bunu bilmez. Eklenen ışık yüz elipsinde yeniden kısılır; efektin kendi ışığı zaten kısılmış gelir.

## Zorunlu kurallar

1. **Yüz koruma (göz güvenliği).** Gövde ışığına (`light`) platform uygular. Kendi nesnelerin varsa materyal
   opaklığını `ctx.faceU` elipsiyle kıs (bkz. `gommage/particles.js` `faceK`) ve spawn'ı `ctx.faceContains` ile yüzden uzak tut.
2. **Katman opaklığı.** Nesne materyallerinin opaklığını `ctx.layerOpacity` ile çarp (ışık için platform yapar).
3. **Siyah zemin.** Projektörde siyah = ışık yok. Zemine ışık ekleme, `clearColor`'a dokunma.
4. **Sayılar config'te.** Efektin sayıları kendi klasöründe (`config.js`), koda gömme. Platform sayıları `src/config.js`.
5. **Önizlemeyi düşünme.** Yalnızca projektör uzayında çiz; önizleme (simülasyon) bu görüntüden üretilir.
6. **WebGPU 8 vertex buffer sınırı.** Instanced nesnelerde yeni veriyi mevcut vec4'lere paketle.
7. **Çevrimdışı.** Varlıklar `app/public/` altında; CDN yok.
