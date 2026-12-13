# 0029: Düzenle görünümü ve operatör `edit` beyanı (etkileşimli çalışma alanı)

- **Durum:** Kabul (2026-12-03)
- **Tarih:** 2026-12-03
- **İlgili:** ADR-0006 (yüz koruma, siyah zemin), ADR-0011 (mevcut tasarım dili), ADR-0016 (katman sınırı), ADR-0017 (komutlar, geri al),
  ADR-0018 (operatör sözleşmesi; bu ADR onu geriye uyumlu genişletir), ADR-0026, ROADMAP F9b-3, `docs/phases/F9b3-plan.md`

## Bağlam

Önizleme kamera merkezli: nesneyi yerleştirmek için yalnız Inspector kaydırıcıları var. Kullanıcı (2026-12-02) kamerasız da çalışan
bir sahne paleti istiyor: nesneyi önizlemede tıklayıp seçmek, sürükleyip taşımak, köşe tutamaçlarıyla boyutlandırmak, Kütüphane'den
bırakılan nesnenin bırakılan noktaya yerleşmesi. Bunun için üç şey eksik: (1) önizlemede etkileşimli bir görünüm, (2) nesnenin ekrandaki
sınır kutusu (bounds) ve hangi parametrenin konum/boyut olduğu bilgisi, (3) sürüklemenin tek geri al adımı olması.
Parametre adları operatöre göre değişir (`width/height`, yalnız `height`, `size`, `length`; döndürme yok ya da `rotation`), bazı
sınırlar çalışma anında bilinir (görsel en-boy oranı, metin genişliği, model kutusu). Önizleme canvas'ı yalnız piksel verir; nesne
kimliği/sınırı yoktur. `core/render` `ui`'yı, `operators/**` `ui`'yı içe aktaramaz (ADR-0016).

## Seçenekler

### A. Sahne grafiğinden `Box3.setFromObject` ile sınır çıkarmak (operatör sözleşmesi değişmez)
- Artı: operatörlere dokunulmaz.
- Eksi: GPU `positionNode` ile kaydırılan geometri (line), MSDF metin ve CPU'da dinamik yazılan şerit (audioViz) için yanlış/boş kutu;
  hangi parametrenin boyut olduğu yine bilinmez (tutamaç hangi parametreyi yazacak?); `ui` katmanı three nesnelerine bağlanır.

### B. Operatör beyanı: manifest'te isteğe bağlı `edit` + örnekte isteğe bağlı `bounds()`
`edit` düz JSON (ADR-0018 manifest ilkesi): `{ pos: ['x','y'], rotation: 'rotation' | null, size: { w?: 'width', h?: 'height' } | { h } | { s } | { w } }`.
`bounds()` (örnek, isteğe bağlı): `{ w, h }` dünya birimi, döndürmeden önce, konum merkezli; yoksa `edit.size`'tan parametrelerden türetilir.
- Artı: sınır ve boyut anlamı operatörün kendi bilgisidir (en-boy, metin genişliği); `ui` yalnız düz veri okur; `edit` olmayan operatör (gövde
  efektleri) etkilenmez; geriye uyumlu (alan isteğe bağlı); birim testle doğrulanabilir.
- Eksi: yedi mevcut nesne operatörüne küçük ek (≈ 10 satır); yeni operatör yazarı beyan etmeli (rehberde ve şablonda).

### C. Seçim için GPU kimlik tamponu (picking render target)
- Artı: tam piksel isabeti.
- Eksi: ek render geçişi ve belleği, güvenlik/çıktı yoluna dokunma riski, tutamaç/boyut sorusunu çözmez. Reddedildi.

## Karar

**B**, şu çerçevede:

1. **Düzenle = 5. önizleme görünümü** (`edit`, tuş `5`, varsayılan açılış görünümü). `previewPlan` Simülasyon gibi davranır (kamera yok/kapalı + sahne
   açık → `direct`). Görünümler 1-4 ve kısayolları aynen kalır. **Kamera Düzenle'de görünüm-yerel ve varsayılan kapalı** (`ui.edit.cameraDefault`):
   Maske/Hizalama/Simülasyon'daki kamera katmanı durumu etkilenmez, kalibrasyon akışı bozulmaz.
