# 0020: Varlıklar: içe aktarma, saklama ve proje dosyasında başvuru

- **Durum:** Kabul (2026-12-01; saklama seçeneğini kullanıcı seçti; teknik ayrıntılar ve F6b uygulama ayrıntıları faz onayıyla teyit edildi, `docs/phases/F6b-rapor.md`)
- **Tarih:** 2026-12-01
- **İlgili:** ADR-0005, ADR-0006, ADR-0009, ADR-0012, ADR-0013, ADR-0014, ADR-0016, ADR-0017, ADR-0018, ADR-0019,
  ROADMAP F6 (F6b), `docs/phases/F6-plan.md` §5

## Bağlam

F6'nın temel nesneleri arasında görsel, video ve 3D model var. Üçü de kullanıcının dosyasını ister. Kabul edilmiş
kararların hiçbiri bu dosyanın nerede durduğunu ve projeye nasıl bağlandığını söylemiyor:
- ADR-0016 §3: renderer hiçbir zaman dosya yolu görmez ya da göndermez; native yetenekler platform adaptörünün
  arkasındadır; `electron/**` `src/`'den yalnız `src/config.js`'i okur.
- ADR-0017: parametre değerleri sayı/bool/metin; proje dosyası `version: 1`, tek dosya `.studyo`, kanonik yazım,
  `project.maxBytes` 20 MB (IPC metin sınırı da bu).
- ADR-0018: ParamSpec'te `asset` türü yok; `ctx.assets` "texture, gltf, video, font" diye anılıyor, biçimi yok.
- ADR-0006: çevrimdışı (CDN yok), üretim CSP'si `script-src 'self'` (wasm derlemesi buna takılır).

Kısıtlar: proje Mac'te hazırlanıp Windows'ta (sahne makinesi) açılır; video dosyaları yüzlerce MB olabilir; F4
`lab/nesneler` denemesinde `TextureLoader`, `VideoTexture`, `GLTFLoader` + Draco WebGPU'da çalıştı (Vite dev, CSP yok).
Tarayıcı yalnız geliştirme ve test platformudur (ADR-0002).

## Seçenekler

### A. İçerik adresli uygulama deposu, projede yalnız başvuru
Dosya içe aktarılınca sha256'sı alınır, uygulama deposuna `<sha256>` adıyla bir kez yazılır (Electron
`userData/varliklar/`, tarayıcıda IndexedDB). Proje dosyası yalnız kimlik + küçük bir künye tablosu taşır.
- Artı: Proje dosyası küçük ve tek dosya kalır (ADR-0017 biçimi, otomatik kayıt, 20 MB sınırı, kanonik karşılaştırma
  aynen çalışır). Aynı dosya iki kez yüklenmez. Video boyutu proje metnini etkilemez. Renderer yol görmez.
- Eksi: Proje kendi başına taşınabilir değil; başka makinede varlık "eksik" görünür. Depo kendiliğinden küçülmez.

### B. Projeye gömme (base64)
- Artı: Tek dosya, tam taşınabilir.
- Eksi: base64 %33 büyütür; `project.maxBytes` 20 MB ve preload metin sınırı video ve büyük modeli dışarıda bırakır;
  her otomatik kayıtta (500 ms) megabaytlarca metin yeniden yazılır ve kirli durum karşılaştırması pahalılaşır;
  aynı dosya iki düğümde iki kez durur. **Reddedildi:** video bu seçenekle hiç olmaz, ROADMAP F6 videoyu ister.

### C. Proje paketi klasörü (`Ad.studyo/` içinde `proje.json` + `varliklar/`)
- Artı: Klasör kopyalanınca Mac → Windows taşınır.
- Eksi: ADR-0017'nin tek dosya modeli (aç/kaydet metin alır-verir, otomatik kayıt tek dosya) bozulur; "Farklı kaydet"
  tüm varlıkları kopyalamak, kayıt atomikliği klasör düzeyinde sağlanmak zorunda; macOS'ta klasörün tek dosya gibi
  görünmesi paketlemede belge türü kaydı ister, Windows'ta düz klasör görünür; tarayıcıda yalnız zip ile olur (ikinci
  biçim). **Reddedildi:** taşınabilirlik A'nın üstüne sonradan eklenecek "varlıklarla dışa aktar" ile daha az maliyetle
  alınır; çekirdek biçimi bugün değiştirmek gerekmez.

