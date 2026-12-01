# lab/proje-durum: D8 durum + geri al/yinele (Immer), proje şeması (valibot)

Tarayıcısız deneme (Vitest). **F5 graph modeli değildir**: tür listesi ve alanlar örnektir; amaç iki kütüphanenin
graph işine uyup uymadığını ve maliyetini ölçmektir. Koşu: `npx vitest run lab/proje-durum` (ölçümler `--silent=false` ile görünür).

## Dosyalar
- `config.js`: sayılar (tür/parametre belirtimleri, tohum, düğüm sayıları, eşikler). Şema ve işlemler buradan türer.
- `durum.js`: çalışma durumu `{ version, nodes{id}, connections{id} }`, işlem tarifleri (`ops.*`), `createHistory`
  (`apply` / `undo` / `redo` / `coalesceKey` / sınır), `fromFile` / `toFile`.
- `sema.js`: valibot proje şeması (`variant('type')` ile tür başına parametre aralığı, `rawCheck` ile bütünlük), `validateProject`.
- `proje-durum.lab.test.js`: U-LAB-DURUM (K17) ve U-LAB-SEMA (K18), 23 test.

## Ölçümler (macOS, Node, bir koşu; 1000 düğüm, 500 bağlantı, 2000 işlem)
| İşlem | p50 ms | p95 ms | p99 ms |
|---|---|---|---|
| parametre değişikliği (Immer + yama) | 0,084 | 0,188 | 0,326 |
| aynısı, yamasız `produce` (taban) | 0,078 | 0,144 | 0,185 |
| düğüm ekle | 0,150 | 0,282 | 0,374 |
| düğüm sil (bağlantılarıyla) | 0,226 | 0,281 | 0,345 |
| geri al | 0,145 | 0,212 | 0,415 |
| yinele | 0,141 | 0,193 | 0,407 |
| şema doğrulama (1000 düğüm, 198,5 KB JSON) | 1,135 | 1,502 | 1,567 |

- İlk işlem (taban dondurulmamış graph'ı derin dondurur): 2,1 ms; sonrakiler yukarıdaki gibi.
- Yama boyutu: 1000 işlem = 234,8 KB JSON (~240 bayt/işlem).
- K17: 200 düğüm, tohumlu 1000 işlem; her geri al adımı önceki anlık görüntüye, her yinele adımı sonrakine `toStrictEqual`; yamalar JSON gidiş-dönüşünden sonra aynı sonuç.
- K18: 6 geçersiz örnek, her biri **tam bir** hata ve doğru yol (`version`, `nodes.1.id`, `nodes.2.type`, `connections.0.node`, `nodes.0.params.opacity`, `nodes.3.id`).

## Karar: immer 11.2.14 ve valibot 1.5.0 `seçildi`
Yedekler (mutative, zod) denenmedi: eşikler büyük farkla tuttu (işlem p95 0,19 ms ≪ 2 ms; doğrulama p95 1,5 ms ≪ 50 ms).

## F5 için öneriler
1. **Durum sözlük + dosya dizi.** Çalışma durumunda `nodes`/`connections` kimlik anahtarlı sözlük (yama yolu `["nodes","n1","params","opacity"]`
   kararlı; dizide yol indeks olur, araya ekleme/silme yamayı bozar ve O(n) arar). Dosya dizi (sıra görünür, yinelenen kimlik yakalanır).
   Kimlikler tamsayı gibi olmasın (JS bu anahtarları sıralar); gösterim sırası gerekiyorsa ayrı `order: string[]`.
2. **Her kullanıcı işlemi tek `produceWithPatches`.** Bileşik işlem (ör. düğüm sil + bağlantıları sil) tek tarifte: tek geri al adımı, atan tarif durumu bozmaz.
   Sürekli kontroller (kaydırıcı, sürükleme) için `coalesceKey` ile birleştir; birleşme mantığı denendi ve testli.
3. **Yama JSON'u serileşir, ama durumda `undefined` yok.** `undefined` değer JSON'da kaybolur → yeniden oynatma bozulur; `null` kullan. Yamalar
   oturum günlüğü/otomatik kayıt için kullanılabilir; geçmiş sınırı config'te (burada 2000). Immer taslağı dışında durumu doğrudan değiştirme atar (autoFreeze; iyi bir güvenlik ağı).
4. **Şema tek kaynaktan.** Tür/parametre belirtimi (aralık, varsayılan) config'te; valibot şeması, işlem doğrulaması (`setParam` aralık) ve ileride Inspector aynı belirtimi okusun.
   Sürümleme: `version` alanı + `version → version+1` taşıma fonksiyonları (valibot'ta şema sürüm başına; burada yalnız `literal(1)`). Bütünlük (var olmayan düğüm, yineleme) `rawCheck`'te; **döngü tespiti** ve çok sinyalli bağlantı kuralları burada yok, F5 modeline girer.
5. Hata mesajları valibot varsayılanıyla İngilizce ("Invalid type: Expected string but received 42"); özel kurallarımız Türkçe. Kullanıcıya göstermeden önce eşleme ya da mesaj geçersiz kılma gerekir (`@valibot/i18n` var mı doğrulanmadı).

## Sınırlar
- Mac/Node ölçümü; Windows/RTX 5070 ve Electron renderer'da tekrarlanmadı (saf JS, beklenen fark küçük).
- Immer'in `Map`/`Set` ve dizi yöntemleri eklentileri (`enableMapSet`, `enableArrayMethods`) kullanılmadı; model düz nesne.
- Eşzamanlı/çok kullanıcılı düzenleme (Yjs) kapsam dışı.