2. **Çerçeve, ızgara, seçim kutusu, tutamaç yalnız önizleme DOM'unda** (canvas'ın üstünde SVG katmanı `ui/edit/`): önizleme GPU canvas'ına,
   projektör çıktısına, `safety`/`output` yoluna hiç girmez. Yüz koruma ve saf siyah zemin değişmez. Etkileşim katmanı yalnız Düzenle'de kurulur.
3. **Etkileşim mantığı saf modüllerde** (`ui/edit/edit-geometry.js`: çerçeve, ekran↔dünya, ızgara; `edit-model.js`: sınır, isabet, taşıma/boyut
   yaması, bırakma yerleşimi). `three`/`core/render` içe aktarılmaz; sayılar `config.ui.edit`'te.
4. **Operatör sözleşmesi:** `edit` ve `bounds()` yukarıdaki biçimde; `validateManifest` `edit`'in başvurduğu anahtarların var ve `number` olduğunu denetler.
   Çalışma anı sınırı köprü üzerinden `bridge.get(id).instance.bounds?.()` ile okunur (hata → yok sayılır).
5. **Geri al:** sürükleme boyunca `node.setParams` aynı `coalesceKey` (`edit:<düğüm>:<oturum>`) ile gönderilir → tek geri al adımı (ADR-0017 §3
   mevcut mekanizma, graph değişmez). Bağlı (sinyale bağlanmış) parametre sürüklemede yazılmaz (kilit). Esc ile iptal bu fazda yok.
6. **Bırakma yerleşimi:** Düzenle'de Kütüphane öğesi bırakılınca `node.add` komutunun `params` alanına `edit.pos` anahtarlarıyla bırakılan dünya noktası
   yazılır (tek komut, tek geri al). `edit`'i olmayan operatör varsayılan konumda eklenir.

## Sonuçlar

- Etkilenen: `config.js` (`ui.preview` views/keys/defaultView, `ui.edit`), `ui/vision-model.js`, `ui/shortcuts.js`, `core/render/preview.js`,
  `ui/panels/viewport.js`, `ui/dnd.js`, `main.js` (bağlama), `operators/README.md`, `operators/types.js`, `operators/validate.js`,
  yedi nesne operatörü, `_template`; yeni `ui/edit/*`. `electron/**`, `safety.js`, `output.js` dokunulmaz.
- Yeni bağımlılık yok. Electron'a dokunulmaz.
- ADR-0018 §1 manifest tablosuna `edit` satırı eklenir (Kabul sonrası rehberde); mevcut kararın hiçbir maddesi değişmez.
- **Doğrulanacaklar:** metin (MSDF) ve model için `bounds()` kaynağı (`three-msdf-text-utils` düzen genişliği, model kutusu); Düzenle'de
  canvas'ın `padPx` kadar küçülmesinin `syncPreviewSize` ve 2B overlay hizasıyla uyumu; Inspector'ın sürükleme sırasında canlı yenilenmesi.
- Sonra (bu ADR kapsamı dışı): ızgaraya yapışma, ok tuşuyla itme, Esc ile sürükleme iptali, çoklu seçim, döndürme tutamacı, dosya bırakmada konum.
- **Ek (F19a, 2026-12-14):** döndürme tutamacı uygulandı: seçili kutunun üst kenarından `ui.edit.rotateHandleOffsetPx` dışarıda,
  açı operatörün `(x, y)` pivotundan ölçülür, Shift ile `ui.edit.rotateSnapDeg` (15°) adım, çift tık 0°, tek geri al adımı; bağlı `rotation`'da gizli.
  `edit` taşıyan tüm nesnelerde `edit.rotation` dolu (`rotation`, derece, -180..180, varsayılan 0, bağlanabilir). Yeni ADR gerekmedi.