## Karar

**A.** Kullanıcı seçimi (2026-12-01). Taşınabilirlik ileride "varlıklarla dışa aktar / içe al" ile gelir (ayrı iş;
biçimi o gün kararlaştırılır, bu ADR'nin başvuru modeli değişmez). Aşağıdaki teknik ayrıntılar bu ADR'nin parçasıdır.
Kabul edilmiş ADR-0016, 0017 ve 0018'in kararlarını **değiştirmez, genişletir** (her genişletme aşağıda adıyla).

### 1. Varlık kimliği ve desteklenen biçimler
- **Kimlik:** dosya baytlarının sha256'sı, 64 küçük onaltılık hane (`^[0-9a-f]{64}$`). Aynı içerik = aynı kimlik;
  ad farkı kimliği değiştirmez.
- **Tür (`kind`) ve kabul edilen biçimler** (uzantıya değil **içerik imzasına** bakılır):

| kind | Biçim | İmza (ilk baytlar) | MIME |
|---|---|---|---|
| `image` | PNG | `89 50 4E 47 0D 0A 1A 0A` | `image/png` |
| `image` | JPEG | `FF D8 FF` | `image/jpeg` |
| `image` | WebP | `52 49 46 46` + 4 bayt + `57 45 42 50` | `image/webp` |
| `video` | MP4/MOV (ISO BMFF) | 4. bayttan `66 74 79 70` (`ftyp`) | `video/mp4` |
| `video` | WebM | `1A 45 DF A3` | `video/webm` |
| `model` | GLB (glTF 2.0 ikili) | `67 6C 54 46` (`glTF`) + sürüm alanı `2` | `model/gltf-binary` |

- Kapsam dışı (ret, Türkçe mesajla): SVG (betik taşıyabilir), GIF, AVIF, ayrı dosyalı `.gltf` (+ `.bin`/doku; mesaj
  "GLB olarak dışa aktarın"), KTX2/Basis dokulu GLB (yükleme hatası → yer tutucu). İhtiyaç olunca bu tabloya satır
  eklenir (config + test), ADR gerekmez.
- İmza tablosu **veri** olarak `src/config.js` `assets.signatures`'tadır. Eşleştirici iki kopyadır: saf
  `src/core/assets/sniff.js` (tarayıcı adaptörü, testler) ve `electron/lib/assets.js` (ana süreç; ADR-0016 §2 gereği
  `src/`'den yalnız config'i okur). Bir birim testi iki eşleştiriciyi aynı fikstür kümesinde karşılaştırır
  (preload kanal sabitleri emsali).

### 2. Saklama (platform adaptörü; ADR-0016 §3'ü genişletir)
Platform yüzüne `assets` eklenir:
```
platform.assets = {
  import(file: Blob & { name }, { accept }) → Promise<{ id, kind, name, mime, bytes }>   // ret: AssetError { code, message }
  has(ids: string[]) → Promise<string[]>        // depoda bulunanlar
  url(id) → Promise<string | null>              // yükleyicilerin kullanacağı URL; yoksa null
  release(id) → void                            // tarayıcıda blob URL'yi bırakır; Electron'da işlem yok
}
```
- **Girdi her zaman renderer'daki bir `File`'dır** (`<input type=file>` ya da sürükle-bırak). Electron'da ayrı native
  aç diyaloğu yoktur; sandbox'lı renderer'da `<input type=file>` native diyaloğu açar. Böylece iki adaptör aynı akışı
  izler ve **hiçbir yönde dosya yolu geçmez** (preload'da `webUtils.getPathForFile` kullanılmaz).
- **Electron:** dosya parçalar halinde IPC ile ana sürece akar (parça boyu config `assets.chunkBytes`, 8 MB). Ana
  süreç: `begin { kind, name, bytes }` beyan edilen boyutu tür sınırına göre denetler, geçici dosya açar
  (`userData/varliklar/.gecici/<rastgele>`), `chunk` her parçayı yazar ve `node:crypto` sha256'sını artımlı günceller,
  sayılan bayt beyanı ya da sınırı aşarsa oturumu iptal eder; `end` ilk baytlardan imzayı denetler, `accept` ile
  türü eşleştirir, dosyayı `userData/varliklar/<sha256>.<uzantı>` adına `rename` eder (varsa geçiciyi siler: tekilleştirme;
  Windows `EPERM` için ADR-0016'daki sınırlı yeniden deneme), künyeyi döndürür. `abort` ve pencere kapanışı geçiciyi
  siler; açılışta `.gecici/` boşaltılır. Eşzamanlı içe aktarma oturumu en çok config `assets.maxSessions` (2).
- Yeni IPC kanalları sabit listeye eklenir, her işleyici origin'i denetler (ADR-0016 §3): `studio:asset-import-begin`,
  `-chunk`, `-end`, `-abort`, `studio:asset-has`. Preload parça boyunu ve kimlik desenini denetler; sabitleri
  config'le birim testiyle karşılaştırılır.
- **Tarayıcı:** IndexedDB (veritabanı ve depo adı config `assets.idb`), kayıt `{ id, kind, name, mime, bytes, blob }`.
  sha256 `crypto.subtle.digest` ile tüm tampon üzerinden (artımlı değil): tarayıcıda video sınırı ayrı ve düşüktür
  (§6). Tarayıcı deposu geliştirme ve test içindir.
- Depo **projeden bağımsızdır**: bir varlık birden çok projede kullanılabilir. F6b'de **çöp toplama yok**: kullanılmayan
  varlık silinmez (hangi projelerin onu kullandığı bilinemez). Elle "kullanılmayan varlıkları temizle" ileride ayrı iş.

### 3. Renderer erişimi: salt okunur özel protokol (Electron), `blob:` (tarayıcı)
- **Electron:** ayrı şema `varlik://depo/<sha256>` (config `assets.protocol { scheme: 'varlik', host: 'depo' }`).
  `protocol.registerSchemesAsPrivileged` ile `{ standard, secure, supportFetchAPI, stream, corsEnabled }`. İşleyici:
  yalnız `GET`/`HEAD` (diğerleri 405); yol tam olarak 64 haneli onaltılık (yol geçişi imkânsız); dosya ana sürecin
  açılışta bir kez taradığı ve içe aktarmada güncellediği dizinden (`Map<sha256, { file, mime }>`) bulunur, yoksa 404;
  MIME uzantıdan (`shell.protocol.mime` tablosu); tek aralıklı `Range: bytes=a-b` → `206` + `Content-Range` (video
  arama ve döngü için); yanıt akış olarak (`fs.createReadStream` → web akışı); `Access-Control-Allow-Origin` yalnız
  uygulama origin'i (`studio://app`, geliştirmede geri döngü origin'i; `isAppOrigin` kuralı).
- **Neden IPC → blob değil:** video yüzlerce MB; IPC ile renderer'a kopyalamak belleği ikiye katlar, ilk kareyi tüm
  dosyanın gelmesine bağlar ve ana süreci tıkar. Protokol akışlıdır, aralık destekler, renderer'a yol vermez.
  Mevcut `studio://app` işleyicisine yol öneki eklemek yerine ayrı şema seçildi: dağıtım işleyicisi değişmez, varlık
  işleyicisi yalnız hex kimlik kabul eden küçük bir işlevdir ve geliştirme kipinde (Vite origin'i) de aynı yol çalışır.
- **Tarayıcı:** `url(id)` → IndexedDB'deki blob'dan `URL.createObjectURL`; önbellekli, `release` ve proje
  yüklemesinde bırakılır.
- Yükleyiciler `crossOrigin = 'anonymous'` kullanır (three `Loader` varsayılanı; video öğesinde açıkça) ki doku
  yüklemesi CORS-temiz olsun.

### 4. CSP değişiklikleri (ADR-0006 çevrimdışı kuralına uygun; dış origin yok)
```
script-src  'self' 'wasm-unsafe-eval'        (Draco ve Meshopt wasm derlemesi; 'unsafe-eval' YOK)
img-src     'self' data: blob: varlik:
media-src   'self' blob: varlik:
connect-src 'self' blob: data: varlik:        (GLTFLoader/FileLoader fetch)
```
`worker-src 'self' blob:` zaten var (DRACOLoader çözücüsünü blob Worker'da çalıştırır). `'wasm-unsafe-eval'` yalnız
WebAssembly derlemesine izin verir, JS `eval`/`new Function` hâlâ kapalıdır. `hardening-electron.test.js`'teki
`/unsafe-eval/` denetimi `'unsafe-eval'` (tırnaklı) olarak daraltılır; `'wasm-unsafe-eval'` dışında yeni anahtar
sözcük yok, `https?:` ve `*` yasağı sürer.

### 5. Draco ve Meshopt (ADR-0012; yeni bağımlılık yok)
- Çözücüler kurulu `three` 0.181 paketinden gelir (ADR-0005, sürüm eşleşmesi kendiliğinden):
  - Draco: `three/examples/jsm/libs/draco/gltf/` (`draco_wasm_wrapper.js`, `draco_decoder.wasm`) Node script'iyle
    (`scripts/copy-decoders.mjs`, ADR-0009; `predev`/`prebuild`) `public/decoders/draco/`'ya kopyalanır, git'te yok
    sayılır. `DRACOLoader.setDecoderPath` göreli yol, `setDecoderConfig({ type: 'wasm' })` (JS yedeği kullanılmaz).
  - Meshopt: `three/examples/jsm/libs/meshopt_decoder.module.js` ES modülü olarak içe aktarılır (wasm gömülü).
- Lisans: Draco Apache-2.0, meshoptimizer MIT → THIRD_PARTY satırları (F6b belgeler görevi).
- GLB içinden dış URI (http/https/dosya yolu) yüklenmez: `LoadingManager.setURLModifier` yalnız `data:` ve `blob:`'a
  izin verir, diğerinde yükleme hatası (CSP zaten engeller; mesaj net olsun diye).

### 6. Sınırlar ve doğrulama (sayılar `src/config.js` `assets`, ADR-0006 madde 5)
- `maxBytes`: `image` 64 MB, `video` 2 GB, `model` 256 MB. Tarayıcı adaptörü: `maxBytesBrowser.video` 256 MB (tüm
  tampon karması). Beyan edilen ve sayılan boyut ikisi de denetlenir.
- `image.maxDimension` 8192 px: içe aktarmadan önce renderer'da `createImageBitmap` ile ölçülür (her iki adaptör);
  aşarsa ret. (WebGPU `maxTextureDimension2D` varsayılan sınırı; gerçek cihaz sınırı **doğrulanacak**.)
- Ad: `File.name`'in yalnız dosya adı, denetim karakterleri atılır, `nameMaxLength` 120'ye kırpılır. Ad yalnız
  gösterim içindir.
- Ret mesajları Türkçe ve türe özgü ("Video çok büyük (en çok 2 GB)", "Bu dosya PNG/JPEG/WebP değil").

### 7. Parametre türü ve graph (ADR-0018 ParamSpec'i ve ADR-0017 §1–2'yi genişletir)
- Yeni ParamSpec: `{ type: 'asset', accept: 'image' | 'video' | 'model', label, group? }`. Varsayılan her zaman `''`
  (belirtimde `default` yazılmaz); **bağlanamaz** (`bindable` yok sayılır, kural 4 zaten yalnız `number`'a izin
  verir). `validateManifest`: `accept` geçerli küme içinde.
- Değer: `''` (varlık yok) ya da varlık kimliği (metin). Çalışma durumuna kök alan eklenir:
  `state.assets: { [id]: { kind, name, mime, bytes } }`.
- **Yeni komut** `asset.register { id, kind, name, mime, bytes }`: tabloya ekler; aynı kimlik varsa boş işlem (geçmişe
  girmez, ad değişmez). Dosya seçici ve bırakma alanı `asset.register` + `node.setParam` (ya da `node.add`) komutlarını
  **aynı `coalesceKey`** ile gönderir → tek geri al adımı (ADR-0017 §3 mekanizması, yeni toplu komut yok).
- **Yeni kural 9:** `asset` parametresinin değeri `''` ya da `state.assets`'te bulunan ve `kind === accept` olan bir
  kimliktir. Komutlar ve dosya yüklemesi aynı kural modülünü kullanır.
- Tabloda başvurulmayan girdi zararsızdır (durumda kalabilir); kanonik yazıcı yalnız başvurulanları yazar (§8).

### 8. Proje dosyası sürüm 2 ve taşıma (ADR-0017 §4'ü genişletir)
```json
{
  "format": "playground",
  "version": 2,
  "meta": { "name": "Adsız", "created": "2026-12-01T22:00:00.000Z" },
  "nodes": [ { "id": "n_a1", "type": "image", "kind": "object", "name": "Görsel 1", "enabled": true,
               "params": { "src": "9f86d0…(64 hane)", "x": 0, "y": 0, "opacity": 1 } } ],
  "connections": [],
  "assets": [ { "id": "9f86d0…(64 hane)", "kind": "image", "name": "kumsal.jpg", "mime": "image/jpeg", "bytes": 482113 } ]
}
```
- `assets` her zaman yazılır (boşsa `[]`), kimliğe göre sıralı, alan sırası sabit → kanonik bayt kuralı korunur.
- **Başvurulan küme:** bilinen operatörlerin `asset` parametre değerleri **ve** eksik operatörlü düğümlerin metin
  değerlerinden tablodaki bir kimliğe eşit olanlar (eksik operatör düğümü değişmeden yazılır kuralı: künyesi kaybolmaz).
- Şema: `assets` `strictObject` dizisi; `id` deseni, `kind` kümesi, `mime` config listesinde, `bytes` pozitif tamsayı
  ve tür sınırı içinde, `name` uzunluğu; yinelenen kimlik hata. Bilinen operatörün `asset` değeri tabloda yoksa
  **dosya hatası** (bütünlük; hata yolu `nodes.N.params.src`). Başvurulmayan tablo girdisi yüklemede sessizce atılır.
- **Taşıma** `migrations[1]`: `{ ...v1, version: 2, assets: [] }` (saf, testli, `core/project/migrate.js`). v1 dosyası
  açılır, kaydedilince v2 yazılır. v2 dosyası eski (v1) sürümde "daha yeni bir sürümle kaydedilmiş" ile reddedilir
  (mevcut kural).

### 9. Render tarafı: `ctx.assets` (ADR-0018 §3'teki `assets` alanını somutlar)
`src/core/render/assets.js` (F6a'da `font` ile açılır) şu yükleyicileri ekler; URL'yi `platform.assets.url`'den
`main.js`'te enjekte edilen bir çözücüyle alır (çekirdek platformu içe aktarmaz, ADR-0016 §2):
```
ctx.assets.texture(id) → Promise<{ texture, width, height }>          // paylaşımlı, başvuru sayımlı
ctx.assets.video(id)   → Promise<{ texture, video, width, height }>   // düğüm başına ayrı <video> (muted, loop, playsInline)
ctx.assets.gltf(id)    → Promise<{ scene, animations }>               // ayrıştırma önbellekli; düğüme materyalleri kopyalanmış klon
ctx.assets.release(id) → void                                         // operatör dispose'unda; son bırakan GPU kaynağını siler
ctx.assets.placeholder({ width, height }) → Object3D                  // eksik/hatalı varlık yer tutucusu
```
Reddedilen söz `AssetError { code: 'missing' | 'decode' | 'too-large' | 'unsupported', message }` taşır. Operatör
yükleyicileri yalnız `ctx.assets` üzerinden kullanır; `platform/` ya da URL üretmez.

### 10. Eksik ya da hatalı varlık (ADR-0017 "eksik operatör" kuralının karşılığı)
- Proje yüklenince başvurulan kimlikler `platform.assets.has` ile sorulur; depoda olmayanlar **yükleme uyarısı** olarak
  döner (adı ve boyutuyla: "Eksik varlık: kumsal.jpg (482 KB)"), `notify('warn')` bir kez. Proje reddedilmez,
  başvuru ve künye değişmeden kalır ve kaydedilir.
- Eksik, çözülemeyen ya da desteklenmeyen varlıklı düğüm **yer tutucu** çizer: düğümün kutusunda ince çerçeve + çapraz
  (renk, çizgi kalınlığı config `assets.placeholder`; opaklık `ctx.opacity` ile çarpılır; yüz koruma ve siyah zemin
  platformda, etkilenmez). Değeri `''` olan düğüm de aynı yer tutucuyu çizer (yeni eklenen Görsel seçilebilir ve
  görünür olsun diye). Bağlantıları ve diğer düğümler etkilenmez.
- Varlık durumu (`ok | missing | error` + mesaj) render tarafında tutulur ve UI'ya `signals` gibi salt okunur görünümle
  verilir; Outliner satırında uyarı, Inspector satırında "Eksik: <ad>" + "Dosya seç…". Kullanıcı aynı dosyayı yeniden
  içe aktarırsa kimlik aynıdır, düğüm kendiliğinden çözülür (yeniden bağlama komutu gerekmez).

### 11. Katman yeri (ADR-0016 §1–2'yi genişletir)
- `src/core/assets/`: SAF (imza eşleştirici, kimlik/ad doğrulaması, tür sınırları); `three`, DOM, `platform/` yok.
  Yapı testi bunu zorlar.
- `src/core/render/assets.js`: yükleyiciler ve önbellek (three'ye bağlı). `src/platform/{browser,electron}.js`:
  `assets` yüzü. `electron/lib/assets.js`: depo, içe aktarma oturumları, protokol işleyicisi.

## Sonuçlar

- **Kolaylaşan:** Proje dosyası küçük, tek dosya ve kanonik kalır; otomatik kayıt ve kirli durum maliyeti varlıklardan
  bağımsız. Büyük video akışla ve aralıkla oynar. Aynı dosya tek kopya. Tarayıcı ve Electron aynı içe aktarma akışını
  izler (e2e iki projede aynı senaryo).
- **Zorlaşan:** Proje başka makineye kopyalanınca varlıklar eksik görünür; "varlıklarla dışa aktar" gelene kadar
  kullanıcı dosyaları ikinci makinede yeniden içe aktarır (aynı içerik → kendiliğinden çözülür). Depo çöp toplamasız
  büyür. CSP'ye `'wasm-unsafe-eval'` girer (wasm derlemesine izin; JS eval kapalı kalır).
- **Genişletilen kabul edilmiş ADR'ler (kararları değişmez):** ADR-0016 (platform yüzüne `assets`, yeni IPC kanalları,
  `core/assets/` katmanı, ikinci özel şema), ADR-0017 (`state.assets`, `asset.register` komutu, kural 9, dosya sürüm 2
  + taşıma), ADR-0018 (`asset` ParamSpec türü, `ctx.assets` biçimi).
- **Etkilenen dosyalar (F6b):** `src/config.js` (`assets` bölümü, `project.version` 2), `src/core/assets/**`,
  `src/core/graph/{commands,rules,schema}.js`, `src/core/project/{file,migrate}.js`, `src/core/render/{assets,index}.js`,
  `src/operators/{validate,types}.js` + `README.md`, `src/operators/{image,video,model}/`, `src/platform/**`,
  `electron/{main.js,preload.cjs,config.js}`, `electron/lib/{assets,ipc,ipcRules}.js`, `vite.config.js` (CSP),
  `scripts/copy-decoders.mjs`, `.gitignore`, `test/unit/electron/hardening-electron.test.js` (CSP denetimi),
  THIRD_PARTY.md, ARCHITECTURE.md, `/new-operator` skill'i.
- **Doğrulanacaklar (F6b ilk spike'ı; geçmezse yedek):**
  - Electron 45 `protocol.handle` + `stream`/`corsEnabled` ayrıcalıklı şemada: `206` aralık yanıtıyla `<video>` oynatma,
    arama ve döngü; `img`/`fetch` yanıtının CORS-temiz sayılıp `copyExternalImageToTexture`'a gitmesi. Yedek: aralık
    için `net.fetch(pathToFileURL(dosya))`'ya devretmek; o da olmazsa yalnız video için IPC → blob (boyut sınırı
    düşürülerek) ve bu ADR'ye not.
  - Üretim CSP'si altında (`studio://app`, `'wasm-unsafe-eval'`) DRACOLoader blob Worker'ının wasm derlemesi ve
    Meshopt çözücüsü; blob Worker'ın belgenin CSP'sini devraldığı.
  - Electron 45 Chromium'unda H.264/AAC MP4 oynatımı macOS **ve Windows**'ta (özel codec'ler); oynatılamayan dosya →
    `decode` hatası + yer tutucu.
  - Gerçek cihazda `maxTextureDimension2D` (Apple ve RTX 5070); 8192'den büyükse config yükseltilebilir.
  - IPC parça aktarımında 2 GB dosyanın süresi ve ana süreç yanıt verirliği (8 MB parça); gerekirse parça boyu config'te.
  - Windows'ta `userData/varliklar/` içinde `rename` `EPERM` (antivirüs) ve uzun yol: dosya adları 64 hex + uzantı,
    `userData` kökü kısa kalır.
